// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { practiceDisclaimer } from '../config/appFacts'
import * as analyticsConsent from '../lib/analyticsConsent'
import { Layout } from './Layout'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let container: HTMLDivElement

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  localStorage.clear()
  vi.restoreAllMocks()
})

function visibleText(el: Element): string {
  const clone = el.cloneNode(true) as Element
  for (const sr of clone.querySelectorAll('.sr-only')) sr.remove()
  return clone.textContent?.trim() ?? ''
}

async function renderLayout(path = '/') {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(() => root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Layout))))
}

describe('Layout footer', () => {
  it('omits Fler projekt and renders only functional/legal links, disclaimer, and Adrian Martén attribution', async () => {
    await renderLayout('/')
    const footer = container.querySelector('footer[role="contentinfo"]')
    expect(footer).not.toBeNull()

    expect(footer!.textContent).toContain(practiceDisclaimer)
    expect(footer!.textContent).not.toContain('Fler projekt')
    expect(footer!.querySelector('nav[aria-label="Fler projekt"]')).toBeNull()

    const navs = [...footer!.querySelectorAll('nav')]
    expect(navs.map((nav) => nav.getAttribute('aria-label'))).toEqual(['Medborgarskap'])

    const navLinks = [...navs[0].querySelectorAll('a')].map((a) => ({
      href: a.getAttribute('href'),
      text: visibleText(a),
    }))
    expect(navLinks).toEqual([
      { href: '/vanliga-fragor', text: 'Vanliga frågor' },
      { href: '/om', text: 'Om' },
      { href: '/integritet', text: 'Integritet' },
      { href: '/villkor', text: 'Villkor' },
    ])

    const allFooterLinks = [...footer!.querySelectorAll('a')]
    expect(allFooterLinks).toHaveLength(5)

    const attribution = allFooterLinks.find((a) => a.getAttribute('href') === 'https://adrianmarten.net')
    expect(attribution).toBeDefined()
    expect(visibleText(attribution!)).toBe('Adrian Martén')
    expect(attribution!.textContent).not.toContain('Av ')
    expect(attribution!.getAttribute('target')).toBe('_blank')
    expect(attribution!.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('keeps the consent banner before the footer when analytics consent is available', async () => {
    vi.spyOn(analyticsConsent, 'analyticsAvailable').mockReturnValue(true)
    await renderLayout('/')

    const consent = container.querySelector('section[aria-labelledby="consent-heading"]')
    const footer = container.querySelector('footer[role="contentinfo"]')
    expect(consent).not.toBeNull()
    expect(footer).not.toBeNull()
    expect(consent!.compareDocumentPosition(footer!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
