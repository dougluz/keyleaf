import DOMPurify from 'dompurify'

DOMPurify.addHook('uponSanitizeAttribute', (_, data) => {
  if (data.attrName.endsWith('href') && !data.attrValue.startsWith('#'))
    data.keepAttr = false
})

export function prepareScore(score) {
  const { notes } = score
  const svg = DOMPurify.sanitize(score.markup, {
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
  return { ...score, markup: svg.innerHTML, splitHands }
}
