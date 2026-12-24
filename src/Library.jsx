import React, { useState, useRef, useEffect } from 'react'
import { downloadScore, scoreFiles } from './libraryStore'
import { OfflineStatus } from './OfflineStatus'
import {
  Download,
  Pencil,
  Music2,
  FileMusic,
  Upload,
  Trash2,
  Check,
  X,
  LoaderCircle,
} from 'lucide-react'

function Downloads({ song }) {
  const sources = scoreFiles(song)
  return (
    <div className="songFiles">
      {sources.map((source) => {
        const name = source.name
        return (
          <button
            key={source.kind}
            title={'Download ' + name}
            aria-label={'Download ' + source.kind + ' for ' + song.title}
            onClick={() => downloadScore(song, source)}
          >
            <Download />
            {sources.length > 1 &&
              (source.kind === 'PDF'
                ? 'PDF'
                : /\.mxl$/i.test(name)
                  ? 'MXL'
                  : 'XML')}
          </button>
        )
      })}
    </div>
  )
}

export function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="interior">
        <div className="modalHead">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function ScoreFields({ title, name, composer, author }) {
  return (
    <>
      <label>
        Title
        <input
          value={title}
          onChange={(e) => name(e.target.value)}
          required
          maxLength="150"
        />
      </label>
      <label>
        Composer (optional)
        <input
          value={composer}
          onChange={(e) => author(e.target.value)}
          maxLength="120"
        />
      </label>
    </>
  )
}

function EditScore({ song, edit, close }) {
  const [title, name] = useState(song.title)
  const [composer, author] = useState(song.composer || '')
  const [error, fail] = useState('')
  const [busy, start] = useState(false)
  async function submit(event) {
    event.preventDefault()
    start(true)
    try {
      await edit(song, { title: title.trim(), composer: composer.trim() })
      close()
    } catch (error) {
      fail(error.message)
      start(false)
    }
  }
  return (
    <Modal title="Edit score" close={close}>
      <form onSubmit={submit}>
        <ScoreFields
          title={title}
          name={name}
          composer={composer}
          author={author}
        />
        {error && <p role="alert">{error}</p>}
        <div className="dialogActions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy || !title.trim()}>
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Library({
  songs,
  current,
  open,
  close,
  remove,
  edit,
  add,
  pending,
  warning,
}) {
  const [editing, setEditing] = useState()
  const [confirm, ask] = useState()
  const [error, fail] = useState('')
  async function deleteItem(song) {
    fail('')
    if (confirm !== song.id) return ask(song.id)
    try {
      await remove(song)
    } catch (error) {
      fail(error.message)
    }
    ask(null)
  }
  if (editing)
    return (
      <EditScore song={editing} edit={edit} close={() => setEditing(null)} />
    )
  return (
    <Modal title="My library" close={close}>
      {warning && <p role="alert">{warning}</p>}
      <div className="songs">
        {songs.map((song) => (
          <div className="row" key={song.id}>
            <button className="song" onClick={() => open(song)}>
              <span className="badge">
                {pending === song.id ? (
                  <LoaderCircle className="spin" />
                ) : song.pdf ? (
                  <FileMusic />
                ) : (
                  <Music2 />
                )}
              </span>
              <span>
                <strong>{song.title}</strong>
                <small>
                  {song.composer && song.composer + ' · '}
                  {song.id === 'demo'
                    ? 'Opening study'
                    : song.xml || song.parts?.length
                      ? 'Playable'
                      : 'PDF only'}
                </small>
                {!song.pdf && !song.xmlFile && song.id !== 'demo' && (
                  <small>
                    Only a MusicXML copy is available. The original file wasn’t
                    saved.
                  </small>
                )}
              </span>
              {current === song.id && <Check className="activeSong" />}
            </button>
            {song.id !== 'demo' && (
              <div className="songActions">
                {confirm === song.id ? (
                  <button onClick={() => ask(null)}>Cancel</button>
                ) : (
                  <>
                    <Downloads song={song} />
                    <button
                      disabled={pending === song.id || song.checking}
                      aria-label={'Edit ' + song.title}
                      title="Edit score"
                      onClick={() => {
                        fail('')
                        ask(null)
                        setEditing(song)
                      }}
                    >
                      <Pencil />
                    </button>
                  </>
                )}
                <button
                  disabled={pending === song.id || song.checking}
                  className="delete"
                  aria-label={'Delete ' + song.title}
                  title="Delete score"
                  onClick={() => deleteItem(song)}
                >
                  {confirm === song.id ? 'Delete?' : <Trash2 />}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="primary wide" onClick={add}>
        <Upload />
        Import sheet music
      </button>
      <p className="hint">
        Your library stays in this browser on this device. Clearing site data
        can erase it. Keep a copy of your files.
      </p>
      <OfflineStatus />
    </Modal>
  )
}
export function Import({ close, save }) {
  const [file, choose] = useState(null),
    [title, name] = useState(''),
    [composer, author] = useState(''),
    [error, fail] = useState(''),
    [busy, start] = useState(false)
  function pick(f) {
    if (!f) return
    fail('')
    if (!/\.(pdf|musicxml|mxl|xml)$/i.test(f.name)) {
      fail('Choose a PDF or MusicXML file.')
      return
    }
    choose(f)
    name(f.name.replace(/\.[^.]*$/, '').replaceAll('_', ' '))
  }
  async function submit(e) {
    e.preventDefault()
    start(true)
    try {
      await save(file, title.trim(), composer.trim())
    } catch (err) {
      fail(err.message)
      start(false)
    }
  }
  return (
    <Modal title="Import sheet music" close={close}>
      <form onSubmit={submit}>
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            pick(e.dataTransfer.files[0])
          }}
        >
          {file ? <FileMusic /> : <Upload />}
          <strong>{file?.name || 'Choose a file or drop it here'}</strong>
          <small>
            {file
              ? 'Click to choose another file'
              : 'PDF or MusicXML (.mxl, .musicxml, .xml)'}
          </small>
          <input
            type="file"
            accept=".pdf,.xml,.musicxml,.mxl"
            onChange={(e) => pick(e.target.files[0])}
          />
        </label>
        {file && (
          <>
            <ScoreFields
              title={title}
              name={name}
              composer={composer}
              author={author}
            />
          </>
        )}
        <p>
          Scores stay in this browser on this device. MusicXML plays offline. To
          play a PDF, attach MusicXML from your device. Online recognition
          requires your approval before sending a PDF.
        </p>
        {error && <p role="alert">{error}</p>}
        <button
          disabled={!file || !title.trim() || busy}
          className="primary wide"
        >
          {busy ? 'Saving…' : 'Save to library'}
        </button>
      </form>
    </Modal>
  )
}
