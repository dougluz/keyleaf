import assert from 'node:assert/strict'
import { zipSync } from 'fflate'

// Original four-bar exercise. Each row pairs four right-hand quarters with
// two left-hand halves. The first two right-hand MIDI targets are E4 and G4.
function staff(steps, number) {
  const right = number === 1
  return [...steps]
    .map(
      (step) => `<note>
    <pitch><step>${step}</step><octave>${right ? 4 : 3}</octave></pitch>
    <duration>${right ? 1 : 2}</duration><voice>${number}</voice>
    <type>${right ? 'quarter' : 'half'}</type><staff>${number}</staff>
  </note>`,
    )
    .join('')
}
const measures = [
  ['EGAF', 'CD'],
  ['BAGD', 'GE'],
  ['FADC', 'FA'],
  ['DEGC', 'GC'],
]
const attributes = `<attributes>
  <divisions>1</divisions><key><fifths>0</fifths></key>
  <time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>
  <clef number="1"><sign>G</sign><line>2</line></clef>
  <clef number="2"><sign>F</sign><line>4</line></clef>
</attributes><sound tempo="108"/>`
const bars = measures.map(
  ([right, left], i) => `<measure number="${i + 1}">
  ${i === 0 ? attributes : ''}
  ${staff(right, 1)}<backup><duration>4</duration></backup>${staff(left, 2)}
</measure>`,
)
export const exercise = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${bars.join('')}</part>
</score-partwise>`

// Run inside the page. Keep Web Audio intact and observe what actually starts.
export function observePractice(midi = true) {
  if (midi) {
    window.input = { state: 'connected' }
    navigator.requestMIDIAccess = async () => ({
      inputs: new Map([['test', window.input]]),
    })
  } else navigator.requestMIDIAccess = undefined
  // Follow the actual sample URL through decoding. Several pitches share
  // a recording, so playbackRate is also needed to identify the note.
  const files = new WeakMap()
  const read = Response.prototype.arrayBuffer
  Response.prototype.arrayBuffer = async function (...args) {
    const bytes = await read.apply(this, args)
    if (this.url) files.set(bytes, new URL(this.url).pathname)
    return bytes
  }
  const decode = BaseAudioContext.prototype.decodeAudioData
  BaseAudioContext.prototype.decodeAudioData = async function (bytes, ...args) {
    const buffer = await decode.call(this, bytes, ...args)
    files.set(buffer, files.get(bytes))
    return buffer
  }

  window.sounds = []
  for (const Class of [AudioBufferSourceNode, OscillatorNode]) {
    const start = Class.prototype.start
    Class.prototype.start = function (at, ...args) {
      const result = start.call(this, at, ...args)
      window.audioClock = this.context
      if (this.buffer?.length) {
        window.sounds.push({
          kind: 'sample',
          at,
          file: files.get(this.buffer),
          cents: Math.round(1200 * Math.log2(this.playbackRate.value)),
        })
      } else {
        const hz = this.frequency?.value
        window.sounds.push({
          kind: [980, 1450].includes(hz) ? 'click' : 'fallback',
          at,
          hz,
        })
      }
      return result
    }
  }
}

export function waitForSamplePlayback(page) {
  return page.waitForFunction(
    () =>
      window.sounds.some((s) => s.kind === 'sample') &&
      Number(document.querySelector('.timeline input').value) > 0,
  )
}

async function checkPassageAudio(page) {
  // Use the Web Audio clock and scheduled start times. Browser frames and
  // Playwright can arrive late, and the scheduler queues the next pass early.
  const beat = 60 / 72
  const tolerance = 0.005
  await waitForSamplePlayback(page)
  await page.waitForFunction((duration) => {
    const first = window.sounds.find((s) => s.kind === 'sample')
    return window.audioClock.currentTime >= first.at + duration
  }, 4 * beat)
  const sounds = await page.evaluate(() => window.sounds)
  const start = sounds.find((s) => s.kind === 'sample').at
  const passage = sounds.filter(
    (s) => s.at >= start - tolerance && s.at < start + 4 * beat - tolerance,
  )
  const notes = passage.filter((s) => s.kind !== 'click')
  const clicks = passage.filter((s) => s.kind === 'click')
  // G4 uses the F-sharp recording raised one semitone. A4 plays unshifted.
  const right = [
    ['/piano/Fs4.mp3', 100],
    ['/piano/A4.mp3', 0],
  ]
  assert.deepEqual(
    notes.map((s) => [s.file, s.cents]),
    [...right, ...right],
    'only G4 and A4 on both passes',
  )
  assert.deepEqual(
    clicks.map((s) => s.hz),
    [980, 980, 980, 980],
    'one unaccented click per beat',
  )
  for (const events of [notes, clicks]) {
    events.forEach(({ kind, at }, i) => {
      assert.ok(
        Math.abs(at - start - i * beat) < tolerance,
        `${kind} ${i + 1} at ${at - start}s, expected ${i * beat}s at 72 BPM`,
      )
    })
  }
}

export async function elementCenter(el) {
  const box = await el.boundingBox()
  return [box.x + box.width / 2, box.y + box.height / 2]
}

export const midiInput =
  (page) =>
  (...pitches) =>
    page.evaluate((notes) => {
      for (const n of notes)
        window.input.onmidimessage({
          data: [n > 0 ? 144 : 128, Math.abs(n), n > 0 ? 90 : 0],
        })
    }, pitches)

export async function practiceExercise(page, capture) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('Import score').click()
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'Four corners.mxl',
    mimeType: 'application/vnd.recordare.musicxml',
    buffer: Buffer.from(
      zipSync({
        'META-INF/container.xml': Buffer.from(
          '<container><rootfiles><rootfile full-path="score.musicxml"/></rootfiles></container>',
        ),
        'score.musicxml': Buffer.from(exercise),
      }),
    ),
  })
  await button('Save to library').click()
  await page
    .getByRole('heading', { name: 'Four corners', exact: true })
    .waitFor()
  await page.locator('.playhead').waitFor()
  const tempo = page.getByLabel('Tempo in BPM')
  assert.equal(await tempo.inputValue(), '108')
  await tempo.fill('72')
  await tempo.press('Enter')
  await button('Right hand').click()
  assert.deepEqual(
    await page
      .locator('.key.cue')
      .evaluateAll((keys) => keys.map((k) => k.getAttribute('aria-label'))),
    ['E4'],
  )
  // Tapping the second and third quarter notes should loop beats [1, 3).
  await button('Loop').click()
  const heads = page.locator('.notehead use')
  await page.touchscreen.tap(...(await elementCenter(heads.nth(1))))
  await page.touchscreen.tap(...(await elementCenter(heads.nth(2))))
  await page.locator('.loopShade').waitFor()
  const timeline = page.locator('.timeline input')
  assert.equal(await timeline.inputValue(), '1')
  await button('Metronome').click()
  await page.evaluate(() => {
    window.sounds = []
  })
  await button('Play').click()
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) > 2.4,
  )
  await page.waitForFunction(
    () => Number(document.querySelector('.timeline input').value) < 1.5,
  )
  assert.ok(Number(await timeline.inputValue()) >= 1)
  await checkPassageAudio(page)
  await capture?.()
  await button('Pause').click()
  await button('Loop').click()
  await button('Previous measure').click()
  await button('Connect MIDI').click()
  await page.waitForFunction(() => window.input.onmidimessage)
  await button('Wait for MIDI').click()
  await button('Play').click()
  await page.getByText('Play E4', { exact: true }).waitFor()
  const send = midiInput(page)
  await send(60, -60)
  assert.equal(await timeline.inputValue(), '0')
  await send(64, -64)
  await page.getByText('Play G4', { exact: true }).waitFor()
  assert.equal(await timeline.inputValue(), '1')
  await button('Pause').click()
  await button('Disconnect MIDI').click()
}
