import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { verifySources } from '../check-og-preview-video.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const video = join(root, 'public/og/study-v2.mp4')
const poster = join(root, 'public/og/study-v2.png')
const model = `${video}.model.json`
const oldProofDirectory = join(root, 'scripts/og-preview/proof')

function runCheck(videoPath = video) {
  return spawnSync(process.execPath, [
    'scripts/check-og-preview-video.mjs', '--video', videoPath, '--poster', poster, '--model', model,
  ], { cwd: root, encoding: 'utf8' })
}

describe('check:og-preview', () => {
  it('passes the shipped Pattern A capture without recreating a proof directory', () => {
    if (!existsSync(video)) return
    expect(existsSync(oldProofDirectory)).toBe(false)
    const result = runCheck()
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain('OG_PREVIEW_CHECK_OK')
    expect(existsSync(oldProofDirectory)).toBe(false)
  }, 120_000)

  it('fails a corrupt clip against its recorded SHA-256', async () => {
    if (!existsSync(video)) return
    const temp = await mkdtemp(join(tmpdir(), 'medborgarskap-og-corrupt-'))
    try {
      const corrupt = join(temp, 'study-v2-corrupt.mp4')
      const bytes = Buffer.from(await readFile(video))
      bytes[Math.max(0, bytes.length - 64)] ^= 0x01
      await writeFile(corrupt, bytes)
      const result = runCheck(corrupt)
      expect(result.status).not.toBe(0)
      expect(result.stdout + result.stderr).toMatch(/video SHA-256 does not match model/)
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  }, 120_000)

  it('rejects a proof that omits an interface source', async () => {
    const { sources } = JSON.parse(await readFile(model, 'utf8'))
    delete sources['src/components/SampleQuestion.tsx']
    expect(await verifySources(root, sources)).toContain('source unrecorded: src/components/SampleQuestion.tsx')
  })

  it('detects an interface source that drifted after capture', async () => {
    const temp = await mkdtemp(join(tmpdir(), 'medborgarskap-og-source-'))
    try {
      const source = join(temp, 'sample.tsx')
      await writeFile(source, 'first capture source')
      const hash = createHash('sha256').update('first capture source').digest('hex')
      expect(await verifySources(temp, { 'sample.tsx': hash }, ['sample.tsx'])).toEqual([])
      await writeFile(source, 'changed after capture')
      expect(await verifySources(temp, { 'sample.tsx': hash }, ['sample.tsx'])).toEqual(['source drift: sample.tsx'])
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })
})
