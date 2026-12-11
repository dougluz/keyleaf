import React, { useState, useRef, useEffect } from 'react'
import {
  Music2,
  FileMusic,
  Upload,
  Trash2,
  Check,
  X,
  LoaderCircle,
} from 'lucide-react'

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
export function Library({ songs, current, open, close, remove, add, pending }) {
  const [confirm, ask] = useState()
  return (
    <Modal title="My library" close={close}>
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
                  {song.composer || (song.pdf ? 'PDF' : 'MusicXML')}
                  {song.id === 'demo' ? ' · Opening study' : ''}
                </small>
              </span>
              {current === song.id && <Check className="activeSong" />}
            </button>
            {song.id !== 'demo' && (
              <button
                disabled={pending === song.id}
                className="delete"
                aria-label={'Delete ' + song.title}
                onClick={() =>
                  confirm === song.id ? remove(song) : ask(song.id)
                }
              >
                {confirm === song.id ? 'Delete?' : <Trash2 />}
              </button>
            )}
          </div>
        ))}
      </div>
      <button className="primary wide" onClick={add}>
        <Upload />
        Import sheet music
      </button>
      <p className="hint">
        Your library is saved in this browser on this device.
      </p>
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
        )}
        <p>
          Printed PDFs are read locally. Recognition can take a few minutes and
          may miss notes or tempo markings. You can always view the original.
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
