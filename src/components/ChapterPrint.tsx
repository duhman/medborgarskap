import { chapterPrints, printUrl } from '../content/chapterPrints'

export function ChapterPrint({ slug, thumbnail = false }: { slug: string; thumbnail?: boolean }) {
  const print = chapterPrints.get(slug)
  if (!print) return null

  const widths = thumbnail ? [72, 144] : [384, 768, 1536]
  const sizes = thumbnail ? '72px' : '(max-width: 48rem) calc(100vw - 2rem), 46rem'
  const candidates = (format: string, name = print.file) =>
    widths.map((width) => `${printUrl(`${name}-${width}.${format}`)} ${width}w`).join(', ')

  return (
    <picture className={thumbnail ? 'block size-18 shrink-0' : 'my-2 block w-full'}>
      <source
        media="(prefers-color-scheme: dark)"
        type="image/webp"
        srcSet={candidates('webp', `${print.file}-dark`)}
        sizes={sizes}
      />
      {/* No AVIF: lossless AVIF is 5 to 6 times larger for these flat inks, and every browser that
          reads it also reads WebP. */}
      <source type="image/webp" srcSet={candidates('webp')} sizes={sizes} />
      <img
        className={thumbnail ? 'block size-full' : 'block aspect-[736/300] h-auto w-full object-cover'}
        src={printUrl(`${print.file}-${thumbnail ? 72 : 768}.jpg`)}
        srcSet={candidates('jpg')}
        sizes={sizes}
        width={thumbnail ? 72 : 736}
        height={thumbnail ? 72 : 300}
        alt={thumbnail ? '' : print.alt}
        loading={thumbnail && slug !== 'landet-sverige' ? 'lazy' : 'eager'}
      />
    </picture>
  )
}
