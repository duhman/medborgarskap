import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { chapterPrints } from '../content/chapterPrints'
import { ChapterPrint } from './ChapterPrint'

const files = Object.keys(import.meta.glob('../assets/chapter-prints/*')).map((path) => path.split('/').at(-1)!)

/** Each candidate as [file name, width], per source. Vitest serves the files unhashed. */
function sources(slug: string, thumbnail: boolean) {
  const html = renderToStaticMarkup(createElement(ChapterPrint, { slug, thumbnail }))
  const candidates = (srcSet: string) =>
    srcSet.split(', ').map((candidate) => {
      const [url, width] = candidate.split(' ')
      return [url.split('/').at(-1)!.split('?')[0], width]
    })
  const [dark, light, jpg] = [...html.matchAll(/srcSet="([^"]+)"/gi)].map(([, srcSet]) => candidates(srcSet))
  const [src] = candidates(html.match(/ src="([^"]+)"/)![1])[0]
  return { html, dark, light, jpg, src }
}

it.each([...chapterPrints].flatMap(([slug, { file }]) => [[slug, file, true], [slug, file, false]] as const))(
  'offers %s (%s, thumbnail %s) in light, dark and JPEG at every width',
  (slug, file, thumbnail) => {
    const widths = thumbnail ? [72, 144] : [384, 768, 1536]
    const { html, dark, light, jpg, src } = sources(slug, thumbnail)
    expect(html).toMatch(/<source media="\(prefers-color-scheme: dark\)"/)
    expect(dark).toEqual(widths.map((w) => [`${file}-dark-${w}.webp`, `${w}w`]))
    expect(light).toEqual(widths.map((w) => [`${file}-${w}.webp`, `${w}w`]))
    expect(jpg).toEqual(widths.map((w) => [`${file}-${w}.jpg`, `${w}w`]))
    expect(src).toBe(`${file}-${thumbnail ? 72 : 768}.jpg`)
  },
)

it('uses every print file, and only files that exist', () => {
  const used = [...chapterPrints.keys()].flatMap((slug) =>
    [true, false].flatMap((thumbnail) => {
      const { dark, light, jpg } = sources(slug, thumbnail)
      return [...dark, ...light, ...jpg].map(([name]) => name)
    }),
  )
  expect(used.sort()).toEqual(files.sort())
})
