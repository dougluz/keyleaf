import { unzipSync, strFromU8 } from 'fflate'

// Titles are free text. Keep separators and control characters out of filenames.
export function scoreFilename(name) {
  return name.replace(/[/\\\u0000-\u001f]/g, '_')
}

export function musicXML(bytes) {
  let xml
  if (bytes[0] === 80 && bytes[1] === 75) {
    let size = 0
    const files = unzipSync(bytes, {
      filter: (entry) => {
        if (!/\.(musicxml|xml)$/i.test(entry.name)) return false
        size += entry.originalSize
        if (size > 64 * 1024 * 1024)
          throw new Error('This score is too large to open.')
        return true
      },
    })
    const root = files['META-INF/container.xml']
    const name =
      (root && strFromU8(root).match(/full-path=['"]([^'"]+)/)?.[1]) ||
      Object.keys(files).find((f) => !f.startsWith('META-INF/'))
    if (files[name]) xml = strFromU8(files[name])
  } else xml = strFromU8(bytes)
  if (!xml?.includes('<score-partwise'))
    throw new Error('Please select a partwise MusicXML score.')
  return xml
}
