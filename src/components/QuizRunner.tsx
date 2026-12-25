import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { chapterMetaList } from '../content/chapters/meta'
import type { QuizQuestion } from '../content/types'
import { displayOptions, percentCorrect, scoreQuiz, seededRandom, shuffled } from '../lib/quiz'
import {
  clearQuizSession,
  getQuizSessionRaw,
  parseQuizSession,
  recordAnswers,
  saveQuizResult,
  saveQuizSession,
  subscribeProgress,
  type QuizSession,
} from '../lib/progress'
import { countExercise } from '../lib/analyticsClient'
import { reportErrorLinks } from '../lib/report'
import { readShowEn, subscribeShowEn, writeShowEn } from '../lib/showEn'
import { BookmarkButton } from './BookmarkButton'
import { StudyNumber } from './StudyNumber'
import { ListenButton } from './ListenButton'
import { ProgressMeter } from './ProgressMeter'
import { SourceCitation } from './SourceCitation'
import { TutorHelp } from './TutorHelp'

type Props = {
  slug: string
  chapterTitle: string
  questions: QuizQuestion[]
  /** Save the score as this chapter's latest result. Off for mixed and mistakes sets. */
  saveResult?: boolean
  /** Focus the first question on mount, for runners that appear after a button press. */
  autoFocus?: boolean
  /** Save an unfinished run so it can be continued later. Defaults to saveResult. */
  persistSession?: boolean
  /** Replaces the built-in retry, for sets that change between rounds (the mistakes list). */
  onRetry?: () => void
  retryLabel?: string
}

type OptionId = QuizQuestion['correctOptionId']

const LETTERS = 'ABCD'

/** Meter blocks get too thin past this many questions; use a plain bar instead. */
const MAX_METER_BLOCKS = 20

/** A second click on the same spot right after "Nästa fråga" should not warn about a missing answer. */
const ADVANCE_GUARD_MS = 400

export function QuizRunner({
  slug,
  chapterTitle,
  questions,
  saveResult = true,
  autoFocus = false,
  persistSession = saveResult,
  onRetry,
  retryLabel = 'Gör om i ny ordning',
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const counterRef = useRef<HTMLParagraphElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLHeadingElement>(null)
  // Focus moves only after the visitor acts, so on first render only when asked to.
  const focusTarget = useRef<'counter' | 'feedback' | 'result' | null>(autoFocus ? 'counter' : null)
  const advancedAt = useRef(0)

  const [attempt, setAttempt] = useState(0)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<OptionId | undefined>(undefined)
  const [answers, setAnswers] = useState<Record<string, OptionId | undefined>>({})
  const [checked, setChecked] = useState(false)
  const [finished, setFinished] = useState(false)
  // Read after hydration like other saved state: the prerendered page has them closed.
  const showEn = useSyncExternalStore(subscribeShowEn, readShowEn, () => false)
  const [hint, setHint] = useState(false)
  // An unfinished run of this chapter saved in this browser. The prerendered page has none.
  const savedSession = useSyncExternalStore(
    subscribeProgress,
    () => (persistSession ? getQuizSessionRaw(slug) : null),
    () => null,
  )

  useEffect(() => {
    const target = focusTarget.current
    focusTarget.current = null
    if (target === 'feedback') {
      // Same as below: no smooth scroll on an action repeated every question.
      const el = feedbackRef.current
      el?.focus({ preventScroll: true })
      // Like focus's own "center if needed", minus the sticky answer bar on phones.
      if (el && el.getBoundingClientRect().top > window.innerHeight - 120) {
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
      }
    }
    if (target === 'counter' || target === 'result') {
      // The new question or the result starts at the top of the runner, so show it from there.
      // Focusing alone left the counter above the viewport after a long explanation.
      // Instant, not the page's smooth scroll: this runs on every question and often from Enter.
      rootRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      const el = target === 'counter' ? counterRef.current : resultRef.current
      el?.focus({ preventScroll: true })
    }
  })

  if (questions.length === 0) {
    return (
      <p className="surface-raised border-dashed p-6 text-ink-2">
        Övningsfrågor för det här kapitlet kommer snart. Under tiden: läs kapitlet i PDF och lyssna
        på MP3 från UHR.
      </p>
    )
  }

  // The first attempt keeps the authored order, so the prerendered page and the client agree.
  const ordered = attempt === 0 ? questions : shuffled(questions, seededRandom(`${slug}:${attempt}`))
  const salt = attempt === 0 ? '' : String(attempt)
  const total = ordered.length
  const q = ordered[index]
  const options = displayOptions(q, salt)
  const answeredSoFar = ordered.slice(0, checked ? index + 1 : index)
  const correctSoFar = answeredSoFar.filter((x) => answers[x.id] === x.correctOptionId).length

  function select(id: OptionId) {
    if (checked) return
    setSelected(id)
    setHint(false)
  }

  function check(choice: OptionId | undefined) {
    const alreadyAnswered = Object.values(answers).some((answer) => answer !== undefined)
    if (!alreadyAnswered && choice !== undefined) countExercise('exercise_started', 'practice')
    const nextAnswers = { ...answers, [q.id]: choice }
    setAnswers(nextAnswers)
    setChecked(true)
    setHint(false)
    recordAnswers([{ id: q.id, correct: choice == null ? null : choice === q.correctOptionId }])
    if (index + 1 === total) {
      // The run is complete once the last answer is in, even if the visitor leaves before
      // pressing "Visa resultat", so save the result now instead of in next().
      if (alreadyAnswered || choice !== undefined) countExercise('exercise_completed', 'practice')
      if (persistSession) clearQuizSession(slug)
      if (saveResult) {
        const { score } = scoreQuiz(questions, nextAnswers)
        saveQuizResult({ slug, score, total, completedAt: new Date().toISOString() })
      }
    } else if (persistSession) {
      saveQuizSession(slug, {
        attempt,
        index: index + 1,
        answers: nextAnswers,
        savedAt: new Date().toISOString(),
        ids: questions.map((x) => x.id),
      })
    }
    focusTarget.current = 'feedback'
  }

  function next() {
    advancedAt.current = Date.now()
    if (index + 1 < total) {
      setIndex(index + 1)
      setSelected(undefined)
      setChecked(false)
      focusTarget.current = 'counter'
      return
    }
    setFinished(true)
    focusTarget.current = 'result'
  }

  function toggleEn() {
    writeShowEn(!showEn)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (checked) {
      next()
      return
    }
    // An option tapped before the page finished loading is checked in the form but not in state.
    const tapped = new FormData(e.currentTarget as HTMLFormElement).get(q.id)
    const choice = selected ?? (typeof tapped === 'string' ? (tapped as OptionId) : undefined)
    if (choice != null) check(choice)
    // An empty submit right after "Nästa fråga" is the second click of a double click, not a request.
    else if (Date.now() - advancedAt.current >= ADVANCE_GUARD_MS) setHint(true)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (checked || e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key.toUpperCase()
    const position = LETTERS.indexOf(key) >= 0 ? LETTERS.indexOf(key) : Number(key) - 1
    if (key.length === 1 && position >= 0 && position < options.length) {
      e.preventDefault()
      select(options[position].id)
      document.getElementById(`${q.id}-${options[position].id}`)?.focus()
    }
  }

  function continueSession(session: QuizSession) {
    setAttempt(session.attempt)
    setIndex(session.index)
    setAnswers(session.answers)
    setSelected(undefined)
    setChecked(false)
    focusTarget.current = 'counter'
  }

  function dismissSession() {
    clearQuizSession(slug)
    focusTarget.current = 'counter'
  }

  function handleRetry() {
    if (onRetry) {
      onRetry()
      return
    }
    if (persistSession) clearQuizSession(slug)
    setAttempt((n) => n + 1)
    setIndex(0)
    setSelected(undefined)
    setAnswers({})
    setChecked(false)
    setFinished(false)
    focusTarget.current = 'counter'
  }

  if (finished) {
    const { score } = scoreQuiz(questions, answers)
    const percent = percentCorrect(score, total)
    const missed = ordered.filter((x) => answers[x.id] !== x.correctOptionId)

    return (
      <div ref={rootRef} className="scroll-mt-4 space-y-8">
        <section aria-labelledby="quiz-result" className="space-y-4 border border-ink bg-raised p-5 sm:p-6">
          <p className="s84-meta text-ink-3">
            Resultat, {chapterTitle}
          </p>
          <h2 id="quiz-result" ref={resultRef} tabIndex={-1} className="text-3xl font-semibold outline-none">
            <StudyNumber value={score} /> av <StudyNumber value={total} /> rätt
          </h2>
          <ProgressMeter value={score} max={total} className={total > MAX_METER_BLOCKS ? 'gap-0' : ''} />
          <p className="text-ink-2">{resultMessage(percent)}</p>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button type="button" onClick={handleRetry} className="s84-button">
              {retryLabel}
            </button>
            {missed.length > 0 && slug !== 'mina-fel' && (
              <Link to="/ovning/mina-fel" className="s84-button s84-button--secondary">
                Öva dina fel
              </Link>
            )}
          </div>
          <p className="text-sm text-ink-3">
            Frågor du svarar fel på sparas bara i din webbläsare, tills du svarar rätt på dem.
          </p>
        </section>

        {missed.length > 0 && (
          <section aria-labelledby="quiz-review" className="space-y-4">
            <h2 id="quiz-review" className="mb-section-head">
              Gå igenom dina fel
            </h2>
            <ol className="space-y-4">
              {missed.map((x) => {
                const chosen = answers[x.id]
                const opts = displayOptions(x, salt)
                const chosenOpt = opts.find((o) => o.id === chosen)
                const correctOpt = opts.find((o) => o.id === x.correctOptionId)
                const chapter = chapterMetaList.find((c) => c.number === x.source.chapter)
                return (
                  <li key={x.id} className="surface-raised space-y-3 p-4 sm:p-5">
                    <h3 className="s84-subhead">{x.prompt}</h3>
                    <dl className="space-y-1 text-base">
                      <div className="flex gap-2">
                        <dt className="shrink-0 text-ink-3">Ditt svar:</dt>
                        <dd className="min-w-0 hyphens-auto">{chosenOpt ? chosenOpt.text : 'Inget svar'}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="shrink-0 text-ink-3">Rätt svar:</dt>
                        <dd className="min-w-0 hyphens-auto font-medium">{correctOpt?.text}</dd>
                      </div>
                    </dl>
                    <p className="text-base text-ink-2">{x.explanationSv}</p>
                    <SourceCitation source={x.source} className="text-sm text-ink-3" />
                    <BookmarkButton id={x.id} className="text-sm" />
                    {chapter && (
                      <p className="text-sm">
                        <Link to={`/kapitel/${chapter.slug}`} className="mb-link-quiet inline-flex min-h-11 items-center">
                          Läs om det här i kapitel {chapter.number}, {chapter.title}
                        </Link>
                      </p>
                    )}
                  </li>
                )
              })}
            </ol>
          </section>
        )}
      </div>
    )
  }

  const chosen = answers[q.id]
  const isCorrect = checked && chosen === q.correctOptionId
  const report = reportErrorLinks(q)
  const isLast = index + 1 === total
  const session = parseQuizSession(savedSession)
  // Offer to continue only before this visit has answered or picked anything. A run saved by
  // another tab must not replace a question this tab is in the middle of answering.
  const resume =
    session &&
    attempt === 0 &&
    index === 0 &&
    !checked &&
    selected === undefined &&
    !hint &&
    session.index > 0 &&
    session.index < total &&
    Object.keys(session.answers).every((id) => questions.some((x) => x.id === id))
      ? session
      : null

  // While the visitor decides, the first question stays hidden: answering it would overwrite the
  // saved run without asking.
  if (resume) {
    return (
      <div ref={rootRef} className="scroll-mt-4 space-y-4">
        <section aria-label="Påbörjad övning" className="surface-raised space-y-3 p-4 sm:p-5">
          <p>
            Du har en påbörjad övning. Du kom till fråga <StudyNumber value={resume.index + 1} /> av{' '}
            <StudyNumber value={total} />.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={() => continueSession(resume)} className="s84-button">
              Fortsätt där du slutade
            </button>
            <button type="button" onClick={dismissSession} className="s84-button s84-button--secondary">
              Börja från början
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div ref={rootRef} onKeyDown={handleKeyDown} className="scroll-mt-4 space-y-4">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-4 text-sm">
          <p ref={counterRef} tabIndex={-1} className="font-medium text-ink outline-none">
            Fråga <StudyNumber value={index + 1} /> av <StudyNumber value={total} />
          </p>
          <p className="text-ink-3">
            <StudyNumber value={correctSoFar} /> rätt
          </p>
        </div>
        {total <= MAX_METER_BLOCKS ? (
          <ProgressMeter value={index + (checked ? 1 : 0)} max={total} />
        ) : (
          <div aria-hidden="true" className="h-2.5 bg-line">
            <div className="mb-fill" style={{ transform: `scaleX(${(index + (checked ? 1 : 0)) / total})` }} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className="hidden text-sm text-ink-3 sm:block">
          Tips: välj svar med tangenterna A-D och tryck Enter.
        </p>
        <ListenButton
          id={`${q.id}:${attempt}:fraga`}
          parts={[q.prompt, ...options.map((o, i) => `${LETTERS[i]}. ${o.text}`)]}
          label="Lyssna på frågan"
        />
      </div>

      {/* method="dialog" outside a dialog submits nowhere, so a tap on Svara before the page has
          finished loading does not reload it with the answer in the address. */}
      <form
        method="dialog"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <fieldset key={`${attempt}-${q.id}`} className="surface-raised space-y-2 p-4 sm:p-5">
          <legend className="s84-title">{q.prompt}</legend>
          {options.map((opt, position) => {
            const id = `${q.id}-${opt.id}`
            const isAnswer = opt.id === q.correctOptionId
            const isChosen = (checked ? chosen : selected) === opt.id
            let state = ''
            if (checked && isAnswer) state = 'mb-choice--correct'
            else if (checked && isChosen) state = 'mb-choice--wrong'
            else if (checked) state = 'mb-choice--muted'
            return (
              <label
                key={opt.id}
                htmlFor={id}
                className={`mb-choice ${state}`}
              >
                <input
                  id={id}
                  type="radio"
                  name={q.id}
                  value={opt.id}
                  checked={isChosen}
                  disabled={checked}
                  onChange={() => select(opt.id)}
                />
                <span className="w-4 shrink-0 font-mono text-sm font-medium">
                  {LETTERS[position]}
                </span>
                {/* On a phone the tag sits above the text, so long answers keep their width. */}
                <span className="flex min-w-0 flex-1 flex-col-reverse gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 flex-1 hyphens-auto">{opt.text}</span>
                  {checked && isAnswer && <span className="mb-choice__tag">Rätt svar</span>}
                  {checked && isChosen && !isAnswer && <span className="mb-choice__tag">Ditt svar</span>}
                </span>
              </label>
            )
          })}
        </fieldset>

        {checked && (
          <div
            ref={feedbackRef}
            tabIndex={-1}
            role="status"
            className="space-y-3 border-t border-line-strong pt-4 outline-none"
          >
            <p className="s84-status" data-tone={isCorrect ? 'ok' : chosen ? 'fault' : 'off'}>
              {isCorrect ? 'Rätt' : chosen ? 'Inte rätt' : 'Du hoppade över frågan'}
            </p>
            <p>{q.explanationSv}</p>
            <ListenButton
              id={`${q.id}:${attempt}:forklaring`}
              parts={[
                `Rätt svar: ${q.options.find((o) => o.id === q.correctOptionId)?.text ?? ''}.`,
                q.explanationSv,
              ]}
              label="Lyssna på förklaringen"
            />
            <SourceCitation source={q.source} className="text-base text-ink-2" />
            <BookmarkButton id={q.id} />
            {q.explanationEn && (
              <div>
                <button
                  type="button"
                  aria-expanded={showEn}
                  className="mb-link-quiet inline-flex min-h-11 items-center text-sm"
                  onClick={toggleEn}
                >
                  {showEn ? 'Dölj förklaring på engelska' : 'Visa förklaring på engelska'}
                  <span lang="en">&nbsp;(English)</span>
                </button>
                {showEn && (
                  <p lang="en" className="text-ink-2">
                    {q.explanationEn}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Opt-in at build time. The flag is read here so that a build without it leaves the tutor out. */}
        {import.meta.env.VITE_PUBLIC_TUTOR_ENABLED === 'true' && checked && (
          <TutorHelp key={q.id} chapterSlug={slug} questionId={q.id} selectedOptionId={chosen ?? null} />
        )}

        {hint && (
          <p role="alert" className="text-base text-error">
            Välj ett svar först, eller hoppa över frågan.
          </p>
        )}

        {/* Keep the actions in reach when they fit on a single row. */}
        <div className="exercise-actions">
          <button
            type="submit"
            className="s84-button grow sm:min-w-44 sm:grow-0"
          >
            {checked ? (isLast ? 'Visa resultat' : 'Nästa fråga') : 'Svara'}
          </button>
          {!checked && (
            <button
              type="button"
              onClick={() => check(undefined)}
              className="s84-button s84-button--secondary"
            >
              Hoppa över
            </button>
          )}
        </div>
        {checked && (
          <p className="text-sm text-ink-3">
            Hittat ett fel i frågan? Meddela via{' '}
            <a href={report.email} className="mb-link-quiet">
              e-post
            </a>{' '}
            eller{' '}
            <a href={report.github} className="mb-link-quiet" target="_blank" rel="noopener noreferrer">
              GitHub
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only">, öppnas i ny flik</span>
            </a>
            .
          </p>
        )}
      </form>
    </div>
  )
}

function resultMessage(percent: number): string {
  if (percent >= 90) return 'Mycket bra. Du kan det här väl. Gör om frågorna i ny ordning för att vara säker.'
  if (percent >= 70) return 'Bra. Gå igenom frågorna du svarade fel på nedan och läs de delarna i boken igen.'
  if (percent >= 40)
    return 'Du är på väg. Läs kapitlet en gång till, gärna medan du lyssnar, och öva sedan igen.'
  return 'Börja med att läsa och lyssna på kapitlet. Öva sedan igen. Det blir lättare för varje gång.'
}
