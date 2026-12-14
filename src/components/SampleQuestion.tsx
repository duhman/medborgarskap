import { useRef, useState } from 'react'
import { pdfPageUrl } from '../content/chapters/meta'
import { sampleQuestion as question } from '../content/sampleQuestion'
import type { QuizOption } from '../content/types'
import { ExternalLink } from './ExternalLink'

/** One no-stakes example. The full exercises alone write to the learner's history. */
export function SampleQuestion() {
  const [picked, setPicked] = useState<QuizOption['id']>()
  const first = useRef<HTMLButtonElement>(null)
  const correct = picked === question.correctOptionId

  return (
    <section className="sample s84-panel" data-sample="" aria-labelledby="sample-question">
      <div className="sample-head">
        <p className="s84-status" data-tone={picked ? (correct ? 'ok' : 'fault') : 'live'}>
          {picked ? (correct ? 'Rätt svar' : 'Försök igen') : 'Prova en fråga'}
        </p>
        <span className="s84-meta">Kapitel {question.source.chapter}</span>
      </div>
      <h2 className="s84-title" id="sample-question" data-sample-title="">{question.prompt}</h2>
      <div className="sample-choices" data-sample-choices="" role="group" aria-labelledby="sample-question">
        {question.options.map(({ id, text }, index) => {
          const right = picked && id === question.correctOptionId
          const wrong = !correct && id === picked
          return (
            <button
              key={id}
              type="button"
              ref={index === 0 ? first : null}
              data-answer={id}
              data-state={right ? 'right' : wrong ? 'wrong' : undefined}
              className="s84-button s84-button--secondary sample-answer"
              aria-disabled={picked ? true : undefined}
              tabIndex={picked && id !== picked ? -1 : undefined}
              aria-label={picked ? [id, text, id === picked && 'Ditt svar', right && 'Rätt svar'].filter(Boolean).join(', ') : undefined}
              onClick={() => { if (!picked) setPicked(id) }}
            >
              <span className="s84-meta">{id}</span>
              <span className="s84-title">{text}</span>
              {right && <span aria-hidden="true">✓</span>}
              {wrong && <span aria-hidden="true">×</span>}
            </button>
          )
        })}
      </div>
      <div role="status" aria-atomic="true" className="sample-feedback">
        {picked ? (
          <p data-sample-result="">
            <strong>{correct ? 'Rätt!' : 'Inte rätt.'}</strong> {question.explanationSv}
          </p>
        ) : (
          <p>Välj ett svar så får du en förklaring direkt.</p>
        )}
      </div>
      {picked && (
        <div className="sample-links">
          <ExternalLink href={pdfPageUrl(question.source.page)}>
            Sverige i fokus, s. {question.source.page}
          </ExternalLink>
          <button type="button" className="mb-link-quiet" data-sample-reset="" onClick={() => {
            setPicked(undefined)
            first.current?.focus({ preventScroll: true })
          }}>
            Prova igen
          </button>
        </div>
      )}
    </section>
  )
}
