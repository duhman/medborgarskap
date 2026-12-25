#!/usr/bin/env node
/** Keeps what a visitor's browser downloads in dist/ to what the page needs. Run after the build. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const read = (path) => readFileSync(new URL(path, dist), 'utf8')
const assets = readdirSync(new URL('assets/', dist)).filter((file) => file.endsWith('.js'))
const slugs = [...read('sitemap.xml').matchAll(/\/kapitel\/([^<]+)</g)].map(([, slug]) => slug)

function page(path) {
  const html = read(`${path}/index.html`)
  const links = [...html.matchAll(/<link rel="modulepreload"[^>]*href="\/([^"]+)"/g)].map(([, file]) => file)
  assert.equal(new Set(links).size, links.length, `${path} preloads a file twice`)
  const entry = html.match(/<script type="module"[^>]*src="\/([^"]+)"/)?.[1]
  assert(entry, `${path} has no entry script`)
  return { entry, chapters: slugs.filter((slug) => links.some((file) => file.startsWith(`assets/${slug}-`))) }
}

// Hydration waits for these chapters. Without the links they are only found once the main bundle runs.
assert.equal(slugs.length, 13)
for (const path of ['ovning/blandat', 'ovning/smart', 'ovning/prov']) {
  assert.deepEqual(page(path).chapters, slugs, `${path} must preload every chapter`)
}
assert.deepEqual(page(`ovning/${slugs[0]}`).chapters, [slugs[0]])
assert.deepEqual(page('ovning/mina-fel').chapters, [], 'saved practice loads chapters only when needed')

// Structured data for a later page loads on navigation, not with the first page.
assert.equal(read(page('.').entry).includes('acceptedAnswer'), false, 'the main bundle holds the structured data builder')

const tutor = assets.filter((file) => read(`assets/${file}`).includes('/api/tutor'))
assert.equal(tutor.length > 0, process.env.VITE_PUBLIC_TUTOR_ENABLED === 'true', `tutor code in ${tutor.join(', ') || 'no file'}`)

const prints = readdirSync(new URL('chapter-prints/', dist))
const markup = slugs.map((slug) => read(`kapitel/${slug}/index.html`)).join('') + read('kapitel/index.html')
for (const file of prints) assert(markup.includes(`/chapter-prints/${file}`), `no page uses chapter-prints/${file}`)
console.log('client bundle passed: chapter preloads, lazy structured data, tutor flag and chapter prints')
