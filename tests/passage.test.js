import test from 'node:test'
import assert from 'node:assert/strict'
import { passage, positionAt, createSchedule } from '../src/passage.js'

const score = {
  length: 5,
  measures: [0, 2, 4],
  notes: [
    { pitch: 40, start: 0, end: 4 },
    { pitch: 60, start: 1, end: 1.5 },
    { pitch: 62, start: 2, end: 3 },
    { pitch: 65, start: 2, end: 3 },
    { pitch: 69, start: 3, end: 5 },
  ],
}

test('either drag direction includes both selected chords and handles the last note', () => {
  assert.deepEqual(passage(score, 2, 1), { start: 1, end: 3 })
  assert.deepEqual(passage(score, 1, 2), { start: 1, end: 3 })
  assert.deepEqual(passage(score, 3, 3), { start: 3, end: 5 })
})

test('loop wraps the cursor and schedules notes and clicks through each boundary', () => {
  const loop = passage(score, 1, 2)
  const queue = createSchedule(score, loop, 1.75)
  const notes = [],
    clicks = []
  for (let now = 1.75; now < 5.25; now += 0.125) {
    queue(
      now,
      now + 0.25,
      (pitch, at, length) => notes.push([pitch, at, length]),
      (at, accent) => clicks.push([at, accent]),
    )
  }
  assert.deepEqual(notes, [
    [40, 1.75, 1.25],
    [62, 2, 1],
    [65, 2, 1],
    [40, 3, 2],
    [60, 3, 0.5],
    [62, 4, 1],
    [65, 4, 1],
    [40, 5, 2],
    [60, 5, 0.5],
  ])
  assert.deepEqual(clicks, [
    [2, true],
    [3, false],
    [4, true],
    [5, false],
  ])
  assert.equal(positionAt(3, loop, score.length), 1)
  assert.equal(positionAt(7.125, loop, score.length), 1.125)
  assert.equal(positionAt(7.125, null, score.length), 5)
})

test('normal playback stops, while a whole-song loop schedules the next downbeat', () => {
  for (const repeat of [false, true]) {
    const queue = createSchedule(
      score,
      repeat ? { start: 0, end: 5 } : null,
      4.9,
    )
    const notes = []
    queue(
      4.9,
      5.1,
      (pitch, at) => notes.push([pitch, at]),
      () => {},
    )
    assert.deepEqual(
      notes,
      repeat
        ? [
            [69, 4.9],
            [40, 5],
          ]
        : [[69, 4.9]],
    )
  }
})
