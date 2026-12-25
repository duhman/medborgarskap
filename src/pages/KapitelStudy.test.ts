// @vitest-environment jsdom
import { beforeAll, expect, it } from 'vitest'
import { preload, render } from '../entry-server'

beforeAll(preload)

function prerender(path: string) {
  return new DOMParser().parseFromString(render(path).html, 'text/html')
}

it('keeps the map with the paragraph naming the three regions when the summary changes', () => {
  const page = prerender('/kapitel/landet-sverige')
  const map = page.querySelector('section[aria-labelledby="latt-svenska"] figure')
  expect(map?.querySelector('figcaption')?.textContent).toContain('landsdelar')
  expect(map?.querySelector('svg[role="img"] desc')?.textContent).toContain('Norrland')
  expect(map?.nextElementSibling?.textContent).toContain('Götaland, Svealand och Norrland')
})

it('loads the first chapter thumbnail immediately and defers the remaining prints', () => {
  const page = prerender('/kapitel')
  const thumbnails = [...page.querySelectorAll('main picture img')]
  expect(thumbnails[0]?.closest('a')?.getAttribute('href')).toBe('/kapitel/landet-sverige')
  expect(thumbnails[0]?.getAttribute('loading')).toBe('eager')
  for (const thumbnail of thumbnails.slice(1)) {
    expect(thumbnail.getAttribute('loading')).toBe('lazy')
  }
})
