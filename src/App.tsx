import { useCallback, useEffect, useRef, type ComponentType } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AnalyticsProvider } from './components/AnalyticsProvider'
import { Layout } from './components/Layout'
import { savePageForOffline } from './lib/offline'
import { applyRouteDocumentMeta } from './lib/routeDocumentMeta'
import { routes, type Pages } from './routes/paths'
import { syncRouteJsonLd } from './seo/syncJsonLd'

function decodeHash(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1))
  } catch {
    return hash.slice(1)
  }
}

type OnReady = (pathname: string, hash: string) => void

// The effect runs when the destination actually renders, after any suspended imports.
function RouteContent({ page: Page, onReady }: { page: ComponentType; onReady: OnReady }) {
  const { pathname, hash } = useLocation()
  useEffect(() => onReady(pathname, hash), [pathname, hash, onReady])
  return <Page />
}

function DocumentTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    applyRouteDocumentMeta(pathname)
    // Offline or after a deploy the builder can fail to load. The page works without it.
    syncRouteJsonLd(pathname).catch(() => undefined)
    savePageForOffline(pathname)
  }, [pathname])

  return null
}

export function AppRoutes({ pages }: { pages: Pages }) {
  const previous = useRef<string | null>(null)
  const focusPage = useCallback<OnReady>((pathname, hash) => {
    const from = previous.current
    previous.current = pathname
    if (from === null && !hash) return

    const target = hash ? document.getElementById(decodeHash(hash)) : null
    if (target) {
      target.scrollIntoView({ behavior: 'instant', block: 'start' })
      if (target.hasAttribute('tabindex')) target.focus({ preventScroll: true })
      return
    }
    if (from !== pathname) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      document.getElementById('main-content')?.focus({ preventScroll: true })
    }
  }, [])

  return (
    <AnalyticsProvider>
      <DocumentTitle />
      <Routes>
        <Route element={<Layout />}>
          {routes.map(({ path, id }) => (
            <Route
              key={id}
              path={path}
              element={<RouteContent page={pages[id]} onReady={focusPage} />}
            />
          ))}
        </Route>
      </Routes>
    </AnalyticsProvider>
  )
}
