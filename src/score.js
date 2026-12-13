import createModule from 'verovio/wasm'
import { VerovioToolkit } from 'verovio/esm'
import { initialTempo } from './tempo'
import DOMPurify from 'dompurify'

DOMPurify.addHook('uponSanitizeAttribute', (_, data) => {
  if (data.attrName.endsWith('href') && !data.attrValue.startsWith('#'))
    data.keepAttr = false
})
const wasm = createModule()
// Validation and opening an imported MusicXML file need the same engraving.
// Keep a single result, replacing it as soon as the active score changes.
let current
export function engrave(xml) {
  if (!current || current.xml !== xml) {
    const job = renderScore(xml)
    current = { xml, job }
    job.catch(() => {
      if (current?.job === job) current = null
    })
  }
  return current.job
}

async function renderScore(xml) {
  const tk = new VerovioToolkit(await wasm)
  try {
    tk.setOptions({
      breaks: 'none',
      svgAdditionalAttribute: ['staff@n'],
      header: 'none',
      footer: 'none',
      adjustPageHeight: true,
      scale: 56,
      spacingStaff: 10,
      spacingLinear: 0.37,
      spacingNonLinear: 0.56,
      pageMarginBottom: 20,
      pageMarginTop: 20,
    })
    if (!tk.loadData(xml)) throw new Error('Invalid notation')
    tk.renderToMIDI()
    const map = tk.renderToTimemap({ includeMeasures: true })
    const measures = [],
      notes = [],
      active = new Map()
    for (const { on, off, qstamp, measureOn } of map) {
      if (measureOn) measures.push(qstamp)
      for (const id of off || []) {
        const note = active.get(id)
        if (note) note.end = qstamp
        active.delete(id)
      }
      for (const id of on || []) {
        const { pitch } = tk.getMIDIValuesForElement(id)
        if (!Number.isFinite(pitch)) continue
        const note = { id, pitch, start: qstamp, end: qstamp + 0.25 }
        active.set(id, note)
        notes.push(note)
      }
    }
    const length = map.at(-1)?.qstamp
    // Grace notes at the final boundary cannot form a playable interval.
    while (notes.length && notes.at(-1).start >= length) notes.pop()
    if (!notes.length || !length) throw new Error('No playable notes')
    const svg = DOMPurify.sanitize(tk.renderToSVG(1), {
      RETURN_DOM: true,
      ADD_TAGS: ['use'],
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ['style', 'image', 'a', 'animate', 'set'],
    })
    // Use the written staff, even when the right hand plays below middle C.
    const staffByNote = new Map()
    const staves = new Set()
    for (const staff of svg.querySelectorAll('.staff')) {
      const number = staff.getAttribute('data-n')
      staves.add(number)
      for (const element of staff.querySelectorAll('.note')) {
        staffByNote.set(element.id, number)
      }
    }
    for (const note of notes) {
      const staff = staffByNote.get(note.id.replace(/-rend\d+$/, ''))
      note.hand = staff === '1' ? 'right' : staff === '2' ? 'left' : null
    }
    const splitHands =
      staves.size === 2 &&
      notes.every((n) => n.hand) &&
      notes.some((n) => n.hand === 'left') &&
      notes.some((n) => n.hand === 'right')
    const tempo = initialTempo(xml)
    return {
      markup: svg.innerHTML,
      splitHands,
      notes,
      measures: measures.length ? measures : [0],
      length,
      tempo: Math.max(20, Math.min(300, Math.round(tempo || 80))),
      explicitTempo: !!tempo,
    }
  } finally {
    tk.destroy()
  }
}
