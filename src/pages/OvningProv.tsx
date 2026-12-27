import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { StudyNumber } from '../components/StudyNumber'
import { SourceCitation } from '../components/SourceCitation'
import { uhrStatus } from '../config/status'
import { useAllQuestions } from '../content/chapters/load'
import { chapterMetaList, totalQuestionCount } from '../content/chapters/meta'
import type { QuizQuestion } from '../content/types'
import {
  addExamResult,
  clearExamSession,
  EXAM_SIZES,
  examMinutes,
  formatTimeLeft,
  getExamHistory,
  getExamHistoryRaw,
  getExamSessionRaw,
  msLeft,
  parseExamSession,
  pickExamQuestions,
  saveExamSession,
  scoreExam,
  subscribeExam,
  type ExamScore,
  type ExamSession,
  type OptionId,
} from '../lib/exam'
import { countExercise } from '../lib/analyticsClient'
import { recordAnswers } from '../lib/progress'
import { displayOptions } from '../lib/quiz'

const LETTERS = 'ABCD'

/** Warn once when this little time is left. */
const WARN_MS = 5 * 60_000

export function OvningProv() {
  const pool = useAllQuestions()
  const savedRaw = useSyncExternalStore(subscribeExam, getExamSessionRaw, () => null)
  const session = parseExamSession(savedRaw)
  const [finished, setFinished] = useState<{ questions: QuizQuestion[]; answers: ExamSession['answers']; byClock: boolean } | null>(null)

  const byId = new Map(pool.map((q) => [q.id, q]))
  const running = session && !finished ? session.ids.map((id) => byId.get(id)).filter((q): q is QuizQuestion => !!q) : null
  const brokenSession = session && running && running.length !== session.ids.length

  function start(count: number, timed: boolean) {
    const questions = pickExamQuestions(pool, count)
    const now = new Date()
    const deadline = timed ? new Date(now.getTime() + examMinutes(questions.length) * 60_000).toISOString() : null
    if (!questions.length) return
    setFinished(null)
    saveExamSession({ ids: questions.map((q) => q.id), answers: {}, index: 0, startedAt: now.toISOString(), deadline })
    countExercise('exercise_started', 'mock_exam')
  }

  function submit(s: ExamSession, questions: QuizQuestion[], byClock: boolean) {
    // Another tab with the same exam may hand it in at the same moment (both clocks reach zero
    // together). Only the tab that still finds the session saves the result and the answers;
    // the check, the writes and the removal run under one cross-tab lock where the browser has
    // the Web Locks API.
    const handIn = () => {
      if (parseExamSession(getExamSessionRaw())?.startedAt !== s.startedAt) return
      const { score, unanswered } = scoreExam(questions, s.answers)
      addExamResult({ finishedAt: new Date().toISOString(), score, total: questions.length, timed: s.deadline !== null })
      // Right and wrong answers feed the mistakes list and smart practice, like other rounds.
      recordAnswers(questions.map((q) => ({ id: q.id, correct: s.answers[q.id] === undefined ? null : s.answers[q.id] === q.correctOptionId })))
      clearExamSession()
      if (unanswered === 0) countExercise('exercise_completed', 'mock_exam')
    }
    setFinished({ questions, answers: s.answers, byClock })
    if (typeof navigator !== 'undefined' && navigator.locks) {
      void navigator.locks.request('medborgarskap-exam-hand-in', handIn).catch(handIn)
    } else {
      handIn()
    }
  }

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <p className="s84-meta text-ink-3">Övning</p>
        <h1 className="s84-heading">Gratis övningsprov inför medborgarskapsprovet</h1>
        <p className="text-ink-2">
          Öva utan konto med frågor från alla 13 kapitel, i bokens ordning, utan facit förrän du lämnar in.
          Välj 20, 40 eller 60 frågor, gå fram och tillbaka och ändra dina svar. Det här är en övning,
          inte en kopia av provet:{' '}
          {uhrStatus.notes}
        </p>
        <p lang="en" className="text-sm text-ink-3">
          Free practice without an account. Choose 20, 40 or 60 questions from all 13 chapters.
          This is independent study help, not the official UHR test.
        </p>
        <nav aria-label="Fler sätt att studera" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link to="/provfragor" className="mb-link-quiet">Se UHR:s fem exempelfrågor</Link>
          <Link to="/studieplan" className="mb-link-quiet">Gör en studieplan för 13 kapitel</Link>
        </nav>
      </header>

      {finished ? (
        <Result
          questions={finished.questions}
          answers={finished.answers}
          byClock={finished.byClock}
          onAgain={() => setFinished(null)}
        />
      ) : session && running && !brokenSession ? (
        <Running
          session={session}
          questions={running}
          onSubmit={() => submit(session, running, false)}
          onExpire={() => submit(session, running, true)}
          onAbort={clearExamSession}
        />
      ) : (
        <Picker onStart={start} brokenSession={!!brokenSession} />
      )}

      <p>
        <Link to="/kapitel" className="mb-link-quiet inline-flex min-h-11 items-center">
          Öva kapitel för kapitel
        </Link>
      </p>
    </article>
  )
}

function Picker({ onStart, brokenSession }: { onStart: (count: number, timed: boolean) => void; brokenSession: boolean }) {
  const [timed, setTimed] = useState(true)
  const historyRaw = useSyncExternalStore(subscribeExam, getExamHistoryRaw, () => null)
  const history = historyRaw ? getExamHistory() : []

  return (
    <>
      <section aria-labelledby="size-heading" className="space-y-3">
        <h2 id="size-heading" className="mb-section-head">
          Hur många frågor?
        </h2>
        {brokenSession && (
          <p role="status" className="text-ink-2">
            Ett påbörjat prov kunde inte återställas efter att frågorna uppdaterats. Börja ett nytt.
          </p>
        )}
        <label className="mb-choice">
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} />
          <span>
            Med klocka, <StudyNumber value="1,5" /> minuter per fråga. Provet lämnas in automatiskt när tiden är ute.
          </span>
        </label>
        <div className="grid grid-cols-3 gap-3">
          {EXAM_SIZES.map((n) => (
            <button key={n} type="button" onClick={() => onStart(n, timed)} className="s84-button s84-button--secondary flex-col gap-0 px-2 py-3">
              <StudyNumber value={n} className="text-2xl leading-tight" />
              <span className="text-sm text-ink-2">{timed ? `frågor, ${examMinutes(n)} min` : 'frågor'}</span>
            </button>
          ))}
        </div>
        <p className="text-sm text-ink-3">
          Välj bland {totalQuestionCount} egna övningsfrågor från 13 kapitel. Med klocka tar 20 frågor 30 minuter,
          40 frågor 60 minuter eller 60 frågor 90 minuter. Stäng av klockan om du vill öva i lugn takt.
        </p>
        <p className="text-sm text-ink-3">
          UHR har inte publicerat antal frågor, provtid eller godkäntgräns för nästa prov, så vi
          visar ingen gräns för godkänt. Resultatet visar hur du ligger till per kapitel.
        </p>
      </section>

      {history.length > 0 && (
        <section aria-labelledby="history-heading" className="space-y-3">
          <h2 id="history-heading" className="mb-section-head">
            Dina tidigare prov
          </h2>
          <ol className="surface-raised divide-y divide-line-strong text-base">
            {history.map((r) => (
              <li key={r.finishedAt} className="flex items-baseline justify-between gap-3 px-4 py-3">
                <span className="text-ink-2">
                  <StudyNumber value={formatDay(r.finishedAt)} />
                  {r.timed ? ', med klocka' : ''}
                </span>
                <span className="font-medium">
                  <StudyNumber value={r.score} /> av <StudyNumber value={r.total} /> rätt
                </span>
              </li>
            ))}
          </ol>
          <p className="text-sm text-ink-3">Sparas bara i den här webbläsaren, de tio senaste.</p>
        </section>
      )}
    </>
  )
}

function formatDay(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })
}

type RunningProps = {
  session: ExamSession
  questions: QuizQuestion[]
  onSubmit: () => void
  /** The clock reached zero, now or while the page was closed. */
  onExpire: () => void
  onAbort: () => void
}

function Running({ session, questions, onSubmit, onExpire, onAbort }: RunningProps) {
  const total = questions.length
  const index = Math.min(session.index, total - 1)
  const q = questions[index]
  const options = displayOptions(q, session.startedAt)
  const answered = questions.filter((x) => session.answers[x.id] !== undefined).length
  const [confirming, setConfirming] = useState(false)
  const [overview, setOverview] = useState(false)
  const headingRef = useRef<HTMLParagraphElement>(null)
  // The size buttons unmount when the exam starts, so the counter takes focus on mount.
  const focusHeading = useRef(true)

  useEffect(() => {
    if (focusHeading.current) {
      focusHeading.current = false
      headingRef.current?.focus({ preventScroll: true })
      headingRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  })

  function update(patch: Partial<ExamSession>) {
    saveExamSession({ ...session, ...patch })
  }

  function go(to: number) {
    focusHeading.current = true
    setOverview(false)
    // The hand-in question belongs to the moment it was asked, not to the next question shown.
    setConfirming(false)
    update({ index: Math.max(0, Math.min(total - 1, to)) })
  }

  function choose(id: OptionId) {
    update({ answers: { ...session.answers, [q.id]: id } })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <p ref={headingRef} tabIndex={-1} className="font-medium text-ink outline-none">
          Fråga <StudyNumber value={index + 1} /> av <StudyNumber value={total} />
        </p>
        <p className="text-ink-3">
          <StudyNumber value={answered} /> besvarade
        </p>
        <Clock deadline={session.deadline} onExpire={onExpire} />
      </div>
      <div aria-hidden="true" className="h-2.5 bg-line">
        <div className="mb-fill" style={{ transform: `scaleX(${answered / total})` }} />
      </div>

      <fieldset key={q.id} className="surface-raised space-y-2 p-4 sm:p-5">
        <legend className="text-lg font-semibold leading-snug sm:text-xl">{q.prompt}</legend>
        {options.map((opt, position) => {
          const id = `prov-${q.id}-${opt.id}`
          return (
            <label key={opt.id} htmlFor={id} className="mb-choice">
              <input
                id={id}
                type="radio"
                name={`prov-${q.id}`}
                value={opt.id}
                checked={session.answers[q.id] === opt.id}
                onChange={() => choose(opt.id)}
              />
              <span className="w-4 shrink-0 font-mono text-sm font-medium">{LETTERS[position]}</span>
              <span className="min-w-0 flex-1 hyphens-auto">{opt.text}</span>
            </label>
          )
        })}
      </fieldset>

      <div className="exercise-actions">
        <button type="button" onClick={() => go(index - 1)} disabled={index === 0} className="s84-button s84-button--secondary">
          Föregående
        </button>
        {index + 1 < total ? (
          <button type="button" onClick={() => go(index + 1)} className="s84-button grow sm:grow-0 sm:min-w-44">
            Nästa
          </button>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="s84-button grow sm:grow-0 sm:min-w-44">
            Lämna in
          </button>
        )}
        <button type="button" onClick={() => setOverview((v) => !v)} aria-expanded={overview} className="mb-link-quiet inline-flex min-h-11 items-center">
          Alla frågor
        </button>
      </div>

      {overview && (
        <nav aria-label="Hoppa till fråga" className="surface-raised p-4">
          <ol className="exam-jump-grid">
            {questions.map((x, i) => {
              const done = session.answers[x.id] !== undefined
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === index ? 'true' : undefined}
                    aria-label={`Fråga ${i + 1}${done ? ', besvarad' : ', obesvarad'}`}
                    className={`s84-num flex min-h-11 w-full items-center justify-center border text-sm active:translate-y-px ${
                      i === index ? 'border-2 border-ink' : 'border-line-strong'
                    } ${done ? 'bg-accent text-accent-on' : 'bg-raised'}`}
                  >
                    {i + 1}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>
      )}

      {confirming ? (
        <section role="alertdialog" aria-labelledby="confirm-heading" className="surface-raised space-y-3 border-ink p-4 sm:p-5">
          <p id="confirm-heading" className="font-semibold">
            {answered < total ? (
              <>
                Du har <StudyNumber value={total - answered} /> {total - answered === 1 ? 'obesvarad fråga' : 'obesvarade frågor'}. Lämna in ändå?
              </>
            ) : (
              'Lämna in provet?'
            )}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={onSubmit} className="s84-button">
              Lämna in och se resultat
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="s84-button s84-button--secondary">
              Fortsätt svara
            </button>
          </div>
        </section>
      ) : (
        <p className="flex flex-wrap gap-x-5 text-sm">
          {index + 1 < total && (
            <button type="button" onClick={() => setConfirming(true)} className="mb-link-quiet inline-flex min-h-11 items-center">
              Lämna in nu
            </button>
          )}
          <button type="button" onClick={onAbort} className="mb-link-quiet inline-flex min-h-11 items-center">
            Avbryt provet
          </button>
        </p>
      )}
    </div>
  )
}

/**
 * Counts down once a second. The visible clock is never announced; a separate status line says
 * "fem minuter kvar" and "en minut kvar" once each, so a screen reader is not read the time
 * every second. Hands in at zero.
 */
function Clock({ deadline, onExpire }: { deadline: string | null; onExpire: () => void }) {
  const [left, setLeft] = useState(() => msLeft(deadline))
  const expired = useRef(false)

  useEffect(() => {
    if (deadline === null) return
    const tick = () => {
      const ms = msLeft(deadline)
      setLeft(ms)
      if (ms !== null && ms <= 0 && !expired.current) {
        expired.current = true
        onExpire()
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [deadline, onExpire])

  if (left === null) return null
  const low = left <= WARN_MS
  const notice = left <= 60_000 ? 'En minut kvar.' : low ? 'Fem minuter kvar.' : ''
  return (
    <p className={`s84-num tabular-nums ${low ? 'font-semibold text-error' : 'text-ink-2'}`}>
      <span className="sr-only">Tid kvar: </span>
      <span role="timer" aria-live="off" aria-atomic="true">
        {formatTimeLeft(left)}
      </span>
      <span role="status" className="sr-only">
        {notice}
      </span>
    </p>
  )
}

type ResultProps = {
  questions: QuizQuestion[]
  answers: ExamSession['answers']
  /** Handed in by the clock, not by the visitor. */
  byClock: boolean
  onAgain: () => void
}

function Result({ questions, answers, byClock, onAgain }: ResultProps) {
  const result: ExamScore = scoreExam(questions, answers)
  const missed = questions.filter((x) => answers[x.id] !== x.correctOptionId)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // Focus scrolls with the page's smooth scroll otherwise; the result should simply be there.
    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])

  return (
    <div className="space-y-8">
      <section aria-labelledby="exam-result" className="space-y-4 border border-ink bg-raised p-5 sm:p-6">
        <p className="s84-meta text-ink-3">Resultat, provsimulering</p>
        <h2 id="exam-result" ref={headingRef} tabIndex={-1} className="text-3xl font-semibold outline-none">
          <StudyNumber value={result.score} /> av <StudyNumber value={result.total} /> rätt
        </h2>
        {byClock && (
          <p className="text-ink-2">
            Tiden tog slut, så provet lämnades in automatiskt. Det gäller också om sidan var stängd när
            tiden gick ut.
          </p>
        )}
        {result.unanswered > 0 && (
          <p className="text-ink-2">
            <StudyNumber value={result.unanswered} /> {result.unanswered === 1 ? 'fråga lämnades' : 'frågor lämnades'} obesvarad
            {result.unanswered === 1 ? '' : 'e'}.
          </p>
        )}
        <p className="text-sm text-ink-3">
          I UHR:s utprövningsprov den 15 augusti 2026 var godkäntgränsen 28 av 40. UHR har inte
          publicerat någon godkäntgräns för nästa prov, så vi visar ingen här. Se i stället vilka
          kapitel som behöver mer tid.
        </p>
        <table className="w-full text-left text-base">
          <caption className="sr-only">Rätt per kapitel</caption>
          <thead>
            <tr className="text-sm text-ink-3">
              <th scope="col" className="py-1 font-medium">
                Kapitel
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Rätt
              </th>
            </tr>
          </thead>
          <tbody>
            {result.byChapter.map((row) => {
              const chapter = chapterMetaList.find((c) => c.number === row.chapter)
              return (
                <tr key={row.chapter} className="border-t border-line-strong">
                  <td className="py-1.5">
                    {chapter ? (
                      <Link to={`/kapitel/${chapter.slug}`} className="mb-link-quiet">
                        <StudyNumber value={row.chapter} />. {chapter.title}
                      </Link>
                    ) : (
                      <StudyNumber value={row.chapter} />
                    )}
                  </td>
                  <td className="py-1.5 text-right">
                    <StudyNumber value={row.score} /> av <StudyNumber value={row.total} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <button type="button" onClick={onAgain} className="s84-button">
            Nytt prov
          </button>
          {missed.length > 0 && (
            <Link to="/ovning/mina-fel" className="s84-button s84-button--secondary">
              Öva dina fel
            </Link>
          )}
        </div>
      </section>

      {missed.length > 0 && (
        <section aria-labelledby="exam-review" className="space-y-4">
          <h2 id="exam-review" className="mb-section-head">
            Gå igenom dina fel
          </h2>
          <ol className="space-y-4">
            {missed.map((x) => {
              const chosen = x.options.find((o) => o.id === answers[x.id])
              const correct = x.options.find((o) => o.id === x.correctOptionId)
              return (
                <li key={x.id} className="surface-raised space-y-3 p-4 sm:p-5">
                  <h3 className="s84-subhead">{x.prompt}</h3>
                  <dl className="space-y-1 text-base">
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-ink-3">Ditt svar:</dt>
                      <dd className="min-w-0 hyphens-auto">{chosen ? chosen.text : 'Inget svar'}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-ink-3">Rätt svar:</dt>
                      <dd className="min-w-0 hyphens-auto font-medium">{correct?.text}</dd>
                    </div>
                  </dl>
                  <p className="text-base text-ink-2">{x.explanationSv}</p>
                  <SourceCitation source={x.source} className="text-sm text-ink-3" />
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </div>
  )
}
