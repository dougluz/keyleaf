import test from 'node:test'
import assert from 'node:assert/strict'
import { handNotes, practiceSteps, midiFollower } from '../src/practice.js'
import { createSchedule } from '../src/passage.js'

const score = {
  splitHands: true,
  length: 4,
  measures: [0],
  notes: [
    { start: 0, end: 2, hand: 'left', pitch: 61 },
    { start: 0, end: 1, hand: 'right', pitch: 55 },
    { start: 1, end: 2, hand: 'right', pitch: 55 },
    { start: 2, end: 3, hand: 'right', pitch: 62 },
    { start: 2, end: 3, hand: 'left', pitch: 62 },
  ],
}
test('playback filters written hands even when they cross or share a pitch', () => {
  for (const [hand, pitches] of [
    ['left', [61, 62]],
    ['right', [55, 55, 62]],
    ['both', [61, 55, 55, 62, 62]],
  ]) {
    const played = []
    createSchedule({ ...score, notes: handNotes(score, hand) }, null, 0)(
      0,
      4,
      (pitch) => played.push(pitch),
      () => {},
    )
    assert.deepEqual(played, pitches)
  }
  assert.equal(handNotes({ ...score, splitHands: false }, 'right'), score.notes)
})
test('wait for exact pitches held together and a new attack for repeated notes', () => {
  const steps = practiceSteps(score.notes)
  assert.deepEqual(steps, [
    { beat: 0, pitches: [61, 55] },
    { beat: 1, pitches: [55] },
    { beat: 2, pitches: [62] },
  ])
  const follower = midiFollower(steps, 0, false)
  assert.equal(follower.input(73, true), false)
  assert.equal(follower.input(61, true), false)
  follower.input(61, false)
  assert.equal(follower.input(55, true), false)
  assert.equal(follower.input(61, true), true)
  assert.equal(follower.target.beat, 1)
  assert.equal(follower.input(55, false), false)
  assert.equal(follower.input(55, true), true)
  assert.equal(follower.input(62, true), true)
  assert.equal(follower.target, undefined)
})
test('loops include held notes at entry and wrap without waiting for the muted staff', () => {
  const left = handNotes(score, 'left')
  const steps = practiceSteps(left, { start: 0.5, end: 2 })
  assert.deepEqual(steps, [{ beat: 0.5, pitches: [61] }])
  const follower = midiFollower(steps, 1, true)
  assert.equal(follower.input(55, true), false)
  assert.equal(follower.input(61, true), true)
  assert.equal(follower.target.beat, 0.5)
  assert.deepEqual(practiceSteps(left, { start: 3, end: 4 }), [])
})
