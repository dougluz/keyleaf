import assert from 'node:assert/strict'
import { zipSync } from 'fflate'
import { demo } from '../src/moonlight.js'

// Exercise the import boundary without installing Audiveris or sending a file.
export async function checkLocalImports(page) {
  const context = page.context()
  const blank = await context.browser().newPage()
  await blank.setContent('<p>Local PDF test</p>')
  const pdf = await blank.pdf()
  await blank.close()
  const xml = Buffer.from(demo.xml)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const requests = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (request.method() === 'GET' && url.pathname === '/api/recognition') {
      assert.equal(url.search, '')
      return
    }
    if (request.method() !== 'GET' || url.pathname.startsWith('/api/'))
      requests.push([request.method(), url.pathname])
  })
  await page.route('**/api/recognition', (route) =>
    route.fulfill({ json: { enabled: true } }),
  )
  await page.route('**/api/read', (route) =>
    route.fulfill({ json: [demo.xml, demo.xml] }),
  )
  async function save(title) {
    await page.getByLabel('Title', { exact: true }).fill(title)
    await button('Save to library').click()
    await page.getByRole('heading', { name: title, exact: true }).waitFor()
  }
  async function importPDF(title) {
    await button('Import score').click()
    await page.locator('dialog input[type=file]').setInputFiles({
      name: title + '.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    })
    await save(title)
  }

  await importPDF('First copy')
  await page.locator('.pdfNav').waitFor()
  await button('Read notes').click()
  await page.getByRole('dialog').getByText(new URL(page.url()).host).waitFor()
  await button('Cancel').click()
  await page.reload()
  await page.getByRole('heading', { name: 'First copy' }).waitFor()
  await page.locator('.pdfNav').waitFor()
  await context.setOffline(true)
  await button('My library').click()
  await page.locator('.song').filter({ hasText: demo.title }).click()
  await button('My library').click()
  await page.locator('.song').filter({ hasText: 'First copy' }).click()
  await button('Attach MusicXML').waitFor()
  await context.setOffline(false)
  await page.waitForLoadState('networkidle')
  assert.deepEqual(requests, [])
  await context.setOffline(true)
  await page.locator('.status input[type=file]').setInputFiles({
    name: 'correction.xml',
    mimeType: 'application/xml',
    buffer: xml,
  })
  await page.locator('.playhead').waitFor()
  await context.setOffline(false)
  await page.reload()
  await page.getByRole('heading', { name: 'First copy' }).waitFor()
  await page.locator('.playhead').waitFor()

  // Corrections belong only to the first entry. A second copy needs its own
  // transcription, and opening the confirmation dialog must not start it.
  await importPDF('Second copy')
  await page.locator('.pdfNav').waitFor()
  await button('Read notes').click()
  await button('Send PDF').waitFor()
  assert.deepEqual(requests, [])
  await button('Send PDF').click()
  await page.locator('.playhead').waitFor()
  await context.setOffline(true)
  await importPDF('Renamed copy')
  await page.locator('.playhead').waitFor()
  assert.equal(await page.locator('.status option').count(), 2)
  await button('My library').click()
  await page.locator('.song').filter({ hasText: 'First copy' }).click()
  await page.locator('.playhead').waitFor()
  assert.equal(await page.locator('.status option').count(), 0)

  await button('Import score').click()
  await page.locator('.drop').evaluate(
    (target, bytes) => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([new Uint8Array(bytes)], 'score.mxl'))
      target.dispatchEvent(
        new DragEvent('drop', { bubbles: true, dataTransfer }),
      )
    },
    Array.from(zipSync({ 'score.musicxml': xml })),
  )
  await page.getByLabel('Composer (optional)').fill('Test composer')
  await save('Dropped score')
  await page.locator('.landscape').getByText('Test composer').waitFor()
  await page.locator('.playhead').waitFor()
  await context.setOffline(false)
  await page.reload()
  await page.getByRole('heading', { name: 'Dropped score' }).waitFor()
  await page.locator('.playhead').waitFor()
  assert.deepEqual(requests, [['POST', '/api/read']])
}
