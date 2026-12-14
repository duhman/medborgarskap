import { Link } from 'react-router-dom'
import { officialLinks, uhrStatus } from '../config/status'
import { ExternalLink } from './ExternalLink'

export function StatusStrip() {
  return (
    <aside className="exam-status" aria-label="Provstatus">
      <details className="site-width s84-disclosure">
        <summary>
          <span>
            <strong>Nästa prov</strong>{' '}
            <span className="text-ink-2">{uhrStatus.nextSitting}</span>
          </span>
        </summary>
        <div className="space-y-2 text-ink-2">
          <p>UHR har ännu inte meddelat exakt datum eller plats.</p>
          <p>
            <strong>Anmälan är {uhrStatus.registrationOpen ? 'öppen' : 'stängd'}.</strong>{' '}
            Du behöver ett anvisningsbrev från Migrationsverket för att anmäla dig.
          </p>
          <p>{uhrStatus.notes} <ExternalLink href={officialLinks.trialResults}>UHR:s resultat</ExternalLink>.</p>
          <p>
            <ExternalLink href={officialLinks.overview}>Datum och anmälan hos UHR</ExternalLink>
            {' · '}Kontrollerat <time dateTime={uhrStatus.checkedAt}>{uhrStatus.checkedAt}</time>
            {' · '}<Link to="/om" className="mb-link-quiet">Om uppgifterna</Link>
          </p>
        </div>
      </details>
    </aside>
  )
}
