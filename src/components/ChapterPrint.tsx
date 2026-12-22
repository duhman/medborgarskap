import { chapterPrints } from '../content/chapterPrints'

export function ChapterPrint({ slug, thumbnail = false }: { slug: string; thumbnail?: boolean }) {
  const print = chapterPrints.get(slug)
  if (!print) return null

  const base = `/chapter-prints/${print.file}`
  const widths = thumbnail ? [72, 144] : [384, 768, 1536]
  const sizes = thumbnail ? '72px' : '(max-width: 48rem) calc(100vw - 2rem), 46rem'
  const candidates = (format: string, prefix = base) =>
    widths.map((width) => `${prefix}-${width}.${format} ${width}w`).join(', ')

  return (
    <picture className={thumbnail ? 'block size-18 shrink-0' : 'my-2 block w-full'}>
      <source
        media="(prefers-color-scheme: dark)"
        type="image/webp"
        srcSet={candidates('webp', `${base}-dark`)}
        sizes={sizes}
      />
      {/* Lossless WebP is smaller than lossless AVIF for these flat inks. */}
      <source type="image/webp" srcSet={candidates('webp')} sizes={sizes} />
      <source type="image/avif" srcSet={candidates('avif')} sizes={sizes} />
      <img
        className={thumbnail ? 'block size-full' : 'block aspect-[736/300] h-auto w-full object-cover'}
        src={`${base}-${thumbnail ? 72 : 768}.jpg`}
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
