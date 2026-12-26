#!/usr/bin/env node
/**
 * Build-time prerender. Renders every sitemap route to static HTML so crawlers that do not run
 * JavaScript (OAI-SearchBot, PerplexityBot, Bingbot on first pass) see the real page text,
 * the route's own title, description and canonical, and per-route JSON-LD. Also writes llms.txt
 * and gives the service worker the hashed name of each chapter print.
 *
 * Runs after `vite build`. The browser entry hydrates this markup (src/main.tsx), so what a route
 * renders here must match its first client render: read browser-only state (localStorage) through
 * useSyncExternalStore with an empty server snapshot, never during render.
 * Fails with PRERENDER_FAILED when a route renders the not-found state or the template drifts.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const ssrOut = join(root, 'node_modules', '.prerender')
const ERROR = 'PRERENDER_FAILED'

function fail(message) {
  console.error(`${ERROR}: ${message}`)
  process.exit(1)
}

const escAttr = (v) =>
  String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escText = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function setMeta(html, attr, key, value) {
  const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*("\\s*/?>)`, 'm')
  if (!re.test(html)) fail(`template is missing <meta ${attr}="${key}">`)
  return html.replace(re, `$1${escAttr(value)}$2`)
}

export function readSitemap(xml) {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => {
    const loc = m[1].match(/<loc>([^<]+)<\/loc>/)?.[1]
    const lastmod = m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]
    return { loc, path: new URL(loc).pathname, lastmod }
  })
}

/** Tells the service worker which hashed file replaced each /chapter-prints/ path. */
export function addHashedPrints(worker, manifest) {
  const empty = 'const HASHED_PRINTS = new Map([])'
  if (worker.split(empty).length !== 2) throw new Error(`${ERROR}: sw.js needs one empty HASHED_PRINTS`)
  const folder = 'src/assets/chapter-prints/'
  const prints = Object.entries(manifest)
    .filter(([source]) => source.startsWith(folder))
    .map(([source, { file }]) => [`/chapter-prints/${source.slice(folder.length)}`, `/${file}`])
    .sort(([a], [b]) => (a < b ? -1 : 1))
  if (prints.length === 0) throw new Error(`${ERROR}: the client build has no chapter prints`)
  return worker.replace(empty, () => `const HASHED_PRINTS = new Map(${JSON.stringify(prints)})`)
}

async function main() {
  await build({
    root,
    logLevel: 'warn',
    build: { ssr: 'src/entry-server.tsx', outDir: ssrOut, emptyOutDir: true, copyPublicDir: false },
  })
  const { preload, render } = await import(pathToFileURL(join(ssrOut, 'entry-server.js')).href)
  await preload()
  // Start only this route's module graph during HTML parsing. Otherwise the browser
  // has to download, parse and execute the main bundle to discover its next requests.
  const manifestPath = join(dist, '.vite', 'manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  rmSync(manifestPath)
  const workerPath = join(dist, 'sw.js')
  writeFileSync(workerPath, addHashedPrints(readFileSync(workerPath, 'utf8'), manifest))
  function preloadLinks(name, chapters) {
    const files = new Set()
    function add(key) {
      const chunk = manifest[key]
      if (!chunk) fail(`missing client module for ${key}`)
      if (chunk.isEntry || files.has(chunk.file)) return
      files.add(chunk.file)
      for (const dep of chunk.imports ?? []) add(dep)
    }
    add(`src/pages/${name}.tsx`)
    for (const slug of chapters) add(`src/content/chapters/${slug}.ts`)
    // Vite already links the main bundle's own imports in the template.
    return [...files].filter((file) => !template.includes(`href="/${file}"`)).map((file) => `    <link rel="modulepreload" href="/${file}" crossorigin>\n`).join('')
  }
  const template = readFileSync(join(dist, 'index.html'), 'utf8')
  if (!template.includes('<div id="root"></div>')) fail('dist/index.html has no empty #root')

  const sitemapRoutes = readSitemap(readFileSync(join(root, 'public', 'sitemap.xml'), 'utf8'))
  if (sitemapRoutes.length === 0) fail('sitemap has no routes')
  // Personal progress views need a static document for direct visits, but cannot answer a
  // generic search because their useful state only exists in the visitor's browser.
  const personalRoutes = ['/ovning/mina-fel', '/ovning/sparade'].map((path) => ({ path, loc: null }))
  const routes = [...sitemapRoutes, ...personalRoutes]
  const pages = []

  for (const route of [...routes, { path: "/404", loc: render("/404").canonical }]) {
    const page = render(route.path, route.lastmod)
    if (route.path !== "/404" && /hittades inte/.test(page.html)) fail(`${route.path} rendered the not-found state`)
    if (page.html.includes('<!--$!-->')) fail(`${route.path} rendered a Suspense fallback instead of the page`)
    if (route.loc && page.canonical !== route.loc) fail(`${route.path} canonical ${page.canonical} differs from sitemap ${route.loc}`)
    let html = template
      .replace('  </head>', `${preloadLinks(page.pageName, page.chapters)}  </head>`)
      .replace('<div id="root"></div>', `<div id="root">${page.html}</div>`)
      .replace(/<title>[^<]*<\/title>/, `<title>${escText(page.title)}</title>`)
      .replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/, `$1${escAttr(page.canonical)}$2`)
      .replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
        page.jsonLd
          .map((block) => `<script type="application/ld+json" data-route="${escAttr(route.path)}">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`)
          .join('\n    '),
      )
    for (const [attr, key, value] of [
      ['name', 'description', page.description],
      ['property', 'og:title', page.socialTitle],
      ['property', 'og:description', page.description],
      ['property', 'og:url', page.canonical],
      ['name', 'twitter:title', page.socialTitle],
      ['name', 'twitter:description', page.description],
      ['name', 'twitter:url', page.canonical],
    ]) {
      html = setMeta(html, attr, key, value)
    }
    html = setMeta(html, 'name', 'robots', page.robots)
    if (route.path !== '/') html = html.replace(/\s*<meta property="og:video[^"]*"[^>]*>/g, '')
    if (route.path === '/404') {
      html = setMeta(html, 'name', 'robots', 'noindex, follow')
      writeFileSync(join(dist, '404.html'), html)
      continue
    }
    const file = route.path === '/' ? join(dist, 'index.html') : join(dist, route.path, 'index.html')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, html)
    if (route.loc) pages.push({ ...route, title: page.title, description: page.description })
  }

  writeFileSync(join(dist, 'llms.txt'), llmsTxt(pages))
  rmSync(ssrOut, { recursive: true, force: true })
  console.log(`prerender ok (${pages.length} routes, llms.txt written).`)
}

function llmsTxt(pages) {
  const section = (title, filter) => {
    const list = pages.filter(filter)
    return list.length
      ? `## ${title}\n\n${list.map((p) => `- [${p.title.replace(/ \| Medborgarskap$/, "")}](${p.loc}): ${p.description}`).join('\n')}\n`
      : ''
  }
  return [
    '# Medborgarskap',
    '',
    '> Gratis, fristående studiehjälp till det svenska medborgarskapsprovet. Kapitel och övningsfrågor baserade på UHR:s studiematerial Sverige i fokus. Inte en myndighetstjänst och inte knuten till UHR eller Migrationsverket.',
    '',
    'Studieinnehållet bygger på Sverige i fokus (UHR), https://www.uhr.se/medborgarskapsprovet/utbildningsmaterial/. Provdatum och regler publiceras av UHR och Migrationsverket. Beskrivningar av webbplatsens egna funktioner kommer från Prova medborgarskap.',
    '',
    section('Sidor', (p) => !/^\/(kapitel|ovning)\//.test(p.path)),
    '## Studiehjälp på webbplatsen',
    '',
    '- [Träna smart och framsteg](https://provamedborgarskap.se/vanliga-fragor#trana-smart): Repetition utifrån lokalt sparade svar. Ingen garanti för ett officiellt provresultat.',
    '- [Studieplan](https://provamedborgarskap.se/vanliga-fragor#studieplan): Planera de 13 kapitlen vecka för vecka. Den personliga planen finns bara i webbläsaren.',
    '- [Uppläsning och ljud](https://provamedborgarskap.se/vanliga-fragor#lyssna): Webbläsarens svenska röst för övningstext, separat från UHR:s ljudfiler.',
    '- [Ordkort](https://provamedborgarskap.se/vanliga-fragor#ordkort): Öva kapitlens ordlistor. Omgången sparas inte när du lämnar sidan.',
    '',
    'AI-integrationen kan förklara dessa funktioner men inte läsa eller ändra privata svar, repetitionshistorik eller studieplaner.',
    '',
    section('Kapitel', (p) => p.path.startsWith('/kapitel/')),
    section('Övningar', (p) => p.path.startsWith('/ovning/')),
    'Skapad av Adrian Martén, https://adrianmarten.net',
    '',
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
