import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'

// The card poster is a frame from the video. App icons share the SVG masthead mark.
const icon = (size) => sharp('public/favicon.svg', { density: 540 }).resize(size, size).png().toBuffer()
const [small, touch] = await Promise.all([icon(32), icon(180)])
await writeFile('public/favicon.png', small)
await writeFile('public/apple-touch-icon.png', touch)

// ICO directory with a single lossless 32-bit PNG entry for older readers.
const header = Buffer.from([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0])
header.writeUInt32LE(small.length, 14)
await writeFile('public/favicon.ico', Buffer.concat([header, small]))
