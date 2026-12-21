#!/usr/bin/env node
/**
 * End-to-end smoke test of the production build on a phone and a desktop viewport.
 *
 * - Every sitemap route: loads without console errors (hydration mismatches included), shows its h1,
 *   and has no horizontal scroll.
 * - Main flows: start studying from home, answer a chapter question, mixed practice, the mistakes
 *   list, continuing an unfinished quiz, reopening a visited chapter offline, the "do I need the test" checklist surviving a reload, and client-side navigation into a
 *   chapter whose questions load on demand.
 *
 * Run via npm run check:all against the per-route static server. Vite preview
 * returns the home page for every route. Set CHROMIUM_PATH to use a preinstalled Chrome.
 * Fails with E2E_FAILED and a list of problems.
 */
import { mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chromium, devices } from 'playwright'
import { getA11yRoutes } from './a11y-routes.mjs'
import { secureChromiumLaunchOptions } from './playwright-launch.mjs'

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4173'
const problems = []
const fail = (msg) => problems.push(msg)

const viewports = {
  mobile: { ...devices['Pixel 7'] },
  desktop: { viewport: { width: 1366, height: 900 } },
}

function watchConsole(page, label) {
  page.on('console', (msg) => {
    // Analytics may be blocked or unconfigured locally; everything else counts.
    if (msg.type() === 'error' && !/posthog/i.test(msg.text() + (msg.location().url ?? ''))) {
      fail(`${label}: console error: ${msg.text().slice(0, 300)}`)
    }
  })
  page.on('pageerror', (err) => fail(`${label}: page error: ${err.message.slice(0, 300)}`))
  page.on('requestfailed', (req) => {
    // ERR_ABORTED is a request cancelled by navigation, not a failure.
    if (req.url().startsWith(BASE_URL) && req.failure()?.errorText !== 'net::ERR_ABORTED') fail(`${label}: request failed: ${req.url()} (${req.failure()?.errorText})`)
  })
}

const chapterSlugs = getA11yRoutes()
  .filter((route) => route.startsWith('/kapitel/'))
  .map((route) => route.split('/').pop())

async function expectChapterFiles(page, label, expected) {
  const paths = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname))
  const loaded = chapterSlugs.filter((slug) => paths.some((path) => path.startsWith(`/assets/${slug}-`) && path.endsWith('.js')))
  if (loaded.join() !== expected.join()) {
    fail(`${label}: expected chapter files [${expected}], loaded [${loaded}]`)
  }
}

async function checkFirstVisitOffline(browser) {
  const context = await browser.newContext(viewports.mobile)
  const page = await context.newPage()
  await page.goto(BASE_URL + '/kapitel/landet-sverige', { waitUntil: 'networkidle' })
  await page.waitForFunction(async () => {
    const assets = performance.getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => name.startsWith(location.origin + '/assets/'))
    if (!assets.length || !navigator.serviceWorker.controller) return false
    return (await Promise.all([location.href, ...assets].map((url) => caches.match(url)))).every(Boolean)
  }, null, { timeout: 10000 })
  await context.setOffline(true)
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^Börja med \d+\s*ord$/ }).click()
  await page.getByRole('button', { name: 'Visa vad det betyder' }).waitFor()
  await context.close()
}

async function checkPagesWithoutScripts(browser) {
  const context = await browser.newContext({ ...viewports.mobile, javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(BASE_URL + '/kapitel/landet-sverige')
  const audio = page.locator('.chapter-audio')
  await audio.locator('audio[controls]').waitFor()
  if (await audio.locator('button:visible, input:visible, select:visible').count()) {
    fail('chapter without JavaScript: inactive custom controls shown next to the native player')
  }
  await page.goto(BASE_URL + '/integritet')
  const choices = page.locator('input[name="statistik"]')
  if (await choices.count() !== 2 || await page.locator('input[name="statistik"]:enabled').count()) {
    fail('privacy without JavaScript: analytics choices must stay disabled until they can be saved')
  }
  await context.close()
}

async function checkStudyNavigation(browser) {
  const page = await browser.newPage(viewports.desktop)
  await page.goto(BASE_URL + '/', { waitUntil: 'networkidle' })
  const title = page.locator('main h1')
  const fontSize = () => title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  const desktop = await fontSize()
  await page.setViewportSize({ width: 768, height: 900 })
  if ((await fontSize()) > desktop) fail('tablet heading exceeds desktop size')
  const chapterLinks = page.locator('section[aria-labelledby="chapters-heading"] a[href="/kapitel"]')
  if (await chapterLinks.count() !== 1) fail('chapter preview should link to the full book once')
  await page.goto(BASE_URL + '/ovning/landet-sverige', { waitUntil: 'networkidle' })
  const current = page.locator('header nav a[aria-current]')
  if (await current.count() !== 1 || (await current.textContent()) !== 'Övningar') {
    fail('chapter quiz is missing its active navigation section')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
  const answer = page.getByRole('button', { name: 'Svara', exact: true })
  const resized = await answer.evaluate((button) => {
    const label = document.createRange()
    label.selectNodeContents(button)
    return {
      lines: label.getClientRects().length,
      position: getComputedStyle(button.parentElement).position,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }
  })
  if (resized.lines !== 1 || resized.position === 'sticky' || resized.overflow) {
    fail(`quiz at 200% text: answer control should reflow without covering the answers (${JSON.stringify(resized)})`)
  }
  await page.close()
}

async function checkRoutes(browser, name) {
  const context = await browser.newContext(viewports[name])
  const page = await context.newPage()
  for (const route of getA11yRoutes()) {
    const label = `${name} ${route}`
    watchConsole(page, label)
    const res = await page.goto(BASE_URL + route, { waitUntil: 'networkidle' })
    if (!res?.ok()) fail(`${label}: HTTP ${res?.status()}`)
    if (['/', '/kapitel', '/ovning/mina-fel', '/ovning/sparade'].includes(route)) {
      await expectChapterFiles(page, label, [])
    } else if (route.startsWith('/kapitel/')) {
      await expectChapterFiles(page, label, [route.split('/').pop()])
    }
    const h1 = await page.locator('main h1').first().textContent().catch(() => null)
    if (!h1?.trim()) fail(`${label}: no h1`)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (overflow > 1) fail(`${label}: horizontal scroll of ${overflow}px`)
    if (await page.getByText('Laddar…').count()) fail(`${label}: stuck on loading`)
    page.removeAllListeners('console')
    page.removeAllListeners('pageerror')
    page.removeAllListeners('requestfailed')
  }
  await context.close()
}

async function checkMissingRoutes(browser, name) {
  const context = await browser.newContext(viewports[name])
  const page = await context.newPage()
  page.on('pageerror', (error) => fail(`${name} missing route: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource.*404/.test(message.text())) {
      fail(`${name} missing route: ${message.text().slice(0, 300)}`)
    }
  })
  for (const route of ['/does-not-exist', '/kapitel/does-not-exist', '/ovning/does-not-exist']) {
    const response = await page.goto(BASE_URL + route, { waitUntil: 'networkidle' })
    if (response?.status() !== 404) fail(`${name} ${route}: expected HTTP 404`)
    await page.getByRole('heading', { level: 1, name: 'Sidan hittades inte' }).waitFor()
    if (!(await page.locator('meta[name="robots"]').getAttribute('content'))?.includes('noindex')) {
      fail(`${name} ${route}: missing noindex`)
    }
    await page.getByRole('main').getByRole('link', { name: /^Alla kapitel/ }).click()
    await page.waitForURL('**/kapitel')
    await page.waitForFunction(
      () => document.querySelector('meta[name="robots"]')?.getAttribute('content') === 'index, follow',
      undefined,
      { timeout: 5000 },
    ).catch(() => fail(`${name}: noindex persisted after leaving 404`))
  }
  await context.close()
}

async function answerCurrent(page, pick = 0) {
  await page.locator('form .mb-choice').nth(pick).click()
  await page.getByRole('button', { name: 'Svara' }).click()
}

async function expectBorderToken(page, locator, token, label) {
  const expected = await page.evaluate((token) => {
    const probe = document.createElement('div')
    probe.style.cssText = `position:absolute;visibility:hidden;border:1px solid var(${token})`
    document.querySelector('.s84').appendChild(probe)
    const color = getComputedStyle(probe).borderTopColor
    probe.remove()
    return color
  }, token)

  await page.mouse.move(0, 0)
  await locator.hover()
  await locator.evaluate((el) =>
    new Promise((resolve) => {
      const finish = () => resolve()
      el.addEventListener('transitionend', finish, { once: true })
      window.setTimeout(finish, 400)
    }),
  )

  const deadline = Date.now() + 3000
  let actual = ''
  let hover = false
  while (Date.now() < deadline) {
    const reading = await locator.evaluate((el) => ({
      actual: getComputedStyle(el).borderTopColor,
      hover: el.matches(':hover'),
    }))
    actual = reading.actual
    hover = reading.hover
    if (actual === expected) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  fail(`${label}: border ${actual}, expected ${expected} for ${token} (hover=${hover})`)
}

async function checkChoiceHoverBorders(browser, name) {
  if (name !== 'desktop') return
  const context = await browser.newContext(viewports[name])
  const page = await context.newPage()
  const label = `${name} choice hover`
  const shotDir = process.env.CHOICE_HOVER_SCREENSHOT_DIR
  if (shotDir) mkdirSync(shotDir, { recursive: true })

  let checkedUnchecked = false
  let graded = false
  for (const pick of [3, 2, 1, 0]) {
    await page.goto(BASE_URL + '/ovning/landet-sverige', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Svara' }).waitFor()
    await page.locator('form .mb-choice').first().waitFor()
    if (!checkedUnchecked) {
      const unchecked = page.locator('form .mb-choice').first()
      await expectBorderToken(page, unchecked, '--s84-ink', `${label} unchecked`)
      if (shotDir) {
        await unchecked.hover()
        await page.screenshot({
          path: `${shotDir}/choice-unchecked-hover-1280.png`,
          fullPage: false,
        })
      }
      checkedUnchecked = true
    }
    await page.locator('form .mb-choice').nth(pick).click()
    await page.getByRole('button', { name: 'Svara' }).click()
    if (await page.locator('form .mb-choice--wrong').count()) {
      graded = true
      break
    }
  }
  if (!graded) fail(`${label}: could not submit a wrong answer`)

  const muted = page.locator('form .mb-choice.mb-choice--muted').first()
  await expectBorderToken(page, muted, '--s84-control-edge', `${label} muted`)
  if (shotDir) {
    await muted.hover()
    await page.screenshot({ path: `${shotDir}/mb-choice-muted-hover-after-1280.png`, fullPage: false })
  }

  const correct = page
    .locator('form .mb-choice.mb-choice--correct')
    .filter({ hasNot: page.locator('input:checked') })
    .first()
  if (!(await correct.count())) fail(`${label}: no unchecked correct row after wrong answer`)
  await expectBorderToken(page, correct, '--s84-ink', `${label} correct unchecked`)
  if (shotDir) {
    await correct.hover()
    await page.screenshot({
      path: `${shotDir}/mb-choice-correct-hover-after-wrong-1280.png`,
      fullPage: false,
    })
  }

  const wrongChecked = page.locator('form .mb-choice.mb-choice--wrong').filter({ has: page.locator('input:checked') }).first()
  if (!(await wrongChecked.count())) fail(`${label}: no checked wrong row after wrong answer`)
  await expectBorderToken(page, wrongChecked, '--s84-signal-text', `${label} wrong checked`)
  if (shotDir) {
    await wrongChecked.hover()
    await page.screenshot({
      path: `${shotDir}/mb-choice-wrong-checked-hover-1280.png`,
      fullPage: false,
    })
  }

  let correctGraded = false
  for (const pick of [0, 1, 2, 3]) {
    await page.goto(BASE_URL + '/ovning/landet-sverige', { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Svara' }).waitFor()
    await page.locator('form .mb-choice').first().waitFor()
    await page.locator('form .mb-choice').nth(pick).click()
    await page.getByRole('button', { name: 'Svara' }).click()
    if (await page.locator('form .mb-choice--wrong').count()) continue
    if (await page.locator('form .mb-choice--correct').count()) {
      correctGraded = true
      break
    }
  }
  if (!correctGraded) fail(`${label}: could not submit a correct answer`)

  const correctChecked = page
    .locator('form .mb-choice.mb-choice--correct')
    .filter({ has: page.locator('input:checked') })
    .first()
  if (!(await correctChecked.count())) fail(`${label}: no checked correct row after correct answer`)
  await expectBorderToken(page, correctChecked, '--s84-ink', `${label} correct checked`)
  if (shotDir) {
    await correctChecked.hover()
    await page.screenshot({
      path: `${shotDir}/mb-choice-correct-checked-hover-1280.png`,
      fullPage: false,
    })
  }

  await context.close()
}

async function checkFlows(browser, name) {
  const context = await browser.newContext(viewports[name])
  const page = await context.newPage()
  watchConsole(page, `${name} flows`)

  // Home → chapter list → chapter (client-side navigation, chapter loads on demand).
  await page.goto(BASE_URL + '/', { waitUntil: 'networkidle' })
  // The ungraded homepage sample is keyboard operable and isolated from real progress.
  const readProgress = () => page.evaluate(() => localStorage.getItem('medborgarskap-progress-v1'))
  const progressBeforeSample = await readProgress()
  await page.locator('[data-answer="B"]').press('Enter')
  await page.locator('[data-sample-result]').filter({ hasText: 'Inte rätt' }).waitFor()
  await page.locator('[data-sample-reset]').press('Enter')
  if (!(await page.locator('[data-answer="A"]:focus').count())) fail(`${name}: no focus after retry`)
  await page.locator('[data-answer="D"]').press('Space')
  await page.locator('[data-sample-result]').filter({ hasText: 'Rätt!' }).waitFor()
  if ((await readProgress()) !== progressBeforeSample) fail(`${name}: sample changed saved progress`)
  await page.getByRole('link', { name: 'Övningar', exact: true }).click()
  await page.locator('#ovningar:focus').waitFor()
  await page.getByRole('link', { name: 'Börja studera' }).click()
  await page.waitForURL('**/kapitel')
  await page.locator('main:focus').waitFor()
  if (await page.locator('meta[property^="og:video"]').count()) fail(`${name}: video followed navigation away from home`)
  await page.locator('main ol a').nth(4).click()
  await page.waitForURL('**/kapitel/lag-och-ratt')
  await page.getByRole('heading', { level: 1, name: 'Lag och rätt' }).waitFor()
  if (!(await page.getByRole('heading', { name: 'Kapitlet på lätt svenska' }).count())) {
    fail(`${name}: chapter page has no summary after client navigation`)
  }

  // Practise: answer one question, see feedback, move on.
  await page.getByRole('link', { name: /Öva direkt/ }).click()
  await page.waitForURL('**/ovning/lag-och-ratt')
  await answerCurrent(page, 0)
  await page.getByRole('button', { name: /Nästa fråga/ }).waitFor()
  const feedback = await page.locator('form').first().textContent()
  if (!/Rätt|Inte rätt/.test(feedback ?? '')) fail(`${name}: no right/wrong feedback after answering`)

  // Leave mid-quiz and come back: the page offers to continue.
  await page.getByRole('button', { name: /Nästa fråga/ }).click()
  await answerCurrent(page, 0)
  await page.locator('[data-brand]').click()
  const resumeLink = page.getByRole('link', { name: /Fortsätt öva/ })
  await resumeLink.waitFor()
  if ((await resumeLink.getAttribute('href')) !== '/ovning/lag-och-ratt') fail(`${name}: home points to the wrong quiz`)
  if (await page.locator('meta[property="og:video"]').count() !== 1) fail(`${name}: no video after navigation to home`)
  await resumeLink.click()
  await page.waitForURL('**/ovning/lag-och-ratt')
  await page.reload({ waitUntil: 'networkidle' })
  const resume = page.getByRole('button', { name: 'Fortsätt där du slutade' })
  // Answering the first question under the offer would overwrite the saved run.
  if (await page.locator('form .mb-choice').count()) fail(`${name}: question shows under the offer to continue`)
  if (await resume.count()) {
    await resume.click()
    if (!(await page.getByText(/Fråga 3 av/).count())) fail(`${name}: continuing did not return to question 3`)
  } else {
    fail(`${name}: no offer to continue an unfinished quiz`)
  }

  // Always pick the last option to get some wrong answers, then finish.
  let checkedSupplementarySource = false
  for (let i = 0; i < 80; i += 1) {
    const next = page.getByRole('button', { name: /Nästa fråga|Visa resultat/ })
    if (await next.count()) {
      await next.first().click()
      continue
    }
    if (!(await page.getByRole('button', { name: 'Svara' }).count())) break
    await answerCurrent(page, 3)
    if (await page.locator('form input[name="k5-q5"]').count()) {
      const citation = page.locator('form figure').filter({
        has: page.locator('a[href*="skarpta-regler-for-unga-lagovertradare_hd01juu41"]'),
      })
      if (await citation.count() !== 1) fail(`${name}: current-law explanation must link its supplementary official source`)
      else {
        if (!(await citation.locator('blockquote').count())) fail(`${name}: supplementary source replaced the primary PDF quote`)
        if (!(await citation.getByRole('link', { name: /Sverige i fokus/ }).count())) fail(`${name}: supplementary source replaced the primary PDF link`)
        if (!/kontrollerad\s+\d{4}-\d{2}-\d{2}/.test(await citation.textContent() ?? '')) fail(`${name}: supplementary source has no reviewed date`)
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fail(`${name}: supplementary evidence causes horizontal scroll`)
      }
      checkedSupplementarySource = true
    }
  }
  if (!checkedSupplementarySource) fail(`${name}: supplementary evidence flow was not exercised`)
  if (!(await page.locator('#quiz-result').count())) fail(`${name}: no result screen`)

  // Mistakes list now has questions.
  await page.goto(BASE_URL + '/ovning/mina-fel', { waitUntil: 'networkidle' })
  if (await page.getByText('Du har inga sparade fel').count()) fail(`${name}: mistakes not saved`)

  // Progress shows on the chapter list.
  await page.goto(BASE_URL + '/kapitel', { waitUntil: 'networkidle' })
  if (!(await page.getByText(/kapitel övade/).count())) fail(`${name}: progress not shown on chapter list`)

  // Mixed practice starts with 10 questions.
  await page.goto(BASE_URL + '/ovning/blandat', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /10/ }).click()
  if (!(await page.getByText(/Fråga 1 av 10/).count())) fail(`${name}: mixed practice did not start`)
  // A mixed quiz left half way comes back with the same questions.
  await answerCurrent(page, 0)
  await page.getByRole('button', { name: /Nästa fråga/ }).click()
  await answerCurrent(page, 0)
  await page.reload({ waitUntil: 'networkidle' })
  const mixedResume = page.getByRole('button', { name: 'Fortsätt där du slutade' })
  if (await mixedResume.count()) {
    await mixedResume.click()
    if (!(await page.getByText(/Fråga 3 av 10/).count())) fail(`${name}: mixed practice did not continue at question 3`)
  } else {
    fail(`${name}: no offer to continue an unfinished mixed quiz`)
  }

  // Smart practice shows readiness from the answers so far and starts a round.
  await page.goto(BASE_URL + '/ovning/smart', { waitUntil: 'networkidle' })
  if (!(await page.getByText(/frågor sitter säkert/).count())) fail(`${name}: smart practice shows no readiness`)
  if (!(await page.getByText(/att repetera i dag/).count())) fail(`${name}: smart practice shows no due questions`)
  await page.getByRole('button', { name: /10/ }).click()
  if (!(await page.getByText(/Fråga 1 av 10/).count())) fail(`${name}: smart practice did not start`)

  // A study plan is made, survives a reload and ticks off practised chapters.
  await page.goto(BASE_URL + '/studieplan', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^8\s*veckor$/ }).click()
  await page.reload({ waitUntil: 'networkidle' })
  if (!(await page.getByRole('heading', { name: /Vecka 1 av 8/ }).count())) fail(`${name}: study plan not saved`)
  if (!(await page.getByText('Övat', { exact: true }).count())) fail(`${name}: study plan does not tick off practised chapters`)

  // Word cards: flip a card and mark it known.
  await page.goto(BASE_URL + '/kapitel/lag-och-ratt', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^Börja med \d+\s*ord$/ }).click()
  await page.getByRole('button', { name: 'Visa vad det betyder' }).click()
  if (!(await page.getByText(/^English: /).count())) fail(`${name}: word card shows no meaning`)
  await page.getByRole('button', { name: 'Jag kunde det' }).click()
  if (!(await page.getByText(/^1\s*av\s*\d+\s*kan du$/).count())) fail(`${name}: word card not counted as known`)

  // Saved questions: save the graded question, find it on /ovning/sparade, practise it, remove it.
  await page.goto(BASE_URL + '/ovning/landet-sverige', { waitUntil: 'networkidle' })
  await answerCurrent(page, 0)
  await page.getByRole('button', { name: 'Spara frågan' }).click()
  if (!(await page.getByRole('button', { name: 'Sparad, ta bort', pressed: true }).count())) fail(`${name}: bookmark not marked as saved`)
  await page.goto(BASE_URL + '/ovning/sparade', { waitUntil: 'networkidle' })
  await expectChapterFiles(page, `${name} one bookmark`, ['landet-sverige'])
  if (!(await page.getByText(/Du har 1 sparad fråga/).count())) fail(`${name}: saved question not listed`)
  await page.getByRole('button', { name: 'Öva de sparade frågorna' }).click()
  if (!(await page.getByText(/Fråga 1 av 1/).count())) fail(`${name}: saved questions practice did not start`)
  await page.getByRole('button', { name: 'Tillbaka till listan' }).click()
  await page.getByRole('button', { name: /^Ta bort/ }).click()
  if (!(await page.getByText(/Du har inga sparade frågor/).count())) fail(`${name}: saved question not removed`)

  // Removing the bookmark during a saved-questions round keeps the round's question (it used to
  // swap the question under the feedback and crash on the last one).
  await page.goto(BASE_URL + '/ovning/landet-sverige', { waitUntil: 'networkidle' })
  const restart = page.getByRole('button', { name: 'Börja från början' })
  if (await restart.count()) await restart.click()
  await answerCurrent(page, 0)
  await page.getByRole('button', { name: 'Spara frågan' }).click()
  await page.goto(BASE_URL + '/ovning/sparade', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Öva de sparade frågorna' }).click()
  await page.getByRole('button', { name: 'Hoppa över' }).click()
  await page.getByRole('button', { name: 'Sparad, ta bort' }).click()
  if (!(await page.getByText(/Fråga 1 av 1/).count())) fail(`${name}: removing a bookmark mid-round changed the round`)
  await page.getByRole('button', { name: 'Visa resultat' }).click()
  if (!(await page.getByRole('heading', { name: /av 1 rätt/ }).count())) fail(`${name}: saved round shows no result after removing its bookmark`)
  await page.getByRole('button', { name: 'Öva de sparade igen' }).click()
  if (!(await page.getByText(/Du har inga sparade frågor/).count())) fail(`${name}: retry after removing the last bookmark should show the empty list`)

  // Exam simulation: 20 questions with the clock, one answer, a reload keeps the clock and the
  // answer, then hand in early and see a result per chapter without a pass mark.
  await page.goto(BASE_URL + '/ovning/prov', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^20\s*frågor, 30 min$/ }).click()
  if (!(await page.getByText(/Fråga 1 av 20/).count())) fail(`${name}: exam did not start`)
  if (!(await page.getByRole('timer').count())) fail(`${name}: exam shows no clock`)
  await page.locator('fieldset .mb-choice').first().click()
  await page.getByRole('button', { name: 'Nästa' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  if (!(await page.getByText(/Fråga 2 av 20/).count())) fail(`${name}: exam did not continue after reload`)
  if (!(await page.getByText(/1 besvarade/).count())) fail(`${name}: exam answer lost on reload`)
  await page.getByRole('button', { name: 'Lämna in nu' }).click()
  await page.getByRole('button', { name: 'Lämna in och se resultat' }).click()
  if (!(await page.getByRole('heading', { name: /av 20 rätt/ }).count())) fail(`${name}: exam shows no result`)
  if (!(await page.getByText(/19 frågor lämnades obesvarade/).count())) fail(`${name}: exam does not count unanswered`)
  if (!(await page.getByRole('table', { name: 'Rätt per kapitel' }).count())) fail(`${name}: exam shows no per-chapter table`)
  if (!(await page.getByText(/så vi visar ingen/).count())) fail(`${name}: exam result must say no pass mark is shown`)
  if (!(await page.getByText(/15 augusti 2026.*28 av 40/).count())) fail(`${name}: exam result must date the historical trial threshold`)
  if (!(await page.getByText(/inte publicerat någon godkäntgräns för nästa prov/).count())) fail(`${name}: exam result must keep the next threshold unknown`)
  await page.getByRole('button', { name: 'Nytt prov' }).click()
  if (!(await page.getByText(/Dina tidigare prov/).count())) fail(`${name}: exam result not kept in history`)

  // Checklist answers survive a reload.
  await page.goto(BASE_URL + '/behover-jag', { waitUntil: 'networkidle' })
  await page.locator('input[name="age"]').first().check()
  await page.reload({ waitUntil: 'networkidle' })
  if (!(await page.locator('input[name="age"]').first().isChecked())) fail(`${name}: checklist answer lost on reload`)

  // Offline: a visited chapter still opens (service worker), and studying continues.
  await page.goto(BASE_URL + '/kapitel/lag-och-ratt', { waitUntil: 'networkidle' })
  const swReady = await page.evaluate(() =>
    Promise.race([
      navigator.serviceWorker?.ready.then(() => true) ?? false,
      new Promise((resolve) => setTimeout(() => resolve(false), 10_000)),
    ]),
  )
  if (!swReady) fail(`${name}: service worker did not become ready`)
  await page.reload({ waitUntil: 'networkidle' })
  // Requests are expected to fail from here on.
  page.removeAllListeners('console')
  page.removeAllListeners('requestfailed')
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => null)
  const offlineH1 = await page.locator('main h1').first().textContent().catch(() => null)
  if (offlineH1?.trim() !== 'Lag och rätt') fail(`${name}: visited chapter does not open offline (${offlineH1})`)
  await context.setOffline(false)

  await context.close()
}

/** The analytics host the consent check builds with (see check:all). Never a real server. */
const ANALYTICS_HOST = 'posthog.e2e.invalid'

function decodeAnalyticsEvents(request) {
  const body = request.postDataBuffer()
  if (!body) return []
  const data = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body
  const payload = JSON.parse(data.toString())
  return Array.isArray(payload) ? payload : payload.batch ?? [payload]
}

async function checkExerciseAnalytics(page, events) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const expected = []
  async function expectCounts(...added) {
    expected.push(...added)
    const deadline = Date.now() + 5000
    while (events.length < expected.length && Date.now() < deadline) await page.waitForTimeout(50)
    const actual = events.map(({ event, properties }) => properties.exercise_type + '/' + event)
    if (actual.join() !== expected.join()) fail(`Exercise counts: expected ${expected}, got ${actual}`)
  }

  await page.goto(BASE_URL + '/ovning/blandat', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^10\s*frågor$/ }).click()
  await button('Hoppa över').click()
  await button('Nästa fråga').click()
  await expectCounts()
  await answerCurrent(page)
  await expectCounts('practice/exercise_started')
  await page.reload({ waitUntil: 'networkidle' })
  await button('Fortsätt där du slutade').click()
  for (let i = 3; i <= 10; i++) {
    await button('Hoppa över').click()
    if (i < 10) await button('Nästa fråga').click()
  }
  await expectCounts('practice/exercise_completed')
  await button('Visa resultat').click()

  await page.goto(BASE_URL + '/ovning/prov', { waitUntil: 'networkidle' })
  const startExam = page.getByRole('button', { name: /^20\s*frågor, 30 min$/ })
  await startExam.click()
  await expectCounts('mock_exam/exercise_started')
  await page.reload({ waitUntil: 'networkidle' })
  await button('Lämna in nu').click()
  await button('Lämna in och se resultat').click()
  await button('Nytt prov').click()
  await expectCounts()
  await startExam.click()
  for (let i = 1; i <= 20; i++) {
    await page.locator('fieldset .mb-choice').first().click()
    if (i < 20) await button('Nästa').click()
  }
  await button('Lämna in').click()
  await button('Lämna in och se resultat').click()
  await expectCounts('mock_exam/exercise_started', 'mock_exam/exercise_completed')
  await page.goto(BASE_URL + '/integritet', { waitUntil: 'networkidle' })
  await expectCounts()

  const allowed = new Set(['token', '$host', '$geoip_disable', '$ip', '$process_person_profile', 'distinct_id', 'exercise_type'])
  for (const { properties } of events) {
    if (properties.$host !== 'provamedborgarskap.se' || !properties.distinct_id) fail('Exercise event missing host or ID')
    for (const key of Object.keys(properties)) {
      if (!allowed.has(key)) fail(`Unexpected exercise property: ${key}`)
    }
  }
  if (new Set(events.map((e) => e.properties.distinct_id)).size !== events.length) fail('Exercise events reused an ID')
}

/**
 * Consent: nothing goes to the analytics host before a yes or after a no; a yes starts sending;
 * a no deletes the PostHog id. Needs a build with VITE_PUBLIC_POSTHOG_KEY and
 * VITE_PUBLIC_POSTHOG_HOST=https://posthog.e2e.invalid (npm run check:all does that).
 */
async function checkConsent(browser, name) {
  // PostHog deliberately suppresses automated-browser events. This test has a fake
  // analytics endpoint and must exercise its consent path as a human browser without
  // weakening that production bot filter.
  const context = await browser.newContext({
    ...viewports[name],
    userAgent: name === 'mobile'
      ? 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36'
      : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
  })
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => undefined })
  })
  let sent = 0
  let configurationRequests = 0
  const exercises = []
  const analyticsEvents = []
  let eventRequests = 0
  const requests = []
  const diagnostics = []
  await context.route(`https://${ANALYTICS_HOST}/**`, (route) => {
    sent += 1
    const request = route.request()
    requests.push(`${request.method()} ${new URL(request.url()).pathname}`)
    if (/^\/(flags|decide)(\/|$)/.test(new URL(request.url()).pathname)) configurationRequests += 1
    else if (request.method() === 'POST') {
      eventRequests += 1
      try {
        const events = decodeAnalyticsEvents(request)
        analyticsEvents.push(...events)
        exercises.push(...events.filter((e) => e.event.startsWith('exercise_')))
      } catch {
        fail('Could not decode the analytics event body')
      }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  const page = await context.newPage()
  page.on('console', (message) => {
    if (message.type() === 'warning' || message.type() === 'error') diagnostics.push(message.text())
  })
  const quiet = () => page.waitForTimeout(4500) // past the idle-callback start (3 s timeout)

  await page.goto(BASE_URL + '/', { waitUntil: 'networkidle' })
  const banner = page.getByRole('region', { name: 'Får vi räkna besök?' })
  if (!(await banner.count())) {
    console.warn(`${name}: consent check skipped, this build has no analytics key`)
    await context.close()
    return
  }
  await quiet()
  if (sent !== 0) fail(`${name} consent: ${sent} analytics requests before any answer`)

  // On the privacy page itself the banner's link still scrolls to the section.
  await page.goto(BASE_URL + '/integritet', { waitUntil: 'networkidle' })
  await banner.getByRole('link', { name: 'Läs mer' }).click()
  await page.waitForURL(BASE_URL + '/integritet#statistik')
  await page.waitForFunction(() => {
    const top = document.getElementById('statistik')?.getBoundingClientRect().top
    return top !== undefined && window.scrollY > 0 && top > -1 && top < window.innerHeight / 2
  }, null, { timeout: 5_000 }).catch(() => fail(`${name} consent: "Läs mer" on /integritet did not scroll to #statistik`))
  await page.goto(BASE_URL + '/', { waitUntil: 'networkidle' })

  // The banner's link lands on the statistics section, not at the top of the privacy page.
  await banner.getByRole('link', { name: 'Läs mer' }).click()
  await page.waitForURL(BASE_URL + '/integritet#statistik')
  // The URL changes before React has rendered the page, so wait for the scroll.
  await page.waitForFunction(() => {
    const top = document.getElementById('statistik')?.getBoundingClientRect().top
    return top !== undefined && window.scrollY > 0 && top > -1 && top < window.innerHeight / 2
  }, null, { timeout: 5_000 }).catch(() => fail(`${name} consent: "Läs mer" did not scroll to #statistik`))

  // No: the banner goes, the choice survives a reload, still nothing is sent.
  await page.getByRole('button', { name: 'Nej tack' }).click()
  if (!(await page.getByText('Ingen statistik skickas från den här webbläsaren.').count())) fail(`${name} consent: no confirmation after no`)
  await page.reload({ waitUntil: 'networkidle' })
  if (await banner.count()) fail(`${name} consent: banner shown again after no`)
  await quiet()
  if (sent !== 0) fail(`${name} consent: ${sent} analytics requests after no`)

  // Yes on the privacy page starts sending without a reload.
  await page.goto(BASE_URL + '/integritet?utm_source=PRIVATE_CAMPAIGN#PRIVATE_FRAGMENT', { waitUntil: 'networkidle' })
  await page.getByLabel('Ja, skicka statistik').check()
  const eventDeadline = Date.now() + 10_000
  while (eventRequests === 0 && Date.now() < eventDeadline) await page.waitForTimeout(100)
  if (eventRequests === 0) fail(`${name} consent: no analytics events after yes; requests=${JSON.stringify(requests)}; diagnostics=${JSON.stringify(diagnostics.slice(0, 5))}`)
  if (configurationRequests !== 0) fail(`${name} consent: SDK configuration requests bypassed the event privacy filter`)
  const sdkStorage = await page.evaluate(() => ({
    // posthog-js keeps its own yes flag (__ph_opt_in_out_<token>, no identifier) while the answer is yes.
    local: Object.keys(localStorage).filter((key) => /^ph_.+_posthog$/.test(key)),
    session: Object.keys(sessionStorage).filter((key) => key.startsWith('ph_')),
  }))
  if (sdkStorage.local.length || sdkStorage.session.length) fail(`${name} consent: SDK identifier persisted after yes (${JSON.stringify(sdkStorage)})`)
  const savedCampaign = await page.evaluate(() => Object.entries(localStorage)
    .filter(([, value]) => value.includes('PRIVATE_CAMPAIGN'))
    .map(([key]) => key))
  if (savedCampaign.length) fail(`${name} consent: campaign parameters persisted in browser storage (${savedCampaign.join(', ')})`)

  if (name === 'desktop') await checkExerciseAnalytics(page, exercises)

  // Reload with consent, then withdraw before the SDK's default batch would flush.
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByLabel('Ja, skicka statistik').waitFor()

  await page.getByLabel('Nej, skicka ingen statistik').check()
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => /^ph_.+_posthog$/.test(k) || k.startsWith('__ph_opt_in_out')))
  if (left.length) fail(`${name} consent: PostHog storage left in localStorage after no (${left.join(', ')})`)
  // The confirmation under the menu follows the new choice.
  if (await page.getByText('Tack. Statistik skickas från den här webbläsaren.').count()) fail(`${name} consent: banner still says statistics are sent after no`)
  const before = sent
  await quiet()
  if (sent !== before) fail(`${name} consent: queued analytics sent after withdrawal`)
  await page.locator('a[href="/vanliga-fragor"]').first().click()
  await page.waitForURL(BASE_URL + '/vanliga-fragor')
  await quiet()
  if (sent !== before) fail(`${name} consent: ${sent - before} analytics requests after changing to no`)

  // Re-consenting in the same tab must record the page that is already open, then later
  // client-side navigation. This catches a stale opted-out SDK instance that resumes silently.
  await page.locator('a[href="/integritet"]').first().click()
  await page.waitForURL(BASE_URL + '/integritet')
  analyticsEvents.length = 0
  await page.getByLabel('Ja, skicka statistik').check()
  const resumeDeadline = Date.now() + 10_000
  while (!analyticsEvents.some((event) => event.event === '$pageview' && event.properties?.$pathname === '/integritet') && Date.now() < resumeDeadline) await page.waitForTimeout(100)
  if (!analyticsEvents.some((event) => event.event === '$pageview' && event.properties?.$pathname === '/integritet')) fail(`${name} consent: no /integritet pageview after re-consenting in the same tab`)

  await page.locator('a[href="/vanliga-fragor"]').first().click()
  await page.waitForURL(BASE_URL + '/vanliga-fragor')
  const routeDeadline = Date.now() + 10_000
  while (!analyticsEvents.some((event) => event.event === '$pageview' && event.properties?.$pathname === '/vanliga-fragor') && Date.now() < routeDeadline) await page.waitForTimeout(100)
  if (!analyticsEvents.some((event) => event.event === '$pageview' && event.properties?.$pathname === '/vanliga-fragor')) fail(`${name} consent: no /vanliga-fragor pageview after a client-side route change`)

  // Exercise activity remains silent after a later withdrawal too.
  await page.locator('a[href="/integritet"]').first().click()
  await page.waitForURL(BASE_URL + '/integritet')
  await page.getByLabel('Nej, skicka ingen statistik').check()
  const afterSecondWithdrawal = sent
  await page.goto(BASE_URL + '/ovning/landet-sverige', { waitUntil: 'networkidle' })
  await answerCurrent(page)
  await quiet()
  if (sent !== afterSecondWithdrawal) fail(`${name} consent: ${sent - afterSecondWithdrawal} analytics requests after withdrawing again`)

  await context.close()
}

const browser = await chromium.launch(secureChromiumLaunchOptions())
try {
  if (!process.argv.includes('--consent-only')) {
    await checkFirstVisitOffline(browser)
    await checkPagesWithoutScripts(browser)
    await checkStudyNavigation(browser)
  }
  for (const name of Object.keys(viewports)) {
    if (process.argv.includes('--consent-only')) {
      await checkConsent(browser, name)
      continue
    }
    await checkRoutes(browser, name)
    await checkChoiceHoverBorders(browser, name)
    await checkFlows(browser, name)
    await checkMissingRoutes(browser, name)
    await checkConsent(browser, name)
  }
} finally {
  await browser.close()
}

if (problems.length) {
  console.error(`E2E_FAILED (${problems.length}):\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log(process.argv.includes('--consent-only')
  ? 'consent e2e ok (mobile and desktop; event delivery, opt-out, no config requests or campaign storage).'
  : `e2e ok (${getA11yRoutes().length} routes and main flows on mobile and desktop).`)
