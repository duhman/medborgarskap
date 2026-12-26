let latestCall = 0

/**
 * Keep structured data in step with the page shown after client-side navigation.
 * The prerendered blocks carry data-route; they stay untouched on the page they were built for.
 * The builder brings every FAQ answer with it, so it loads on the first navigation instead of
 * with the first page.
 */
export async function syncRouteJsonLd(pathname: string): Promise<void> {
  const call = ++latestCall
  const blocks = [...document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]')]
  if (blocks.length > 0 && blocks.every((node) => node.dataset.route === pathname)) return
  blocks.forEach((node) => node.remove())
  const { routeJsonLd } = await import('./jsonLd')
  // The visitor may have moved on while the builder was loading, or left and come back.
  if (call !== latestCall) return
  for (const block of routeJsonLd(pathname)) {
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.dataset.route = pathname
    script.textContent = JSON.stringify(block)
    document.head.appendChild(script)
  }
}
