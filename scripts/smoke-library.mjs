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
  let enabled = false
  await page.route('**/api/recognition', (route) =>
    route.fulfill({ json: { enabled } }),
  )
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
            { id: 'manual', title: 'Op. 9/2', pdf, parts: null, xml },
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
  await heading('My library')
  assert.equal(new URL(page.url()).hash, '#library')
  await button('Back to practice').click()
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
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.getByText(/Only a MusicXML copy/).waitFor()
  await page.getByRole('searchbox').fill('no matches')
  await button('Clear search and filters').click()
  await page.getByLabel('Sort scores').selectOption('title')
  assert.equal(await page.locator('.song strong').first().innerText(), 'Book')
  await page.goBack()
  await heading('Book')
  await page.locator('.status select').selectOption('1')
  await page.locator('.playhead').waitFor()
  await page.goForward()
  await button('Edit Book').click()
  await page.getByLabel('Composer (optional)').fill('New composer')
  await button('Save changes').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('searchbox').fill('NEW composer')
  assert.equal(await page.locator('.song').count(), 1)
  await button('Back to practice').click()
  await heading('Book')
  assert.equal(await page.locator('.status select').inputValue(), '1')
  await button('My library').click()
  await download(
    'Download MusicXML copy for Earlier import',
    'Earlier import.musicxml',
    Buffer.from(demo.xml),
  )
  await download('Download PDF for Book', 'Book.pdf', pdf)

  // An older correction was stored as decoded XML, without a separate file.
  enabled = true
  await page.getByRole('button', { name: /^Op\. 9\/2/ }).click()
  await button('Original PDF').click()
  await page.route(
    '**/api/read',
    (route) => route.fulfill({ json: [demo.xml + ' '] }),
    { times: 1 },
  )
  await button('Read notes').click()
  await button('Send PDF').click()
  await button('Original PDF').waitFor()
  enabled = false
  await page.reload()
  await heading('Op. 9/2')
  const recognized = await records()
  assert.equal(recognized.manual.xml, demo.xml + ' ')
  assert.equal(recognized.manual.file, 'Op. 9_2.musicxml')
  await button('My library').click()
  await download(
    'Download attachment for Op. 9/2',
    'Op. 9_2.musicxml',
    Buffer.from(demo.xml),
  )
  // A slash in a title must not prevent a full export after recognition.
  await button('Backup & restore').click()
  const zip = page.waitForEvent('download')
  await button('Download backup').click()
  const path = await (await zip).path()
  await button('Close').click()
  const fresh = await browser.newPage()
  const freshButton = (name) => fresh.getByRole('button', { name, exact: true })
  await fresh.goto(practice + '#library')
  await freshButton('Backup & restore').click()
  await fresh.locator('.backup input[type=file]').setInputFiles(path)
  await freshButton('Restore 3 scores').click()
  await fresh.getByText('Restored 3 scores.').waitFor()
  await freshButton('Close').click()
  await freshButton('Edit Book').waitFor()
  const copy = fresh.waitForEvent('download')
  await freshButton('Download attachment for Op. 9/2').click()
  assert.deepEqual(
    await readFile(await (await copy).path()),
    Buffer.from(demo.xml),
  )
  await fresh.close()
  await button('Back to practice').click()
  await button('Original PDF').click()
  const attach = page.locator('.scoreTop input[type=file]')
  await page.evaluate(() => (sessionStorage.full = 'yes'))
  await attach.setInputFiles(input)
  await page
    .locator('.alert')
    .filter({ hasText: /storage is full/ })
    .click()
  assert.deepEqual(await records(), recognized)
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
  await download('Download attachment for Op. 9/2', input.name, mxl)
  await download('Download PDF for Op. 9/2', 'Book.pdf', pdf)
  await page.setViewportSize({ width: 320, height: 720 })
  await button('Actions for Op. 9/2').click()
  assert.ok(
    await page
      .locator('.libraryPage')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await button('Delete Op. 9/2').click()
  assert.ok(
    await page
      .locator('dialog')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await button('Cancel').click()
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
  await button('Attach MusicXML').waitFor()
  assert.equal(await button('Read notes').count(), 0)
  await page.reload()
  await heading('Printed')
  await button('My library').click()
  await button('PDF only').click()
  assert.equal(await page.locator('.song').count(), 1)
  await button('All scores').click()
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
  await button('Delete score').click()
  await page.getByText(/Could not delete/).waitFor()
  assert.deepEqual(await records(), saved)
  await button('Cancel').click()
  await button('Back to practice').click()
  await heading('Printed')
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
  enabled = true
  await page.reload()
  await button('Back to practice').click()
  await heading('Printed')
  assert.deepEqual(await records(), saved)

  // Retry on a playable PDF. Cancel in flight, lose connectivity, reject
  // a failed job and a partially corrupt book without changing any movement.
  await button('My library').click()
  await page.locator('.song').filter({ hasText: 'Book' }).click()
  await button('Original PDF').click()
  for (const failure of ['cancel', 'offline', 'error', 'invalid']) {
    const pending = Promise.withResolvers()
    await page.route('**/api/read', pending.resolve, { times: 1 })
    await button('Read notes').click()
    await button('Send PDF').click()
    const route = await pending.promise
    if (failure === 'cancel') {
      await page.locator('.importProgress').getByText('Cancel').click()
      await route.fulfill({ json: [corrected] })
    } else if (failure === 'offline') {
      await context.setOffline(true)
      await page.getByText(/Connection lost/).click()
      await route.abort()
      await context.setOffline(false)
    } else if (failure === 'error') {
      await route.fulfill({ status: 422, body: 'Recognition failed' })
      await page.getByText(/Recognition failed/).click()
    } else {
      await route.fulfill({ json: [corrected, '<score-partwise/>'] })
      await page.getByText(/unreadable notes/).click()
    }
    await button('Follow notes').waitFor()
    assert.deepEqual(await records(), saved)
  }
  enabled = false
  await page.route(
    '**/api/read',
    (route) => route.fulfill({ status: 503, body: 'Recognition unavailable' }),
    { times: 1 },
  )
  await button('Read notes').click()
  await button('Send PDF').click()
  await page.getByText('Recognition unavailable', { exact: false }).click()
  await button('Follow notes').waitFor()
  assert.equal(await button('Read notes').count(), 0)
  await button('Attach MusicXML').waitFor()
  enabled = true
  await button('Follow notes').click()
  await page.locator('.playhead').waitFor()
  assert.equal(await page.locator('.status option').count(), 2)
  await button('My library').click()
  await download('Download PDF for Book', 'Book.pdf', pdf)
  await page.locator('.song').filter({ hasText: 'Printed' }).click()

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
      await other
        .getByRole('button', { name: 'Delete score', exact: true })
        .click()
      await other.getByRole('button', { name: 'Back to practice' }).click()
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
  // Stale metadata edits and deletion must respect another tab's rename.
  const otherButton = (name) => other.getByRole('button', { name, exact: true })
  await otherButton('My library').click()
  await otherButton('Edit Book').click()
  await other.getByLabel('Title', { exact: true }).fill('New book')
  await otherButton('Save changes').click()
  await otherButton('Edit New book').waitFor()
  await button('My library').click()
  await button('Edit Book').click()
  await page.getByLabel('Title', { exact: true }).fill('Stale')
  await button('Save changes').click()
  await page.getByText(/changed or was removed/).waitFor()
  await button('Cancel').click()
  await button('Delete Book').click()
  await button('Delete score').click()
  await page.getByText(/changed or was removed/).waitFor()
  await page.reload()
  await heading('My library')
  await download('Download PDF for New book', 'Book.pdf', pdf)
  await other.close()
  assert.deepEqual(errors, [])
  console.log(
    'Passed legacy migration, downloads, preferences, quota, blocked storage, failed and canceled recognition, and cross-tab conflicts.',
  )
} finally {
  await browser.close()
}
