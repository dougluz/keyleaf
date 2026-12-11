// MusicXML sound tempo is in quarter notes per minute. A printed metronome
// marking may instead count another note value (e.g. dotted quarter).
const quarterLengths = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
}
export function initialTempo(xml) {
  const sound = xml.match(/<sound\b[^>]*\btempo\s*=\s*["']([\d.]+)["']/)
  if (Number(sound?.[1]) > 0) return Number(sound[1])
  const mark = xml.match(/<metronome\b[^>]*>([\s\S]*?)<\/metronome>/)?.[1]
  if (!mark) return null
  const unit = mark.match(/<beat-unit>([^<]+)/)?.[1]
  const bpm = Number(mark.match(/<per-minute[^>]*>\s*(\d+)/)?.[1])
  return (
    (quarterLengths[unit] || 1) *
      (mark.includes('<beat-unit-dot') ? 1.5 : 1) *
      bpm || null
  )
}

export function printedTempo(text) {
  const match = text.match(
    /(?:♩\s*=\s*|\bBPM\s*[:=]?\s*)(\d{2,3})\b|\b(\d{2,3})\s*BPM\b/i,
  )
  const value = Number(match?.[1] || match?.[2])
  return value >= 20 && value <= 300 ? value : null
}
