import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const config = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'))

// Every alias host must 308 to the primary origin, including the bare root.
// Without an explicit "/" rule Vercel served the legacy host's home page with
// a 200, which Search Console reports as "Alternate page with proper canonical tag".
describe('vercel host redirects', () => {
  for (const host of ['medborgarskap.adrianmarten.net', 'www.provamedborgarskap.se']) {
    for (const [source, destination] of [
      ['/', 'https://provamedborgarskap.se/'],
      ['/:path*', 'https://provamedborgarskap.se/:path*'],
    ]) {
      it(`redirects ${host}${source}`, () => {
        expect(config.redirects).toContainEqual({
          source,
          has: [{ type: 'host', value: host }],
          destination,
          permanent: true,
        })
      })
    }
  }
})
