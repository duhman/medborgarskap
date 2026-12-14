import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { pathwaySources } from '../config/pathwaySources'
import { officialLinks } from '../config/status'
import { StudyNumber } from '../components/StudyNumber'
import { OfficialSourceCitation } from '../components/SourceCitation'
import {
  clearPathwayAnswers,
  derivePathwayOutcome,
  savePathwayAnswers,
  useProgressState,
} from '../lib/progress'

const citationClass = 'space-y-1 pt-2 text-sm text-ink-3'

export function BehoverJag() {
  // Saved in this browser only. The prerendered page starts empty and fills in after hydration.
  const answers = useProgressState().pathway
  const outcome = useMemo(() => derivePathwayOutcome(answers), [answers])
  const exemptByAge = answers.ageBracket === 'under16' || answers.ageBracket === '67plus'
  const unsureGrade = answers.schoolSamhall === 'unsure' || answers.komvuxFolk === 'unsure'
  const hasAnswers = Object.values(answers).some((v) => v !== undefined)

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="s84-heading">Behöver jag provet?</h1>
        <p className="text-lg leading-relaxed text-ink-2">
          Här kan du se om din ålder eller dina betyg påverkar om du behöver provet i
          samhällskunskap. Migrationsverket bedömer ditt ärende.
        </p>
        <p className="text-ink-2">
          Svara för en person i taget. Svaren sparas bara i den här webbläsaren. Vill du svara för
          någon annan i familjen, tryck på Rensa svaren längst ner.
        </p>
      </header>

      <div className="space-y-6">
        <fieldset className="surface-raised space-y-2 p-4 sm:p-5">
          <legend className="s84-subhead">Hur gammal är du?</legend>
          {([
            ['under16', 'Under 16 år'],
            ['16-66', '16-66 år'],
            ['67plus', '67 år eller äldre'],
          ] as const).map(([ageBracket, label]) => (
            <label key={ageBracket} className="mb-choice">
              <input
                type="radio"
                name="age"
                value={ageBracket}
                checked={answers.ageBracket === ageBracket}
                onChange={() => savePathwayAnswers({ ageBracket })}
              />
              <span>{label}</span>
            </label>
          ))}
          <OfficialSourceCitation sources={pathwaySources.age} className={citationClass} />
        </fieldset>

        {!exemptByAge && (
          <>
            <fieldset className="surface-raised space-y-2 p-4 sm:p-5">
              <legend className="s84-subhead">
                Har du godkänt betyg i samhällskunskap eller grundläggande SO från skolan i Sverige?
              </legend>
              <p className="text-ink-2">
                Det gäller årskurs 9 i grundskolan eller anpassade grundskolan, årskurs 9 eller 10
                i specialskolan, gymnasiet eller anpassade gymnasiet.
              </p>
              {(['yes', 'no', 'unsure'] as const).map((v) => (
                <label key={v} className="mb-choice">
                  <input
                    type="radio"
                    name="school"
                    checked={answers.schoolSamhall === v}
                    onChange={() => savePathwayAnswers({ schoolSamhall: v })}
                  />
                  <span>{v === 'yes' ? 'Ja' : v === 'no' ? 'Nej' : 'Osäker'}</span>
                </label>
              ))}
              <OfficialSourceCitation sources={pathwaySources.school} className={citationClass} />
            </fieldset>

            <fieldset className="surface-raised space-y-2 p-4 sm:p-5">
              <legend className="s84-subhead">
                Har du godkänt betyg i samhällskunskap eller grundläggande SO från komvux eller folkhögskola?
              </legend>
              <p className="text-ink-2">
                På komvux behöver kursen motsvara minst årskurs 9. På folkhögskola krävs gymnasial nivå.
              </p>
              {(['yes', 'no', 'unsure'] as const).map((v) => (
                <label key={v} className="mb-choice">
                  <input
                    type="radio"
                    name="komvux"
                    checked={answers.komvuxFolk === v}
                    onChange={() => savePathwayAnswers({ komvuxFolk: v })}
                  />
                  <span>{v === 'yes' ? 'Ja' : v === 'no' ? 'Nej' : 'Osäker'}</span>
                </label>
              ))}
              <OfficialSourceCitation sources={pathwaySources.komvux} className={citationClass} />
            </fieldset>

            <fieldset className="surface-raised space-y-2 p-4 sm:p-5">
              <legend className="s84-subhead">Läser du eller har du läst SFI?</legend>
              <p className="pb-1 text-base text-ink-2">
                SFI gäller språkkravet, inte samhällskunskap. Godkänt betyg i den högsta kursen i SFI
                kan visa dina kunskaper i svenska, men ger inte undantag från provet i samhällskunskap.
                Det finns ännu inget medborgarskapsprov i svenska.
              </p>
              <label className="mb-choice">
                <input
                  type="radio"
                  name="sfi"
                  checked={answers.sfiPath === 'yes'}
                  onChange={() => savePathwayAnswers({ sfiPath: 'yes' })}
                />
                <span>Ja</span>
              </label>
              <label className="mb-choice">
                <input
                  type="radio"
                  name="sfi"
                  checked={answers.sfiPath === 'no'}
                  onChange={() => savePathwayAnswers({ sfiPath: 'no' })}
                />
                <span>Nej</span>
              </label>
              <OfficialSourceCitation sources={pathwaySources.sfi} className={citationClass} />
            </fieldset>
          </>
        )}
      </div>

      <section
        className="space-y-1 border border-ink bg-raised p-5 sm:p-6"
        aria-labelledby="outcome-heading"
      >
        <p className="s84-meta text-ink-3">
          Indikation, inte beslut
        </p>
        <div aria-live="polite">
          <h2 id="outcome-heading" className="text-xl font-semibold">
            {outcome === 'likely-needed'
              ? 'Du kan behöva provet'
              : outcome === 'maybe-exempt'
                ? 'Du kanske inte behöver provet'
                : 'Svaret är inte klart än'}
          </h2>
          {outcome === 'likely-needed' && (
            <>
              <p className="mt-2">
                Om du inte har ett godkänt betyg och inget undantag gäller kan du behöva provet.
                Statslösa som är födda i Sverige och är under 21 år är undantagna. Det gäller också
                nordiska medborgare som har gjort en anmälan om svenskt medborgarskap. Om en
                funktionsnedsättning eller andra skäl hindrar dig från att uppfylla kraven kan
                Migrationsverket bedöma om du kan få undantag.
              </p>
              <h3 className="mt-4 font-semibold">Nästa steg</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-6">
                <li>Läs om undantagen hos Migrationsverket innan du börjar studera.</li>
                <li>
                  Du kan anmäla dig till provet först när du har fått ett brev från Migrationsverket.
                  Läs mer i{' '}
                  {/* A plain link, so the browser scrolls to the answer on the FAQ page. */}
                  <a href="/vanliga-fragor#vem-maste" className="text-accent underline underline-offset-2">
                    vanliga frågor
                  </a>
                  .
                </li>
                <li>Håll koll på datum och anmälan på uhr.se. Se rutan Nästa prov högst upp.</li>
              </ol>
            </>
          )}
          {outcome === 'maybe-exempt' && (
            <>
              <p className="mt-2">
                {exemptByAge
                  ? 'Kunskapskraven gäller inte dig som är under 16 år eller har fyllt 67 år.'
                  : 'Du kan ha ett betyg som visar dina kunskaper om samhället. Då behöver du inte göra provet.'}{' '}
                Kontrollera alltid mot Migrationsverkets aktuella regler.
              </p>
              <h3 className="mt-4 font-semibold">Nästa steg</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-6">
                {!exemptByAge && <li>Ta fram ditt betyg så att du kan visa det för Migrationsverket.</li>}
                <li>Läs Migrationsverkets regler för hur du visar dina kunskaper.</li>
                {!exemptByAge && (
                  <li>
                    Kravet på kunskaper i svenska är ett eget krav. Läs om det i{' '}
                    <a href="/vanliga-fragor#prov-i-svenska" className="text-accent underline underline-offset-2">
                      vanliga frågor
                    </a>
                    .
                  </li>
                )}
              </ol>
            </>
          )}
          {outcome === 'unclear' && (
            <p className="mt-2">
              {unsureGrade
                ? 'Du svarade Osäker om ett betyg. Fråga skolan eller komvux där du läste om du har godkänt betyg i samhällskunskap, och svara sedan igen.'
                : answers.ageBracket === undefined
                  ? 'Svara på frågan om ålder och frågorna om betyg ovan för en tydligare indikation.'
                  : 'Svara på frågorna om betyg ovan för en tydligare indikation.'}{' '}
              Läs Migrationsverkets regler om du är osäker.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 pt-4 sm:flex-row">
          <a
            href={officialLinks.migrationsverket}
            className="s84-button"
            target="_blank"
            rel="noopener noreferrer"
          >
            Läs på Migrationsverket
            <span aria-hidden="true">↗</span>
            <span className="sr-only"> (öppnas i ny flik)</span>
          </a>
          <Link to="/kapitel" className="s84-button s84-button--secondary">
            Börja studera
          </Link>
        </div>
        {hasAnswers && (
          <p className="pt-3">
            <button
              type="button"
              onClick={clearPathwayAnswers}
              className="mb-link-quiet inline-flex min-h-11 items-center"
            >
              Rensa svaren
            </button>
          </p>
        )}
        <p className="pt-3 text-sm text-ink-3">
          Nya regler från <StudyNumber value={6} /> juni <StudyNumber value={2026} />:{' '}
          <a
            href={officialLinks.reformNotice}
            className="mb-link-quiet"
            target="_blank"
            rel="noopener noreferrer"
          >
            Migrationsverkets nyhet<span aria-hidden="true"> ↗</span>
            <span className="sr-only"> (öppnas i ny flik)</span>
          </a>
        </p>
      </section>
    </article>
  )
}
