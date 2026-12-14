import { Suspense, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { StudyNumber } from '../components/StudyNumber'
import { QuizRunner } from '../components/QuizRunner'
import { useQuestionsForIds } from '../lib/useQuestionsForIds'
import { chapterMetaList } from '../content/chapters/meta'
import type { QuizQuestion } from '../content/types'
import { getProgressState, subscribeProgress, toggleBookmark } from '../lib/progress'

// Saved data is only known on the device. Don't announce an empty list during hydration.
const readBookmarks = () => getProgressState().bookmarks.join(',')

export function OvningSparade() {
  const saved = useSyncExternalStore(subscribeProgress, readBookmarks, () => null)

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <p className="s84-meta text-ink-3">Övning</p>
        <h1 className="s84-heading">Sparade frågor</h1>
        <p className="text-ink-2">
          Frågor du har sparat med Spara frågan under en övning, för att komma tillbaka till dem. De
          sparas bara i din egen webbläsare och ligger kvar tills du tar bort dem.
        </p>
      </header>

      <Suspense fallback={<p className="text-ink-3">Laddar dina frågor…</p>}>
        {saved !== null && <SavedQuestions bookmarks={saved ? saved.split(',') : []} />}
      </Suspense>

      <p>
        <Link to="/ovning/mina-fel" className="mb-link-quiet inline-flex min-h-11 items-center">
          Öva dina fel
        </Link>
      </p>
    </article>
  )
}

function NoSavedQuestions() {
  return (
    <p className="surface-raised p-5">
      Du har inga sparade frågor. Under en övning finns knappen Spara frågan efter varje svar.{' '}
      <Link to="/kapitel" className="text-accent underline underline-offset-2">
        Välj ett kapitel
      </Link>
      .
    </p>
  )
}

function SavedQuestions({ bookmarks }: { bookmarks: string[] }) {
  const pool = useQuestionsForIds(bookmarks)
  // A round keeps the questions it started with. Removing a bookmark during the round (the button
  // under each answer) must not change the list under the runner, or the feedback would belong to
  // another question and the last question would run past the end of the list.
  const [set, setSet] = useState<{ questions: QuizQuestion[]; round: number } | null>(null)
  const byId = new Map(pool.map((q) => [q.id, q]))
  const saved = bookmarks.map((id) => byId.get(id)).filter((q) => q !== undefined)

  function start() {
    setSet((prev) => (saved.length > 0 ? { questions: saved, round: (prev?.round ?? 0) + 1 } : null))
  }

  if (!set && saved.length === 0) return <NoSavedQuestions />
  return set ? (
    <>
      <QuizRunner
        key={set.round}
        slug="sparade"
        chapterTitle="sparade frågor"
        questions={set.questions}
        saveResult={false}
        onRetry={start}
        retryLabel="Öva de sparade igen"
        autoFocus
      />
      <button type="button" onClick={() => setSet(null)} className="mb-link-quiet inline-flex min-h-11 items-center">
        Tillbaka till listan
      </button>
    </>
  ) : (
    <>
      <div className="surface-raised space-y-4 p-5">
        <p className="text-lg">
          Du har <StudyNumber value={saved.length} /> {saved.length === 1 ? 'sparad fråga' : 'sparade frågor'}.
        </p>
        <button type="button" onClick={start} className="s84-button">
          Öva de sparade frågorna
        </button>
      </div>
      <ol className="divide-y divide-line-strong">
        {saved.map((q) => {
          const chapter = chapterMetaList.find((c) => c.number === q.source.chapter)
          return (
            <li key={q.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <span>
                <span className="block">{q.prompt}</span>
                {chapter && (
                  <Link to={`/kapitel/${chapter.slug}`} className="mb-link-quiet text-sm">
                    Kapitel <StudyNumber value={chapter.number} />, {chapter.title}
                  </Link>
                )}
              </span>
              <button
                type="button"
                onClick={() => toggleBookmark(q.id)}
                className="mb-link-quiet inline-flex min-h-11 shrink-0 items-center text-sm"
              >
                Ta bort<span className="sr-only">: {q.prompt}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}
