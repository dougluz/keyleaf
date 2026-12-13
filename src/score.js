import { renderScore } from './notation.js'
import { prepareScore } from './prepareScore.js'

// Validation and opening an imported MusicXML file need the same engraving.
// Keep a single result, replacing it as soon as the active score changes.
let current
export function engrave(xml) {
  if (!current || current.xml !== xml) {
    const job = renderScore(xml).then(prepareScore)
    current = { xml, job }
    job.catch(() => {
      if (current?.job === job) current = null
    })
  }
  return current.job
}
