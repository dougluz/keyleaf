import { chromium } from 'playwright'
import { basename, resolve } from 'node:path'
import { createHash } from 'node:crypto'

const files = process.argv.slice(2)
const runs = Number(process.env.RUNS || 3)
if (!files.length || !Number.isInteger(runs) || runs < 1)
  throw new Error(
    'Pass one or more PDF or MusicXML paths. Set RUNS to a positive integer.',
  )
const urls = [
  process.env.BASELINE_URL,
  process.env.APP_URL || 'http://localhost:5173',
].filter(Boolean)
for (const url of urls) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname))
    throw new Error('Use a local Keyleaf server for benchmarking.')
}
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
})
const results = []
const hashes = new Map()
async function measure(url, file, run) {
  // Each pair starts in a new profile. Only the optional repeat shares IndexedDB.
  const page = await browser.newPage()
  try {
    const pdf = /\.pdf$/i.test(file)
    await page.goto(url)
    // Baselines before the landing page served the player at the root.
    if (await page.locator('body.home').count()) {
      await page.locator('header .open').click()
      await page.waitForURL('**/practice/')
    }
    await page.locator('.playhead').waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const attempt of pdf && process.env.REIMPORT === '1'
      ? ['first', 'repeat']
      : ['first']) {
      const title = 'Benchmark ' + attempt
      await page.getByRole('button', { name: /^Import (score|PDF)$/ }).click()
      await page.locator('dialog input[type=file]').setInputFiles(resolve(file))
      await page.getByLabel('Title', { exact: true }).fill(title)
      const { ms, apiMs, measures, notes } = await page.evaluate(
        async ({ title, pdf, attempt }) => {
          performance.clearResourceTimings()
          const start = performance.now()
          document.querySelector('dialog form').requestSubmit()
          // Wait for the imported title as well as the cursor, since the demo also has a cursor.
          while (true) {
            await new Promise(requestAnimationFrame)
            const error = document.querySelector('[role=alert]')
            if (error) throw new Error(error.textContent)
            if (performance.now() - start > 925000)
              throw new Error('Import timed out')
            if (document.querySelector('h1')?.textContent !== title) continue
            if (document.querySelector('.playhead')) break
            // Older builds scan automatically. New builds need consent only
            // for fresh PDFs without a local transcription.
            if (pdf && attempt === 'first') {
              const buttons = [...document.querySelectorAll('button')]
              const send = buttons.find((b) => b.textContent === 'Send PDF')
              if (send) {
                send.click()
                pdf = false
              } else {
                buttons.find((b) => b.textContent === 'Read notes')?.click()
              }
            }
          }
          await new Promise(requestAnimationFrame)
          const ms = Math.round(performance.now() - start)
          const api = performance.getEntriesByName(
            location.origin + '/api/read',
          )[0]
          if (attempt === 'repeat' && api)
            throw new Error(
              'Reimport unexpectedly contacted the recognition server',
            )
          return {
            ms,
            apiMs: Math.round(api?.duration || 0),
            measures: document.querySelectorAll('.measure').length,
            notes: document.querySelectorAll('.note').length,
          }
        },
        { title, pdf, attempt },
      )
      // Read what the app actually persisted, outside the timed interval.
      const parts = await page.evaluate(async () => {
        const request = (req) =>
          new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => reject(req.error)
          })
        const db = await request(indexedDB.open('keyval-store'))
        const item = await request(
          db
            .transaction('keyval')
            .objectStore('keyval')
            .get(localStorage.lastSong),
        )
        db.close()
        return item.parts || [item.xml]
      })
      if (pdf && attempt === 'first' && apiMs === 0)
        throw new Error('Confirmed PDF recognition did not run')
      const hash = createHash('sha256')
        .update(
          JSON.stringify(
            parts.map((xml) =>
              xml.replace(/[^<>]*[\\/]sheet\.pdf/g, 'sheet.pdf'),
            ),
          ),
        )
        .digest('hex')
      if (!hashes.has(file)) hashes.set(file, hash)
      const row = {
        file: basename(file),
        url,
        run,
        attempt,
        ms,
        apiMs,
        measures,
        notes,
        hash,
        match: hashes.get(file) === hash,
      }
      results.push(row)
      console.log(JSON.stringify(row))
    }
  } finally {
    await page.close()
  }
}
try {
  for (const file of files) {
    for (let i = 1; i <= runs; i++) {
      // Alternate order and run one recognition process at a time.
      for (const url of i % 2 ? urls : [...urls].reverse())
        await measure(url, file, i)
    }
  }
} finally {
  await browser.close()
}
function median(list) {
  const sorted = [...list].sort((a, b) => a - b)
  return (
    (sorted[Math.floor((list.length - 1) / 2)] +
      sorted[Math.floor(list.length / 2)]) /
    2
  )
}
for (const key of new Set(
  results.map((r) => [r.file, r.url, r.attempt].join(' ')),
)) {
  const rows = results.filter(
    (r) => [r.file, r.url, r.attempt].join(' ') === key,
  )
  console.error(
    key,
    'median',
    median(rows.map((r) => r.ms)),
    'ms, recognition',
    median(rows.map((r) => r.apiMs)),
    'ms',
  )
}
if (results.some((r) => r.match === false))
  console.error(
    'Recognition output varied. Compare the exported scores before drawing conclusions.',
  )
