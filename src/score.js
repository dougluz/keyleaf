import createModule from 'verovio/wasm'
import { VerovioToolkit } from 'verovio/esm'
import { initialTempo } from './tempo'
import DOMPurify from 'dompurify'

DOMPurify.addHook('uponSanitizeAttribute', (_, data) => {
  if (data.attrName.endsWith('href') && !data.attrValue.startsWith('#'))
    data.keepAttr = false
})
const wasm = createModule()
export async function engrave(xml) {
  const tk = new VerovioToolkit(await wasm)
  try {
    tk.setOptions({
      breaks: 'none',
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
    const markup = DOMPurify.sanitize(tk.renderToSVG(1), {
      ADD_TAGS: ['use'],
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ['style', 'image', 'a', 'animate', 'set'],
    })
    const tempo = initialTempo(xml)
    return {
      markup,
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
