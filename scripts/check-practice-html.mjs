#!/usr/bin/env node
/** Check the built practice route for useful, truthful reading order and links. */
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const root = join(new URL('.', import.meta.url).pathname, '..')
const page = join(root, 'dist', 'ovning', 'prov', 'index.html')
if (!existsSync(page)) throw new Error('PRACTICE_HTML_MISSING: run npm run build first')
const html = readFileSync(page, 'utf8')
const text = html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
const need = (value, label) => {
  if (!html.includes(value)) throw new Error(`PRACTICE_HTML_MISSING: ${label}`)
}
const needText = (value, label) => {
  if (!text.includes(value)) throw new Error(`PRACTICE_HTML_MISSING: ${label}`)
}
const order = (first, second, label) => {
  const a = text.indexOf(first)
  const b = text.indexOf(second)
  if (a < 0 || b < 0 || a > b) throw new Error(`PRACTICE_HTML_ORDER: ${label}`)
}

need('href="/provfragor"', 'UHR example link')
need('href="/studieplan"', 'study plan link')
need('rel="canonical" href="https://provamedborgarskap.se/ovning/prov"', 'canonical practice route')
need('Gratis övningsprov utan konto', 'free account-free description')
needText('Välj bland 389 egna övningsfrågor från 13 kapitel', 'source-grounded question count')
needText('Free practice without an account', 'English account-free guidance')
needText('20 frågor, 30 min', '20-question time choice')
needText('40 frågor, 60 min', '40-question time choice')
needText('60 frågor, 90 min', '60-question time choice')
order('Gratis övningsprov inför medborgarskapsprovet', 'Se UHR:s fem exempelfrågor', 'practice heading must precede study links')
order('Välj bland 389 egna övningsfrågor från 13 kapitel', 'Nästa prov', 'practice guidance must precede shared status')

console.log('check-practice-html: practice content precedes status and includes study links, counts and time choices')
