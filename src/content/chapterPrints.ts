/**
 * Served URL per print file. The build adds a content hash to the name, so browsers and the
 * service worker keep each file for good and a redrawn print gets a new address. Never inlined:
 * the small sizes would otherwise add every variant to the page and its script.
 */
const urls = import.meta.glob<string>('../assets/chapter-prints/*', {
  eager: true,
  query: '?no-inline',
  import: 'default',
})

export const printUrl = (file: string) => urls[`../assets/chapter-prints/${file}`]

export const chapterPrints = new Map([
  ['landet-sverige', { file: 'malmtag', alt: 'Ett rött lok drar godsvagnar genom skog och fjäll.' }],
  ['valfardssamhallet', { file: 'vantrum', alt: 'Solljus faller på tre röda stolar i ett väntrum.' }],
  ['traditioner-och-hogtider', { file: 'midsommar', alt: 'En blomsterklädd midsommarstång på en äng.' }],
])
