import { readFile } from 'node:fs/promises'

export async function downloadBackup(page) {
  const download = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Download backup', exact: true })
    .click()
  return readFile(await (await download).path())
}

export async function selectBackup(page, buffer) {
  await page.locator('.backup input[type=file]').setInputFiles({
    name: 'Keyleaf.zip',
    mimeType: 'application/zip',
    buffer,
  })
}

export async function libraryState(page) {
  return page.evaluate(async () => {
    const get = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const db = await get(indexedDB.open('keyval-store'))
    const records = await get(
      db.transaction('keyval').objectStore('keyval').getAll(),
    )
    db.close()
    const file = async (f) =>
      f && [
        f.name,
        f.type,
        f.lastModified,
        Array.from(new Uint8Array(await f.arrayBuffer())),
      ]
    const songs = await Promise.all(
      records.map(async (s) => ({
        id: s.id,
        title: s.title,
        composer: s.composer,
        date: s.date,
        xml: s.xml,
        // An attached correction clears parts to null. A restored single
        // movement omits the field.
        parts: s.parts ?? null,
        pdf: await file(s.pdf),
        xmlFile: await file(s.xmlFile),
      })),
    )
    return { songs, settings: { ...localStorage } }
  })
}
