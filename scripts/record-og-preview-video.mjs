#!/usr/bin/env node
/**
 * Deterministically film the real homepage sample question for the Pattern A
 * link preview. Run after `bun run build`.
 */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { SOURCES } from './og-preview/sources.mjs'
import { secureChromiumLaunchOptions } from './playwright-launch.mjs'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const dist = join(root, 'dist')
const publicOgDir = join(root, 'public/og')
const videoPath = join(publicOgDir, 'study-v2.mp4')
const posterPath = join(publicOgDir, 'study-v2.png')
const modelPath = `${videoPath}.model.json`
const captureCssPath = join(root, 'scripts/og-preview/capture.css')
const spliceVideoValidator = join(process.env.SPLICE_84_ROOT ?? join(root, '..', 'splice-84'), 'critic', 'validate-video.mjs')
const port = Number(process.env.OG_PREVIEW_PORT ?? 4175)

const WIDTH = 1200
const HEIGHT = 630
const FPS = 30
const FRAMES = 150

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

function sha256(data) {
  return createHash('sha256').update(data).digest('hex')
}

function resolveFile(pathname) {
  const clean = normalize(decodeURIComponent(pathname)).replace(/^([.][.][/\\])+/, '').replace(/^[/\\]+/, '')
  for (const candidate of [clean, join(clean, 'index.html'), `${clean}.html`]) {
    const file = join(dist, candidate)
    if (file.startsWith(dist) && existsSync(file) && statSync(file).isFile()) return file
  }
  return join(dist, '404.html')
}

function startServer() {
  const server = createServer((req, res) => {
    const file = resolveFile(new URL(req.url ?? '/', 'http://localhost').pathname)
    res.writeHead(file === join(dist, '404.html') ? 404 : 200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    })
    res.end(readFileSync(file))
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)))
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`))))
  })
}

async function screenshotSurface(page) {
  const raw = await page.locator('#og-preview-capture').screenshot({ type: 'png' })
  return sharp(raw).resize(WIDTH, HEIGHT, { kernel: sharp.kernel.lanczos3 }).png().toBuffer()
}

async function prepareCaptureSurface(page) {
  await page.addStyleTag({ path: captureCssPath })
  await page.evaluate(() => {
    document.documentElement.dataset.ogCapture = 'true'
    document.documentElement.dataset.s84Theme = 'light'
    const root = document.querySelector('#root')
    const sample = document.querySelector('[data-sample]')
    const brand = document.querySelector('[data-brand]')
    if (!root || !sample || !brand) throw new Error('missing #root, [data-sample], or [data-brand]')

    const surface = document.createElement('div')
    surface.id = 'og-preview-capture'
    surface.setAttribute('aria-label', 'Medborgarskap preview capture')
    const brandClone = brand.cloneNode(true)
    if (!(brandClone instanceof HTMLElement)) throw new Error('brand clone is not an element')
    brandClone.dataset.ogCaptureBrand = 'true'
    brandClone.removeAttribute('href')
    surface.append(brandClone, sample)
    root.append(surface)
  })
  await page.locator('#og-preview-capture').waitFor()
  await page.evaluate(async () => document.fonts.ready)
  const dimensions = await page.locator('#og-preview-capture').evaluate((node) => ({ width: node.clientWidth, height: node.clientHeight }))
  if (dimensions.width !== WIDTH || dimensions.height !== HEIGHT) {
    throw new Error(`capture surface ${dimensions.width}x${dimensions.height}, expected ${WIDTH}x${HEIGHT}`)
  }
}

// The release minimum is a 28px capital in the downsampled film, not a 28px
// CSS font size. Measure the actual face and check the text at both endpoints
// of the interaction, including the result, source link and retry control.
async function measureCard(page) {
  return page.locator('#og-preview-capture').evaluate((surface) => {
    const items = []
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT)
    const panel = surface.querySelector('[data-sample]')
    const area = surface.getBoundingClientRect()
    const boxes = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement
      const text = node.textContent.trim()
      if (!text || element.closest('.sr-only') || !element.checkVisibility()) continue
      const label = element.closest('[data-brand]') ? 'wordmark' : element.closest('[data-sample-title]') ? 'title' : 'label'
      const cap = document.createElement('span')
      cap.style.cssText = 'position:absolute;display:block;font:inherit;width:0;height:1cap'
      element.append(cap)
      const px = Math.floor(cap.getBoundingClientRect().height)
      cap.remove()
      if (px < 28) throw new Error(`Small text: ${text} has a ${px}px cap`)
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        if (rect.left < area.left || rect.top < area.top || rect.right > area.right || rect.bottom > area.bottom) {
          throw new Error(`Text leaves the card: ${text}`)
        }
        boxes.push({ text, rect, section: element.closest('[data-sample] > *, [data-answer], [data-brand]') })
      }
      items.push({ text, px, role: label })
    }
    const parts = [...panel.children].map((node) => [node, node.getBoundingClientRect()])
    for (const { text, rect, section } of boxes) {
      for (const [part, box] of parts) {
        if (part === section || part.contains(section)) continue
        if (rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top) {
          throw new Error(`Text crosses into ${part.className}: ${text}`)
        }
      }
    }
    if (!items.some(({ role }) => role === 'title')) throw new Error('Missing question in capture')
    return items
  })
}

async function writeFrames(dir, frame) {
  const write = (index, png) => writeFile(join(dir, `frame-${String(index).padStart(4, '0')}.png`), png)
  for (let frameIndex = 0; frameIndex < 45; frameIndex++) await write(frameIndex, frame.initial)
  await write(45, frame.answerPress)
  for (let frameIndex = 46; frameIndex < 126; frameIndex++) await write(frameIndex, frame.result)
  await write(126, frame.resetPress)
  for (let frameIndex = 127; frameIndex < FRAMES; frameIndex++) await write(frameIndex, frame.final)
}

async function sourceManifest() {
  const entries = {}
  for (const relativePath of SOURCES) {
    const path = join(root, relativePath)
    if (!existsSync(path)) throw new Error(`required source is missing: ${relativePath}`)
    entries[relativePath] = sha256(await readFile(path))
  }
  return entries
}

async function main() {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/ missing: run bun run build first')
  if (!existsSync(captureCssPath)) throw new Error(`missing ${captureCssPath}`)

  const temp = await mkdtemp(join(tmpdir(), 'medborgarskap-og-'))
  const framesDir = join(temp, 'frames')
  const server = await startServer()
  let browser
  try {
    if (!existsSync(spliceVideoValidator)) throw new Error('Set SPLICE_84_ROOT to your checkout of Splice 84 with critic/validate-video.mjs')
    await mkdir(framesDir)
    browser = await chromium.launch(secureChromiumLaunchOptions())
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 2,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
    await prepareCaptureSurface(page)

    const openingText = await measureCard(page)
    const initial = await screenshotSurface(page)
    const answer = page.locator('[data-answer="D"]')
    await answer.hover()
    await page.mouse.down()
    const answerPress = await screenshotSurface(page)
    await page.mouse.up()
    await page.locator('[data-sample-result]').waitFor()
    const resultText = await page.locator('[data-sample-result]').innerText()
    if (!/Rätt!/.test(resultText) || !/21 län/.test(resultText)) throw new Error(`unexpected correct result: ${resultText}`)
    const answerText = await measureCard(page)
    const result = await screenshotSurface(page)

    const reset = page.locator('[data-sample-reset]')
    await reset.hover()
    await page.mouse.down()
    const resetPress = await screenshotSurface(page)
    await page.mouse.up()
    await page.locator('[data-sample-reset]').waitFor({ state: 'detached' })
    await page.evaluate(() => {
      const active = document.activeElement
      if (active instanceof HTMLElement) active.blur()
    })
    const final = await screenshotSurface(page)
    if (sha256(initial) !== sha256(final)) throw new Error('reset did not return to a pixel-identical opening frame')
    await writeFrames(framesDir, { initial, answerPress, result, resetPress, final })

    await mkdir(publicOgDir, { recursive: true })
    await sharp(initial).png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(posterPath)
    await run('ffmpeg', [
      '-y', '-framerate', String(FPS), '-start_number', '0', '-i', join(framesDir, 'frame-%04d.png'),
      '-vf', 'format=gbrp,zscale=matrixin=gbr:primariesin=709:transferin=iec61966-2-1:rangein=full:matrix=709:primaries=709:transfer=709:range=limited,format=yuv420p',
      '-an', '-c:v', 'libx264', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'slow', '-crf', '18',
      '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-movflags', '+faststart', videoPath,
    ])

    const [video, poster] = await Promise.all([readFile(videoPath), readFile(posterPath)])
    const videoSize = (await stat(videoPath)).size
    if (videoSize > 512 * 1024) throw new Error(`video ${videoSize} bytes exceeds 512 KiB budget`)
    const model = {
      schema: 'splice-84-link-preview-pattern-a/v1',
      pattern: 'A',
      verified: true,
      sha256: sha256(video),
      poster: { path: 'public/og/study-v2.png', sha256: sha256(poster) },
      interface_root: '.',
      action: 'Choose D (21 län), show the correct result, then reset the homepage sample question.',
      compositor: { width: WIDTH * 2, height: HEIGHT * 2, device_scale_factor: 2, fps: FPS, frames: FRAMES },
      timeline: { initial: [0, 44], answer_press: 45, result: [46, 125], reset_press: 126, reset: [127, 149] },
      first_frame_sha256: sha256(initial),
      last_frame_sha256: sha256(final),
      title_zone: { x: 60, y: 26, width: 450, height: 62 },
      text_items: [...new Map([...openingText, ...answerText].map((item) => [item.text, item])).values()],
      og_title: await page.locator('meta[property="og:title"]').getAttribute('content'),
      sources: await sourceManifest(),
    }
    await writeFile(modelPath, `${JSON.stringify(model, null, 2)}\n`)
    await run(process.execPath, [spliceVideoValidator, videoPath, '--poster', posterPath, '--interface-root', root])
    console.log(`OG_PREVIEW_RECORDED ${videoPath} (${videoSize} bytes, ${FRAMES} frames)`)
  } finally {
    await browser?.close()
    await new Promise((resolve) => server.close(resolve))
    await rm(temp, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`OG_PREVIEW_RECORD_FAILED: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
