import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { zipSync } from 'fflate'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import express from 'express'
import { chromium } from 'playwright'
import { build } from 'vite'
import {
  exercise,
  observePractice,
  practiceExercise,
} from './practice-session.mjs'
import { libraryState } from './library-state.mjs'
import { renderScore } from '../src/notation.js'
import { demo } from '../src/moonlight.js'

const temp = await mkdtemp(join(tmpdir(), 'keyleaf-offline-'))
const update = join(temp, 'update')
const app = express()
let files = express.static('dist')
let sampleError = 503
app.get('/piano/C8.mp3', (req, res, next) => {
  if (sampleError) return res.status(sampleError).send('incomplete download')
  next()
})
app.all(['/api/read', '/private/score.pdf'], (req, res) => res.send('private'))
app.use((req, res, next) => files(req, res, next))

let server, context, page
const errors = []
const uploads = []
async function start(port = 0) {
  server = app.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
async function stop() {
  server.close()
  server.closeAllConnections()
  await once(server, 'close')
}
async function launch(offline = false, profile = 'source') {
  const mobile = profile === 'restore'
  context = await chromium.launchPersistentContext(join(temp, profile), {
    hasTouch: true,
    isMobile: mobile,
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 },
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    offline,
  })
  page = context.pages()[0]
  context.on('request', (request) => {
    if (!['GET', 'HEAD'].includes(request.method())) uploads.push(request.url())
  })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (error) => errors.push(error.message))
}
const button = (name) => page.getByRole('button', { name, exact: true })
const status = (text) =>
  page.locator('.offlineStatus').filter({ hasText: text }).waitFor()
async function screenshot(name) {
  const directory = process.env.AIRPLANE_SCREENSHOTS
  if (!directory) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(directory, 'airplane-' + name + '.png') })
}
async function checkSavedExercise() {
  await page
    .getByRole('heading', { name: 'Four corners', exact: true })
    .waitFor()
  await page.locator('.playhead').waitFor()
  assert.equal(await page.getByLabel('Tempo in BPM').inputValue(), '72')
}
const checkForUpdate = () =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await registration.update()
  })
const cachesInUse = () => page.evaluate(() => caches.keys())
const importFile = async (file) => {
  await page.locator('dialog input[type=file]').setInputFiles(file)
  await button('Save to library').click()
  await page.getByRole('heading', { name: file.name.split('.')[0] }).waitFor()
}

async function importAndPractice() {
  const sheet = await context.newPage()
  const { markup } = await renderScore(exercise)
  await sheet.setContent(
    '<style>svg {max-width:100%}</style><h1>Four corners</h1>' + markup,
  )
  const printed = await sheet.pdf()
  await sheet.close()
  await button('Import score').click()
  await importFile({
    name: 'Printed study.pdf',
    mimeType: 'application/pdf',
    buffer: printed,
  })
  await page.locator('.pdf canvas').waitFor()
  await button('Attach MusicXML').waitFor()
  await page.locator('.scoreTop input[type=file]').setInputFiles({
    name: 'Study.musicxml',
    mimeType: 'application/xml',
    buffer: Buffer.from(exercise),
  })
  await button('Original PDF').waitFor()
  await page.locator('.playhead').waitFor()

  const samples = []
  page.on('response', (response) => {
    if (
      response.url().includes('/piano/') &&
      response.ok() &&
      response.fromServiceWorker()
    )
      samples.push(response.url())
  })
  await page.evaluate(observePractice)
  await practiceExercise(page, () => screenshot('desktop'))
  assert.ok(samples.length, 'service worker supplied offline piano samples')
}

async function restoreOnPhone(origin, original) {
  await button('My library').click()
  await button('Backup & restore').click()
  const pending = page.waitForEvent('download')
  await button('Download backup').click()
  const archive = await readFile(await (await pending).path())
  await context.close()

  // Transfer only the downloaded ZIP. Both profiles are still offline.
  await launch(true, 'restore')
  await page.goto(origin + '/practice/#library')
  await button('Backup & restore').tap()
  assert.ok(await button('Download backup').isDisabled())
  await page.locator('.backup input[type=file]').setInputFiles({
    name: 'Keyleaf.zip',
    mimeType: 'application/zip',
    buffer: archive,
  })
  await button('Restore 3 scores').tap()
  await page.getByText('Restored 3 scores.').waitFor()
  // Restore writes the default keyboard preference explicitly.
  assert.deepEqual(await libraryState(page), {
    songs: original.songs,
    settings: { keyboard: 'true', ...original.settings },
  })
  await button('Close').tap()
  await button('Back to practice').tap()
  await checkSavedExercise()
  await page.evaluate(observePractice, false)
  await button('Connect MIDI').tap()
  const notice = page.getByText(
    'Use a MIDI-capable browser on localhost or HTTPS.',
  )
  await notice.waitFor()
  await button('Play').tap()
  await page.waitForFunction(
    () =>
      window.sounds.includes('sample') &&
      Number(document.querySelector('.timeline input').value) > 0,
  )
  await notice.waitFor({ state: 'hidden' })
  await screenshot('mobile')
  await button('Pause').tap()
  await context.close()
}

try {
  const port = await start()
  const origin = 'http://127.0.0.1:' + port
  await launch()
  await page.goto(origin)
  await button('Retry').waitFor()
  assert.deepEqual(await cachesInUse(), [])
  sampleError = 0
  await button('Retry').click()
  await status('Ready offline')
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  const [first] = await cachesInUse()
  assert.ok(first.startsWith('keyleaf-app-'))
  const paths = await page.evaluate(async (cacheName) => {
    const cache = await caches.open(cacheName)
    return (await cache.keys()).map((r) => new URL(r.url).pathname)
  }, first)
  const all = await readdir('dist', { recursive: true, withFileTypes: true })
  const expected = all
    .filter((f) => f.isFile() && f.name !== 'sw.js')
    .map((f) =>
      join(f.parentPath, f.name).slice('dist'.length).replaceAll('\\', '/'),
    )
  assert.deepEqual(paths.sort(), expected.sort())
  // An active worker alone cannot guarantee that every sample is available.
  sampleError = 503
  await page.evaluate(async (name) => {
    const cache = await caches.open(name)
    await cache.delete('/piano/C8.mp3')
  }, first)
  await page.reload()
  await status('Offline setup interrupted')
  assert.deepEqual(await cachesInUse(), [first])
  sampleError = 0
  await button('Retry').click()
  await status('Ready offline')
  assert.ok(
    await page.evaluate(async () => !!(await caches.match('/piano/C8.mp3'))),
  )
  const session = await context.newCDPSession(page)
  assert.deepEqual(
    (await session.send('Page.getInstallabilityErrors')).installabilityErrors,
    [],
  )
  const { data } = await session.send('Page.getAppManifest')
  const manifest = JSON.parse(data)
  assert.equal(manifest.start_url, '/practice/')
  assert.equal(manifest.shortcuts[0].url, '/practice/?import')
  await page.evaluate(async () => {
    await caches.open('other-app')
    await fetch('/api/read', { method: 'POST' })
    await fetch('/api/read')
    await fetch('/private/score.pdf')
  })
  assert.deepEqual(uploads, [origin + '/api/read'])
  uploads.length = 0
  await context.close()
  await launch(false, 'restore')
  await page.goto(origin)
  await status('Ready offline')
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.close()
  await stop()

  // No server, fresh Chrome process, no previous visit to the player.
  await launch(true)
  await page.goto(origin + manifest.start_url)
  await page.locator('.playhead').waitFor()
  assert.equal(
    await page.locator('link[rel=manifest]').getAttribute('href'),
    '/manifest.webmanifest',
  )
  await button('My library').click()
  await status('Ready offline')
  await button('Back to practice').click()
  await page.goto(origin)
  await status('Ready offline')
  await page.getByRole('link', { name: 'My library' }).click()
  await page.getByRole('heading', { name: 'My library' }).waitFor()
  await button('Back to practice').click()
  await page.locator('.playhead').waitFor()
  await page.goto(origin)
  await page.getByRole('link', { name: 'Import a score' }).click()
  const blank = await context.newPage()
  const pdf = await blank.pdf()
  await blank.close()
  await importFile({
    name: 'Paper.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  })
  await page.waitForFunction(
    () => document.querySelector('.pdf canvas')?.width > 400,
  )
  await button('Attach MusicXML').waitFor()
  assert.equal(await button('Read notes').count(), 0)
  await button('My library').click()
  await page.locator('.song').filter({ hasText: 'PDF only' }).click()
  const mxl = Buffer.from(zipSync({ 'score.musicxml': Buffer.from(demo.xml) }))
  await page.locator('.scoreTop input[type=file]').setInputFiles({
    name: 'Correction.mxl',
    mimeType: 'application/vnd.recordare.musicxml',
    buffer: mxl,
  })
  await button('Original PDF').waitFor()
  const tempo = page.getByLabel('Tempo in BPM')
  await tempo.fill('103')
  await tempo.press('Enter')
  await button('My library').click()
  await button('Edit Paper').click()
  const title = page.getByLabel('Title', { exact: true })
  await title.fill('   ')
  assert.ok(await button('Save changes').isDisabled())
  await title.fill('  Evening study  ')
  await page.getByLabel('Composer (optional)').fill('  Beethoven  ')
  await button('Save changes').click()
  await page.locator('.song').filter({ hasText: demo.title }).click()
  await button('My library').click()
  await page
    .locator('.song')
    .filter({ hasText: /Evening study.*Beethoven.*Playable/ })
    .click()
  await page.locator('.playhead').waitFor()
  await context.close()
  await launch(true)
  await page.goto(origin + '/practice/')
  await page
    .getByRole('heading', { name: 'Evening study', exact: true })
    .waitFor()
  await page.locator('.playhead').waitFor()
  assert.equal(await page.getByLabel('Tempo in BPM').inputValue(), '103')
  await button('My library').click()
  await button('Playable').click()
  await page.getByRole('searchbox').fill('bEEthoven')
  await page
    .locator('.song')
    .filter({ hasText: /Evening study.*Beethoven.*Playable/ })
    .waitFor()
  for (const [label, name, bytes] of [
    ['PDF', 'Paper.pdf', pdf],
    ['attachment', 'Correction.mxl', mxl],
  ]) {
    const pending = page.waitForEvent('download')
    await button('Download ' + label + ' for Evening study').click()
    const download = await pending
    assert.equal(download.suggestedFilename(), name)
    assert.deepEqual(await readFile(await download.path()), bytes)
  }
  await button('Delete Evening study').click()
  await button('Cancel').click()
  await page.locator('.song').filter({ hasText: 'Evening study' }).click()
  await button('Original PDF').click()
  await page.locator('.pdf canvas').waitFor()
  await button('Attach MusicXML').waitFor()
  await button('My library').click()
  await button('Delete Evening study').click()
  await button('Delete score').click()
  await page
    .locator('.song')
    .filter({ hasText: 'Evening study' })
    .waitFor({ state: 'detached' })
  await page.reload()
  await page.locator('.song').filter({ hasText: demo.title }).waitFor()
  assert.equal(await page.locator('.song').count(), 1)
  await button('Back to practice').click()
  await page.goto(origin + manifest.shortcuts[0].url)
  await importFile({
    name: 'Practice.musicxml',
    mimeType: 'application/xml',
    buffer: Buffer.from(demo.xml),
  })
  await page.locator('.playhead').waitFor()
  await importAndPractice()
  const original = await libraryState(page)
  assert.equal(original.songs.length, 3)
  await context.close()
  await launch(true)
  await page.goto(origin + manifest.start_url)
  await checkSavedExercise()
  assert.deepEqual(await libraryState(page), original)
  await restoreOnPhone(origin, original)
  console.log(
    'Passed offline PDF and MusicXML, MXL sample playback, tempo, right hand, passage repeat, metronome, simulated MIDI, cold restart, mobile restore and playback without Web MIDI.',
  )

  await launch(true)
  await page.goto(origin + manifest.start_url)
  await checkSavedExercise()
  for (const path of ['/api/read', '/private/score.pdf']) {
    assert.equal(
      await page.evaluate(async (url) => !!(await caches.match(url)), path),
      false,
      path,
    )
  }
  console.log(
    'Passed interrupted setup, cache repair, manifest, offline edits, tempo after restart, confirmed removal, PDF and MXL attachment downloads, XML and piano playback.',
  )

  // Use a second real build. A partial deployment returning 200 with the
  // wrong bytes must leave the previous release and library intact.
  await build({
    logLevel: 'error',
    build: { outDir: update },
    plugins: [
      {
        name: 'update-test',
        transformIndexHtml: (html) =>
          html.replace('<html ', '<html data-updated="yes" '),
      },
    ],
  })
  files = express.static(update)
  sampleError = 200
  await start(port)
  await context.setOffline(false)
  await button('My library').click()
  await checkForUpdate()
  await button('Retry').waitFor()
  assert.deepEqual(await cachesInUse(), [first, 'other-app'])
  await context.setOffline(true)
  await button('Back to practice').click()
  await page.waitForURL('**/practice/')
  await page.reload()
  await checkSavedExercise()
  assert.deepEqual(await libraryState(page), original)
  assert.equal(await page.locator('html').getAttribute('data-updated'), null)
  await button('My library').click()
  await context.setOffline(false)
  await checkForUpdate()
  await button('Retry').waitFor()
  sampleError = 0
  await button('Retry').click()
  await status(/Close all Keyleaf tabs/)
  assert.equal(await page.locator('html').getAttribute('data-updated'), null)
  await page.goto('about:blank')
  await page.goto(origin + '/practice/')
  await page.locator('html[data-updated=yes]').waitFor()
  await checkSavedExercise()
  assert.deepEqual(await libraryState(page), original)
  const remaining = await cachesInUse()
  assert.equal(remaining.length, 2)
  assert.ok(remaining.includes('other-app') && !remaining.includes(first))
  assert.deepEqual(
    uploads,
    [],
    'No uploads during imports, restarts or reconnection',
  )
  // A confirmed online result must survive a cold start without a server.
  await page.route('**/api/recognition', (route) =>
    route.fulfill({ json: { enabled: true } }),
  )
  await page.route('**/api/read', (route) =>
    route.fulfill({ json: [demo.xml, demo.xml] }),
  )
  await button('Import score').click()
  await importFile({
    name: 'Book.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  })
  await button('Read notes').click()
  assert.deepEqual(uploads, [])
  await button('Send PDF').click()
  await page.locator('.playhead').waitFor()
  await context.close()
  await stop()
  await launch(true)
  await page.goto(origin + '/practice/')
  await page.getByRole('heading', { name: 'Book', exact: true }).waitFor()
  await page.locator('.playhead').waitFor()
  assert.equal(await page.locator('.status option').count(), 2)
  await button('Original PDF').click()
  await page.locator('.pdf canvas').waitFor()
  assert.equal(await button('Read notes').count(), 0)
  assert.deepEqual(uploads, [origin + '/api/read'])
  assert.deepEqual(errors, [])
  console.log(
    'Passed failed update, retry, deferred activation, cache cleanup, library preservation and offline restart with saved recognition.',
  )
} finally {
  await context?.close()
  if (server?.listening) await stop()
  await rm(temp, { recursive: true, force: true })
}
