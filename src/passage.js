// Both tapped notes belong to the selection, including their full chords.
// The next distinct onset is the exclusive end of the playback window.
export function passage(score, first, last) {
  const start = Math.min(first, last)
  const finalNote = Math.max(first, last)
  const end =
    score.notes.find((n) => n.start > finalNote)?.start ?? score.length
  return { start, end }
}

export function positionAt(beat, loop, length) {
  if (!loop || beat < loop.end) return Math.min(beat, length)
  return loop.start + ((beat - loop.end) % (loop.end - loop.start))
}

// Each pass uses absolute beats on a continuously running clock. Schedule the
// following pass in advance, so even short loops don't wait for a UI frame.
export function createSchedule(score, loop, origin) {
  const start = loop?.start ?? 0
  const end = loop?.end ?? score.length
  if (end <= start) throw new RangeError('Empty playback interval')
  const notes = score.notes.filter((n) => n.start < end && n.end > start)
  const downbeats = new Set(score.measures)
  let from = origin,
    offset = 0,
    noteIndex = 0,
    beat = Math.ceil(from)
  return function schedule(now, ahead, playNote, tick) {
    while (true) {
      const limit = Math.min(ahead - offset, end)
      while (noteIndex < notes.length && notes[noteIndex].start < limit) {
        const note = notes[noteIndex++]
        const onset = Math.max(from, note.start)
        if (note.end <= onset || onset + offset < now - 0.05) continue
        playNote(
          note.pitch,
          onset + offset,
          Math.min(end, note.end) - onset,
          end - onset,
        )
      }
      while (beat < limit) {
        if (beat + offset >= now - 0.05)
          tick(beat + offset, downbeats.has(beat))
        beat++
      }
      if (!loop || ahead <= offset + end) break
      offset += end - start
      from = start
      noteIndex = 0
      beat = Math.ceil(from)
    }
  }
}
