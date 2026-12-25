import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate'
import { createBackup, planRestore, readBackup } from '../src/libraryBackup.js'
import { scoreFiles } from '../src/libraryStore.js'
import { demo } from '../src/moonlight.js'

const pdf = new File(['%PDF-1.7'], 'Série.pdf', {
  type: 'application/pdf',
  lastModified: 77,
})
const xmlFile = new File(
  [zipSync({ 'sheet.xml': strToU8(demo.xml) })],
  'Édition.mxl',
)
const songs = [
  { id: 'demo' },
  { id: 'paper', title: 'Paper', pdf },
  { id: 'legacy', title: 'Earlier study', xml: demo.xml },
  { id: 'notes', title: 'Notes', xmlFile, xml: demo.xml },
  {
    id: 'book',
    title: 'Book',
    composer: 'Author',
    date: 2234,
    pdf,
    xmlFile,
    xml: demo.xml,
    parts: [demo.xml, demo.xml + ' '],
  },
]
const settings = {
  keyboard: 'false',
  lastSong: 'book',
  'tempo:book': '109',
  'printed:paper': '71',
}
const backup = () => createBackup(songs, (key) => settings[key])

test('portable ZIP preserves named originals, settings, movements and legacy downloads', async () => {
  const blob = await backup()
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.version, 1)
  assert.equal(manifest.scores.length, 4)
  assert.equal(strFromU8(files['scores/4/part-2.musicxml']), demo.xml + ' ')
  const result = await readBackup(blob)
  const [paper, legacy, notes, book] = result.songs
  assert.equal(result.lastSong, 'book')
  assert.equal(result.keyboard, false)
  assert.equal(paper.practice.printed, 71)
  assert.equal(book.practice.tempo, 109)
  assert.equal(book.composer, 'Author')
  assert.equal(book.date, 2234)
  assert.deepEqual(book.parts, songs.at(-1).parts)
  assert.equal(scoreFiles(legacy)[0].kind, 'MusicXML copy')
  for (const [original, copy] of [
    [pdf, paper.pdf],
    [xmlFile, notes.xmlFile],
    [xmlFile, book.xmlFile],
  ]) {
    assert.equal(copy.name, original.name)
    assert.equal(copy.type, original.type)
    assert.equal(copy.lastModified, original.lastModified)
    assert.deepEqual(await copy.arrayBuffer(), await original.arrayBuffer())
  }
})

test('restore skips same IDs and duplicate bytes but keeps distinct arrangements', async () => {
  const result = await readBackup(await backup())
  const existing = [
    { ...songs[1], title: 'New title' },
    { ...songs[3], id: 'other' },
  ]
  const plan = await planRestore(result, existing)
  assert.deepEqual(
    plan.additions.map((s) => s.id),
    ['legacy', 'book'],
  )
  assert.equal(plan.skipped, 2)
  assert.equal(plan.additions[1].practice.selected, undefined)
  assert.equal((await planRestore(result, result.songs)).additions.length, 0)
  assert.equal(
    (await planRestore(result, [])).additions[3].practice.keyboard,
    false,
  )
})

test('refuse damaged, truncated, oversized, empty and interrupted backups', async () => {
  const file = await backup()
  const bytes = new Uint8Array(await file.arrayBuffer())
  bytes[200] ^= 1
  await assert.rejects(readBackup(new Blob([bytes])), /damaged/)
  await assert.rejects(readBackup(file.slice(0, -8)), /damaged/)
  await assert.rejects(readBackup({ size: 129 * 1024 * 1024 }), /128 MB/)
  await assert.rejects(
    createBackup([{ id: 'demo' }], () => null),
    /Import/,
  )
  await assert.rejects(readBackup(file, AbortSignal.abort()), {
    name: 'AbortError',
  })
})

// Exercise schema and payload checks independently of transport integrity.
async function changedBackup(change, level = 0) {
  const files = unzipSync(new Uint8Array(await (await backup()).arrayBuffer()))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  change(manifest, files)
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  const bytes = zipSync(files, { level })
  bytes[bytes.length - 2] = 64
  return new Blob([bytes, createHash('sha256').update(bytes).digest('hex')])
}

test('reject incompatible formats, unexpected files and invalid records before preview', async () => {
  await assert.rejects(
    readBackup(await changedBackup((m) => (m.version = 2))),
    /version/,
  )
  for (const change of [
    (m) => (m.scores[1].id = 'paper'),
    (m) => (m.scores[1].id = 'demo'),
    (m) => (m.scores[2].tempo = 500),
    (m) => (m.lastSong = 'missing'),
    (m) => (m.scores[3].parts = 50000),
    (m) => (m.scores[0].pdf.name = '../outside.pdf'),
    (_, files) => delete files['scores/4/correction.mxl'],
    (_, files) => (files['unused'] = new Uint8Array(10)),
    (_, files) => (files['scores/4/part-2.musicxml'] = strToU8('broken')),
  ])
    await assert.rejects(readBackup(await changedBackup(change)))
  await assert.rejects(readBackup(await changedBackup(() => {}, 6)), /damaged/)
})

test('intact backups with unplayable notes fail before preview, including later parts', async () => {
  const broken = '<score-partwise/>'
  for (const [entry, message] of [
    [{ ...songs[2], xml: broken }, /Earlier study.*playable/],
    [{ ...songs[4], parts: [demo.xml, broken] }, /Book.*part 2.*playable/i],
  ]) {
    const archive = await createBackup([songs[3], entry], () => null)
    await assert.rejects(readBackup(archive), message)
  }
})

test('a previously stored correction with a slash in its name round-trips beside another score', async () => {
  const correction = new File([demo.xml + '\n'], 'Op. 9/2.musicxml')
  const book = { ...songs[4], title: 'Op. 9/2', xmlFile: correction }
  const archive = await createBackup([book, songs[3]], () => null)
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()))
  assert.ok(files['scores/1/correction.musicxml'])
  assert.ok(Object.keys(files).every((path) => !path.includes('Op.')))
  const { songs: restored } = await readBackup(archive)
  assert.equal(restored.length, 2)
  assert.equal(restored[0].title, 'Op. 9/2')
  assert.equal(restored[0].xmlFile.name, 'Op. 9_2.musicxml')
  assert.deepEqual(
    await restored[0].xmlFile.arrayBuffer(),
    await correction.arrayBuffer(),
  )
  assert.equal(correction.name, 'Op. 9/2.musicxml')
  assert.equal(restored[1].xmlFile.name, xmlFile.name)
})

test('separate source IDs keep intentional copies and subsequent restores respect edits', async () => {
  const copy = { ...songs[2], id: 'second', title: 'Study copy' }
  const blob = await createBackup([songs[2], copy], (key) =>
    key === 'tempo:second' ? '82' : null,
  )
  const source = await readBackup(blob)
  const { additions } = await planRestore(source, [])
  assert.deepEqual(
    additions.map((s) => s.id),
    ['legacy', 'second'],
  )
  assert.equal(additions[1].practice.tempo, 82)
  const local = additions.map((s) => ({ ...s, title: 'Edited locally' }))
  const repeat = await planRestore(source, local)
  assert.equal(repeat.skipped, 2)
  assert.deepEqual(repeat.additions, [])
  assert.equal(local[1].title, 'Edited locally')
})
