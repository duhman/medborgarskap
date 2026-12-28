import { Suspense } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { isPracticePage } from '../routes/paths'
import { ConsentBanner } from './ConsentBanner'
import { Disclaimer } from './Disclaimer'
import { Nav } from './Nav'
import { PageErrorBoundary } from './PageErrorBoundary'
import { StatusStrip } from './StatusStrip'

const siblingSites = [
  { label: 'Maktkartan', href: 'https://maktkartan.se' },
  { label: 'Beredskapguide', href: 'https://www.beredskapguide.se' },
  { label: 'SprintSix', href: 'https://sprint6.app' },
  { label: 'BRF-Rapporten', href: 'https://brfrapporten.se' },
  { label: 'StockholmPuls', href: 'https://stockholm.adrianmarten.net' },
] as const

const siteLinks = [
  { to: '/vanliga-fragor', label: 'Vanliga frågor' },
  { to: '/om', label: 'Om' },
  { to: '/integritet', label: 'Integritet' },
  { to: '/villkor', label: 'Villkor' },
] as const

export function Layout() {
  const { pathname } = useLocation()
  const practicePage = isPracticePage(pathname)

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="s84-skip-link skip-link">
        Hoppa till innehåll
      </a>
      <Nav />
      {!practicePage && <StatusStrip />}
      <main
        id="main-content"
        tabIndex={-1}
        className={pathname === '/' ? 'site-width main-home' : 'main-reading'}
      >
        {/* Chapter pages pause here while their questions load (see content/chapters/load.ts). */}
        {/* Keyed by path so an error on one page does not stick when the visitor moves on. */}
        <PageErrorBoundary key={pathname}>
          <Suspense fallback={<p className="text-ink-3">Laddar…</p>}>
            <Outlet />
          </Suspense>
        </PageErrorBoundary>
      </main>
      {practicePage && <StatusStrip />}
      <ConsentBanner />
      <footer role="contentinfo" className="border-t border-line-strong bg-paper-muted">
        <div className="site-width space-y-6 py-8">
          <Disclaimer compact />
          <div className="grid gap-8 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="mb-section-head">Medborgarskap</p>
              <nav aria-label="Medborgarskap">
                <ul className="flex flex-wrap gap-x-5 text-base">
                  {siteLinks.map((l) => (
                    <li key={l.to}>
                      <Link to={l.to} className="mb-link-quiet inline-flex min-h-11 items-center">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
            <div className="space-y-2">
              <p className="mb-section-head">Fler projekt</p>
              <nav aria-label="Fler projekt">
                <ul className="flex flex-wrap gap-x-5 text-base">
                  {siblingSites.map((site) => (
                    <li key={site.href}>
                      <a
                        href={site.href}
                        className="mb-link-quiet inline-flex min-h-11 items-center"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {site.label}
                        <span className="sr-only"> (öppnas i ny flik)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </div>
          <p className="text-sm text-ink-3">
            <a
              href="https://adrianmarten.net"
              className="mb-link-quiet"
              target="_blank"
              rel="noopener noreferrer"
            >
              Av Adrian Martén
              <span className="sr-only"> (öppnas i ny flik)</span>
            </a>{' '}
            · © <span className="s84-num">2026</span> Medborgarskap
          </p>
        </div>
      </footer>
    </div>
  )
}
