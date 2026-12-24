import test from 'node:test'
import assert from 'node:assert/strict'
import { matchingParts } from '../src/reuse.js'

function pdf(id, contents, name = 'practice.pdf') {
  return { id, pdf: new File([contents], name, { type: 'application/pdf' }) }
}

test('a duplicate import can reuse all movements regardless of filename', async () => {
  const existing = {
    ...pdf(1, 'sheet'),
    parts: ['movement one', 'movement two'],
  }
  const incoming = pdf(2, 'sheet', 'renamed.pdf')
  assert.equal(await matchingParts(incoming, [existing]), existing.parts)
})
test('matching file names and sizes do not allow reuse of different contents', async () => {
  const existing = { ...pdf(1, 'piece'), parts: ['wrong score'] }
  assert.equal(await matchingParts(pdf(2, 'sheet'), [existing]), null)
})
test('never reuse attached corrections, failed imports, or the current item', async () => {
  const incoming = pdf(1, 'sheet')
  const existing = [
    { ...incoming, parts: ['current'] },
    { ...pdf(2, 'sheet'), xml: 'correction', parts: null },
    { ...pdf(3, 'sheet'), parts: ['incomplete'], error: 'failed' },
    { ...pdf(4, 'sheet'), parts: [] },
    { id: 'demo', xml: 'demo' },
  ]
  assert.equal(await matchingParts(incoming, existing), null)
})
test('skip reuse if a candidate file is unavailable', async () => {
  const stale = { ...pdf(1, 'sheet'), parts: ['old'] }
  stale.pdf.arrayBuffer = async () => {
    throw new Error('unavailable')
  }
  assert.equal(await matchingParts(pdf(2, 'sheet'), [stale]), null)
  const available = { ...pdf(3, 'sheet'), parts: ['available'] }
  assert.equal(
    await matchingParts(pdf(2, 'sheet'), [stale, available]),
    available.parts,
  )
})
