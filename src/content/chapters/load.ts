import { use } from 'react'
import type { ChapterContent, QuizQuestion } from '../types'
import { chapterMetaList } from './meta'

/**
 * Varje kapitel blir en egen JS-fil i bygget, så en sida laddar bara de frågor den visar.
 * Sidor läser kapitlen med useChapter/useAllQuestions, som pausar (Suspense) tills filen finns.
 * main.tsx och prerender laddar sidans kapitel i förväg, så den förrenderade sidan hydreras
 * direkt utan att pausa.
 */
const loaders: Record<string, () => Promise<ChapterContent>> = {
  'landet-sverige': () => import('./landet-sverige').then((m) => m.landetSverige),
  'sveriges-demokratiska-system': () =>
    import('./sveriges-demokratiska-system').then((m) => m.sverigesDemokratiskaSystem),
  'sa-har-styrs-sverige': () => import('./sa-har-styrs-sverige').then((m) => m.saHarStyrsSverige),
  'politiska-val-och-partier': () =>
    import('./politiska-val-och-partier').then((m) => m.politiskaValOchPartier),
  'lag-och-ratt': () => import('./lag-och-ratt').then((m) => m.lagOchRatt),
  'mediernas-roll': () => import('./mediernas-roll').then((m) => m.mediernasRoll),
  'manskliga-rattigheter': () => import('./manskliga-rattigheter').then((m) => m.manskligaRattigheter),
  'arbetsmarknad-och-privatekonomi': () =>
    import('./arbetsmarknad-och-privatekonomi').then((m) => m.arbetsmarknadOchPrivatekonomi),
  valfardssamhallet: () => import('./valfardssamhallet').then((m) => m.valfardssamhallet),
  'sveriges-moderna-historia': () =>
    import('./sveriges-moderna-historia').then((m) => m.sverigesModernaHistoria),
  'sverige-och-omvarlden': () => import('./sverige-och-omvarlden').then((m) => m.sverigeOchOmvarlden),
  'en-sekular-stat-och-ett-mangreligiost-land': () =>
    import('./en-sekular-stat-och-ett-mangreligiost-land').then(
      (m) => m.enSekularStatOchEttMangreligiostLand,
    ),
  'traditioner-och-hogtider': () =>
    import('./traditioner-och-hogtider').then((m) => m.traditionerOchHogtider),
}

const loaded = new Map<string, ChapterContent>()
const pending = new Map<string, Promise<ChapterContent>>()
/**
 * A failed load is kept for a moment. React renders again as soon as the promise rejects, and it
 * must get the same rejected promise back to show the error page. A new promise would suspend it
 * again and request the file on every pass, without end. A later visit starts a new attempt.
 */
const RETRY_AFTER_MS = 5_000
const failed = new Map<string, { promise: Promise<ChapterContent>; at: number }>()

function isChapterSlug(slug: string): boolean {
  return Object.hasOwn(loaders, slug)
}

/** Laddar ett kapitel en gång; senare anrop får samma promise. */
export function loadChapter(slug: string): Promise<ChapterContent> {
  const existing = pending.get(slug)
  if (existing) return existing
  const failure = failed.get(slug)
  if (failure && Date.now() - failure.at < RETRY_AFTER_MS) return failure.promise
  const load = loaders[slug]
  if (!load) return Promise.reject(new Error(`Unknown chapter ${slug}`))
  const promise = load().then(
    (chapter) => {
      loaded.set(slug, chapter)
      failed.delete(slug)
      return chapter
    },
    (error: unknown) => {
      // Let a later visit retry, for example after a flaky connection.
      pending.delete(slug)
      failed.set(slug, { promise, at: Date.now() })
      throw error
    },
  )
  pending.set(slug, promise)
  return promise
}

let allPromise: Promise<ChapterContent[]> | undefined
let allFailedAt: number | undefined

export function loadAllChapters(): Promise<ChapterContent[]> {
  // Same rule as loadChapter: a failure is handed back as it is until a later visit.
  if (allFailedAt !== undefined && Date.now() - allFailedAt >= RETRY_AFTER_MS) {
    allPromise = undefined
    allFailedAt = undefined
  }
  allPromise ??= Promise.all(chapterMetaList.map((c) => loadChapter(c.slug))).catch((error: unknown) => {
    allFailedAt = Date.now()
    throw error
  })
  return allPromise
}

/** Kapitlets fulla innehåll, eller undefined för en okänd slug. Pausar tills kapitlet är laddat. */
export function useChapter(slug: string): ChapterContent | undefined {
  if (!isChapterSlug(slug)) return undefined
  return loaded.get(slug) ?? use(loadChapter(slug))
}

let allQuestions: QuizQuestion[] | undefined

/** Alla frågor från alla kapitel, i kapitelordning. Pausar tills alla kapitel är laddade. */
export function useAllQuestions(): QuizQuestion[] {
  if (!allQuestions && chapterMetaList.every((c) => loaded.has(c.slug))) {
    allQuestions = chapterMetaList.flatMap((c) => loaded.get(c.slug)!.questions)
  }
  if (allQuestions) return allQuestions
  use(loadAllChapters())
  return chapterMetaList.flatMap((c) => loaded.get(c.slug)!.questions)
}

/**
 * The chapters a page needs before it can hydrate. The prerender writes preload links for the
 * same list, so the browser does not have to run the main bundle to find them.
 */
export function routeChapters(pathname: string): string[] {
  const path = pathname.replace(/\/+$/, '')
  // /ovning/mina-fel loads questions only once it knows there are saved mistakes.
  if (path === '/ovning/blandat' || path === '/ovning/smart' || path === '/ovning/prov') {
    return chapterMetaList.map((c) => c.slug)
  }
  const slug = path.match(/^\/(?:kapitel|ovning)\/([^/]+)$/)?.[1]
  return slug && isChapterSlug(slug) ? [slug] : []
}

/** Laddar de kapitel en sida behöver, innan den förrenderade sidan hydreras. */
export function preloadRouteData(pathname: string): Promise<unknown> {
  return Promise.all(routeChapters(pathname).map(loadChapter))
}
