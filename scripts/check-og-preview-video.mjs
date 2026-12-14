#!/usr/bin/env node
/**
 * Read-only acceptance checks for public/og/study-v2.mp4.
 * The checker only uses a disposable system temp directory; it never refreshes
 * a proof, sidecar, poster, or source asset.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { SOURCES } from './og-preview/sources.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_VIDEO = join(root, 'public/og/study-v2.mp4')
const WIDTH = 1200
const HEIGHT = 630
const FPS = 30
const FRAMES = 150
const MAX_VIDEO_BYTES = 512 * 1024
const MAX_POSTER_BYTES = 150 * 1024

function sha256(data) {
  return createHash('sha256').update(data).digest('hex')
}

function run(command, args) {
  return spawnSync(command, args, { encoding: 'utf8' })
}

function parseArgs(argv) {
  const value = (name, fallback) => {
    const index = argv.indexOf(name)
    return index === -1 ? fallback : argv[index + 1]
  }
  const video = resolve(value('--video', DEFAULT_VIDEO))
  return {
    video,
    model: resolve(value('--model', `${video}.model.json`)),
    poster: resolve(value('--poster', join(dirname(video), 'study-v2.png'))),
    sourceRoot: resolve(value('--source-root', root)),
  }
}

function luma(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

function meanLumaDifference(a, b, region = null) {
  const x = region?.x ?? 0
  const y = region?.y ?? 0
  const width = region?.width ?? WIDTH
  const height = region?.height ?? HEIGHT
  let total = 0
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      const i = (row * WIDTH + column) * 4
      total += Math.abs(luma(a[i], a[i + 1], a[i + 2]) - luma(b[i], b[i + 1], b[i + 2]))
    }
  }
  return total / (width * height)
}

async function rgba(path) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.width !== WIDTH || info.height !== HEIGHT) throw new Error(`${path} is ${info.width}x${info.height}`)
  return data
}

function check(condition, message, problems) {
  if (!condition) problems.push(message)
}

export async function verifySources(sourceRoot, sources, required = SOURCES) {
  const problems = []
  if (!sources || typeof sources !== 'object' || Array.isArray(sources)) return ['sources is missing or invalid']
  for (const sourcePath of required) {
    if (!Object.hasOwn(sources, sourcePath)) problems.push(`source unrecorded: ${sourcePath}`)
  }
  for (const [sourcePath, expectedHash] of Object.entries(sources)) {
    if (typeof sourcePath !== 'string' || typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/.test(expectedHash)) {
      problems.push(`invalid source manifest entry ${String(sourcePath)}`)
      continue
    }
    if (isAbsolute(sourcePath) || sourcePath.split(/[\\/]/).includes('..')) {
      problems.push(`source path escapes root: ${sourcePath}`)
      continue
    }
    const file = resolve(sourceRoot, sourcePath)
    if (!file.startsWith(`${sourceRoot}/`) && file !== sourceRoot) {
      problems.push(`source path escapes root: ${sourcePath}`)
      continue
    }
    if (!existsSync(file)) {
      problems.push(`source missing: ${sourcePath}`)
      continue
    }
    if (sha256(await readFile(file)) !== expectedHash) problems.push(`source drift: ${sourcePath}`)
  }
  return problems
}

async function decodeFrames(video, directory) {
  const extraction = run('ffmpeg', ['-v', 'error', '-xerror', '-i', video, join(directory, 'frame-%04d.png')])
  if (extraction.status !== 0) throw new Error(`ffmpeg decode failed: ${extraction.stderr.trim().slice(-600)}`)
  return (await readdir(directory)).filter((name) => name.endsWith('.png')).sort()
}

async function checkCandidate({ video, model: modelPath, poster, sourceRoot }) {
  const problems = []
  check(existsSync(video), `missing video ${video}`, problems)
  check(existsSync(modelPath), `missing model ${modelPath}`, problems)
  check(existsSync(poster), `missing poster ${poster}`, problems)
  if (problems.length) return problems

  let model
  try {
    model = JSON.parse(await readFile(modelPath, 'utf8'))
  } catch (error) {
    return [`invalid model JSON: ${error instanceof Error ? error.message : String(error)}`]
  }
  const videoBytes = await readFile(video)
  const posterBytes = await readFile(poster)
  check(model.schema === 'splice-84-link-preview-pattern-a/v1', 'unexpected model schema', problems)
  check(model.pattern === 'A', 'model is not Pattern A', problems)
  check(model.verified === true, 'model is not verified', problems)
  check(model.sha256 === sha256(videoBytes), 'video SHA-256 does not match model', problems)
  check(model.poster?.sha256 === sha256(posterBytes), 'poster SHA-256 does not match model', problems)
  check(model.interface_root === '.', 'interface_root must be project-relative .', problems)
  check(typeof model.action === 'string' && model.action.includes('D (21 län)') && model.action.includes('reset'), 'model action is incomplete', problems)
  check(model.compositor?.width === WIDTH * 2 && model.compositor?.height === HEIGHT * 2 && model.compositor?.device_scale_factor === 2, 'model compositor dimensions are invalid', problems)
  check(model.compositor?.fps === FPS && model.compositor?.frames === FRAMES, 'model compositor timing is invalid', problems)
  check(model.first_frame_sha256 === model.last_frame_sha256, 'lossless endpoint hashes differ', problems)
  check(typeof model.og_title === 'string' && model.og_title === 'Medborgarskapsprovet: gratis övningsfrågor och studiehjälp', 'og:title is missing or incorrect', problems)
  check(Array.isArray(model.text_items) && model.text_items.length > 0 &&
    model.text_items.every((item) => typeof item.text === 'string' && item.px >= 28),
  'rendered text must have a cap height of at least 28px', problems)
  const sourceProblems = await verifySources(sourceRoot, model.sources)
  problems.push(...sourceProblems)

  const probe = run('ffprobe', [
    '-v', 'error', '-show_entries',
    'stream=codec_name,codec_type,width,height,pix_fmt,avg_frame_rate,r_frame_rate,color_space,color_transfer,color_primaries,color_range:format=size',
    '-of', 'json', video,
  ])
  if (probe.status !== 0) return [...problems, `ffprobe failed: ${probe.stderr.trim().slice(-600)}`]
  const report = JSON.parse(probe.stdout)
  const streams = report.streams ?? []
  const videoStreams = streams.filter((stream) => stream.codec_type === 'video')
  const audioStreams = streams.filter((stream) => stream.codec_type === 'audio')
  const stream = videoStreams[0]
  check(videoStreams.length === 1, `video stream count ${videoStreams.length}, expected 1`, problems)
  check(audioStreams.length === 0, `audio stream count ${audioStreams.length}, expected 0`, problems)
  if (stream) {
    check(stream.codec_name === 'h264', `codec ${stream.codec_name}, expected h264`, problems)
    check(stream.width === WIDTH && stream.height === HEIGHT, `dimensions ${stream.width}x${stream.height}`, problems)
    check(stream.pix_fmt === 'yuv420p', `pixel format ${stream.pix_fmt}`, problems)
    check(stream.avg_frame_rate === '30/1' && stream.r_frame_rate === '30/1', `frame rate ${stream.avg_frame_rate}/${stream.r_frame_rate}`, problems)
    check(stream.color_space === 'bt709' && stream.color_transfer === 'bt709' && stream.color_primaries === 'bt709', 'BT.709 colour tags are incomplete', problems)
    check(stream.color_range === 'tv', `colour range ${stream.color_range}`, problems)
  }
  check(statSync(video).size <= MAX_VIDEO_BYTES, `video exceeds ${MAX_VIDEO_BYTES} bytes`, problems)
  check(statSync(poster).size <= MAX_POSTER_BYTES, `poster exceeds ${MAX_POSTER_BYTES} bytes`, problems)
  const moov = videoBytes.indexOf(Buffer.from('moov'))
  const mdat = videoBytes.indexOf(Buffer.from('mdat'))
  check(moov >= 0 && mdat >= 0 && moov < mdat, 'MP4 is not fast-start (moov must precede mdat)', problems)

  let posterMeta
  try {
    posterMeta = await sharp(poster).metadata()
  } catch (error) {
    problems.push(`poster cannot be read: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (posterMeta) check(posterMeta.width === WIDTH && posterMeta.height === HEIGHT, `poster dimensions ${posterMeta.width}x${posterMeta.height}`, problems)

  const frameDir = await mkdtemp(join(tmpdir(), 'medborgarskap-og-check-'))
  try {
    const frames = await decodeFrames(video, frameDir)
    check(frames.length === FRAMES, `frame count ${frames.length}, expected ${FRAMES}`, problems)
    if (frames.length) {
      const first = await rgba(join(frameDir, frames[0]))
      const last = await rgba(join(frameDir, frames[frames.length - 1]))
      const posterRgba = await rgba(poster)
      check(meanLumaDifference(first, posterRgba) < 3, 'poster differs from decoded first frame', problems)
      check(meanLumaDifference(first, last) < 1.5, 'decoded loop seam exceeds 1.5 luma MAD', problems)
      let peakChange = 0
      for (const name of frames) {
        const current = await rgba(join(frameDir, name))
        peakChange = Math.max(peakChange, meanLumaDifference(first, current))
        if (model.title_zone) {
          const zone = model.title_zone
          const validZone = Number.isInteger(zone.x) && Number.isInteger(zone.y) && Number.isInteger(zone.width) && Number.isInteger(zone.height) &&
            zone.x >= 0 && zone.y >= 0 && zone.width > 0 && zone.height > 0 && zone.x + zone.width <= WIDTH && zone.y + zone.height <= HEIGHT
          check(validZone, 'invalid title zone', problems)
          if (validZone) check(meanLumaDifference(first, current, zone) < 0.5, `title zone changes in ${name}`, problems)
        }
      }
      check(peakChange > 0.5, 'decoded clip has no visible interface action', problems)
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error))
  } finally {
    await rm(frameDir, { recursive: true, force: true })
  }
  return problems
}

export async function main(argv = process.argv.slice(2)) {
  const problems = await checkCandidate(parseArgs(argv))
  if (problems.length) {
    console.error('OG_PREVIEW_CHECK_FAILED')
    for (const problem of problems) console.error(`- ${problem}`)
    return 1
  }
  console.log('OG_PREVIEW_CHECK_OK')
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error(`OG_PREVIEW_CHECK_FAILED\n- ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
}
