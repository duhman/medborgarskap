import { beforeAll, expect, it } from 'vitest'
import { preload, render } from '../entry-server'

beforeAll(preload)

it('keeps the common 404 structure when the requested practice route is missing', () => {
  const fallback = render('/404').html
  for (const path of ['/ovning/does-not-exist', '/ovning/invalid/extra', '/ovning/']) {
    const page = render(path)
    expect(page.html === fallback, path).toBe(true)
  }
})

it('puts the exam notice after the exercise on public and personal practice routes', () => {
  for (const path of ['/ovning/prov', '/ovning/landet-sverige', '/ovning/sparade', '/ovning/mina-fel']) {
    const page = render(path)
    expect(page.html.indexOf('aria-label="Provstatus"'), path).toBeGreaterThan(page.html.indexOf('</main>'))
    expect(page.html, path).toContain('aria-current="location"')
  }
})
