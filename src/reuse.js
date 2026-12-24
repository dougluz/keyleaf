// Only reuse automatic transcriptions still in this browser's library.
// File names, modification times and equal sizes don't establish identity.
async function digest(file) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return new Uint8Array(hash)
}

export async function matchingParts(item, songs) {
  const matches = songs.filter(
    (song) =>
      song.id !== item.id &&
      song.parts?.length &&
      !song.error &&
      song.pdf?.size === item.pdf.size,
  )
  if (!matches.length || !globalThis.crypto?.subtle) return null
  const key = await digest(item.pdf).catch(() => null)
  if (!key) return null
  for (const song of matches) {
    try {
      const other = await digest(song.pdf)
      if (key.every((byte, i) => byte === other[i])) return song.parts
    } catch {
      // A stale file handle shouldn't hide other local transcriptions.
    }
  }
  return null
}
