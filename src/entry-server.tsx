import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { loadAllChapters, routeChapters } from './content/chapters/load'
import { getDocumentDescription } from './lib/documentDescription'
import { getDocumentTitle } from './lib/documentTitle'
import { canonicalUrl, robotsDirective, shareTitle } from './lib/routeDocumentMeta'
import { AppRoutes } from './App'
import { serverPages } from './routes/server'
import { pageName } from './routes/paths'
import { routeJsonLd } from './seo/jsonLd'

export type PrerenderResult = {
  pageName: string
  /** Chapters the page loads before it hydrates. */
  chapters: string[]
  html: string
  title: string
  socialTitle: string
  description: string
  canonical: string
  robots: 'index, follow' | 'noindex, follow'
  jsonLd: Record<string, unknown>[]
}

/** Loads every chapter so render() never pauses on one. Call once before rendering. */
export async function preload(): Promise<void> {
  await loadAllChapters()
}

/** Build-time render of one route, used by scripts/prerender.mjs. Never shipped to the browser. */
export function render(pathname: string, lastModified?: string): PrerenderResult {
  const html = renderToString(
    <StrictMode>
      <StaticRouter location={pathname}>
        <AppRoutes pages={serverPages} />
      </StaticRouter>
    </StrictMode>,
  )
  const title = getDocumentTitle(pathname)
  return {
    pageName: pageName(pathname),
    chapters: routeChapters(pathname),
    html,
    title,
    socialTitle: shareTitle(pathname, title),
    description: getDocumentDescription(pathname),
    canonical: canonicalUrl(pathname),
    robots: robotsDirective(pathname, title),
    jsonLd: routeJsonLd(pathname, lastModified),
  }
}
