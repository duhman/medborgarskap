import { NotFound } from './NotFound'
import { Fragment, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useChapter } from '../content/chapters/load'
import { chapterPageRanges, getAllChapters, pdfPageUrl, SOURCE_PDF_VERSION } from '../content/chapters/meta'
import { ExternalLink } from '../components/ExternalLink'
import { chapterPrints } from '../content/chapterPrints'
import { ChapterPrint } from '../components/ChapterPrint'
import { SwedenMap } from '../components/SwedenMap'
import { ChapterAudio } from '../components/ChapterAudio'
import { StudyNumber } from '../components/StudyNumber'
import { ListenButton } from '../components/ListenButton'
import { WordCards } from '../components/WordCards'
import { markChapterVisited, useProgressState } from '../lib/progress'

export function KapitelStudy() {
  const { slug = '' } = useParams()
  const chapter = useChapter(slug)
  const { quizResults } = useProgressState()

  useEffect(() => {
    if (chapter) markChapterVisited(slug)
  }, [chapter, slug])

  if (!chapter) return <NotFound />

  const quizResult = quizResults.find((r) => r.slug === slug)
  const chapters = getAllChapters()
  const position = chapters.findIndex((c) => c.slug === chapter.slug)
  const prev = chapters[position - 1]
  const next = chapters[position + 1]
  const illustrated = chapterPrints.has(slug)
  const intro = <p className="max-w-(--s84-measure) text-lg leading-relaxed text-ink-2">{chapter.intro}</p>
  const pages = chapterPageRanges[chapter.number]

  return (
    <article className="space-y-10">
      <header className={illustrated ? 'mb-5 flex flex-wrap items-center gap-x-6 gap-y-2' : 'space-y-3'}>
        <p className="s84-meta w-full text-ink-3">
          Kapitel <StudyNumber value={chapter.number} /> av <StudyNumber value={chapters.length} />
        </p>
        <h1 className="s84-heading w-full">{chapter.title}</h1>
        {illustrated ? <ChapterPrint slug={slug} /> : intro}
        <Link to={`/ovning/${chapter.slug}`} className="s84-button s84-button--secondary w-full sm:w-auto">
          <span>
            Öva direkt (<StudyNumber value={chapter.questions.length} /> frågor)
          </span>
        </Link>
        {chapter.summaryEasy?.length || chapter.glossary?.length ? (
          <p className="flex flex-wrap gap-x-5 text-base">
            {chapter.summaryEasy && chapter.summaryEasy.length > 0 && (
              <a href="#latt-svenska" className="mb-link-quiet inline-flex min-h-11 items-center">
                Läs på lätt svenska
              </a>
            )}
            {chapter.glossary && chapter.glossary.length > 0 && (
              <a
                href="#viktiga-ord"
                className="mb-link-quiet inline-flex min-h-11 items-center"
                onClick={() => {
                  // Open the word list too, not just scroll to its closed heading.
                  const details = document.getElementById('viktiga-ord')?.parentElement
                  if (details instanceof HTMLDetailsElement) details.open = true
                }}
              >
                Viktiga ord, med engelska
              </a>
            )}
          </p>
        ) : null}
      </header>

      <section aria-labelledby="listen-read" className={illustrated ? 'space-y-2' : 'space-y-4'}>
        <h2 id="listen-read" className="mb-section-head">
          Lyssna och läs
        </h2>
        <div className="space-y-2">
          <p className="text-base text-ink-2">Kapitlet uppläst av UHR</p>
          <ChapterAudio src={chapter.mp3Url} title={chapter.title} />
        </div>
        <ul className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-6">
          <li>
            <ExternalLink
              href={pdfPageUrl(pages?.[0])}
              className="mb-link-quiet inline-flex min-h-11 items-center"
            >
              Läs kapitlet i Sverige i fokus
              {pages && (
                <>
                  {' '}
                  (sidorna {pages[0]}-{pages[1]})
                </>
              )}
            </ExternalLink>
          </li>
        </ul>
      </section>

      {illustrated && intro}

      {chapter.bullets && (
        <section aria-labelledby="key-points" className="space-y-3">
          <h2 id="key-points" className="mb-section-head">
            Det viktigaste
          </h2>
          <ul className="list-disc space-y-2 pl-5 marker:text-ink-3">
            {chapter.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </section>
      )}

      {chapter.summaryEasy && chapter.summaryEasy.length > 0 && (
        <section className="space-y-3" aria-labelledby="latt-svenska">
          <h2 id="latt-svenska" className="mb-section-head">
            Kapitlet på lätt svenska
          </h2>
          <ListenButton id={`${chapter.slug}:latt-svenska`} parts={chapter.summaryEasy} label="Lyssna på texten" />
          {chapter.summaryEasy.map((p) => (
            <Fragment key={p}>
              {slug === 'landet-sverige' && p.startsWith('Sverige delas in i tre landsdelar') && (
                <figure className="mx-auto w-fit max-w-full break-inside-avoid sm:float-right sm:mb-3 sm:ml-6">
                  <SwedenMap />
                  <figcaption className="mt-2 text-center text-sm text-ink-2">Sveriges tre landsdelar</figcaption>
                </figure>
              )}
              <p className="text-lg leading-relaxed">{p}</p>
            </Fragment>
          ))}
          <p className="text-sm text-ink-3">
            En kort sammanfattning med enkla ord. Läs också kapitlet i Sverige i fokus, eftersom
            provet bygger på det.
          </p>
        </section>
      )}

      {chapter.glossary && chapter.glossary.length > 0 && (
        <details className="group">
          <summary
            id="viktiga-ord"
            className="mb-section-head flex min-h-11 list-none items-end justify-between gap-3"
          >
            <span>
              Viktiga ord med engelska (<StudyNumber value={chapter.glossary.length} />)
            </span>
            <span className="flex items-center gap-1 normal-case tracking-normal text-ink-2">
              <span className="group-open:hidden">Visa</span>
              <span className="hidden group-open:inline">Dölj</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="size-3 transition-transform group-open:rotate-180"
              >
                <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </span>
          </summary>
          <dl className="mt-3 divide-y divide-line">
            {chapter.glossary.map((g) => (
              <div key={g.term} className="space-y-0.5 py-3 first:pt-0">
                <dt className="font-semibold">{g.term}</dt>
                <dd>{g.sv}</dd>
                <dd lang="en" className="text-sm text-ink-3">
                  English: {g.en}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {chapter.glossary && chapter.glossary.length > 0 && <WordCards slug={chapter.slug} terms={chapter.glossary} />}

      <section aria-labelledby="practice" className="space-y-3 border border-ink bg-raised p-5 sm:p-6">
        <h2 id="practice" className="text-xl font-semibold">
          Öva kapitlet
        </h2>
        <p className="text-ink-2">
          <StudyNumber value={chapter.questions.length} /> frågor, en i taget, med förklaring efter varje
          svar.
        </p>
        {quizResult && (
          <p className="text-sm text-ink-3">
            Ditt senaste resultat: <StudyNumber value={quizResult.score} /> av{' '}
            <StudyNumber value={quizResult.total} /> rätt.
          </p>
        )}
        <Link to={`/ovning/${chapter.slug}`} className="s84-button w-full sm:w-auto sm:px-8">
          {quizResult ? 'Öva igen' : 'Börja öva'}
        </Link>
        {chapter.review && (
          <p className="text-sm text-ink-3">
            {chapter.review.pdfVersion === SOURCE_PDF_VERSION
              ? `Frågorna granskades senast ${chapter.review.reviewedAt} mot Sverige i fokus, version ${chapter.review.pdfVersion}.`
              : `UHR har publicerat en ny version av materialet. Frågorna granskades mot version ${chapter.review.pdfVersion} och ses över.`}
          </p>
        )}
      </section>

      <nav aria-label="Andra kapitel" className="grid gap-3 border-t border-line-strong pt-6 sm:grid-cols-2">
        {prev ? (
          <Link
            to={`/kapitel/${prev.slug}`}
            className="group flex min-h-12 flex-col justify-center text-ink no-underline hover:text-ink"
          >
            <span className="text-sm text-ink-3">
              <span aria-hidden="true">← </span>Kapitel <StudyNumber value={prev.number} />
            </span>
            <span className="font-medium group-hover:underline">{prev.title}</span>
          </Link>
        ) : (
          <Link to="/kapitel" className="mb-link-quiet inline-flex min-h-12 items-center">
            Alla kapitel
          </Link>
        )}
        {next && (
          <Link
            to={`/kapitel/${next.slug}`}
            className="group flex min-h-12 flex-col justify-center text-ink no-underline hover:text-ink sm:items-end sm:text-right"
          >
            <span className="text-sm text-ink-3">
              Kapitel <StudyNumber value={next.number} />
              <span aria-hidden="true"> →</span>
            </span>
            <span className="font-medium group-hover:underline">{next.title}</span>
          </Link>
        )}
      </nav>
    </article>
  )
}
