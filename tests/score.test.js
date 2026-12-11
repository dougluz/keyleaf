import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { musicXML } from '../src/archive.js'
import { demo } from '../src/moonlight.js'
import { initialTempo, printedTempo } from '../src/tempo.js'
import { noteName } from '../src/audio.js'

test('reads plain scores and the selected file inside a compressed MusicXML book', () => {
  assert.equal(musicXML(strToU8(demo.xml)), demo.xml)
  const files = zipSync({
    'META-INF/container.xml': strToU8(
      '<rootfile full-path="piano/piece.musicxml"/>',
    ),
    'index.xml': strToU8('wrong file'),
    'piano/piece.musicxml': strToU8(demo.xml),
  })
  assert.equal(musicXML(files), demo.xml)
  assert.throws(() => musicXML(strToU8('<html/>')), /partwise/)
})
test('finds tempo and distinguishes missing tempo from an explicit value', () => {
  assert.equal(initialTempo(demo.xml), 54)
  assert.equal(
    initialTempo(
      '<metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome>',
    ),
    90,
  )
  assert.equal(initialTempo('<sound dynamics="70"/>'), null)
  assert.equal(printedTempo('♩ = 104'), 104)
  assert.equal(printedTempo('Allegro 132 BPM'), 132)
  assert.equal(printedTempo('Opus 27, No. 2'), null)
})
test('MIDI note names follow scientific pitch notation', () => {
  assert.deepEqual([21, 60, 61, 69, 108].map(noteName), [
    'A0',
    'C4',
    'C♯4',
    'A4',
    'C8',
  ])
})
