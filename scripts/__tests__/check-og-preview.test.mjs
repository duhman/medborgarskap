import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const video = join(root, 'public/og/study-v3.mp4')
const poster = join(root, 'public/og/study-v3.jpg')
const model = `${video}.model.json`

function runCheck(videoPath = video, posterPath = poster, modelPath = model) {
  return spawnSync(process.execPath, [
    'scripts/og-edition/check.mjs', '--video', videoPath, '--poster', posterPath, '--model', modelPath, '--source-root', root,
  ], { cwd: root, encoding: 'utf8' })
}

describe('check:og-preview', () => {
  it('passes the shipped Pattern B card', () => {
    if (!existsSync(video)) return
    const result = runCheck()
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain('OG_PREVIEW_CHECK_OK')
  }, 120_000)

  it('fails a corrupt clip against its recorded SHA-256', async () => {
    if (!existsSync(video)) return
    const temp = await mkdtemp(join(tmpdir(), 'medborgarskap-og-corrupt-'))
    try {
      const corrupt = join(temp, 'study-v3-corrupt.mp4')
      const bytes = Buffer.from(await readFile(video))
      bytes[Math.max(0, bytes.length - 64)] ^= 0x01
      await writeFile(corrupt, bytes)
      const result = runCheck(corrupt)
      expect(result.status).not.toBe(0)
      expect(result.stdout + result.stderr).toMatch(/SHA-256|hash/i)
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  }, 120_000)

  it('fails a wrong poster and a source hash drift', async () => {
    if (!existsSync(video)) return
    const temp = await mkdtemp(join(tmpdir(), 'medborgarskap-og-source-'))
    try {
      const corruptPoster = join(temp, 'study-v3-corrupt.jpg')
      const posterBytes = Buffer.from(await readFile(poster))
      posterBytes[Math.max(0, posterBytes.length - 64)] ^= 0x01
      await writeFile(corruptPoster, posterBytes)
      const wrongPoster = runCheck(video, corruptPoster)
      expect(wrongPoster.status).not.toBe(0)
      expect(wrongPoster.stdout + wrongPoster.stderr).toMatch(/SHA-256|hash/i)

      const driftModel = join(temp, 'study-v3-drift.model.json')
      const proof = JSON.parse(await readFile(model, 'utf8'))
      const sourceKey = proof.sources && typeof proof.sources === 'object' ? Object.keys(proof.sources)[0] : undefined
      expect(sourceKey).toBeTruthy()
      expect(typeof proof.sources[sourceKey]).toBe('string')
      proof.sources[sourceKey] = proof.sources[sourceKey].replace(/^./, (character) => character === '0' ? '1' : '0')
      await writeFile(driftModel, `${JSON.stringify(proof)}\n`)
      const sourceDrift = runCheck(video, poster, driftModel)
      expect(sourceDrift.status).not.toBe(0)
      expect(sourceDrift.stdout + sourceDrift.stderr).toMatch(/source|drift/i)
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })
})
