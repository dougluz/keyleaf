import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { zipSync } from 'fflate'
import { chromium } from 'playwright'
import { demo } from '../src/moonlight.js'
import { createBackup } from '../src/libraryBackup.js'

const temp = await mkdtemp(join(tmpdir(), 'keyleaf-backup-'))
const server = express().use(express.static('dist')).listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const url = origin + '/practice/#library'
let context, page
const errors = []
const uploads = []
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const label = (text) => page.getByText(text, { exact: true }).waitFor()
const shot = async (name) => {
  if (process.env.BACKUP_SCREENSHOTS) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: join(process.env.BACKUP_SCREENSHOTS, name + '.png'),
      fullPage: true,
    })
  }
}
async function launch(profile, offline = true) {
  context = await chromium.launchPersistentContext(join(temp, profile), {
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    offline,
    viewport: { width: 1280, height: 800 },
  })
  page = context.pages()[0]
  page.setDefaultTimeout(10000)
  context.on('request', (r) => {
    if (r.method() === 'POST') uploads.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.locator('.song').first().waitFor()
}
async function state() {
  return page.evaluate(async () => {
    const get = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const db = await get(indexedDB.open('keyval-store'))
    const records = await get(
      db.transaction('keyval').objectStore('keyval').getAll(),
    )
    db.close()
    const file = async (f) =>
      f && [
        f.name,
        f.type,
        f.lastModified,
        Array.from(new Uint8Array(await f.arrayBuffer())),
      ]
    const songs = await Promise.all(
      records.map(async (s) => ({
        id: s.id,
        title: s.title,
        composer: s.composer,
        date: s.date,
        xml: s.xml,
        parts: s.parts,
        pdf: await file(s.pdf),
        xmlFile: await file(s.xmlFile),
      })),
    )
    return { songs, settings: { ...localStorage } }
  })
}

async function selectBackup(buffer) {
  await page
    .locator('.backup input[type=file]')
    .setInputFiles({ name: 'Keyleaf.zip', mimeType: 'application/zip', buffer })
}

try {
  // Cache the released app first. Neither profile has visited any scores yet.
  for (const profile of ['source', 'target']) {
    await launch(profile, false)
    await label('Ready offline')
    await context.close()
  }
  await new Promise((resolve) => server.close(resolve))
  await launch('source')
  const blank = await context.newPage()
  const pdf = await blank.pdf()
  await blank.close()
  const mxl = zipSync({ 'score.xml': Buffer.from(demo.xml) })
  await page.evaluate(
    async ({ xml, bytes, compressed }) => {
      const pdf = new File([Uint8Array.from(bytes)], 'Piano studies.pdf', {
        type: 'application/pdf',
      })
      const xmlFile = new File(
        [Uint8Array.from(compressed)],
        'My corrections.mxl',
        { type: 'application/vnd.recordare.musicxml' },
      )
      const request = indexedDB.open('keyval-store')
      await new Promise((resolve, reject) => {
        request.onsuccess = () => {
          const tx = request.result.transaction('keyval', 'readwrite')
          const store = tx.objectStore('keyval')
          const pieces = [
            {
              id: 'book',
              title: 'Evening studies',
              composer: 'A. Martins',
              pdf,
              xmlFile,
              xml,
              parts: [xml, xml + ' '],
            },
            {
              id: 'score',
              title: 'Piano miniature',
              composer: 'E. Silva',
              xml,
              xmlFile,
            },
            { id: 'paper', title: 'Sunday rehearsal', composer: '', pdf },
            { id: 'legacy', title: 'First steps', composer: 'C. Ribeiro', xml },
          ]
          pieces.forEach((song, i) =>
            store.add({ ...song, version: 1, date: 1000 - i }, song.id),
          )
          tx.oncomplete = resolve
          tx.onabort = reject
        }
      })
      request.result.close()
      localStorage.lastSong = 'book'
      localStorage.keyboard = 'false'
      localStorage['tempo:book'] = '107'
      localStorage['printed:paper'] = '82'
    },
    { xml: demo.xml, bytes: [...pdf], compressed: [...mxl] },
  )
  await page.reload()
  await button('Edit Evening studies').waitFor()
  const original = await state()
  await shot('backup-library')
  await click('Backup & restore')
  await shot('backup-desktop')
  const download = page.waitForEvent('download')
  await click('Download backup')
  const archive = await readFile(await (await download).path())
  await context.close()

  await launch('target')
  const empty = await state()
  assert.equal(empty.songs.length, 0)
  await click('Backup & restore')
  assert.ok(await button('Download backup').isDisabled())
  await selectBackup(archive.subarray(0, archive.length - 4))
  await page.locator('.backup [role=alert]').waitFor()
  assert.deepEqual(await state(), empty)
  await selectBackup(archive)
  await button('Restore 4 scores').waitFor()
  await click('Close')
  assert.deepEqual(await state(), empty)

  await click('Backup & restore')
  await selectBackup(archive)
  await button('Restore 4 scores').waitFor()
  for (const width of [320, 390, 800, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(
      await page.evaluate(() =>
        [
          document.documentElement,
          document.querySelector('dialog'),
          document.querySelector('.libraryPage'),
        ].every((el) => el.scrollWidth <= el.clientWidth),
      ),
    )
    if (width === 390) await shot('restore-mobile')
  }
  await click('Restore 4 scores')
  await label('Restored 4 scores.')
  assert.deepEqual(await state(), original)
  await click('Close')
  await context.close()

  // Reopen in a new process with no server, no cache of engraved notes.
  await launch('target')
  await click('Back to practice')
  await page.getByRole('heading', { name: 'Evening studies' }).waitFor()
  await page.locator('.playhead').waitFor()
  assert.equal(await page.getByLabel('Tempo in BPM').inputValue(), '107')
  assert.equal(await page.locator('.keyboard').count(), 0)
  await page.locator('.status select').selectOption('1')
  await page.locator('.playhead').waitFor()
  await click('Play')
  await page.waitForFunction(
    () => +document.querySelector('.timeline input').value > 0,
  )
  await click('Pause')
  await click('My library')
  for (const [name, expected] of [
    ['PDF for Evening studies', pdf],
    ['attachment for Evening studies', mxl],
    ['MusicXML copy for First steps', Buffer.from(demo.xml)],
  ]) {
    const pending = page.waitForEvent('download')
    await click('Download ' + name)
    assert.deepEqual(
      await readFile(await (await pending).path()),
      Buffer.from(expected),
    )
  }
  await click('Edit Evening studies')
  await page.getByLabel('Title', { exact: true }).fill('Local edits')
  await click('Save changes')
  await button('Edit Local edits').waitFor()
  await click('Backup & restore')
  const edited = await state()
  await selectBackup(archive)
  await label('No new scores')
  assert.deepEqual(await state(), edited)
  await click('Done')

  // Keep a real edited score and settings during both failure modes.
  for (const title of ['Piano miniature', 'Sunday rehearsal', 'First steps']) {
    await click('Delete ' + title)
    await click('Delete score')
    await button('Delete ' + title).waitFor({ state: 'detached' })
  }
  const before = await state()
  assert.equal(before.songs.length, 1)
  await click('Backup & restore')
  // These archives have valid checksums. A later broken score must prevent
  // even the first valid score and its tempo from being committed.
  const valid = { id: 'first', title: 'First', xml: demo.xml }
  for (const entry of [
    { id: 'single', title: 'Standalone', xml: '<score-partwise/>' },
    {
      id: 'parts',
      title: 'Two movements',
      pdf: new File([pdf], 'book.pdf'),
      xml: demo.xml,
      parts: [demo.xml, '<score-partwise/>'],
    },
  ]) {
    const invalid = await createBackup([valid, entry], (key) =>
      key === 'tempo:first' ? '93' : null,
    )
    await selectBackup(Buffer.from(await invalid.arrayBuffer()))
    const alert = page
      .locator('.backup [role=alert]')
      .filter({ hasText: entry.title })
    await alert.waitFor()
    assert.match(
      await alert.innerText(),
      entry.parts ? /part 2.*playable/i : /playable/,
    )
    assert.equal(await button('Restore 2 scores').count(), 0)
    assert.deepEqual(await state(), before)
  }
  await selectBackup(archive)
  await button('Restore 3 scores').waitFor()
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    let writes = 0
    IDBObjectStore.prototype.add = function (...args) {
      if (++writes === 2) throw new DOMException('Full', 'QuotaExceededError')
      const request = add.apply(this, args)
      if (writes === 3) request.onsuccess = () => this.transaction.abort()
      return request
    }
  })
  for (const reason of [/storage is full/, /Could not restore/]) {
    await click('Restore 3 scores')
    await page
      .locator('.backup [role=alert]')
      .filter({ hasText: reason })
      .waitFor()
    assert.deepEqual(await state(), before)
  }
  const other = await context.newPage()
  await other.goto(url)
  await other.getByRole('button', { name: 'Edit Local edits' }).click()
  await other.getByLabel('Title', { exact: true }).fill('Second tab')
  await other.getByRole('button', { name: 'Save changes' }).click()
  await other.getByRole('button', { name: 'Edit Second tab' }).waitFor()
  const changed = await state()
  await click('Restore 3 scores')
  await page.getByText(/library changed/).waitFor()
  assert.deepEqual(await state(), changed)
  await other.close()
  await page.reload()
  await click('Backup & restore')
  await selectBackup(archive)
  await click('Restore 3 scores')
  await label('Restored 3 scores.')
  assert.deepEqual(await state(), {
    songs: [changed.songs[0], ...original.songs.filter((s) => s.id !== 'book')],
    settings: original.settings,
  })
  assert.deepEqual(uploads, [])
  assert.deepEqual(errors, [])
  console.log(
    'Passed offline backup, fresh-profile restore, exact files, metadata, settings, playback after restart, duplicate skips, cancellation, corrupt ZIP, quota rollback, transaction abort and concurrent edits.',
  )
} finally {
  await context?.close()
  if (server.listening) server.close()
  await rm(temp, { recursive: true, force: true })
}
