#!/usr/bin/env node
/** Keep the package's focused OG regression command useful without proof files. */
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const video = join(root, 'public/og/study-v3.mp4')
const model = `${video}.model.json`
const poster = join(root, 'public/og/study-v3.jpg')

function check(videoPath = video, posterPath = poster, modelPath = model) {
  return spawnSync(process.execPath, ['scripts/og-edition/check.mjs', '--video', videoPath, '--model', modelPath, '--poster', posterPath, '--source-root', root], {
    cwd: root,
    encoding: 'utf8',
  })
}

if (!existsSync(video) || !existsSync(model)) {
  console.error('Missing study-v3 assets; run npm run record:og-preview.')
  process.exit(1)
}

const current = check()
if (current.status !== 0) {
  process.stderr.write(current.stdout + current.stderr)
  process.exit(current.status ?? 1)
}

const temp = await mkdtemp(join(tmpdir(), 'medborgarskap-og-regression-'))
try {
  const corrupt = join(temp, 'corrupt.mp4')
  const bytes = Buffer.from(await readFile(video))
  bytes[Math.max(0, bytes.length - 64)] ^= 0x01
  await writeFile(corrupt, bytes)
  const corruptCheck = check(corrupt)
  if (corruptCheck.status === 0 || !/SHA-256|hash/i.test(corruptCheck.stdout + corruptCheck.stderr)) {
    console.error('Expected corrupt clip to fail the provenance hash gate.')
    process.exit(1)
  }

  const corruptPoster = join(temp, 'corrupt.jpg')
  const posterBytes = Buffer.from(await readFile(poster))
  posterBytes[Math.max(0, posterBytes.length - 64)] ^= 0x01
  await writeFile(corruptPoster, posterBytes)
  const posterCheck = check(video, corruptPoster)
  if (posterCheck.status === 0 || !/SHA-256|hash/i.test(posterCheck.stdout + posterCheck.stderr)) {
    console.error('Expected wrong poster to fail the provenance hash gate.')
    process.exit(1)
  }

  const driftModel = join(temp, 'study-v3-drift.model.json')
  const proof = JSON.parse(await readFile(model, 'utf8'))
  const sources = proof.sources
  const sourceKey = sources && typeof sources === 'object' ? Object.keys(sources)[0] : undefined
  if (!sourceKey || typeof sources[sourceKey] !== 'string') {
    console.error('Current OG sidecar has no source hash to mutate.')
    process.exit(1)
  }
  sources[sourceKey] = sources[sourceKey].replace(/^./, (character) => character === '0' ? '1' : '0')
  await writeFile(driftModel, `${JSON.stringify(proof)}\n`)
  const driftCheck = check(video, poster, driftModel)
  if (driftCheck.status === 0 || !/source|drift/i.test(driftCheck.stdout + driftCheck.stderr)) {
    console.error('Expected a source-hash drift to fail the provenance gate.')
    process.exit(1)
  }
  console.log('OG_GATE_REGRESSION_OK')
} finally {
  await rm(temp, { recursive: true, force: true })
}
