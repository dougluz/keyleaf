export function handNotes(score, hand) {
  if (!score) return []
  if (!score.splitHands || hand === 'both') return score.notes
  return score.notes.filter((n) => n.hand === hand)
}

// Each step contains new attacks only. At a loop boundary include notes that
// were already sounding, just as the timed player does when it starts there.
export function practiceSteps(notes, loop) {
  const start = loop?.start ?? 0
  const end = loop?.end ?? Infinity
  const steps = []
  for (const note of notes) {
    if (note.start >= end) break
    if (note.end <= start) continue
    const beat = Math.max(start, note.start)
    if (steps.at(-1)?.beat !== beat) steps.push({ beat, pitches: [] })
    const pitches = steps.at(-1).pitches
    if (!pitches.includes(note.pitch)) pitches.push(note.pitch)
  }
  return steps
}

// A chord must be held together. Only fresh key presses count toward the
// current step, including when two consecutive chords share a pitch.
export function midiFollower(steps, position, repeat) {
  let index = steps.findIndex((step) => step.beat >= position - 1e-6)
  if (index < 0) index = repeat ? 0 : steps.length - 1
  const pressed = new Set()
  return {
    get target() {
      return steps[index]
    },
    input(pitch, down) {
      const current = steps[index]
      if (!down) {
        pressed.delete(pitch)
        return false
      }
      if (!current?.pitches.includes(pitch)) return false
      pressed.add(pitch)
      if (!current.pitches.every((p) => pressed.has(p))) return false
      pressed.clear()
      index++
      if (repeat && index === steps.length) index = 0
      return true
    },
  }
}
