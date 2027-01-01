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
  it('renders a compact footer with disclaimer, /om + legal links, and Adrian Martén attribution without bloat', async () => {
    await renderLayout('/')
    const header = container.querySelector('header')
    const footer = container.querySelector('footer[role="contentinfo"]')
    expect(header).not.toBeNull()
    expect(footer).not.toBeNull()

    // Header navigation already links /vanliga-fragor as "Om provet".
    const headerFaq = header!.querySelector('nav a[href="/vanliga-fragor"]')
    expect(headerFaq).not.toBeNull()
    expect(visibleText(headerFaq!)).toBe('Om provet')

    expect(footer!.textContent).toContain(practiceDisclaimer)
    expect(footer!.textContent).not.toContain('Fler projekt')
    expect(footer!.textContent).not.toContain('Vanliga frågor')
    expect(footer!.textContent).not.toContain('©')
    expect(footer!.textContent).not.toContain('2026')
    expect(footer!.querySelector('.mb-section-head')).toBeNull()
    expect(footer!.querySelector('a[href="/vanliga-fragor"]')).toBeNull()
    expect(footer!.querySelector('nav[aria-label="Fler projekt"]')).toBeNull()

    const navs = [...footer!.querySelectorAll('nav')]
    expect(navs).toHaveLength(1)

    const navLinks = [...navs[0].querySelectorAll('a')].map((a) => ({
      href: a.getAttribute('href'),
      text: visibleText(a),
    }))
    expect(navLinks).toEqual([
      { href: '/om', text: 'Om' },
      { href: '/integritet', text: 'Integritet' },
      { href: '/villkor', text: 'Villkor' },
    ])

    const allFooterLinks = [...footer!.querySelectorAll('a')]
    expect(allFooterLinks).toHaveLength(4)

    const attribution = allFooterLinks.find((a) => a.getAttribute('href') === 'https://adrianmarten.com')
    expect(attribution).toBeDefined()
    expect(visibleText(attribution!)).toBe('Adrian Martén')
    expect(attribution!.textContent).not.toContain('Av ')
    expect(attribution!.querySelector('.sr-only')?.textContent).toContain('öppnas i ny flik')
    expect(attribution!.getAttribute('target')).toBe('_blank')
    expect(attribution!.getAttribute('rel')).toBe('noopener noreferrer')

    // Links and attribution share one compact wrapping row container.
    expect(attribution!.parentElement).toBe(navs[0].parentElement)
    expect(attribution!.parentElement?.className).toContain('flex-wrap')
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
