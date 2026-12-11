import React, { useState, useMemo, useLayoutEffect, useRef } from 'react'
import { initAudio, noteName, prepare, piano } from './audio'
const black = (p) => [1, 3, 6, 8, 10].includes(p % 12)
const keys = Array.from({ length: 88 }, (_, i) => 21 + i)
const whites = keys.filter((p) => !black(p))

export function Piano({ score, position, held, loop }) {
  const [pressed, press] = useState([])
  const { cue, upcoming } = useMemo(() => {
    if (!score) return { cue: [], upcoming: [] }
    const current = score.notes.filter(
      (n) => n.start <= position && n.end > position,
    )
    const upcoming = []
    let first = score.notes.findIndex((n) => n.start > position)
    if (loop && (first < 0 || score.notes[first].start >= loop.end)) {
      first = score.notes.findIndex((n) => n.start >= loop.start)
    }
    for (
      let i = first;
      i >= 0 &&
      i < score.notes.length &&
      score.notes[i].start === score.notes[first].start;
      i++
    ) {
      upcoming.push(score.notes[i].pitch)
    }
    return { cue: current.map((n) => n.pitch), upcoming }
  }, [score, position, loop])
  const bounds = useMemo(() => {
    const pitches = score?.notes.map((n) => n.pitch) || [60]
    const min = Math.min(36, ...pitches),
      max = Math.max(84, ...pitches)
    return whites.filter(
      (n) =>
        n >= (min < 24 ? 21 : min < 36 ? 24 : 36) &&
        n <= Math.min(108, Math.ceil(max / 12) * 12),
    )
  }, [score])
  const size = 100 / bounds.length
  const board = useRef()
  const cueId = cue.concat(upcoming).join(',')
  useLayoutEffect(() => {
    const scroll = board.current
    const target = scroll.querySelectorAll('.cue,.upcoming')
    if (!target.length || scroll.scrollWidth <= scroll.clientWidth) return
    const left = target[0].offsetLeft
    const right =
      target[target.length - 1].offsetLeft +
      target[target.length - 1].offsetWidth
    if (
      left < scroll.scrollLeft ||
      right > scroll.scrollLeft + scroll.clientWidth - 14
    )
      scroll.scrollLeft = (left + right - scroll.clientWidth) / 2
  }, [cueId])
  async function sound(p) {
    const ctx = initAudio()
    press((prev) => [...prev, p])
    setTimeout(() => press((prev) => prev.filter((n) => n !== p)), 370)
    await prepare([{ pitch: p }])
    piano(p, ctx.currentTime, 0.65)
  }
  const pressedKeys = [...pressed, ...held]
  return (
    <div ref={board} className="keyboard" aria-label="Piano keyboard">
      <div className="keys">
        {keys
          .filter((p) => p >= bounds[0] && p <= bounds.at(-1))
          .map((p) => {
            const sharp = black(p)
            const left =
              bounds.indexOf(sharp ? p - 1 : p) * size +
              (sharp ? 0.68 * size : 0)
            const active = cue.includes(p)
            const next = upcoming.includes(p)
            return (
              <button
                key={p}
                title={next ? 'Next · ' + noteName(p) : noteName(p)}
                aria-label={noteName(p)}
                onPointerDown={(e) => {
                  e.preventDefault()
                  sound(p)
                }}
                onClick={(e) => {
                  if (!e.detail) sound(p)
                }}
                className={
                  'key ' +
                  (sharp ? 'black' : 'white') +
                  (active ? ' cue' : '') +
                  (next ? ' upcoming' : '') +
                  (pressedKeys.includes(p) ? ' pressed' : '')
                }
                style={{
                  left: left + '%',
                  width: (sharp ? 0.64 : 1) * size + '%',
                }}
              >
                {(p % 12 === 0 ||
                  active ||
                  next ||
                  pressedKeys.includes(p)) && <span>{noteName(p)}</span>}
              </button>
            )
          })}
      </div>
    </div>
  )
}
