/**
 * Save client-side navigations too. On the first visit the worker starts after
 * the page has loaded, so it missed the document's own scripts, CSS, fonts and prints.
 * Subsequent resources are already covered by its fetch handler.
 */
export function savePageForOffline(pathname: string): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const firstVisit = !navigator.serviceWorker.controller
  navigator.serviceWorker.ready
    .then(({ active }) => {
      const assets = firstVisit
        ? performance.getEntriesByType('resource')
            .map(({ name }) => name)
            .filter((name) =>
              name.startsWith(`${location.origin}/assets/`) ||
              name.startsWith(`${location.origin}/chapter-prints/`),
            )
        : []
      active?.postMessage({ type: 'save-pages', paths: [pathname], assets })
    })
    .catch(() => undefined)
}
