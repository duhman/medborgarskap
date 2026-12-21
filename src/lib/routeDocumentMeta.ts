import { getDocumentDescription } from './documentDescription'
import { getDocumentTitle } from './documentTitle'

export const SITE_ORIGIN = 'https://provamedborgarskap.se'

export const SITE_OG_IMAGE = `${SITE_ORIGIN}/og/study-v3.jpg`

const SITE_OG_VIDEO = `${SITE_ORIGIN}/og/study-v3.mp4`

/**
 * These views only show progress stored in one visitor's browser. They remain directly usable,
 * but search results cannot satisfy their intent for another visitor.
 */
const PERSONAL_PROGRESS_PATHS = new Set(['/ovning/mina-fel', '/ovning/sparade'])

/** Canonical path for provamedborgarskap.se (no trailing slash except home). */
export function canonicalPathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/'
  const trimmed = pathname.replace(/\/+$/, '')
  return trimmed.length > 0 ? trimmed : '/'
}

export function canonicalUrl(pathname: string): string {
  const path = canonicalPathname(pathname)
  return path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`
}

export function robotsDirective(pathname: string, title = getDocumentTitle(pathname)): 'index, follow' | 'noindex, follow' {
  const path = canonicalPathname(pathname)
  return title.includes('hittades inte') || PERSONAL_PROGRESS_PATHS.has(path) ? 'noindex, follow' : 'index, follow'
}

function upsertLinkRel(rel: string, href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!link) {
    link = document.createElement('link')
    link.rel = rel
    document.head.appendChild(link)
  }
  link.href = href
}

function upsertMetaByProperty(property: string, content: string): void {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[property="${property}"]`)
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute('property', property)
    document.head.appendChild(meta)
  }
  meta.content = content
}

function upsertMetaByName(name: string, content: string): void {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = name
    document.head.appendChild(meta)
  }
  meta.content = content
}

export function shareTitle(pathname: string, title: string): string {
  return canonicalPathname(pathname) === '/' ? 'Gratis övningsfrågor och studiehjälp' : title
}

/** Keep document title and share tags aligned on client-side route changes. */
export function applyRouteDocumentMeta(pathname: string): void {
  const title = getDocumentTitle(pathname)
  const description = getDocumentDescription(pathname)
  const socialTitle = shareTitle(pathname, title)
  const url = canonicalUrl(pathname)

  document.title = title
  upsertLinkRel('canonical', url)
  upsertMetaByName('description', description)
  upsertMetaByName('robots', robotsDirective(pathname, title))
  upsertMetaByProperty('og:title', socialTitle)
  upsertMetaByProperty('og:description', description)
  upsertMetaByProperty('og:url', url)
  upsertMetaByName('twitter:title', socialTitle)
  upsertMetaByName('twitter:description', description)
  upsertMetaByName('twitter:url', url)
  upsertMetaByName('twitter:image', SITE_OG_IMAGE)
  upsertMetaByProperty('og:image', SITE_OG_IMAGE)
  upsertMetaByProperty('og:type', 'website')
  upsertMetaByName('twitter:card', 'summary_large_image')
  if (canonicalPathname(pathname) === '/') {
    upsertMetaByProperty('og:video', SITE_OG_VIDEO)
    upsertMetaByProperty('og:video:secure_url', SITE_OG_VIDEO)
    upsertMetaByProperty('og:video:type', 'video/mp4')
    upsertMetaByProperty('og:video:width', '1200')
    upsertMetaByProperty('og:video:height', '630')
  } else {
    document.head.querySelectorAll('meta[property^="og:video"]').forEach((tag) => tag.remove())
  }
}
