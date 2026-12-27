import { useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink } from '../components/ExternalLink'
import { ProgressMeter } from '../components/ProgressMeter'
import { SampleQuestion } from '../components/SampleQuestion'
import { officialLinks } from '../config/status'
import { chapterMetaList as chapters, totalQuestionCount } from '../content/chapters/meta'
import { getQuizSessionRaw, parseQuizSession, subscribeProgress, useProgressState } from '../lib/progress'

const practice = [
  ['/ovning/smart', 'Träna smart', 'Repetera det du har svårt för.'],
  ['/ovning/blandat', 'Blandade frågor', 'Välj 10, 20 eller 40 frågor från hela boken.'],
  ['/ovning/prov', 'Provsimulering', 'Se resultatet först efter sista frågan.'],
  ['/ovning/mina-fel', 'Öva dina fel', 'Försök igen med frågor du har missat.'],
  ['/ovning/sparade', 'Sparade frågor', 'Gå tillbaka till dina bokmärken.'],
] as const

// Return a primitive for useSyncExternalStore. Leave the saved answers in the quiz.
function latestExercise() {
  let latest = ''
  let slug = ''
  // Rounds picked at random save their own question ids, so their length is known.
  for (const chapter of [...chapters, { slug: 'blandat', questionCount: 0 }, { slug: 'smart', questionCount: 0 }]) {
    const session = parseQuizSession(getQuizSessionRaw(chapter.slug))
    if (session && session.index > 0 && session.index < (session.ids?.length ?? chapter.questionCount) && session.savedAt > latest) {
      latest = session.savedAt
      slug = chapter.slug
    }
  }
  return slug
}

export function Home() {
  const { quizResults, visitedChapters } = useProgressState()
  const resume = useSyncExternalStore(subscribeProgress, latestExercise, () => '')
  const done = new Set(quizResults.map((result) => result.slug))
  const practised = chapters.filter((chapter) => done.has(chapter.slug)).length
  const reading = [...visitedChapters].reverse().find((slug) => !done.has(slug))
  const started = Boolean(resume || reading || practised)
  const next = chapters.find((chapter) => chapter.slug === reading)
    ?? chapters.find((chapter) => !done.has(chapter.slug))
  const current = chapters.find((chapter) => chapter.slug === resume)
  const destination = resume ? `/ovning/${resume}` : started && next ? `/kapitel/${next.slug}` : '/kapitel'

  return (
    <article className="home">
      <div className="study-opening">
        <header className="study-intro">
          <p className="s84-meta">Samhällskunskap · Gratis utan konto</p>
          <h1 className="s84-display">Öva inför<br />medborgarskapsprovet</h1>
          <p className="study-lede">
            Läs och lyssna på de {chapters.length} kapitlen i <strong>Sverige i fokus</strong>.
            Öva gratis utan konto med {totalQuestionCount} frågor och se var i boken du hittar svaren.
          </p>
          <div className="study-start">
            <Link to={destination} className="s84-button">
              {resume ? 'Fortsätt öva' : started && next ? `Fortsätt med kapitel ${next.number}` : 'Börja studera'}
              <span aria-hidden="true">→</span>
            </Link>
            <Link to="/behover-jag" className="mb-link-quiet">Behöver jag provet?</Link>
          </div>
          {started && (
            <div className="study-progress">
              <p>{resume && <strong>{current?.title ?? (resume === 'smart' ? 'Träna smart' : 'Blandade frågor')} · </strong>}
                {practised} av {chapters.length} kapitel övade</p>
              <ProgressMeter value={practised} max={chapters.length} />
            </div>
          )}
          <p className="study-note">Fristående studiehjälp. Vi är inte knutna till UHR, Skolverket eller Migrationsverket.</p>
        </header>
        <SampleQuestion />
      </div>

      <div className="study-lists">
        <section aria-labelledby="chapters-heading">
          <div className="study-list-head">
            <h2 className="s84-title" id="chapters-heading">Läs och lyssna</h2>
            <Link className="mb-link-quiet" to="/kapitel">Alla {chapters.length} kapitel</Link>
          </div>
          <ol className="study-list">
            {chapters.slice(0, 5).map((chapter) => (
              <li key={chapter.slug}>
                <Link to={`/kapitel/${chapter.slug}`}>
                  <span className="s84-meta chapter-number">{String(chapter.number).padStart(2, '0')}</span>
                  <span>
                    <strong>{chapter.title}</strong>
                    <span className="study-detail">{chapter.questionCount} frågor{done.has(chapter.slug) && ' · Övat'}</span>
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="ovningar">
          <div className="study-list-head">
            <h2 className="s84-title" id="ovningar" tabIndex={-1}>Övningar</h2>
            <Link className="mb-link-quiet" to="/studieplan">Gör en studieplan</Link>
          </div>
          <ul className="study-list">
            {practice.map(([to, label, description]) => (
              <li key={to}>
                <Link to={to}>
                  <span>
                    <strong>{label}</strong>
                    <span className="study-detail">{description}</span>
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/provfragor" className="mb-link-quiet study-more">Se UHR:s fem exempelfrågor</Link>
            <Link to="/ovning/prov" className="mb-link-quiet study-more">
              Gör ett gratis övningsprov utan konto
            </Link>
        </section>
      </div>

      <section className="study-resources" aria-labelledby="material-heading">
        <h2 className="s84-title" id="material-heading">Stöd när du läser</h2>
        <p>Varje kapitel har en sammanfattning på lätt svenska och en ordlista.</p>
        <p lang="en">You can read word definitions and explanations of the practice answers in English.</p>
        <ExternalLink href={officialLinks.utbildningsmaterial} className="mb-link-quiet study-more">
          Hämta Sverige i fokus och ljudfilerna gratis hos UHR
        </ExternalLink>
        <p>
          <Link to="/vanliga-fragor" className="mb-link-quiet study-more">
            Se datum, anmälan, avgift och vanliga frågor om provet
          </Link>
        </p>
        <p>
          <a
            href="https://chatgpt.com/plugins/plugin_asdk_app_6ade10efb1c081918b034537ecffb334"
            className="mb-link-quiet study-more"
            target="_blank"
            rel="noopener noreferrer"
          >
            Hitta källhjälp för studierna i ChatGPT <span aria-hidden="true">↗</span>
            <span className="sr-only"> (öppnas i ny flik)</span>
          </a>
        </p>
      </section>
    </article>
  )
}
