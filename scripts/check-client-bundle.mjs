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
  return { html, scripts: [entry, ...links], chapters: slugs.filter((slug) => links.some((file) => file.startsWith(`assets/${slug}-`))) }
}

// Hydration waits for these chapters. Without the links they are only found once the main bundle runs.
assert.equal(slugs.length, 13)
for (const path of ['ovning/blandat', 'ovning/smart', 'ovning/prov']) {
  assert.deepEqual(page(path).chapters, slugs, `${path} must preload every chapter`)
}
assert.deepEqual(page(`ovning/${slugs[0]}`).chapters, [slugs[0]])
assert.deepEqual(page('ovning/mina-fel').chapters, [], 'saved practice loads chapters only when needed')

// Structured data for a later page loads on navigation, not with the first page.
const first = page('.').scripts
assert(first.length > 1, 'the home page preloads no scripts')
for (const file of first) assert.equal(read(file).includes('acceptedAnswer'), false, `${file} loads with the home page and holds the structured data builder`)

const tutor = assets.filter((file) => read(`assets/${file}`).includes('/api/tutor'))
assert.equal(tutor.length > 0, process.env.VITE_PUBLIC_TUTOR_ENABLED === 'true', `tutor code in ${tutor.join(', ') || 'no file'}`)

// Prints are cached for a year under /assets/ (vercel.json), so each needs its own content hash there.
// The pages come from a separate build, so also check that they name the files this one wrote.
const sources = readdirSync(new URL('../src/assets/chapter-prints/', import.meta.url))
const built = readdirSync(new URL('assets/', dist))
const used = new Set()
for (const path of ['kapitel', ...slugs.map((slug) => `kapitel/${slug}`)]) {
  for (const [picture] of page(path).html.matchAll(/<picture[\s\S]*?<\/picture>/g)) {
    for (const [, value] of picture.matchAll(/ (?:src|srcset)="([^"]+)"/gi)) {
      for (const candidate of value.split(', ')) used.add(candidate.split(' ')[0])
    }
  }
}
const replaced = new Map(JSON.parse(read('sw.js').match(/const HASHED_PRINTS = new Map\((.*)\)/)?.[1] ?? '[]'))
assert.equal(replaced.size, sources.length, 'the service worker must know the hashed name of every print')
const hashed = sources.map((source) => {
  const [name, extension] = source.split('.')
  const files = built.filter((file) => file.startsWith(`${name}-`) && /^[\w-]{8}\.\w+$/.test(file.slice(name.length + 1)) && file.endsWith(`.${extension}`))
  assert.equal(files.length, 1, `${source} needs one hashed file in assets/, found ${files.join(', ') || 'none'}`)
  const same = readFileSync(new URL(`assets/${files[0]}`, dist)).equals(readFileSync(new URL(`../src/assets/chapter-prints/${source}`, import.meta.url)))
  assert(same, `assets/${files[0]} differs from ${source}`)
  assert.equal(replaced.get(`/chapter-prints/${source}`), `/assets/${files[0]}`, `the service worker has the wrong file for ${source}`)
  return `/assets/${files[0]}`
})
assert.deepEqual([...used].sort(), hashed.sort(), 'the chapter pages must use exactly the hashed prints')
console.log('client bundle passed: chapter preloads, lazy structured data, tutor flag and chapter prints')
