import React, { useEffect, useRef, useState } from 'react'
import {
  ArchiveRestore,
  Download,
  FileArchive,
  CheckCircle2,
  LoaderCircle,
} from 'lucide-react'
import {
  BackupError,
  createBackup,
  planRestore,
  readBackup,
} from './libraryBackup.js'
import {
  backupSongs,
  downloadFile,
  LibraryError,
  preference,
  requestPersistence,
  restoreSongs,
} from './libraryStore'

function count(n) {
  return n + (n === 1 ? ' score' : ' scores')
}

export function Backup({ songs, onRestored, close }) {
  const [plan, setPlan] = useState(null)
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const operation = useRef()
  const input = useRef()
  const total = songs.filter((song) => song.id !== 'demo').length
  useEffect(() => () => operation.current?.abort(), [])

  async function run(label, work) {
    const controller = new AbortController()
    operation.current = controller
    setProgress(label)
    setMessage('')
    setError('')
    try {
      await work(controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      setError(
        error instanceof BackupError || error instanceof LibraryError
          ? error.message
          : 'Could not complete this operation. Check the file and available storage.',
      )
    } finally {
      if (!controller.signal.aborted) setProgress('')
    }
  }

  function download() {
    run('Preparing backup…', async (signal) => {
      const archive = await createBackup(
        await backupSongs(),
        preference,
        signal,
      )
      signal.throwIfAborted()
      downloadFile(
        archive,
        'Keyleaf-' + new Date().toISOString().slice(0, 10) + '.zip',
      )
      setMessage('Download started. Keep the ZIP somewhere safe.')
    })
  }

  function preview(file) {
    if (!file) return
    run('Checking backup…', async (signal) => {
      const backup = await readBackup(file, signal)
      const next = await planRestore(
        backup,
        songs.filter((song) => song.id !== 'demo'),
        signal,
      )
      signal.throwIfAborted()
      setPlan(next)
    })
  }

  function restore() {
    run('Restoring scores…', async (signal) => {
      requestPersistence()
      const records = await restoreSongs(plan, signal)
      onRestored(records)
      setMessage('Restored ' + count(records.length) + '.')
      setPlan(null)
    })
  }

  return (
    <div className="backup">
      {progress ? (
        <p role="status">
          <LoaderCircle className="spin" />
          {progress}
        </p>
      ) : plan ? (
        <>
          <p className="backupSummary">
            {plan.additions.length
              ? count(plan.additions.length) + ' to add'
              : 'No new scores'}
          </p>
          {!!plan.additions.length && (
            <ul aria-label="Scores to restore">
              {plan.additions.map((song) => (
                <li key={song.id}>
                  <FileArchive />
                  <span>
                    {song.title}
                    {song.composer && <small>{song.composer}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!!plan.skipped && (
            <p>
              {count(plan.skipped)} already in this library. Existing copies and
              edits will stay as they are.
            </p>
          )}
          {!plan.skipped && (
            <p>
              Restoring adds scores and their practice settings. Your existing
              scores won’t change.
            </p>
          )}
          <div className="dialogActions">
            <button
              onClick={() => {
                setPlan(null)
                setError('')
              }}
            >
              Back
            </button>
            {plan.additions.length ? (
              <button className="primary" onClick={restore}>
                Restore {count(plan.additions.length)}
              </button>
            ) : (
              <button className="primary" onClick={close}>
                Done
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p>
            Move your library between devices or save a copy before clearing
            browser data. Your files stay on this device.
          </p>
          <section>
            <h3>
              <Download /> Save a copy
            </h3>
            <p>
              {total
                ? count(total) +
                  ' with available originals, notes and practice settings. The sample is excluded.'
                : 'Import a score to start a backup. The sample is excluded.'}
            </p>
            <button
              disabled={!total}
              className="primary wide"
              onClick={download}
            >
              Download backup
            </button>
          </section>
          <section>
            <h3>
              <ArchiveRestore /> Restore from a ZIP
            </h3>
            <p>
              Choose a Keyleaf backup up to 128 MB. Review new scores before
              adding them.
            </p>
            <input
              hidden
              type="file"
              accept=".zip,application/zip"
              ref={input}
              onChange={(e) => {
                preview(e.target.files[0])
                e.target.value = ''
              }}
            />
            <button
              className="wide chooseBackup"
              onClick={() => input.current.click()}
            >
              Choose backup
            </button>
          </section>
        </>
      )}
      {message && (
        <p role="status">
          <CheckCircle2 />
          {message}
        </p>
      )}
      {error && <p role="alert">{error} Your library is unchanged.</p>}
    </div>
  )
}
