// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { SampleQuestion } from './SampleQuestion'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const container = document.createElement('div')
let root: ReturnType<typeof createRoot>

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
})

describe('home practice question', () => {
  it('explains a mistake, links to the cited page, and lets the visitor try again without affecting progress', async () => {
    document.body.append(container)
    root = createRoot(container)
    const saved = localStorage.getItem('medborgarskap-progress-v1')
    await act(() => root.render(createElement(SampleQuestion)))
    const button = (selector: string) => container.querySelector<HTMLButtonElement>(selector)!
    const result = () => container.querySelector('[role="status"]')!.textContent

    expect(result()).not.toContain('21 län')
    await act(() => button('[data-answer="B"]').click())
    expect(result()).toContain('Inte rätt')
    expect(result()).toContain('21 län')
    expect(container.querySelector('a')?.href).toMatch(/sverige-i-fokus_\.pdf#page=6$/)
    await act(() => button('[data-sample-reset]').click())
    expect(document.activeElement).toBe(button('[data-answer="A"]'))
    expect(result()).not.toContain('21 län')
    await act(() => button('[data-answer="D"]').click())
    expect(result()).toContain('Rätt')
    expect(localStorage.getItem('medborgarskap-progress-v1')).toBe(saved)
  })
})
