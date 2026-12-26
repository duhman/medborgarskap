import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { beforeEach, expect, it } from 'vitest'
import { addHashedPrints } from '../prerender.mjs'

const ORIGIN = 'https://example.test'
const manifest = {
  'src/main.tsx': { file: 'assets/index-AAAAAAAA.js', isEntry: true },
  'src/assets/chapter-prints/malmtag-768.webp': { file: 'assets/malmtag-768-BBBBBBBB.webp' },
  'src/assets/chapter-prints/malmtag-dark-768.webp': { file: 'assets/malmtag-dark-768-CCCCCCCC.webp' },
  'src/assets/chapter-prints/malmtag-dark-1536.webp': { file: 'assets/malmtag-dark-1536-DDDDDDDD.webp' },
}
/** What the server has after the deploy: hashed names only. */
const served = new Set(Object.values(manifest).map(({ file }) => `/${file}`))

let cached, requested, online, listeners

beforeEach(() => {
  cached = new Map()
  requested = []
  online = true
  listeners = {}
  const href = (request) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).href
  const cache = {
    put: async (request, response) => void cached.set(href(request), response),
    keys: async () => [...cached.keys()],
    delete: async (key) => cached.delete(key),
  }
  vm.runInNewContext(addHashedPrints(readFileSync('public/sw.js', 'utf8'), manifest), {
    URL,
    Response,
    Request,
    self: { location: new URL(ORIGIN), addEventListener: (type, listener) => (listeners[type] = listener) },
    caches: { open: async () => cache, match: async (request) => cached.get(href(request))?.clone() },
    fetch: async (request) => {
      const { pathname } = new URL(href(request))
      requested.push(pathname)
      if (!online) throw new TypeError('offline')
      return served.has(pathname)
        ? new Response(pathname, { headers: { 'Content-Type': 'image/webp' } })
        : new Response('not found', { status: 404, headers: { 'Content-Type': 'text/html' } })
    },
  })
})

/** What a page gets when it asks for a file. */
async function load(path) {
  let response
  listeners.fetch({ request: new Request(ORIGIN + path), respondWith: (value) => (response = value) })
  const { status, text } = await response.then(async (r) => ({ status: r.status, text: await r.text() }))
  return [status, text]
}

// A page saved before the prints got hashed names, with only the light print for a phone in the cache.
beforeEach(() => cached.set(`${ORIGIN}/chapter-prints/malmtag-768.webp`, new Response('saved light print')))

it('shows the saved print of an older page without asking the server', async () => {
  expect(await load('/chapter-prints/malmtag-768.webp')).toEqual([200, 'saved light print'])
  expect(requested).toEqual([])
})

it.each([
  ['the theme changes', '/chapter-prints/malmtag-dark-768.webp', '/assets/malmtag-dark-768-CCCCCCCC.webp'],
  ['the window grows', '/chapter-prints/malmtag-dark-1536.webp', '/assets/malmtag-dark-1536-DDDDDDDD.webp'],
])('finds a print an older page has not saved when %s', async (_when, old, hashed) => {
  expect(await load(old)).toEqual([200, hashed])
  expect(requested).toEqual([hashed])
  // Saved under the hashed name, so newer pages share it and the older page keeps it offline.
  online = false
  expect(await load(old)).toEqual([200, hashed])
  expect(await load(hashed)).toEqual([200, hashed])
  expect(requested).toEqual([hashed])
})

it('passes on the 404 for a print that never existed, and does not save it', async () => {
  expect(await load('/chapter-prints/constructor')).toEqual([404, 'not found'])
  expect([...cached.keys()]).toEqual([`${ORIGIN}/chapter-prints/malmtag-768.webp`])
})

it('stops the build when the prints or their place in the worker are missing', () => {
  const worker = readFileSync('public/sw.js', 'utf8')
  expect(() => addHashedPrints(worker, { 'src/main.tsx': manifest['src/main.tsx'] })).toThrow(/no chapter prints/)
  expect(() => addHashedPrints('// no map', manifest)).toThrow(/HASHED_PRINTS/)
})
