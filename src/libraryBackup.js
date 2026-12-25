import { zipSync, unzipSync } from 'fflate'
import { scoreFilename } from './archive.js'
import { renderScore } from './notation.js'

// Store files without another compression layer. The ZIP works in an ordinary
// file manager and restore never needs to inflate untrusted compressed data.
const limit = 128 * 1024 * 1024
const maxScores = 1000
const maxFiles = 5000
const maxManifest = 2 * 1024 * 1024
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export class BackupError extends Error {}

function check(valid, message = 'This backup is incomplete or damaged.') {
  if (!valid) throw new BackupError(message)
}

function checkSize(size) {
  check(
    size <= limit,
    'Backups can be up to 128 MB. Download individual files for larger libraries.',
  )
}

async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}

function fileInfo(file, fallback) {
  if (!file) return null
  return {
    // Earlier releases could save a correction using its unsanitized title.
    name: scoreFilename(file.name || fallback),
    type: file.type,
    lastModified: file.lastModified ?? 0,
  }
}

function checkFile(info, extension) {
  if (info === null) return
  check(
    typeof info.name === 'string' &&
      extension.test(info.name) &&
      info.name.length <= 512 &&
      scoreFilename(info.name) === info.name,
  )
  check(
    typeof info.type === 'string' &&
      info.type.length <= 255 &&
      Number.isSafeInteger(info.lastModified),
  )
}

function validate(manifest) {
  check(manifest?.format === 'keyleaf', 'Choose a Keyleaf backup ZIP.')
  check(
    manifest.version === 1,
    'This backup version is not supported. Try a newer Keyleaf version.',
  )
  check(Array.isArray(manifest.scores) && manifest.scores.length > 0)
  check(
    manifest.scores.length <= maxScores,
    'A backup can contain up to 1,000 scores.',
  )
  const ids = new Set()
  let files = 1
  for (const item of manifest.scores) {
    check(
      item &&
        typeof item.id === 'string' &&
        /^[a-zA-Z0-9_-]{1,128}$/.test(item.id) &&
        item.id !== 'demo' &&
        !ids.has(item.id),
    )
    ids.add(item.id)
    check(
      typeof item.title === 'string' &&
        item.title.trim() &&
        item.title.length <= 512 &&
        typeof item.composer === 'string' &&
        item.composer.length <= 512 &&
        Number.isSafeInteger(item.date),
    )
    checkFile(item.pdf, /\.pdf$/i)
    checkFile(item.xmlFile, /\.(xml|musicxml|mxl)$/i)
    check(
      Number.isSafeInteger(item.parts) &&
        item.parts >= 0 &&
        typeof item.notes === 'boolean',
    )
    check(item.pdf || item.notes)
    check(!item.parts || (item.pdf && !item.notes))
    check(!item.xmlFile || item.notes || item.parts)
    for (const bpm of [item.tempo, item.printed])
      check(bpm === null || (Number.isInteger(bpm) && bpm >= 20 && bpm <= 300))
    files +=
      Number(!!item.pdf) +
      Number(!!item.xmlFile) +
      Number(item.notes) +
      item.parts
    check(files <= maxFiles, 'A backup can contain up to 5,000 files.')
  }
  check(manifest.lastSong === null || ids.has(manifest.lastSong))
  check(typeof manifest.keyboard === 'boolean')
  return files
}

// Paths depend only on position and format, never user-supplied filenames.
function paths(item, index) {
  const dir = 'scores/' + (index + 1) + '/'
  return {
    pdf: dir + 'original.pdf',
    xmlFile:
      dir +
      (item.pdf ? 'correction' : 'original') +
      (/\.mxl$/i.test(item.xmlFile?.name) ? '.mxl' : '.musicxml'),
    notes: dir + 'notes.musicxml',
    part: (n) => dir + 'part-' + (n + 1) + '.musicxml',
  }
}

export async function createBackup(songs, preference, signal) {
  const library = songs.filter((song) => song.id !== 'demo')
  check(library.length, 'Import a score before downloading a backup.')
  const lastSong = preference('lastSong')
  const manifest = {
    format: 'keyleaf',
    version: 1,
    keyboard: preference('keyboard') !== 'false',
    lastSong: library.some((song) => song.id === lastSong) ? lastSong : null,
    scores: library.map((song) => ({
      id: song.id,
      title: song.title,
      composer: song.composer ?? '',
      date: song.date ?? 0,
      pdf: fileInfo(song.pdf, 'original.pdf'),
      xmlFile: fileInfo(song.xmlFile, 'original.musicxml'),
      parts: song.parts?.length || 0,
      notes: !!song.xml && !song.parts?.length,
      tempo: Number(preference('tempo:' + song.id)) || null,
      printed: Number(preference('printed:' + song.id)) || null,
    })),
  }
  validate(manifest)
  const files = {
    'manifest.json': encoder.encode(JSON.stringify(manifest, null, 2)),
  }
  let size = files['manifest.json'].length
  check(size <= maxManifest)
  async function add(path, blob) {
    signal?.throwIfAborted()
    check(
      blob.size,
      'A saved file is empty. Check your originals before backing up.',
    )
    size += blob.size
    checkSize(size)
    files[path] = new Uint8Array(await blob.arrayBuffer())
  }
  function addNotes(path, value) {
    check(
      typeof value === 'string' && value.includes('<score-partwise'),
      'A saved score has invalid notes. Check your originals before backing up.',
    )
    return add(path, new Blob([value]))
  }
  for (const [i, song] of library.entries()) {
    const path = paths(manifest.scores[i], i)
    if (song.pdf) await add(path.pdf, song.pdf)
    if (song.xmlFile) await add(path.xmlFile, song.xmlFile)
    if (manifest.scores[i].notes) await addNotes(path.notes, song.xml)
    for (const [n, part] of (song.parts || []).entries())
      await addNotes(path.part(n), part)
  }
  // Append a 64-character checksum in the ZIP comment. Its two-byte length
  // is the last field in the end-of-central-directory record.
  const zip = zipSync(files, { level: 0 })
  checkSize(zip.length + 64)
  zip[zip.length - 2] = 64
  return new Blob([zip, await digest(zip)], { type: 'application/zip' })
}

async function unpack(file, signal) {
  checkSize(file.size)
  const bytes = new Uint8Array(await file.arrayBuffer())
  signal?.throwIfAborted()
  const zip = bytes.subarray(0, bytes.length - 64)
  check(
    bytes.length >= 86 &&
      zip.at(-2) === 64 &&
      zip.at(-1) === 0 &&
      new DataView(zip.buffer).getUint32(zip.length - 22, true) ===
        0x06054b50 &&
      (await digest(zip)) === decoder.decode(bytes.subarray(-64)),
  )
  signal?.throwIfAborted()
  const names = new Set()
  let size = 0
  const files = unzipSync(bytes, {
    filter(entry) {
      check(entry.compression === 0 && entry.size === entry.originalSize)
      check(
        entry.name.length <= 80 &&
          names.size < maxFiles &&
          !names.has(entry.name),
      )
      names.add(entry.name)
      size += entry.size
      checkSize(size)
      return true
    },
  })
  check(files['manifest.json']?.length <= maxManifest)
  const manifest = JSON.parse(decoder.decode(files['manifest.json']))
  check(validate(manifest) === names.size)
  function take(path) {
    check(names.delete(path) && files[path].length)
    return files[path]
  }
  function xml(path) {
    const value = decoder.decode(take(path))
    check(value.includes('<score-partwise'))
    return value
  }
  const songs = manifest.scores.map((item, i) => {
    const { id, title, composer, date, tempo, printed } = item
    const song = { id, title, composer, date, practice: { tempo, printed } }
    const path = paths(item, i)
    if (item.pdf) song.pdf = new File([take(path.pdf)], item.pdf.name, item.pdf)
    if (item.xmlFile)
      song.xmlFile = new File(
        [take(path.xmlFile)],
        item.xmlFile.name,
        item.xmlFile,
      )
    if (item.notes) song.xml = xml(path.notes)
    if (item.parts) {
      song.parts = Array.from({ length: item.parts }, (_, n) =>
        xml(path.part(n)),
      )
      song.xml = song.parts[0]
    }
    return song
  })
  return { songs, keyboard: manifest.keyboard, lastSong: manifest.lastSong }
}

// A valid ZIP can contain legacy transcriptions the player cannot open.
// Check one movement at a time, before previewing any additions.
async function validatePlayback(songs, signal) {
  let lastYield = performance.now()
  for (const song of songs) {
    const movements = song.parts ?? (song.xml ? [song.xml] : [])
    for (const [index, xml] of movements.entries()) {
      // Give the dialog a chance to repaint and handle cancellation on large backups.
      if (performance.now() - lastYield > 50) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        lastYield = performance.now()
      }
      signal?.throwIfAborted()
      try {
        await renderScore(xml)
      } catch {
        const part = song.parts ? ' (part ' + (index + 1) + ')' : ''
        throw new BackupError(
          '“' +
            song.title +
            '”' +
            part +
            ' has no playable notes. Check the score in the original library.',
        )
      }
    }
  }
}

export async function readBackup(file, signal) {
  try {
    const backup = await unpack(file, signal)
    await validatePlayback(backup.songs, signal)
    return backup
  } catch (error) {
    if (error instanceof BackupError || signal?.aborted) throw error
    throw new BackupError(
      'Could not read this backup. Choose an intact Keyleaf ZIP.',
    )
  }
}

// Stable IDs protect local edits. For independent imports, compare actual
// originals and notation so different corrections to one PDF can coexist.
async function fingerprint(song) {
  const hashFile = async (file) =>
    file ? digest(await file.arrayBuffer()) : null
  return JSON.stringify([
    await hashFile(song.pdf),
    await hashFile(song.xmlFile),
    await digest(
      encoder.encode(
        JSON.stringify(song.parts?.length ? song.parts : song.xml),
      ),
    ),
  ])
}

export async function planRestore(backup, existing, signal) {
  const ids = new Set(existing.map((song) => song.id))
  const candidates = backup.songs.filter((song) => !ids.has(song.id))
  const sizeKey = (song) =>
    [song.pdf?.size, song.xmlFile?.size, song.xml?.length].join('/')
  const sizes = new Set(candidates.map(sizeKey))
  const known = new Set()
  for (const song of existing) {
    signal?.throwIfAborted()
    if (sizes.has(sizeKey(song))) known.add(await fingerprint(song))
  }
  const additions = []
  for (const song of candidates) {
    signal?.throwIfAborted()
    if (!known.size || !known.has(await fingerprint(song))) additions.push(song)
  }
  if (!existing.length && additions.length) {
    const index = Math.max(
      0,
      additions.findIndex((song) => song.id === backup.lastSong),
    )
    const selected = additions[index]
    additions[index] = {
      ...selected,
      practice: {
        ...selected.practice,
        keyboard: backup.keyboard,
        selected: true,
      },
    }
  }
  return {
    additions,
    skipped: backup.songs.length - additions.length,
    existing,
  }
}
