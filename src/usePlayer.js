import { useState, useRef, useEffect } from 'react'
import { initAudio, silence, click, prepare, piano, setVolume } from './audio'

export function usePlayer(score, initialTempo) {
  const [playbackPosition, showPosition] = useState(0)
  const [previewPosition, setPreview] = useState(null)
  const position = previewPosition ?? playbackPosition
  const cursor = useRef(0)
  const [tempo, setTempo] = useState(initialTempo)
  const [playing, play] = useState(false)
  const scrubbing = previewPosition !== null && playing
  const [loop, setLoop] = useState(false)
  const [metronome, tick] = useState(false)
  const [volume, volumeTo] = useState(0.85)
  const [revision, restart] = useState(0)
  const seek = (pos, { preview = false } = {}) => {
    const beat = Math.max(0, Math.min(score?.length || 0, pos))
    if (preview) return setPreview(beat)
    setPreview(null)
    cursor.current = beat
    showPosition(cursor.current)
    restart((i) => i + 1)
  }
  const toggle = () => {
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
  options.current = { metronome, loop }
  const standalone = metronome && !playing
  useEffect(() => setVolume(volume), [volume])
  useEffect(() => {
    if (scrubbing || (!playing && !standalone)) return
    const ctx = initAudio()
    setVolume(volume)
    let dead = false,
      timer,
      frame
    // Schedule slightly ahead on the audio clock. Rendering never drives audio timing.
    async function start() {
      if (playing) await prepare(score.notes)
      if (dead) return
      const origin = playing ? cursor.current : 0
      const seconds = 60 / tempo
      const zero = ctx.currentTime + 0.025 - origin * seconds
      let nextBeat = Math.ceil(origin - 1e-6),
        nextNote = 0
      if (playing) {
        while (
          nextNote < score.notes.length &&
          score.notes[nextNote].start < origin - 1e-6
        ) {
          const note = score.notes[nextNote++]
          if (note.end > origin + 0.08)
            piano(
              note.pitch,
              zero + origin * seconds,
              (note.end - origin) * seconds,
            )
        }
      }
      function schedule() {
        const now = (ctx.currentTime - zero) / seconds
        const ahead = now + 0.12 / seconds
        if (options.current.metronome) {
          nextBeat = Math.max(nextBeat, Math.ceil(now - 0.05))
          while (nextBeat < ahead && (!playing || nextBeat < score.length)) {
            if (nextBeat >= now - 0.05)
              click(
                zero + nextBeat * seconds,
                playing
                  ? score.measures.some((m) => Math.abs(m - nextBeat) < 0.01)
                  : nextBeat % 4 === 0,
              )
            nextBeat++
          }
        }
        if (!playing) return
        while (
          nextNote < score.notes.length &&
          score.notes[nextNote].start < ahead
        ) {
          const { start, end, pitch } = score.notes[nextNote++]
          if (start >= now - 0.05)
            piano(pitch, zero + start * seconds, (end - start) * seconds)
        }
        if (now >= score.length) {
          clearInterval(timer)
          cancelAnimationFrame(frame)
          seek(0)
          if (!options.current.loop) {
            play(false)
            tick(false)
          }
        }
      }
      function update() {
        cursor.current = Math.max(
          origin,
          Math.min(score.length, (ctx.currentTime - zero) / seconds),
        )
        showPosition(cursor.current)
        frame = requestAnimationFrame(update)
      }
      if (playing) update()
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
  }, [playing, standalone, tempo, revision, score, scrubbing])
  const bar = score
    ? Math.max(
        0,
        score.measures.findLastIndex((m) => m <= position),
      )
    : 0
  function skip(delta) {
    const index =
      delta < 0 && position - score.measures[bar] > 0.25 ? bar : bar + delta
    seek(score.measures[Math.max(0, index)] ?? 0)
  }
  return {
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
    setLoop,
    stop() {
      play(false)
      tick(false)
    },
  }
}
