import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { demo } from '../src/moonlight.js'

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
  await page.goto(process.env.APP_URL || 'http://localhost:5173')
  await page.locator('.playhead').waitFor()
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
  await button('Keyboard').click()
  assert.equal(await page.locator('.keyboard').count(), 0)
  await button('Keyboard').click()
  await button('Connect MIDI').click()
  await page.waitForFunction(() => window.input.onmidimessage)
  await page.evaluate(() => window.input.onmidimessage({ data: [144, 60, 97] }))
  await page.locator('.midi').getByText('C4').waitFor()
  await page.evaluate(() => window.input.onmidimessage({ data: [128, 60, 0] }))
  await page.locator('.midi').getByText('MIDI connected').waitFor()
  await button('Import PDF').click()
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
  await button('Delete Library test').click()
  await page.getByRole('heading', { name: demo.title }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Passed playback, metronome, tempo, cursor, keyboard, simulated MIDI, import, reload and deletion.',
  )
} finally {
  await browser.close()
}
