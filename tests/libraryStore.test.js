import test from 'node:test'
import assert from 'node:assert/strict'
import {
  preference,
  savePreference,
  scoreFiles,
  versioned,
} from '../src/libraryStore.js'

test('versioning preserves IDs, PDF files, movements and attached corrections', () => {
  const pdf = new File(['%PDF'], 'Folio.pdf')
  const parts = ['first', 'second']
  for (const record of [
    { id: 'pdf', pdf },
    { id: 'movements', pdf, parts, xml: parts[0] },
    { id: 'corrected', pdf, parts: null, xml: 'corrected' },
    { id: 'legacy', xml: 'only a string remains' },
  ]) {
    const upgraded = versioned(Object.freeze(record))
    assert.deepEqual(upgraded, { ...record, version: 1 })
    assert.equal(versioned(upgraded), upgraded)
  }
  assert.deepEqual(scoreFiles({ pdf, parts, xml: parts[0] }), [
    { file: pdf, kind: 'PDF', name: 'Folio.pdf' },
  ])
})

test('refuse to overwrite a future version or resurrect a concurrent deletion', () => {
  assert.throws(() => versioned({ id: 'newer', version: 2 }), /Unsupported/)
  assert.throws(() => versioned(undefined), /no longer exists/)
})

test('distinguish a recovered MusicXML copy from an original MXL and a PDF attachment', () => {
  const xmlFile = new File([new Uint8Array([80, 75, 3, 4])], 'Original.mxl')
  const pdf = new File(['%PDF'], 'Folio.pdf')
  const song = { title: 'Edited title', xml: 'saved XML' }
  assert.deepEqual(scoreFiles(song), [
    { name: 'Edited title.musicxml', kind: 'MusicXML copy' },
  ])
  assert.deepEqual(scoreFiles({ ...song, xmlFile }), [
    { file: xmlFile, kind: 'original', name: 'Original.mxl' },
  ])
  assert.deepEqual(scoreFiles({ ...song, pdf, xmlFile }), [
    { file: pdf, kind: 'PDF', name: 'Folio.pdf' },
    { file: xmlFile, kind: 'attachment', name: 'Original.mxl' },
  ])
})

test('settings still work in the tab when access to localStorage throws', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('Blocked', 'SecurityError')
    },
  })
  assert.equal(preference('tempo:x'), null)
  assert.equal(savePreference('tempo:x', 107), false)
  assert.equal(preference('tempo:x'), '107')
  assert.equal(savePreference('tempo:x', null), false)
  assert.equal(preference('tempo:x'), null)
})
