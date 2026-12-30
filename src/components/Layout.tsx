import { Suspense } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { isPracticePage } from '../routes/paths'
import { ConsentBanner } from './ConsentBanner'
import { Disclaimer } from './Disclaimer'
import { Nav } from './Nav'
import { PageErrorBoundary } from './PageErrorBoundary'
import { StatusStrip } from './StatusStrip'

const siteLinks = [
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
        <div className="site-width space-y-4 py-6">
          <Disclaimer compact />
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <nav aria-label="Sidfot">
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
            <a
              href="https://adrianmarten.net"
              className="mb-link-quiet inline-flex min-h-11 items-center text-sm"
              target="_blank"
              rel="noopener noreferrer"
            >
              Adrian Martén
              <span className="sr-only"> (öppnas i ny flik)</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
