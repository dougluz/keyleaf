import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { demo } from '../src/moonlight.js'
import { checkLocalImports } from './local-imports.mjs'

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
})
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.input = { state: 'connected' }
    navigator.requestMIDIAccess = async () => ({
      inputs: new Map([['test', window.input]]),
    })
    window.sounds = []
    for (const Class of [AudioBufferSourceNode, OscillatorNode]) {
      const start = Class.prototype.start
      Class.prototype.start = function (...args) {
        window.sounds.push(Class.name)
        return start.apply(this, args)
      }
    }
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const progress = () =>
    page.locator('.timeline input').evaluate((el) => Number(el.value))
  const url = process.env.APP_URL || 'http://localhost:5173'
  await page.goto(new URL('/', url).href)
  await button('Play demo').click()
  await page.waitForFunction(
    () =>
      window.sounds.includes('AudioBufferSourceNode') &&
      Number(document.querySelector('.timeline input').value) > 0,
  )
  await button('Pause').click()
  await button('Decrease tempo').click()
  assert.equal(await page.getByLabel('Tempo in BPM').inputValue(), '53')
  await page.getByRole('link', { name: 'Import a score' }).click()
  await page.getByRole('dialog').waitFor()
  await button('Close').click()
  await page.getByRole('link', { name: 'Keyleaf' }).click()
  await page.locator('header').getByRole('link', { name: 'Open app' }).click()
  await page.waitForURL('**/practice/')
  await page.locator('.playhead').waitFor()
  assert.equal(await page.getByLabel('Tempo in BPM').inputValue(), '54')
  for (const zoom of ['Zoom in', 'Zoom out']) {
    await button(zoom).click()
    await page.waitForTimeout(150)
    const [key, head] = await Promise.all([
      page.locator('.notehead use').first().boundingBox(),
      page.locator('.playhead').boundingBox(),
    ])
    assert.ok(
      key.width > 0 &&
        Math.abs(key.x + key.width / 2 - head.x - head.width / 2) < 2,
      'playhead alignment',
    )
  }
  const staff = await page.locator('.notation').boundingBox()
  const x = Math.round(staff.x + staff.width / 2)
  const y = Math.round(staff.y + staff.height / 2)
  const paperX = async () => (await page.locator('.paper').boundingBox()).x
  const initialX = await paperX()
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const distance of [36, 157, 90]) {
    await page.mouse.move(x - distance, y, { steps: 4 })
    await page.waitForFunction(
      (expected) =>
        Math.abs(
          document.querySelector('.paper').getBoundingClientRect().x - expected,
        ) < 1,
      initialX - distance,
      { timeout: 1500 },
    )
  }
  const heldPosition = await progress()
  assert.ok(heldPosition > 0)
  await page.mouse.up()
  assert.equal(
    await progress(),
    heldPosition,
    'release keeps the dragged position',
  )
  await button('Previous measure').click()
  assert.equal(await progress(), 0)
  await button('Metronome').click()
  await button('Play').click()
  await page.waitForFunction(
    () =>
      window.sounds.includes('AudioBufferSourceNode') &&
      window.sounds.includes('OscillatorNode'),
  )
  await page.waitForTimeout(650)
  const before = await progress()
  assert.ok(before > 0)
  const tempo = page.getByLabel('Tempo in BPM')
  await tempo.fill('120')
  await tempo.press('Enter')
  await page.waitForTimeout(700)
  await button('Pause').click()
  assert.ok((await progress()) > before + 1)
  await button('Next measure').click()
  assert.equal(await progress(), 4)
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, left) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: left == null ? [] : [{ x: left, y }],
    })
  await button('Play').click()
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) > 4,
  )
  await touch('touchStart', x)
  await touch('touchMove', x - 50)
  await touch('touchMove', x - 210)
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) > 6,
    null,
    { timeout: 750 },
  )
  const touchPosition = await progress()
  await page.waitForTimeout(140)
  assert.equal(
    await progress(),
    touchPosition,
    'playback waits during a touch drag',
  )
  await touch('touchEnd')
  await page.waitForFunction(
    (beat) => Number(document.querySelector('.timeline input').value) > beat,
    touchPosition,
    { timeout: 1500 },
  )
  await button('Pause').click()
  await page.touchscreen.tap(x, y)
  assert.ok(
    (await progress()) > touchPosition + 1,
    'tapping still seeks to a note',
  )
  // A drag includes both endpoints. The opening triplets give us three
  // consecutive onsets from beat 1 through the boundary at beat 2.
  await page.reload()
  await page.locator('.playhead').waitFor()
  await button('Loop').click()
  const noteheads = page.locator('.notehead use')
  const point = async (el) => {
    const box = await el.boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  const drag = async (from, to) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move(...to, { steps: 6 })
    await page.mouse.up()
  }
  await drag(await point(noteheads.nth(3)), await point(noteheads.nth(5)))
  await page.locator('.withLoop').waitFor()
  assert.equal(await progress(), 1)
  const shade = page.locator('.loopShade')
  const shadeX = (await shade.boundingBox()).x
  await button('Play').click()
  for (const bpm of [120, 180]) {
    await tempo.fill(String(bpm))
    await tempo.press('Enter')
    const positions = await page.evaluate(async () => {
      const input = document.querySelector('.timeline input')
      const readings = []
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 45))
        readings.push(Number(input.value))
      }
      return readings
    })
    assert.ok(
      positions.every((beat) => beat >= 1 && beat < 2),
      'playback stays inside the selected beat',
    )
    assert.ok(
      positions.some((beat, i) => beat < positions[i - 1]),
      'the selection repeats',
    )
    assert.equal(
      (await shade.boundingBox()).x,
      shadeX,
      'short loops stay still',
    )
  }
  await button('Pause').click()
  const handle = await point(page.locator('[data-edge="start"]'))
  await drag(handle, [handle[0] - 50, handle[1]])
  assert.ok(
    (await progress()) < 1,
    'adjusting the left boundary seeks to the revised start',
  )
  await button('Loop').click()
  assert.equal(await shade.count(), 0)
  await button('Loop').click()
  await page.touchscreen.tap(...(await point(noteheads.nth(6))))
  await page.touchscreen.tap(...(await point(noteheads.nth(8))))
  await page.locator('.withLoop').waitFor()
  assert.equal(await progress(), 2)
  await button('Loop').click()
  await button('Loop').click()
  await button('Whole song').click()
  assert.equal(await button('Loop').getAttribute('aria-pressed'), 'true')
  assert.equal(await shade.count(), 0)
  await button('Loop').click()
  await button('Keyboard').click()
  assert.equal(await page.locator('.keyboard').count(), 0)
  await button('Keyboard').click()
  await button('Connect MIDI').click()
  await page.waitForFunction(() => window.input.onmidimessage)
  await page.evaluate(() => window.input.onmidimessage({ data: [144, 60, 97] }))
  await page.locator('.midi').getByText('C4').waitFor()
  await page.evaluate(() => window.input.onmidimessage({ data: [128, 60, 0] }))
  await page.locator('.midi').getByText('MIDI connected').waitFor()
  // Use the demo's opening chord: left C#2 + C#3 and right G#3.
  const midiNotes = (...pitches) =>
    page.evaluate((notes) => {
      for (const n of notes)
        window.input.onmidimessage({
          data: [n > 0 ? 144 : 128, Math.abs(n), n > 0 ? 90 : 0],
        })
    }, pitches)
  const cueNames = () =>
    page
      .locator('.key.cue')
      .evaluateAll((keys) => keys.map((k) => k.getAttribute('aria-label')))
  await button('Previous measure').click()
  await button('Left hand').click()
  assert.deepEqual(await cueNames(), ['C♯2', 'C♯3'])
  await button('Right hand').click()
  assert.deepEqual(await cueNames(), ['G♯3'])
  await button('Both hands').click()
  await button('Wait for MIDI').click()
  await button('Play').click()
  await page.waitForTimeout(350)
  assert.equal(await progress(), 0, 'wait mode has no clock advancement')
  await midiNotes(68, -68, 37, 49)
  await page.waitForTimeout(90)
  assert.equal(await progress(), 0, 'wrong octave and partial chords must wait')
  await midiNotes(56, -56, -37, -49)
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) > 0,
  )
  assert.ok(Math.abs((await progress()) - 1 / 3) < 0.001)
  assert.deepEqual(await cueNames(), ['C♯4'])
  await midiNotes(61, -61, 64, -64)
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) === 1,
  )
  await button('Pause').click()
  await midiNotes(56, -56)
  assert.equal(await progress(), 1)
  await button('Previous measure').click()
  await button('Left hand').click()
  await button('Play').click()
  await midiNotes(56, -56, 49, 37, -37, -49)
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) === 4,
  )
  await button('Pause').click()
  await button('Previous measure').click()
  await button('Right hand').click()
  await button('Loop').click()
  await drag(await point(noteheads.nth(0)), await point(noteheads.nth(2)))
  await button('Play').click()
  await midiNotes(56, -56, 61, -61)
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) > 0.6,
  )
  await midiNotes(64, -64)
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) === 0,
  )
  await button('Disconnect MIDI').click()
  await button('Play').waitFor()
  await page.waitForTimeout(150)
  assert.equal(
    await progress(),
    0,
    'unplugging cannot resume automatic playback',
  )
  await button('Wait for MIDI').click()
  await button('Loop').click()
  await button('Import score').click()
  const pdf = process.env.TEST_PDF
  await page.locator('input[type=file]').setInputFiles(
    pdf || {
      name: 'Test.musicxml',
      mimeType: 'application/xml',
      buffer: Buffer.from(demo.xml),
    },
  )
  await page.getByLabel('Title', { exact: true }).fill('Library test')
  await button('Save to library').click()
  await page.getByRole('heading', { name: 'Library test' }).waitFor()
  if (pdf) {
    await page.locator('.pdfNav').waitFor()
    await button('Read notes').click()
    await button('Send PDF').click()
    await page
      .getByRole('status')
      .filter({ hasText: 'Reading your score' })
      .waitFor()
    await button('View original PDF').click()
    await page.locator('.pdf canvas').waitFor()
    await page.waitForFunction(
      () => document.querySelector('canvas')?.width > 400,
    )
    await button('Original PDF').waitFor({ timeout: 180000 })
  }
  await page.locator('.playhead').waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Library test' }).waitFor()
  await page.locator('.playhead').waitFor()
  await button('Play').click()
  await page.waitForFunction(() =>
    window.sounds.includes('AudioBufferSourceNode'),
  )
  await button('Pause').click()
  await button('My library').click()
  await button('Delete Library test').click()
  await button('Delete score').click()
  await button('Back to practice').click()
  await page.getByRole('heading', { name: demo.title }).waitFor()
  await checkLocalImports(page)
  assert.deepEqual(errors, [])
  console.log(
    'Passed landing page, demo playback, practice playback, passage loops, metronome, tempo, cursor, keyboard, hand selection, simulated MIDI wait mode, local import, recognition consent, offline reuse, reload and deletion.',
  )
} finally {
  await browser.close()
}
