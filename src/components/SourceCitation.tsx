import type { OfficialSource } from '../config/pathwaySources'
import { pdfPageUrl } from '../content/chapters/meta'
import type { QuestionSource } from '../content/types'
import { StudyNumber } from './StudyNumber'

type Props = {
  source: QuestionSource
  className?: string
}

export function SourceCitation({ source, className = 'text-ink-3' }: Props) {
  const label =
    source.page != null ? (
      <>
        Kapitel <StudyNumber value={source.chapter} />, sida <StudyNumber value={source.page} /> (Sverige i fokus)
      </>
    ) : (
      <>
        Kapitel <StudyNumber value={source.chapter} /> (Sverige i fokus)
      </>
    )

  if (!source.quote) {
    return (
      <p className={className}>
        {label}
      </p>
    )
  }

  return (
    <figure className={className}>
      <blockquote className="border-l-2 border-line-strong pl-3 italic">
        <p>”{source.quote}”</p>
      </blockquote>
      <figcaption className="mt-1">
        Så står det i{' '}
        <a
          href={pdfPageUrl(source.page)}
          className="mb-link-quiet"
          target="_blank"
          rel="noopener noreferrer"
        >
          Sverige i fokus, kapitel <StudyNumber value={source.chapter} />
          {source.page != null && (
            <>
              , sida <StudyNumber value={source.page} />
            </>
          )}
          <span aria-hidden="true"> ↗</span>
          <span className="sr-only">, öppnas i ny flik</span>
        </a>
        {source.supplementarySources && source.supplementarySources.length > 0 && (
          <ul className="mt-3 space-y-2 text-sm not-italic">
            {source.supplementarySources.map((supplement) => (
              <li key={`${supplement.publisher}-${supplement.url}`}>
                <p>
                  Kompletterande aktuell källa:{' '}
                  <a
                    href={supplement.url}
                    className="mb-link-quiet"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {supplement.publisher}, {supplement.label}
                    <span className="sr-only">, öppnas i ny flik</span>
                  </a>
                  , kontrollerad <StudyNumber value={supplement.checkedAt} />.
                </p>
                <p className="mt-1 text-ink-2">”{supplement.quote}”</p>
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  )
}

type OfficialProps = {
  sources: Array<Omit<OfficialSource, 'publisher'> & { publisher: string }>
  className?: string
}

export function OfficialSourceCitation({ sources, className = 'text-sm text-ink-3' }: OfficialProps) {
  return (
    <ul className={className}>
      {sources.map((s) => (
        <li key={`${s.publisher}-${s.label}`}>
          Källa:{' '}
          <a
            href={s.url}
            className="mb-link-quiet underline underline-offset-2"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${s.publisher}, ${s.label}, öppnas i ny flik`}
          >
            {s.publisher}, {s.label}
            <span aria-hidden="true"> ↗</span>
          </a>
          , kontrollerad <StudyNumber value={s.checkedAt} />
        </li>
      ))}
    </ul>
  )
}
