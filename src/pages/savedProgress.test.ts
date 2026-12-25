// @vitest-environment jsdom
import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { loadAllChapters } from '../content/chapters/load'
import { chapterMetaList } from '../content/chapters/meta'
import { saveQuizSession } from '../lib/progress'
import { Home } from './Home'
import { OvningSmart } from './OvningSmart'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let container: HTMLDivElement

async function show(page: ComponentType) {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(page))))
  return container
}

beforeAll(loadAllChapters)
beforeEach(() => localStorage.clear())
afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
})

it('counts only questions that still exist in the readiness per chapter', async () => {
  const known = { right: 2, wrong: 0, streak: 2, last: '2026-12-01' }
  // k2-q1 was published and later removed (git log -S"k2-q1").
  const history = { 'k2-q1': known, 'k1-q1': known }
  localStorage.setItem('medborgarskap-progress-v1', JSON.stringify({ history }))
  const page = await show(OvningSmart)
  const row = (n: number) => page.querySelector(`a[href="/ovning/${chapterMetaList[n - 1].slug}"]`)?.textContent
  expect(row(1)).toContain(`1 av ${chapterMetaList[0].questionCount} säkra`)
  expect(row(2)).toContain(`0 av ${chapterMetaList[1].questionCount} säkra`)
})

it('offers an unfinished smart round on the home page, like the other rounds', async () => {
  saveQuizSession('smart', { attempt: 0, index: 1, answers: {}, savedAt: '2026-12-01T10:00:00Z', ids: ['k1-q1', 'k1-q2'] })
  const page = await show(Home)
  const start = page.querySelector('.study-start a')
  expect(start?.getAttribute('href')).toBe('/ovning/smart')
  expect(start?.textContent).toContain('Fortsätt öva')
  expect(page.querySelector('.study-progress strong')?.textContent).toContain('Träna smart')
})
