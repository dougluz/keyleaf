export const noteName = (n) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n % 12] +
  (Math.floor(n / 12) - 1)

let context, master
const buffers = new Map()
const sounding = new Set()
export function initAudio() {
  if (!context) {
    context = new AudioContext()
    master = context.createGain()
    master.connect(context.destination)
  }
  if (context.state === 'suspended') context.resume()
  return context
}
export function setVolume(value) {
  if (master) master.gain.setTargetAtTime(value, context.currentTime, 0.01)
}
const sampleKey = (pitch) =>
  Math.min(108, Math.max(21, Math.round(pitch / 3) * 3))
export function prepare(notes) {
  const keys = new Set(notes.map((n) => sampleKey(n.pitch)))
  return Promise.all(
    [...keys].map((key) => {
      if (!buffers.has(key)) {
        const file = noteName(key).replace('♯', 's')
        const pending = fetch('/piano/' + file + '.mp3')
          .then((res) => res.arrayBuffer())
          .then((data) => context.decodeAudioData(data))
          .then((buffer) => buffers.set(key, buffer))
          .catch(() => buffers.delete(key))
        buffers.set(key, pending)
      }
      return buffers.get(key)
    }),
  )
}
function voice(node, at, volume, duration, release, limit = Infinity) {
  const gain = context.createGain()
  node.connect(gain).connect(master)
  gain.gain.setValueAtTime(volume, at)
  gain.gain.setTargetAtTime(0, at + duration, release)
  // Fade the tail before the next pass without clipping a held note abruptly.
  if (limit < duration + release * 6) {
    gain.gain.cancelAndHoldAtTime(at + Math.max(0, limit - 0.012))
    gain.gain.linearRampToValueAtTime(0, at + limit)
  }
  const entry = { gain, node }
  sounding.add(entry)
  node.onended = () => sounding.delete(entry)
  node.start(at)
  node.stop(at + Math.min(limit, duration + release * 6))
  return entry
}
export function releaseNote(entry) {
  if (!sounding.has(entry)) return
  const at = context.currentTime
  entry.gain.gain.cancelScheduledValues(at)
  entry.gain.gain.setTargetAtTime(0, at, 0.012)
  entry.node.stop(at + 0.05)
  sounding.delete(entry)
}
export function silence() {
  for (const entry of sounding) releaseNote(entry)
}
export function piano(pitch, at, duration, limit) {
  const key = sampleKey(pitch),
    buffer = buffers.get(key)
  if (buffer instanceof AudioBuffer) {
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = 2 ** ((pitch - key) / 12)
    return voice(source, at, 0.62, Math.max(0.07, duration * 0.94), 0.16, limit)
  } else {
    const osc = context.createOscillator()
    osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
    return voice(osc, at, 0.1, duration, 0.08, limit)
  }
}
export function click(at, accent) {
  const osc = context.createOscillator()
  osc.frequency.value = accent ? 1450 : 980
  voice(osc, at, 0.16, 0.008, 0.015)
}
