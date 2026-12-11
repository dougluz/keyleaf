// A short study of the opening of Beethoven's Op. 27 No. 2, with a sustained cadence.
// Each group of three pitches fills one quarter. # is written as s.
const bars = [
  ['Gs3 Cs4 E4', 'Cs2'],
  ['Gs3 Cs4 E4', 'B1'],
  ['A3 Cs4 E4', 'A1 Fs1', 'A3 D4 Fs4'],
  ['Gs3 Bs3 Fs4 Gs3 Cs4 E4', 'Gs1', 'Gs3 Cs4 Ds4 Fs3 Bs3 Ds4'],
  ['Gs3 Cs4 E4', 'Cs2', null, 'Gs4'],
  ['B3 Ds4 Gs4', 'Bs1', null, 'Gs4'],
  ['Cs4 E4 A4', 'Cs2 Fs1', 'Cs4 Fs4 A4', 'A4'],
  ['B3 E4 Gs4', 'B1', 'B3 Ds4 Fs4', 'Gs4 Fs4'],
]
function pitch(key) {
  return (
    '<pitch><step>' +
    key[0] +
    '</step>' +
    (key[1] === 's' ? '<alter>1</alter>' : '') +
    '<octave>' +
    key.at(-1) +
    '</octave></pitch>'
  )
}
function bass(keys) {
  const duration = keys.includes(' ') ? 24 : 48
  return keys
    .split(' ')
    .map((k) =>
      [k, k.slice(0, -1) + (+k.at(-1) + 1)]
        .map(
          (p, i) =>
            '<note>' +
            (i ? '<chord/>' : '') +
            pitch(p) +
            '<duration>' +
            duration +
            '</duration><voice>3</voice><type>' +
            (duration === 24 ? 'half' : 'whole') +
            '</type><staff>2</staff></note>',
        )
        .join(''),
    )
    .join('')
}
function melody(notes, first) {
  const [a, b] = notes.split(' ')
  function note(p, d, t, dot = '') {
    return (
      '<note>' +
      (p ? pitch(p) : '<rest/>') +
      '<duration>' +
      d +
      '</duration><voice>1</voice><type>' +
      t +
      '</type>' +
      dot +
      '<stem>up</stem><staff>1</staff></note>'
    )
  }
  return (
    (first
      ? note(null, 24, 'half') + note(null, 12, 'quarter')
      : note(a, 36, 'half', '<dot/>')) +
    note(b || a, 9, 'eighth', '<dot/>') +
    note(b || a, 3, '16th')
  )
}
const rewind = '<backup><duration>48</duration></backup>'
const start = `<attributes><divisions>12</divisions><key><fifths>4</fifths></key><time symbol="cut"><beats>2</beats><beat-type>2</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
<direction placement="above"><direction-type><words font-style="italic">Adagio sostenuto</words></direction-type><sound tempo="54"/></direction>`
function triplets(group, down) {
  const keys = group.split(' ')
  return Array.from(
    { length: 6 },
    (_, i) =>
      `<note>${pitch(keys[i % keys.length])}<duration>4</duration><voice>2</voice><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification><stem>${down ? 'down' : 'up'}</stem><staff>1</staff><beam number="1">${['begin', 'continue', 'end'][i % 3]}</beam>${i % 3 === 1 ? '' : '<notations><tuplet type="' + (i % 3 ? 'stop' : 'start') + '" bracket="no"/></notations>'}</note>`,
  ).join('')
}
export const demo = {
  id: 'demo',
  title: 'Moonlight Sonata',
  composer: 'Ludwig van Beethoven',
  xml: `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">
${bars.map(([left, low, right, top], i) => `<measure number="${i + 1}">${i ? '' : start}${top ? melody(top, i === 4) + rewind : ''}${triplets(left, top)}${triplets(right || left, top)}${rewind}${bass(low)}</measure>`).join('')}
<measure number="9">${['E4', 'Gs4', 'B4'].map((key, i) => '<note>' + (i ? '<chord/>' : '') + pitch(key) + '<duration>48</duration><voice>1</voice><type>whole</type><staff>1</staff></note>').join('')}${rewind}${bass('E2')}<barline location="right"><bar-style>light-heavy</bar-style></barline></measure></part></score-partwise>`,
}
