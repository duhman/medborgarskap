import { Link } from 'react-router-dom'
import { officialLinks, uhrStatus } from '../config/status'
import { SOURCE_PDF_VERSION, totalQuestionCount } from '../content/chapters/meta'
import { StudyNumber } from '../components/StudyNumber'
import { countChatGptPluginDirectoryOpen } from '../lib/analyticsClient'
import { CONTACT_EMAIL, REPO_URL } from '../lib/report'

const chatGptPluginUrl = 'https://chatgpt.com/plugins/plugin_asdk_app_6ade10efb1c081918b034537ecffb334'

const sources = [
  { label: 'Sverige i fokus (PDF)', url: officialLinks.pdf },
  { label: 'Utbildningsmaterial (PDF + MP3)', url: officialLinks.utbildningsmaterial },
  { label: 'Medborgarskapsprov (UHR)', url: officialLinks.medborgarskapsprov },
  { label: 'Frågor och svar', url: officialLinks.faq },
  { label: 'Anmälan', url: officialLinks.registration },
  { label: 'Migrationsverket (medborgarskap vuxna)', url: officialLinks.migrationsverket },
  { label: 'Reform 6 juni 2026', url: officialLinks.reformNotice },
]

const questionCount = totalQuestionCount

export function Om() {
  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Om Medborgarskap</h1>
        <p className="text-ink">
          Personlig, fristående studiehjälp av Adrian Martén. Gratis att använda. Sidan finns live
          på{' '}
          <a
            href="https://provamedborgarskap.se"
            className="text-accent underline underline-offset-2"
          >
            provamedborgarskap.se
          </a>
          .
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Källor</h2>
        <div className="surface-raised overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-paper-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Resurs</th>
                <th className="px-4 py-2 font-medium">Länk</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.url} className="border-t border-line-strong">
                  <td className="px-4 py-2">{s.label}</td>
                  <td className="px-4 py-2">
                    <a
                      href={s.url}
                      className="mb-link-quiet"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span className="sr-only">{s.label}, </span>
                      {new URL(s.url).hostname.replace(/^www\./, '')}
                      <span aria-hidden="true"> ↗</span>
                      <span className="sr-only"> (öppnas i ny flik)</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="surface-raised space-y-2 p-5 text-sm">
        <h2 className="text-xl font-semibold">Nästa provtillfälle</h2>
        <p>
          Nästa tillfälle: <strong>{uhrStatus.nextSitting}</strong>. Anmälan:{' '}
          {uhrStatus.registrationOpen ? 'öppen' : 'stängd'}.
        </p>
        <p>{uhrStatus.notes}</p>
        <p>Senast kontrollerad mot uhr.se: {uhrStatus.checkedAt}.</p>
        <p className="text-ink-2">
          Status hålls uppdaterad av sidans ägare utifrån UHR:s publicerade information. Vi
          anger inte datum som UHR inte publicerat. Bekräfta alltid på{' '}
          <a
            href={officialLinks.medborgarskapsprov}
            className="text-accent underline underline-offset-2"
            target="_blank"
            rel="noreferrer"
          >
            uhr.se
          </a>
          .
        </p>
      </section>

      <section className="surface-raised space-y-3 p-5 text-sm" aria-labelledby="chatgpt-kallhjalp">
        <h2 id="chatgpt-kallhjalp" className="text-xl font-semibold">Källhjälp i ChatGPT</h2>
        <p>
          Prova medborgarskap finns som en frivillig, skrivskyddad ChatGPT-integration för att
          hitta de publika kapitlen, vanliga frågor och den daterade UHR-statusen med källänkar.
          Den kan inte läsa dina svar, din studieplan eller avgöra din personliga behörighet.
        </p>
        <a
          href={chatGptPluginUrl}
          onClick={countChatGptPluginDirectoryOpen}
          className="mb-link-quiet inline-flex min-h-11 items-center"
          target="_blank"
          rel="noopener noreferrer"
        >
          Öppna Prova medborgarskap i ChatGPT
          <span aria-hidden="true"> ↗</span>
          <span className="sr-only"> (öppnas i ny flik)</span>
        </a>
      </section>

      <section className="space-y-3 text-sm text-ink" aria-labelledby="hur-vi-gor">
        <h2 id="hur-vi-gor" className="text-xl font-semibold text-ink">
          Hur vi gör frågorna
        </h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>UHR:s studiematerial.</strong> Alla <StudyNumber value={questionCount} /> övningsfrågor bygger
            på Sverige i fokus, korrigerad version {SOURCE_PDF_VERSION}. UHR har tagit fram
            materialet för den som vill förbereda sig inför provet.
          </li>
          <li>
            <strong>Citat och sida.</strong> Efter rättningen visar varje fråga meningen i
            materialet som svaret bygger på, med kapitel och sida. Ett automatiskt test kontrollerar
            att citaten finns i PDF:en.
          </li>
          <li>
            <strong>Granskning.</strong> Varje kapitel visar när frågorna senast granskades mot
            materialet. När UHR publicerar en ny version granskar vi om alla kapitel innan de
            visas som aktuella.
          </li>
          <li>
            <strong>Gällande lag.</strong> När en uppgift i boken behöver ett förtydligande visar vi även
            en aktuell källa. Det gäller till exempel rösträtt i kommunval och straffmyndighetsåldern.
          </li>
          <li>
            <strong>Egna frågor.</strong> Frågorna är skrivna för sidan. De är inte kopierade från
            UHR:s provfrågor eller från kommersiella tjänster. UHR:s fem exempel finns separat och
            märkta på{' '}
            <Link to="/provfragor" className="text-accent underline underline-offset-2">
              Provfrågor
            </Link>
            .
          </li>
          <li>
            <strong>Rapportera fel.</strong> Du kan rapportera fel efter att du har svarat på en övningsfråga. Du kan också mejla{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline underline-offset-2">
              {CONTACT_EMAIL}
            </a>{' '}
            eller skriva ett ärende på{' '}
            <a
              href={`${REPO_URL}/issues`}
              className="text-accent underline underline-offset-2"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
            .
          </li>
        </ul>
        <p>
          Svar om provdatum, format och krav finns samlade på{' '}
          <Link to="/vanliga-fragor" className="text-accent underline underline-offset-2">
            Vanliga frågor
          </Link>
          .
        </p>
        <p className="text-ink-2">
          Sidan är inte en del av UHR, Skolverket eller Migrationsverket, och UHR har inte granskat
          frågorna. Läs alltid materialet själv: övningsfrågorna är ett komplement.
        </p>
      </section>

      <section className="space-y-2 text-sm text-ink">
        <h2 className="text-xl font-semibold text-ink">Innehåll</h2>
        <p>
          Kapitelintroduktioner och övningsfrågor är egna sammanfattningar. De ersätter inte
          läsning av PDF. Fem exempel på provfrågor är ordagrant från UHR och märkta som sådana.
        </p>
        <p>
          Kontakt: via GitHub-projektet{' '}
          <a
            href="https://github.com/duhman/medborgarskap"
            className="text-accent underline underline-offset-2"
            target="_blank"
            rel="noreferrer"
          >
            duhman/medborgarskap
          </a>
          .
        </p>
      </section>
    </article>
  )
}
