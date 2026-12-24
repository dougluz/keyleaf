import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { zipSync } from 'fflate'
import { chromium } from 'playwright'
import { demo } from '../src/moonlight.js'

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
})
const origin = process.env.APP_URL || 'http://localhost:5173'
const practice = new URL('/practice/', origin).href
const errors = []
const corrected = demo.xml + '\n'
const mxl = Buffer.from(zipSync({ 'score.musicxml': Buffer.from(corrected) }))
const input = {
  name: 'Untouched.mxl',
  mimeType: 'application/vnd.recordare.musicxml',
  buffer: mxl,
}

try {
  const context = await browser.newContext()
  context.setDefaultTimeout(8000)
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const heading = (name) =>
    page.getByRole('heading', { name, exact: true }).waitFor()
  async function download(label, name, bytes) {
    const pending = page.waitForEvent('download')
    await button(label).click()
    const file = await pending
    assert.equal(file.suggestedFilename(), name)
    assert.deepEqual(await readFile(await file.path()), bytes)
  }

  // Seed the original idb-keyval database before any practice code runs.
  await page.goto(new URL('/leaf.svg', origin).href)
  const pdf = await page.pdf()
  await page.evaluate(
    async ({ xml, bytes }) => {
      const pdf = new File([Uint8Array.from(bytes)], 'Book.pdf', {
        type: 'application/pdf',
      })
      const open = indexedDB.open('keyval-store')
      open.onupgradeneeded = () => open.result.createObjectStore('keyval')
      await new Promise((resolve, reject) => {
        open.onsuccess = () => {
          const tx = open.result.transaction('keyval', 'readwrite')
          const store = tx.objectStore('keyval')
          for (const song of [
            { id: 'multi', title: 'Book', pdf, parts: [xml, xml + ' '], xml },
            { id: 'old', title: 'Earlier import', xml },
            { id: 'manual', title: 'Corrections', pdf, parts: null, xml },
          ])
            store.put({ ...song, date: 1 }, song.id)
          tx.oncomplete = resolve
          tx.onabort = reject
        }
        open.onerror = reject
      })
      open.result.close()
      localStorage.lastSong = 'multi'
      localStorage['tempo:multi'] = '97'
      localStorage['printed:manual'] = '74'
      sessionStorage.full = 'yes'
    },
    { xml: demo.xml, bytes: [...pdf] },
  )

  await page.addInitScript(() => {
    window.persistCalls = 0
    navigator.storage.persist = async () => {
      window.persistCalls++
      return false
    }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (sessionStorage.full)
        throw new DOMException('Full', 'QuotaExceededError')
      const request = put.apply(this, args)
      if (sessionStorage.abortWrite)
        request.addEventListener('success', () => this.transaction.abort())
      return request
    }
    if (sessionStorage.blocked) {
      for (const key of ['indexedDB', 'localStorage']) {
        Object.defineProperty(window, key, {
          get() {
            throw new DOMException('Blocked', 'SecurityError')
          },
        })
      }
    }
  })
  const records = () =>
    page.evaluate(async () => {
      const request = (req) =>
        new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
      const db = await request(indexedDB.open('keyval-store'))
      const rows = await request(
        db.transaction('keyval').objectStore('keyval').getAll(),
      )
      db.close()
      return Object.fromEntries(
        rows.map(({ id, version, parts, xml, xmlFile }) => [
          id,
          { version, parts, xml, file: xmlFile?.name },
        ]),
      )
    })
  await page.goto(practice)
  await heading('Book')
  await button('My library').click()
  await page.getByText(/Could not upgrade.*full/).waitFor()
  assert.equal((await records()).multi.version, undefined)
  await page.evaluate(() => delete sessionStorage.full)
  await page.reload()
  await heading('Book')
  await page.locator('.playhead').waitFor()
  assert.equal(await page.getByLabel('Tempo in BPM').inputValue(), '97')
  assert.equal(await page.evaluate(() => localStorage['printed:manual']), '74')
  assert.equal(await page.locator('select option').count(), 2)
  const migrated = await records()
  assert.deepEqual(Object.keys(migrated).sort(), ['manual', 'multi', 'old'])
  assert.ok(Object.values(migrated).every((song) => song.version === 1))
  assert.deepEqual(migrated.multi.parts, [demo.xml, demo.xml + ' '])
  assert.equal(migrated.manual.parts, null)
  assert.equal(migrated.manual.xml, demo.xml)
  await button('My library').click()
  await page.getByText(/Only a MusicXML copy/).waitFor()
  await download(
    'Download MusicXML copy for Earlier import',
    'Earlier import.musicxml',
    Buffer.from(demo.xml),
  )
  await download('Download PDF for Book', 'Book.pdf', pdf)

  await page.getByRole('button', { name: /^Corrections/ }).click()
  await button('Original PDF').click()
  const attach = page.locator('.scoreTop input[type=file]')
  await page.evaluate(() => (sessionStorage.full = 'yes'))
  await attach.setInputFiles(input)
  await page
    .locator('.alert')
    .filter({ hasText: /storage is full/ })
    .click()
  assert.deepEqual(await records(), migrated)
  await page.evaluate(() => delete sessionStorage.full)
  await attach.setInputFiles(input)
  await button('Original PDF').waitFor()
  assert.equal((await records()).manual.xml, corrected)
  await button('My library').click()
  await button('Import sheet music').click()
  await page.locator('dialog input[type=file]').setInputFiles(input)
  await page.getByLabel('Title', { exact: true }).fill('Renamed')
  await page.evaluate(() => (sessionStorage.full = 'yes'))
  await button('Save to library').click()
  await page
    .locator('dialog [role=alert]')
    .filter({ hasText: /storage is full/ })
    .waitFor()
  assert.equal(Object.keys(await records()).length, 3)
  // A successful put request alone does not guarantee that the write committed.
  await page.evaluate(() => {
    delete sessionStorage.full
    sessionStorage.abortWrite = 'yes'
  })
  await button('Save to library').click()
  await page
    .locator('dialog [role=alert]')
    .filter({ hasText: /permissions/ })
    .waitFor()
  assert.equal(Object.keys(await records()).length, 3)
  await page.evaluate(() => delete sessionStorage.abortWrite)
  await button('Save to library').click()
  await heading('Renamed')
  assert.equal(await page.evaluate(() => window.persistCalls), 1)
  await page.reload()
  await heading('Renamed')
  await page.locator('.playhead').waitFor()
  await button('My library').click()
  await download('Download original for Renamed', input.name, mxl)
  await download('Download attachment for Corrections', input.name, mxl)
  await download('Download PDF for Corrections', 'Book.pdf', pdf)
  await page.setViewportSize({ width: 320, height: 720 })
  await button('Delete Corrections').click()
  assert.ok(
    await page
      .locator('dialog')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await page.setViewportSize({ width: 1280, height: 720 })

  // Decoding strips a UTF-8 BOM. The original still needs to include it.
  const xml = Buffer.from('\uFEFF' + demo.xml)
  await button('Import sheet music').click()
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'Marked.musicxml',
    mimeType: 'application/xml',
    buffer: xml,
  })
  await button('Save to library').click()
  await heading('Marked')
  await page.reload()
  await heading('Marked')
  await button('My library').click()
  await download('Download original for Marked', 'Marked.musicxml', xml)

  // Original PDF access must work independently of the recognition service.
  // A distinct file avoids reuse of the seeded book's transcription.
  const printed = Buffer.concat([pdf, Buffer.from('\n')])
  let uploads = 0
  await page.route('**/api/read', (route) => {
    uploads++
    return route.abort()
  })
  await button('Import sheet music').click()
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'Printed.pdf',
    mimeType: 'application/pdf',
    buffer: printed,
  })
  await button('Save to library').click()
  await heading('Printed')
  await page.locator('.pdf canvas').waitFor()
  await page.reload()
  await heading('Printed')
  await button('My library').click()
  await download('Download PDF for Printed', 'Printed.pdf', printed)
  assert.equal(
    uploads,
    0,
    'Storage and download must never trigger recognition',
  )
  const saved = await records()
  assert.equal(Object.keys(saved).length, 6)

  await page.evaluate(() => {
    IDBObjectStore.prototype.delete = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
  })
  await button('Delete Renamed').click()
  await button('Delete Renamed').click()
  await page.getByText(/Could not delete/).waitFor()
  assert.deepEqual(await records(), saved)
  await page.evaluate(() => (sessionStorage.blocked = 'yes'))
  await page.reload()
  await page.getByText(/Could not open your saved library/).waitFor()
  await button('Increase tempo').click()
  await page.getByText(/settings are temporary/).waitFor()
  await button('My library').click()
  await button('Import sheet music').click()
  await page.locator('dialog input[type=file]').setInputFiles(input)
  await button('Save to library').click()
  await page
    .locator('dialog [role=alert]')
    .filter({ hasText: /Could not save/ })
    .waitFor()
  await page.evaluate(() => delete sessionStorage.blocked)
  await page.reload()
  await heading('Printed')
  assert.deepEqual(await records(), saved)

  // Complete recognition after a second tab has corrected or removed the PDF.
  await page.unroute('**/api/read')
  const other = await context.newPage()
  other.on('pageerror', (error) => errors.push(error.message))
  await other.goto(practice)
  await other.getByRole('heading', { name: 'Printed' }).waitFor()
  for (const action of ['correct', 'delete']) {
    const pending = Promise.withResolvers()
    await page.route('**/api/read', pending.resolve, { times: 1 })
    await button('Read notes').click()
    const sent = page.waitForRequest('**/api/read')
    await button('Send PDF').click()
    await sent
    const route = await pending.promise
    if (action === 'correct') {
      await other.locator('.scoreTop input[type=file]').setInputFiles(input)
      await other.locator('.playhead').waitFor()
    } else {
      await other.getByRole('button', { name: 'My library' }).click()
      const remove = other.getByRole('button', { name: 'Delete Printed' })
      await remove.click()
      await remove.click()
      await other.getByRole('heading', { name: demo.title }).waitFor()
    }
    const latest = await records()
    assert.notDeepEqual(latest, saved)
    await route.fulfill({ json: [demo.xml] })
    await page
      .locator('.alert')
      .filter({ hasText: /changed or was removed/ })
      .click()
    assert.deepEqual(await records(), latest)
  }
  await other.close()
  assert.deepEqual(errors, [])
  console.log(
    'Passed legacy migration, downloads, preferences, quota, blocked storage and cross-tab recognition conflicts.',
  )
} finally {
  await browser.close()
}
