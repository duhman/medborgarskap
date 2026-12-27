#!/usr/bin/env node
/** Check what search visitors and crawlers receive before hydration. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

function page(path) {
  const html = readFileSync(new URL('../dist/' + path + 'index.html', import.meta.url), 'utf8')
  return new JSDOM(html).window.document
}

const home = page('')
const practice = page('ovning/prov/')
const main = practice.querySelector('main')
const status = practice.querySelector('aside[aria-label="Provstatus"]')
assert.ok(main && status && (main.compareDocumentPosition(status) & 4), 'Practice must precede the status')
assert.match(main.querySelector('h1').textContent, /Gratis övningsprov inför medborgarskapsprovet/)
assert.match(practice.title, /Gratis övningsprov/)
assert.equal(practice.querySelector('link[rel="canonical"]').href, 'https://provamedborgarskap.se/ovning/prov')
assert.match(practice.querySelector('meta[name="description"]').content, /Gratis övningsprov utan konto/)
assert.match(main.querySelector('[lang="en"]').textContent, /Free practice without an account/)
assert.ok(main.querySelector('a[href="/provfragor"]'))
assert.ok(main.querySelector('a[href="/studieplan"]'))
assert.match(main.textContent, /389 egna övningsfrågor från 13 kapitel/)
const choices = main.querySelectorAll('section[aria-labelledby="size-heading"] button')
assert.deepEqual([...choices].map((button) => button.textContent.replace(/\s/g, '')), [
  '20frågor,30min', '40frågor,60min', '60frågor,90min',
])

const links = home.querySelectorAll('main .study-list a[href="/ovning/prov"]')
assert.equal(links.length, 1)
assert.match(links[0].textContent, /[Gg]ratis övningsprov/)
const listing = 'https://chatgpt.com/plugins/plugin_asdk_app_6ade10efb1c081918b034537ecffb334'
for (const doc of [home, page('om/')]) {
  const action = doc.querySelector('main a[href="' + listing + '"]')
  assert.ok(action?.relList.contains('noreferrer'), 'Use the public listing without sending a referrer')
}
assert.match(home.querySelector('.study-resources').textContent, /Vilka är UHR:s fem exempelfrågor/)
console.log('Verified practice order, exam choices, public study links and ChatGPT discovery')
