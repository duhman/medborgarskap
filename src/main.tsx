import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AppRoutes } from './App'
import { preloadRouteData } from './content/chapters/load'
import { browserPages, preloadRouteModule } from './routes/load'
import './index.css'

const container = document.getElementById('root')!
const app = (
  <StrictMode>
    <BrowserRouter>
      <AppRoutes pages={browserPages} />
    </BrowserRouter>
  </StrictMode>
)

// Every route is prerendered (scripts/prerender.mjs). Load its page module and only the chapter
// data it needs first, so hydration reuses the server HTML instead of repainting it. The dev server
// has an empty #root.
Promise.all([preloadRouteModule(window.location.pathname), preloadRouteData(window.location.pathname)])
  .catch(() => undefined)
  .then(() => {
    if (container.hasChildNodes()) hydrateRoot(container, app)
    else createRoot(container).render(app)
  })

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}
