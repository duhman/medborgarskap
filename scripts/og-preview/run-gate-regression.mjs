#!/usr/bin/env node
/** Keep the package's focused OG regression command useful without proof files. */
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const video = join(root, 'public/og/study-v2.mp4')
const model = `${video}.model.json`
const poster = join(root, 'public/og/study-v2.png')

function check(videoPath, modelPath) {
  return spawnSync(process.execPath, ['scripts/check-og-preview-video.mjs', '--video', videoPath, '--model', modelPath, '--poster', poster], {
    cwd: root,
    encoding: 'utf8',
  })
}

if (!existsSync(video) || !existsSync(model)) {
  console.error('Missing study-v2 assets; run npm run record:og-preview after a production build.')
  process.exit(1)
}

const current = check(video, model)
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
  const corruptCheck = check(corrupt, model)
  if (corruptCheck.status === 0 || !/SHA-256/.test(corruptCheck.stdout + corruptCheck.stderr)) {
    console.error('Expected corrupt clip to fail the provenance hash gate.')
    process.exit(1)
  }
  console.log('OG_GATE_REGRESSION_OK')
} finally {
  await rm(temp, { recursive: true, force: true })
}
