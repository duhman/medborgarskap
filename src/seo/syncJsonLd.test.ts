// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { routeJsonLd } from './jsonLd'
import { syncRouteJsonLd } from './syncJsonLd'

const blocks = () => [...document.head.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]')]

beforeEach(() => {
  document.head.innerHTML = '<script type="application/ld+json" data-route="/om">{"prerendered":true}</script>'
})

it('leaves the prerendered blocks alone on the page they were built for', async () => {
  const [before] = blocks()
  await syncRouteJsonLd('/om')
  expect(blocks()).toEqual([before])
})

it('replaces them after a client-side navigation', async () => {
  await syncRouteJsonLd('/vanliga-fragor')
  expect(blocks().map((b) => JSON.parse(b.textContent!))).toEqual(routeJsonLd('/vanliga-fragor'))
  expect(blocks().every((b) => b.dataset.route === '/vanliga-fragor')).toBe(true)
})

it('keeps only the last page when the visitor moves on before the builder has loaded', async () => {
  const first = syncRouteJsonLd('/vanliga-fragor')
  // The old page's data never describes the new page while the builder loads.
  expect(blocks()).toEqual([])
  await Promise.all([first, syncRouteJsonLd('/villkor')])
  expect(blocks().map((b) => JSON.parse(b.textContent!))).toEqual(routeJsonLd('/villkor'))
})

it('adds the data once when the visitor leaves and returns before the builder has loaded', async () => {
  await Promise.all(['/vanliga-fragor', '/villkor', '/vanliga-fragor'].map(syncRouteJsonLd))
  expect(blocks().map((b) => JSON.parse(b.textContent!))).toEqual(routeJsonLd('/vanliga-fragor'))
})
