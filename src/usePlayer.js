import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import { createSchedule, passage, positionAt } from './passage'
import { handNotes, practiceSteps, midiFollower } from './practice'
import {
  initAudio,
  releaseNote,
  silence,
  click,
  prepare,
  piano,
  setVolume,
} from './audio'

export function usePlayer(score, initialTempo, midi) {
  const [playbackPosition, showPosition] = useState(0)
  const [previewPosition, setPreview] = useState(null)
  const position = previewPosition ?? playbackPosition
  const cursor = useRef(0)
  const [tempo, setTempo] = useState(initialTempo)
  const [playing, play] = useState(false)
  const scrubbing = previewPosition !== null && playing
  const [hand, setHand] = useState('both')
  const [waiting, setWaiting] = useState(false)
  const notes = useMemo(() => handNotes(score, hand), [score, hand])
  const [loop, setLoop] = useState(null)
  const steps = useMemo(() => practiceSteps(notes, loop), [notes, loop])
  const next = steps.findIndex((step) => step.beat > position)
  const upcoming = (next < 0 && loop ? steps[0] : steps[next])?.pitches ?? []
  const target = waiting ? steps.find((step) => step.beat === position) : null
  const [selection, setSelection] = useState(null)
  useEffect(() => {
    setSelection(null)
    setLoop(null)
    setHand('both')
    setWaiting(false)
  }, [score])
  const [metronome, tick] = useState(false)
  const [volume, volumeTo] = useState(0.85)
  const [revision, restart] = useState(0)
  const seek = (pos, { preview = false, within = loop } = {}) => {
    let beat = Math.max(0, Math.min(score?.length || 0, pos))
    if (within && !within.whole) {
      if (beat < within.start) beat = within.start
      if (beat >= within.end)
        beat = score.notes.findLast((n) => n.start < within.end).start
    }
    if (preview) return setPreview(beat)
    setPreview(null)
    cursor.current = beat
    showPosition(cursor.current)
    restart((i) => i + 1)
  }
  function toggleLoop() {
    if (loop) return setLoop(null)
    if (selection) {
      play(selection.resume)
      setSelection(null)
      return
    }
    setSelection({ first: null, resume: playing })
    play(false)
  }
  function selectNotes(first, last) {
    if (last == null) {
      setSelection({ ...selection, first })
      return
    }
    const range = passage(score, first, last)
    setLoop(range)
    seek(range.start, { within: range })
    if (selection) play(selection.resume)
    setSelection(null)
  }
  function repeatSong() {
    setLoop({ start: 0, end: score.length, whole: true })
    play(selection.resume)
    setSelection(null)
  }
  function toggleWaiting() {
    initAudio()
    if (!waiting && !midi.connected) {
      play(false)
      midi.connect()
    }
    setWaiting(!waiting)
  }
  const toggle = () => {
    if (!playing && waiting && !midi.connected) {
      midi.connect()
      return
    }
    if (!steps.length) return
    setSelection(null)
    initAudio()
    if (!playing && cursor.current >= score.length) seek(0)
    if (playing) tick(false)
    play(!playing)
  }
  const toggleMetro = () => {
    initAudio()
    tick(!metronome)
  }
  const options = useRef({})
  options.current = { metronome }
  const timed = playing && !waiting
  const standalone = metronome && !timed && !selection?.resume
  useLayoutEffect(() => {
    if (!waiting || !score || scrubbing || selection) return
    if (!steps.length || !midi.connected) {
      play(false)
      return
    }
    const follower = midiFollower(steps, cursor.current, !!loop)
    function pointToTarget() {
      cursor.current = follower.target?.beat ?? score.length
      showPosition(cursor.current)
      if (!follower.target) {
        play(false)
        tick(false)
      }
    }
    if (cursor.current < score.length || playing) pointToTarget()
    if (!playing) return
    const ctx = initAudio()
    prepare(notes)
    const voices = new Map()
    midi.receiver.current = (pitch, down) => {
      if (down) {
        voices.set(pitch, piano(pitch, ctx.currentTime, 8))
      } else {
        releaseNote(voices.get(pitch))
        voices.delete(pitch)
      }
      if (follower.input(pitch, down)) pointToTarget()
    }
    return () => {
      midi.receiver.current = null
      voices.forEach(releaseNote)
    }
  }, [
    waiting,
    score,
    playing,
    scrubbing,
    selection,
    steps,
    loop,
    midi.connected,
    midi.receiver,
    revision,
    notes,
  ])
  useEffect(() => {
    if (!steps.length && playing) play(false)
  }, [steps, playing])
  useEffect(() => setVolume(volume), [volume])
  useEffect(() => {
    if (scrubbing || (!timed && !standalone)) return
    const ctx = initAudio()
    setVolume(volume)
    let dead = false,
      timer,
      frame
    // Schedule slightly ahead on the audio clock. Rendering never drives audio timing.
    async function start() {
      if (timed) await prepare(notes)
      if (dead) return
      const origin = timed ? cursor.current : 0
      const seconds = 60 / tempo
      const zero = ctx.currentTime + 0.025 - origin * seconds
      const queue = timed && createSchedule({ ...score, notes }, loop, origin)
      let nextBeat = 0
      function playNote(pitch, beat, duration, remaining) {
        piano(
          pitch,
          zero + beat * seconds,
          duration * seconds,
          loop ? remaining * seconds : Infinity,
        )
      }
      function playClick(beat, accent) {
        if (options.current.metronome) click(zero + beat * seconds, accent)
      }
      function schedule() {
        const now = (ctx.currentTime - zero) / seconds
        const ahead = now + 0.12 / seconds
        if (!timed) {
          nextBeat = Math.max(nextBeat, Math.ceil(now - 0.05))
          while (nextBeat < ahead) {
            playClick(nextBeat, nextBeat % 4 === 0)
            nextBeat++
          }
          return
        }
        queue(now, ahead, playNote, playClick)
        if (!loop && now >= score.length) {
          clearInterval(timer)
          cancelAnimationFrame(frame)
          seek(0)
          play(false)
          tick(false)
        }
      }
      function update() {
        const beat = Math.max(origin, (ctx.currentTime - zero) / seconds)
        cursor.current = positionAt(beat, loop, score.length)
        showPosition(cursor.current)
        frame = requestAnimationFrame(update)
      }
      if (timed) update()
      timer = setInterval(schedule, 30)
      schedule()
    }
    start()
    return () => {
      dead = true
      clearInterval(timer)
      cancelAnimationFrame(frame)
      silence()
    }
  }, [timed, standalone, tempo, revision, score, scrubbing, loop, notes])
  const bar = score
    ? Math.max(
        0,
        score.measures.findLastIndex((m) => m <= position),
      )
    : 0
  function skip(delta) {
    const index =
      delta < 0 && position - score.measures[bar] > 0.25 ? bar : bar + delta
    const target = score.measures[Math.max(0, index)] ?? 0
    seek(loop && target >= loop.end ? loop.start : target)
  }
  return {
    hand,
    setHand,
    notes,
    waiting,
    toggleWaiting,
    target,
    upcoming,
    hasNotes: steps.length > 0,
    playing,
    toggle,
    seek,
    skip,
    position,
    bar,
    tempo,
    setTempo,
    metronome,
    toggleMetro,
    volume,
    volumeTo,
    loop,
    selection,
    toggleLoop,
    selectNotes,
    repeatSong,
    stop() {
      setSelection(null)
      play(false)
      tick(false)
    },
  }
}
