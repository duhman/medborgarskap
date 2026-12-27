import type { ComponentType } from 'react'
import { matchRoutes } from 'react-router-dom'
import { chapterMetaList } from '../content/chapters/meta'

// Page IDs also name the module and its named export. The browser, prerender and
// per-route preload links all use this table, including the specialised exercises.
export const routes = [
  { path: '/', id: 'Home' },
  { path: '/behover-jag', id: 'BehoverJag' },
  { path: '/kapitel', id: 'KapitelIndex' },
  { path: '/kapitel/:slug', id: 'KapitelStudy' },
  { path: '/ovning/blandat', id: 'OvningBlandat' },
  { path: '/ovning/mina-fel', id: 'OvningMinaFel' },
  { path: '/ovning/smart', id: 'OvningSmart' },
  { path: '/ovning/prov', id: 'OvningProv' },
  { path: '/ovning/sparade', id: 'OvningSparade' },
  { path: '/ovning/:slug', id: 'OvningQuiz' },
  { path: '/provfragor', id: 'Provfragor' },
  { path: '/studieplan', id: 'Studieplan' },
  { path: '/vanliga-fragor', id: 'VanligaFragor' },
  { path: '/om', id: 'Om' },
  { path: '/integritet', id: 'Integritet' },
  { path: '/villkor', id: 'Villkor' },
  { path: '*', id: 'NotFound' },
] as const

export type PageName = (typeof routes)[number]['id']
export type Pages = Record<PageName, ComponentType>

export function pageName(pathname: string): PageName {
  return matchRoutes([...routes], pathname)?.[0].route.id ?? 'NotFound'
}

/** A missing exercise hydrates from the same 404 document as every other unknown address. */
export function isPracticePage(pathname: string): boolean {
  if (!pathname.startsWith('/ovning/')) return false
  const match = matchRoutes([...routes], pathname)?.[0]
  if (!match || match.route.id === 'NotFound') return false
  return match.route.id !== 'OvningQuiz' || chapterMetaList.some((chapter) => chapter.slug === match.params.slug)
}
