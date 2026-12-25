// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { landetSverige } from '../content/chapters/landet-sverige'
import { QuizRunner } from './QuizRunner'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let container: HTMLDivElement

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  localStorage.clear()
  vi.unstubAllEnvs()
})

async function skipFirstQuestion(flag: string) {
  vi.stubEnv('VITE_PUBLIC_TUTOR_ENABLED', flag)
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = () => {}
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const { slug, title, questions } = landetSverige
  await act(() => root.render(createElement(MemoryRouter, null, createElement(QuizRunner, { slug, chapterTitle: title, questions }))))
  const skip = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Hoppa över')!
  await act(() => skip.click())
  expect(container.textContent).toContain(questions[0].explanationSv)
  return container.textContent
}

it('offers the tutor after an answer only when the build flag is on', async () => {
  expect(await skipFirstQuestion('true')).toContain('Få extra hjälp')
})

it('shows the ordinary explanation without the tutor when the flag is off', async () => {
  expect(await skipFirstQuestion('false')).not.toContain('Få extra hjälp')
})
