// Records the demo video from a running site:
//   node scripts/record-demo.mjs [url] [out-dir]
// Writes a .webm; docs/media holds the mp4 and gif made from it with ffmpeg.

import { chromium } from 'playwright'

const url = (process.argv[2] ?? 'https://interleave-sql.vercel.app/').replace(/\/$/, '')
const out = process.argv[3] ?? 'demo-out'
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const scrollTo = (page, selector, offset = 84) =>
  page.evaluate(
    ([s, o]) => {
      const el = document.querySelector(s)
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - o, behavior: 'smooth' })
    },
    [selector, offset],
  )

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: out, size: { width: 1440, height: 900 } } })
const page = await context.newPage()
const open = async (name) => {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await pause(700)
  await page.getByRole('button', { name: 'Examples' }).click()
  await pause(1100)
  await page.getByRole('button', { name }).click()
  await page.locator('.summary').waitFor()
}

const press = async (name) => {
  await page.getByRole('button', { name }).click()
  await pause(700)
}

await page.goto(url + '/?e=withdraw')
await page.evaluate(() => document.fonts.ready)
await page.locator('.summary').waitFor()
await pause(3200)

// The order that loses a withdrawal, line by line, and the change a read missed.
await scrollTo(page, '#register')
await pause(4200)
await page.locator('.r-miss .line-btn').first().click()
await pause(2400)

// The same two requests at Repeatable Read: one waits, then is refused.
await scrollTo(page, '#levels')
await pause(900)
await press(/^Repeatable Read/)
await scrollTo(page, '#register')
await pause(3800)

// One UPDATE repairs it; write it into the scenario.
await scrollTo(page, '#repairs')
await pause(3000)
await page.getByRole('button', { name: 'Write it into the scenario' }).first().click()
await pause(3400)

// Write skew: Repeatable Read does not stop it.
await open(/on call/i)
await pause(3000)
await scrollTo(page, '#repairs')
await pause(3400)

await context.close()
await browser.close()
console.log(`video written to ${out}`)
