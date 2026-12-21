import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { analyticsAvailable, analyticsRetentionMonths, setAnalyticsConsent, useAnalyticsConsent, type AnalyticsConsent } from '../lib/analyticsConsent'

/**
 * Asks once whether visitor statistics may be sent. Nothing is sent before a yes. Sits in the page
 * flow before the footer (not over the content), so it never hides a quiz button. Both answers look
 * the same, so saying no is as easy as saying yes.
 */
export function ConsentBanner() {
  const consent = useAnalyticsConsent()
  const [answered, setAnswered] = useState<AnalyticsConsent | null>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    // The buttons are gone after an answer, so focus moves to the confirmation instead of the page.
    if (answered) statusRef.current?.focus()
  }, [answered])

  if (consent === 'unknown' || !analyticsAvailable()) return null

  if (answered) {
    // The choice can change on /integritet while this confirmation is still on screen.
    const current = consent === 'granted' || consent === 'denied' ? consent : answered
    return (
      <section aria-label="Besöksstatistik" className="border-b border-line-strong bg-paper-muted text-sm">
        <p ref={statusRef} tabIndex={-1} className="mx-auto max-w-3xl px-4 py-3 text-ink-2 outline-none">
          {current === 'granted' ? 'Tack. Statistik skickas från den här webbläsaren.' : 'Ingen statistik skickas från den här webbläsaren.'}{' '}
          Du kan ändra valet på sidan{' '}
          <Link to="/integritet#statistik" className="mb-link-quiet underline underline-offset-2">
            Integritet
          </Link>
          .
        </p>
      </section>
    )
  }

  // 'unknown' is the prerendered page and hydration; a saved choice means no question.
  if (consent !== null) return null

  function answer(value: AnalyticsConsent) {
    setAnalyticsConsent(value)
    setAnswered(value)
  }

  return (
    <section aria-labelledby="consent-heading" className="border-b border-line-strong bg-paper-muted">
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-4">
        <h2 id="consent-heading" className="font-semibold">
          Får vi räkna besök?
        </h2>
        <p className="text-base text-ink-2">
          Vi vill räkna sidbesök, tekniska fel, hur många övningar och provsimuleringar
          som påbörjas och avslutas, och hur ofta länken till Prova medborgarskap i ChatGPT öppnas.
          PostHog i EU sparar statistiken i {analyticsRetentionMonths} månader.
          Vi använder tillfälliga id:n och inga statistikkakor. Dina svar, resultat och din studieplan
          skickas aldrig till PostHog. Sidan fungerar lika bra om du säger nej.{' '}
          <Link to="/integritet#statistik" className="mb-link-quiet underline underline-offset-2">
            Läs mer
          </Link>
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => answer('granted')} className="s84-button s84-button--secondary">
            Ja, det går bra
          </button>
          <button type="button" onClick={() => answer('denied')} className="s84-button s84-button--secondary">
            Nej tack
          </button>
        </div>
      </div>
    </section>
  )
}
