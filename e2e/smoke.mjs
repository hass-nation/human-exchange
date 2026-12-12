// Smoke test for the signed-out site (the build with no Supabase project).
// Walks the guided tour, opens the market and its tabs, checks that nothing
// overflows sideways on phone or desktop, that the console stays clean, and
// runs an axe accessibility scan on each page.
//
//   npm run build && npx vite preview --port 4180 &
//   node e2e/smoke.mjs            # BASE_URL defaults to http://localhost:4180/
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4180/'
const failures = []
const fail = (msg) => {
  failures.push(msg)
  console.error('  ✗', msg)
}
const ok = (msg) => console.log('  ✓', msg)

async function axe(page, label) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  for (const v of serious) fail(`${label}: axe ${v.id} (${v.impact}) on ${v.nodes.length} element(s): ${v.nodes[0].target.join(' ')}`)
  if (!serious.length) ok(`${label}: no serious accessibility issues${violations.length ? ` (${violations.length} minor)` : ''}`)
}

async function noOverflow(page, label) {
  const [sw, vw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  if (sw > vw + 1) fail(`${label}: page is ${sw}px wide on a ${vw}px screen`)
}

const browser = await chromium.launch()
for (const [tag, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 390, height: 844 }],
]) {
  console.log(tag)
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.on('pageerror', (e) => fail(`${tag}: page error: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && fail(`${tag}: console error: ${m.text()}`))

  // Tour
  await page.goto(BASE)
  await page.waitForSelector('.tour')
  await noOverflow(page, `${tag} tour`)
  await axe(page, `${tag} tour`)
  await page.locator('.tour-person', { hasText: 'Samir' }).getByRole('button').click()
  await page.locator('.tour-nope').waitFor()
  await page.locator('.tour-person', { hasText: 'Maya' }).getByRole('button').click()
  await page.getByRole('button', { name: /Send the proposal/ }).click()
  await page.getByText('Maya accepted your swap').waitFor()
  await page.getByRole('button', { name: /Open private chat/ }).click()
  await page.getByRole('button', { name: /mark it done/ }).click()
  await page.getByRole('button', { name: /Confirm the sessions/ }).click()
  await page.getByText('Swap complete').waitFor()
  await axe(page, `${tag} tour end`)
  ok(`${tag}: tour runs from Discover to Done`)

  // Market
  await page.getByRole('link', { name: /See what's in demand →/ }).click()
  await page.waitForSelector('.pchart-svg')
  await noOverflow(page, `${tag} market`)
  await axe(page, `${tag} market`)
  for (const name of ['Top movers', 'Forecast game', 'Heatmap', /Order book/, 'Latest listings', 'Screener']) {
    await page.getByRole('tab', { name }).click()
    await page.locator('[role="tabpanel"]').first().waitFor()
  }
  await page.getByRole('tab', { name: 'Forecast game' }).click()
  await page.getByRole('button', { name: /Higher/ }).click()
  await page.locator('.fc-result').waitFor()
  await noOverflow(page, `${tag} market tabs`)
  await axe(page, `${tag} forecast`)
  ok(`${tag}: market chart and all tabs open`)
  await context.close()
}
await browser.close()

if (failures.length) {
  console.error(`\n${failures.length} problem(s)`)
  process.exit(1)
}
console.log('\nAll smoke checks passed')
