// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { applyRouteDocumentMeta, canonicalPathname, canonicalUrl } from './routeDocumentMeta'

describe('canonicalPathname', () => {
  it('normalizes home and trailing slashes', () => {
    expect(canonicalPathname('/')).toBe('/')
    expect(canonicalPathname('/kapitel/')).toBe('/kapitel')
    expect(canonicalPathname('/kapitel/landet-sverige/')).toBe('/kapitel/landet-sverige')
  })
})

describe('canonicalUrl', () => {
  it('builds absolute URLs on the live host', () => {
    expect(canonicalUrl('/')).toBe('https://provamedborgarskap.se/')
    expect(canonicalUrl('/behover-jag')).toBe('https://provamedborgarskap.se/behover-jag')
    expect(canonicalUrl('/kapitel/')).toBe('https://provamedborgarskap.se/kapitel')
  })
})

describe('applyRouteDocumentMeta', () => {
  it('upserts twitter:url to match the route canonical URL', () => {
    document.head.innerHTML = '<title>Medborgarskap</title>'
    applyRouteDocumentMeta('/kapitel/landet-sverige')
    const twitterUrl = document.head.querySelector('meta[name="twitter:url"]')
    expect(twitterUrl?.getAttribute('content')).toBe(
      'https://provamedborgarskap.se/kapitel/landet-sverige',
    )
  })

  it('keeps the home video off deep links and uses the same still on both networks', () => {
    document.head.innerHTML = ''
    const socialTitle = () => document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content
    const video = () => document.head.querySelectorAll('meta[property^="og:video"]')
    applyRouteDocumentMeta('/')
    expect(video()).toHaveLength(5)
    expect(socialTitle()).toBe('Gratis övningsfrågor och studiehjälp')
    expect(document.title).toContain('Medborgarskapsprovet')
    expect(document.querySelector<HTMLMetaElement>('meta[property="og:video"]')?.content).toBe(
      'https://provamedborgarskap.se/og/study-v3.mp4',
    )
    expect(document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]')?.content).toBe(
      document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content,
    )
    applyRouteDocumentMeta('/kapitel')
    expect(video()).toHaveLength(0)
    expect(socialTitle()).toBe(document.title)
    applyRouteDocumentMeta('/')
    expect(video()).toHaveLength(5)
  })

  it('sets og:image and twitter:card on navigation', () => {
    document.head.innerHTML = '<title>Medborgarskap</title>'
    applyRouteDocumentMeta('/om')
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
      'https://provamedborgarskap.se/og/study-v3.jpg',
    )
    expect(document.head.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe(
      'summary_large_image',
    )
  })
})

describe('missing-page navigation', () => {
  it('clears noindex when navigating from a missing URL to a public page', () => {
    applyRouteDocumentMeta('/does-not-exist')
    expect(document.title).toContain('hittades inte')
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
    applyRouteDocumentMeta('/kapitel/landet-sverige')
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow')
  })
})

describe('personal progress routes', () => {
  it('keeps browser-only progress views out of search while keeping other exercise pages indexable', () => {
    document.head.innerHTML = ''
    applyRouteDocumentMeta('/ovning/mina-fel')
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
    applyRouteDocumentMeta('/ovning/blandat')
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow')
  })
})
