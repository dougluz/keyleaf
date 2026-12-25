import { createStore, entries, promisifyRequest, set, update } from 'idb-keyval'

// Keep the original store and keys. Preferences use the same IDs in localStorage.
const store = createStore('keyval-store', 'keyval')
const version = 1

export function versioned(song) {
  if (!song) throw new Error('Library entry no longer exists')
  if (song.version === version) return song
  if (song.version !== undefined) throw new Error('Unsupported library version')
  return { ...song, version }
}

export class LibraryError extends Error {}

function storageError(action, cause) {
  const reason =
    cause?.name === 'QuotaExceededError'
      ? 'Browser storage is full. Free up space and try again.'
      : 'Check browser storage permissions and try again.'
  return new LibraryError(action + ' ' + reason, { cause })
}

export async function loadLibrary() {
  let rows
  try {
    rows = await entries(store)
  } catch (error) {
    throw storageError('Could not open your saved library.', error)
  }
  const songs = []
  let warning = ''
  for (const [id, record] of rows) {
    let song
    try {
      song = versioned(record)
      if (song.id !== id) throw new Error('Incorrect library key')
    } catch {
      warning =
        'Some library entries could not be opened. They were left untouched.'
      continue
    }
    if (song !== record) {
      try {
        // Another tab may have edited or removed this entry since entries().
        await update(
          id,
          (current) => {
            song = null
            if (current?.id !== id) throw new Error('Entry changed')
            song = versioned(current)
            return song
          },
          store,
        )
      } catch (error) {
        if (!song) continue
        // Keep the readable copy if storage was full and retry on next load.
        warning = storageError(
          'Could not upgrade the entire library.',
          error,
        ).message
      }
    }
    songs.push(song)
  }
  applyPracticeDefaults(songs)
  return { songs, warning }
}

export async function addSong(song) {
  try {
    const record = versioned(song)
    await set(record.id, record, store)
    return record
  } catch (error) {
    throw storageError('Could not save the score.', error)
  }
}

function checkedSong(current, song) {
  if (current?.id !== song.id || current.revision !== song.revision) {
    throw new LibraryError(
      'This score changed or was removed. Reload your library before trying again.',
    )
  }
  return versioned(current)
}

// An edit can finish long after its source PDF was opened. Check the revision
// inside the write transaction, including for records from before versioning.
export async function updateSong(song, changes) {
  let saved
  try {
    await update(
      song.id,
      (current) => {
        saved = {
          ...checkedSong(current, song),
          ...changes,
          revision: (current.revision ?? 0) + 1,
        }
        return saved
      },
      store,
    )
    return saved
  } catch (error) {
    if (error instanceof LibraryError) throw error
    throw storageError('Could not save the score.', error)
  }
}

export async function deleteSong(song) {
  try {
    await store('readwrite', async (records) => {
      const current = await promisifyRequest(records.get(song.id))
      checkedSong(current, song)
      records.delete(song.id)
      await promisifyRequest(records.transaction)
    })
  } catch (error) {
    if (error instanceof LibraryError) throw error
    throw storageError('Could not delete the score.', error)
  }
}

// PDF originals stay in pdf. Keep XML inputs (including attached corrections)
// separately from the decoded xml string, which cannot reconstruct an MXL.
export function scoreFiles(song) {
  const files = []
  if (song.pdf)
    files.push({
      file: song.pdf,
      kind: 'PDF',
      name: song.pdf.name || song.title + '.pdf',
    })
  if (song.xmlFile) {
    files.push({
      file: song.xmlFile,
      name: song.xmlFile.name,
      kind: song.pdf ? 'attachment' : 'original',
    })
  } else if (song.xml && !song.parts?.length) {
    files.push({
      name: song.title + '.musicxml',
      kind: 'MusicXML copy',
    })
  }
  return files
}

export function downloadScore(song, source) {
  // Only encode a legacy copy when requested, never when listing the library.
  const blob =
    source.file ||
    new Blob([song.xml], {
      type: 'application/vnd.recordare.musicxml+xml',
    })
  downloadFile(blob, source.name)
}

export function downloadFile(blob, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

let requested = false
export async function requestPersistence() {
  if (requested) return
  requested = true
  try {
    await navigator.storage?.persist?.()
  } catch {
    // Browsers can deny persistence while still allowing IndexedDB writes.
  }
}

// If localStorage is blocked or full, keep practice controls usable for this tab.
const temporary = new Map()
export function preference(key) {
  if (temporary.has(key)) return temporary.get(key)
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function savePreference(key, value) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    temporary.delete(key)
    return true
  } catch {
    temporary.set(key, value == null ? null : String(value))
    return false
  }
}

// Snapshot the entire store, including edits from other tabs. Never represent
// a partial export as a full backup if a record cannot be read.
export async function backupSongs() {
  try {
    const rows = await entries(store)
    return rows
      .map(([id, record]) => {
        if (record?.id !== id) throw new Error()
        return versioned(record)
      })
      .filter((song) => song.id !== 'demo')
  } catch (error) {
    throw new LibraryError(
      'Could not read the entire library. Reload before backing up.',
      { cause: error },
    )
  }
}

// The restored defaults travel with their scores in IndexedDB. Only mirror
// them into empty preference slots after commit. If the tab closes in between,
// the next load can finish this step without overwriting subsequent practice.
function applyPracticeDefaults(songs) {
  function fill(key, value) {
    if (value != null && preference(key) == null) savePreference(key, value)
  }
  for (const song of songs) {
    if (!song.practice) continue
    fill('tempo:' + song.id, song.practice.tempo)
    fill('printed:' + song.id, song.practice.printed)
    if (song.practice.selected) {
      fill('keyboard', song.practice.keyboard)
      fill('lastSong', song.id)
    }
  }
}

export async function restoreSongs({ additions, existing }, signal) {
  const expected = new Map(existing.map((song) => [song.id, song.revision]))
  const records = additions.map((song) =>
    versioned({ ...song, revision: Date.now() }),
  )
  try {
    await store('readwrite', async (table) => {
      const tx = table.transaction
      const done = promisifyRequest(tx)
      const abort = () => {
        try {
          tx.abort()
        } catch {
          // A completed transaction can no longer be canceled.
        }
      }
      try {
        signal.throwIfAborted()
        signal.addEventListener('abort', abort, { once: true })
        const current = await promisifyRequest(table.getAll())
        if (
          current.length !== expected.size ||
          current.some(
            (song) =>
              !expected.has(song.id) || expected.get(song.id) !== song.revision,
          )
        ) {
          throw new LibraryError(
            'The library changed. Reload and check the backup again.',
          )
        }
        for (const record of records) table.add(record, record.id)
        await done
      } catch (error) {
        // A synchronous failure on a later add must roll back the earlier ones.
        abort()
        await done.catch(() => {})
        throw error
      } finally {
        signal.removeEventListener('abort', abort)
      }
    })
  } catch (error) {
    if (error instanceof LibraryError) throw error
    throw storageError('Could not restore the backup.', error)
  }
  applyPracticeDefaults(records)
  return records
}
