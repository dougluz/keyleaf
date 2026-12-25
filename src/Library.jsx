import React, { useState, useRef, useEffect } from 'react'
import { downloadScore, scoreFiles } from './libraryStore'
import './library.css'
import { Backup } from './Backup'
import { OfflineStatus } from './OfflineStatus'
import {
  Download,
  Pencil,
  Music2,
  FileMusic,
  Upload,
  Trash2,
  ArrowLeft,
  ArrowDownWideNarrow,
  Search,
  Ellipsis,
  ChevronDown,
  HardDrive,
  Archive,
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
            {source.kind === 'PDF'
              ? 'PDF'
              : /\.mxl$/i.test(name)
                ? 'MXL'
                : 'XML'}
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
function ScoreFields({ title, setTitle, composer, setComposer }) {
  return (
    <>
      <label>
        Title
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength="150"
        />
      </label>
      <label>
        Composer (optional)
        <input
          value={composer}
          onChange={(e) => setComposer(e.target.value)}
          maxLength="120"
        />
      </label>
    </>
  )
}

function EditScore({ song, edit, close }) {
  const [title, setTitle] = useState(song.title)
  const [composer, setComposer] = useState(song.composer || '')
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
          setTitle={setTitle}
          composer={composer}
          setComposer={setComposer}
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

function scoreStatus(song) {
  if (song.unreadable) return 'Unreadable'
  return song.xml || song.parts?.length ? 'Playable' : 'PDF only'
}

function ScoreRow({
  song,
  current,
  busy,
  open,
  edit,
  remove,
  expanded,
  toggle,
}) {
  const status = scoreStatus(song)
  const Icon = busy ? LoaderCircle : song.pdf ? FileMusic : Music2
  const sample = song.id === 'demo'
  return (
    <li className="scoreRow">
      <button
        className="song"
        onClick={() => open(song)}
        aria-current={current ? 'true' : undefined}
      >
        <span className={'cover' + (song.pdf ? ' paper' : '')}>
          <Icon className={busy ? 'spin' : ''} />
        </span>
        <span className="scoreTitle">
          <strong>{song.title}</strong>
          <small>
            {song.composer || 'Unknown composer'}
            {sample && ' · Sample'}
          </small>
          {!song.pdf && !song.xmlFile && !sample && (
            <small>
              Only a MusicXML copy is available. The original file wasn’t saved.
            </small>
          )}
        </span>
        <span className="scoreState" data-state={status}>
          {busy ? 'Processing…' : status}
        </span>
      </button>
      {!sample && (
        <>
          <button
            className="moreActions"
            aria-label={'Actions for ' + song.title}
            aria-expanded={expanded}
            onClick={toggle}
          >
            <Ellipsis />
          </button>
          <div className={'scoreActions' + (expanded ? ' expanded' : '')}>
            <Downloads song={song} />
            <button
              disabled={busy}
              aria-label={'Edit ' + song.title}
              title="Edit score"
              onClick={edit}
            >
              <Pencil />
              <span>Edit</span>
            </button>
            <button
              disabled={busy}
              className="delete"
              aria-label={'Delete ' + song.title}
              title="Delete score"
              onClick={remove}
            >
              <Trash2 />
              <span>Delete</span>
            </button>
          </div>
        </>
      )}
    </li>
  )
}

function DeleteScore({ song, remove, close }) {
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  async function confirm() {
    setBusy(true)
    try {
      await remove(song)
      close()
    } catch (error) {
      fail(error.message)
      setBusy(false)
    }
  }
  return (
    <Modal title="Delete score?" close={close}>
      <p className="scanInfo">
        Delete <strong>{song.title}</strong> and its saved files from this
        browser? This can’t be undone.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="dialogActions">
        <button onClick={close}>Cancel</button>
        <button
          className="primary confirmDelete"
          disabled={busy}
          onClick={confirm}
        >
          Delete score
        </button>
      </div>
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
  loading,
  onRestored,
}) {
  const [backingUp, setBackingUp] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [expanded, expand] = useState(null)
  const [query, search] = useState('')
  const [filter, setFilter] = useState('All scores')
  const [sort, setSort] = useState('date')
  const heading = useRef()
  useEffect(() => {
    heading.current.focus()
  }, [])
  const needle = query.trim().toLowerCase()
  const matches = songs.filter(
    (song) =>
      (filter === 'All scores' || scoreStatus(song) === filter) &&
      (song.title + ' ' + (song.composer || '')).toLowerCase().includes(needle),
  )
  if (sort !== 'date')
    matches.sort(
      (a, b) =>
        (a[sort] || '').localeCompare(b[sort] || '', undefined, {
          numeric: true,
          sensitivity: 'base',
        }) || a.title.localeCompare(b.title),
    )
  return (
    <main className="libraryPage">
      <header>
        <div className="nav">
          <a className="brand" href={pending ? undefined : '/'}>
            <img src="/leaf.svg" alt="" />
            Keyleaf
          </a>
          <span className="divider" />
          <button onClick={close}>
            <ArrowLeft /> Back to practice
          </button>
          <div className="libraryStorage">
            <OfflineStatus />
            <button
              className="backupButton"
              disabled={loading}
              onClick={() => setBackingUp(true)}
            >
              <Archive /> Backup &amp; restore
            </button>
          </div>
        </div>
      </header>
      <div className="shelfHero">
        <div className="shelfWidth">
          <h1 tabIndex={-1} ref={heading}>
            My library
          </h1>
          <button
            className="primary"
            disabled={loading}
            onClick={add}
            aria-label="Import sheet music"
          >
            <Upload />
            <span>
              Import<span> score</span>
            </span>
          </button>
        </div>
      </div>
      <div className="shelfWidth">
        {warning && <p role="alert">{warning}</p>}
        <div className="libraryTools">
          <div className="scoreFilters" role="group" aria-label="Filter scores">
            {['All scores', 'Playable', 'PDF only'].map((label) => (
              <button
                key={label}
                aria-pressed={filter === label}
                onClick={() => setFilter(label)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="scoreSearch">
            <Search />
            <input
              type="search"
              aria-label="Search by title or composer"
              placeholder="Title or composer"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <label className="scoreSort">
            <ArrowDownWideNarrow />
            <select
              aria-label="Sort scores"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="date">Newest first</option>
              <option value="title">Title A–Z</option>
              <option value="composer">Composer</option>
            </select>
            <ChevronDown />
          </label>
        </div>
        {loading ? (
          <p role="status">Opening library…</p>
        ) : (
          <>
            <div className="scoreColumns" aria-hidden="true">
              <span>Score ({matches.length})</span>
              <span>Status</span>
              <span>Files</span>
              <span>Actions</span>
            </div>
            <ul aria-label="Scores" className="scoreList">
              {matches.map((song) => (
                <ScoreRow
                  key={song.id}
                  song={song}
                  current={song.id === current}
                  busy={pending === song.id || song.checking}
                  open={open}
                  edit={() => setEditing(song)}
                  remove={() => setDeleting(song)}
                  expanded={expanded === song.id}
                  toggle={() => expand(expanded === song.id ? null : song.id)}
                />
              ))}
            </ul>
            {!matches.length && (
              <div className="noScores">
                <p role="status">No matching scores</p>
                <button
                  onClick={() => {
                    search('')
                    setFilter('All scores')
                  }}
                >
                  Clear search and filters
                </button>
              </div>
            )}
          </>
        )}
        <footer>
          <HardDrive />
          <p>
            Scores stay in this browser. Keep a backup before clearing site
            data.
          </p>
        </footer>
      </div>
      {backingUp && (
        <Modal title="Backup & restore" close={() => setBackingUp(false)}>
          <Backup
            songs={songs}
            close={() => setBackingUp(false)}
            onRestored={(records) => {
              search('')
              setFilter('All scores')
              onRestored(records)
            }}
          />
        </Modal>
      )}
      {editing && (
        <EditScore song={editing} edit={edit} close={() => setEditing(null)} />
      )}
      {deleting && (
        <DeleteScore
          song={deleting}
          remove={remove}
          close={() => setDeleting(null)}
        />
      )}
    </main>
  )
}

export function Import({ close, save }) {
  const [file, choose] = useState(null),
    [title, setTitle] = useState(''),
    [composer, setComposer] = useState(''),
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
    setTitle(f.name.replace(/\.[^.]*$/, '').replaceAll('_', ' '))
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
              setTitle={setTitle}
              composer={composer}
              setComposer={setComposer}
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
