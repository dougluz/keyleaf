import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  deleteSong,
  LibraryError,
  loadLibrary,
  preference,
  requestPersistence,
  savePreference,
  addSong,
  updateSong,
} from './libraryStore'
import {
  LibraryBig,
  Upload,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
  LoaderCircle,
  Music2,
  FileText,
} from 'lucide-react'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/dm-sans'
import './style.css'
import { demo } from './moonlight'
import { musicXML, scoreFilename } from './archive'
import { matchingParts } from './reuse'
import { useRecognition } from './recognition'
import { engrave } from './score'
import { Sheet, Pdf } from './Sheet'
import { ImportProgress } from './ImportProgress'
import { Piano } from './Piano'
import { Controls } from './Controls'
import { Midi, useMidi } from './Midi'
import { PracticeTools, PracticePrompt } from './PracticeTools'
import { Import, Library, Modal } from './Library'
import { usePlayer } from './usePlayer'

async function readXML(file) {
  return musicXML(new Uint8Array(await file.arrayBuffer()))
}

const openImport = new URLSearchParams(location.search).has('import')
if (openImport) history.replaceState(null, '', location.pathname)

function useLibraryView() {
  const [visible, setVisible] = useState(location.hash === '#library')
  useEffect(() => {
    const sync = () => setVisible(location.hash === '#library')
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])
  function enter() {
    requestPersistence()
    history.pushState({ fromPractice: true }, '', '#library')
    setVisible(true)
  }
  function leave() {
    if (!visible) return
    if (history.state?.fromPractice) return history.back()
    history.replaceState(null, '', location.pathname + location.search)
    setVisible(false)
  }
  return { visible, enter, leave }
}

function App() {
  const library = useLibraryView()
  const [songs, setSongs] = useState([demo])
  const [current, choose] = useState('demo')
  const [modal, show] = useState(openImport ? 'import' : null)
  const [scanJob, setScanJob] = useState(null)
  const pending = scanJob?.id
  const [message, alert] = useState('')
  const [libraryError, setLibraryError] = useState('')
  const [loadingLibrary, setLoadingLibrary] = useState(true)
  const midi = useMidi()
  const song = songs.find((s) => s.id === current) || demo
  const { canRead, recognize } = useRecognition(
    !library.visible && song.pdf && song.id,
  )
  const libraryButton = useRef()
  const wasInLibrary = useRef(false)
  useEffect(() => {
    document.title = library.visible
      ? 'My library — Keyleaf'
      : 'Keyleaf — Piano practice'
    if (wasInLibrary.current && !library.visible) libraryButton.current?.focus()
    if (wasInLibrary.current !== library.visible) show(null)
    wasInLibrary.current = library.visible
  }, [library.visible])
  useEffect(() => {
    loadLibrary()
      .then(({ songs: items, warning }) => {
        setSongs([...items.sort((a, b) => b.date - a.date), demo])
        const last = preference('lastSong')
        if (items.some((s) => s.id === last)) choose(last)
        setLibraryError(warning)
      })
      .catch((error) => {
        setLibraryError(error.message)
        alert(error.message)
      })
      .finally(() => setLoadingLibrary(false))
  }, [])
  function remember(key, value) {
    if (!savePreference(key, value))
      alert('Practice settings are temporary. Check browser storage.')
  }
  function open(item) {
    choose(item.id)
    remember('lastSong', item.id)
    show(null)
    library.leave()
  }
  function restored(records) {
    setSongs((items) =>
      [...items.filter((item) => item.id !== 'demo'), ...records]
        .sort((a, b) => b.date - a.date)
        .concat(demo),
    )
    const last = preference('lastSong')
    if (records.some((record) => record.id === last)) choose(last)
  }
  async function remove(item) {
    await deleteSong(item)
    setSongs((before) => before.filter((s) => s.id !== item.id))
    if (current === item.id) {
      choose(demo.id)
      remember('lastSong', demo.id)
    }
    savePreference('tempo:' + item.id, null)
    savePreference('printed:' + item.id, null)
  }
  function display(item) {
    setSongs((before) => before.map((s) => (s.id === item.id ? item : s)))
  }
  async function edit(item, details) {
    const { revision } = await updateSong(item, details)
    // Keep the active PDF, movement and player mounted for metadata edits.
    display({ ...item, ...details, revision })
  }
  async function saveParts(item, parts) {
    const changes = { parts, error: null, xml: parts[0] }
    // Older PDFs kept the manual correction only in xml. Preserve that
    // download in the same write that replaces the playback data.
    if (item.xml && !item.xmlFile && !item.parts?.length) {
      changes.xmlFile = new File(
        [item.xml],
        scoreFilename(item.title + '.musicxml'),
        {
          type: 'application/vnd.recordare.musicxml+xml',
        },
      )
    }
    const saved = await updateSong(item, changes)
    display({ ...saved, contentRevision: saved.revision })
  }
  async function scan(item) {
    show(null)
    alert('')
    const controller = new AbortController()
    const offline = () =>
      controller.abort(
        new Error('Connection lost. Your saved score is unchanged.'),
      )
    window.addEventListener('offline', offline, { signal: controller.signal })
    setScanJob({ id: item.id, cancel: () => controller.abort() })
    try {
      const parts = await recognize(item.pdf, controller.signal)
      controller.signal.throwIfAborted()
      window.removeEventListener('offline', offline)
      setScanJob({ id: item.id })
      await saveParts(item, parts)
    } catch (error) {
      if (controller.signal.aborted) {
        const reason = controller.signal.reason
        if (reason.name !== 'AbortError') alert(reason.message)
      } else if (error instanceof TypeError) {
        alert(
          'Could not reach the recognition server. Your saved score is unchanged.',
        )
      } else {
        alert(
          error.message ||
            'Reading notes failed. Your saved score is unchanged.',
        )
      }
    } finally {
      controller.abort()
      setScanJob(null)
    }
  }
  async function save(file, title, composer) {
    requestPersistence()
    const item = { title, composer, id: crypto.randomUUID(), date: Date.now() }
    if (/\.pdf$/i.test(file.name)) item.pdf = file
    else {
      item.xmlFile = file
      item.xml = await readXML(file)
      await engrave(item.xml).catch(() => {
        throw new Error('This score has no readable notes.')
      })
    }
    const saved = await addSong(item)
    // Open the original before hashing potentially large local matches.
    const first = saved.pdf ? { ...saved, checking: true } : saved
    setSongs((items) => [first, ...items])
    open(saved)
    if (!saved.pdf) return
    try {
      const parts = await matchingParts(saved, songs)
      if (parts) await saveParts(saved, parts)
      else display(saved)
    } catch (error) {
      display(saved)
      alert(error.message)
    }
  }
  async function attach(file) {
    if (!file) return
    try {
      const xml = await readXML(file)
      await engrave(xml)
      const saved = await updateSong(song, {
        parts: null,
        xmlFile: file,
        xml,
        error: null,
      })
      display({ ...saved, contentRevision: saved.revision })
    } catch (error) {
      if (error instanceof LibraryError) return alert(error.message)
      alert('Could not open that MusicXML score. Check the file and try again.')
    }
  }
  return (
    <>
      <main hidden={library.visible}>
        <header>
          <div className="nav">
            <a className="brand" href={pending ? undefined : '/'}>
              <img src="/leaf.svg" alt="" />
              Keyleaf
            </a>
            <span className="divider" />
            <button
              aria-label="My library"
              className="library"
              disabled={loadingLibrary}
              ref={libraryButton}
              onClick={library.enter}
            >
              <LibraryBig />
              My library
            </button>
            <Midi midi={midi} />
            <button className="primary" onClick={() => show('import')}>
              <Upload />
              Import score
            </button>
          </div>
        </header>
        {message && (
          <button className="alert" onClick={() => alert('')}>
            {message} ×
          </button>
        )}
        <Practice
          key={song.id + '-' + (song.contentRevision ?? 0)}
          song={song}
          pending={pending}
          midi={midi}
          requestScan={canRead ? () => show('recognize') : null}
          cancelScan={pending === song.id ? scanJob.cancel : null}
          attach={attach}
          remember={remember}
          blocked={library.visible || !!modal}
          onUnreadable={() =>
            setSongs((items) =>
              items.map((item) =>
                item.id === song.id ? { ...item, unreadable: true } : item,
              ),
            )
          }
        />
      </main>
      {library.visible && (
        <Library
          songs={songs}
          warning={libraryError}
          pending={pending}
          current={current}
          open={open}
          remove={remove}
          edit={edit}
          add={() => show('import')}
          close={library.leave}
          loading={loadingLibrary}
          onRestored={restored}
        />
      )}
      {modal === 'import' && !loadingLibrary && (
        <Import save={save} close={() => show(null)} />
      )}
      {modal === 'recognize' && (
        <Modal title="Read notes from PDF?" close={() => show(null)}>
          <p className="scanInfo">
            Keyleaf will send the PDF for <strong>{song.title}</strong> to{' '}
            <strong>{location.host}</strong> for recognition. This can take a
            few minutes.{' '}
            {song.xml &&
              'New notes will replace your current notes only after a successful read. '}
            To keep the PDF on this device, cancel and choose{' '}
            <strong>Attach MusicXML</strong>.
          </p>
          <div className="dialogActions">
            <button onClick={() => show(null)}>Cancel</button>
            <button
              className="primary"
              disabled={!canRead}
              onClick={() => scan(song)}
            >
              Send PDF
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

function Practice({
  song,
  pending,
  requestScan,
  cancelScan,
  midi,
  attach,
  blocked,
  onUnreadable,
  remember,
}) {
  const [part, choose] = useState(0)
  const xml = song.parts?.[part] || song.xml
  const [score, setScore] = useState(null)
  const [error, fail] = useState('')
  const [pdf, viewPDF] = useState(!xml)
  const [keyboard, showKeys] = useState(
    () => preference('keyboard') !== 'false',
  )
  const [zoom, scale] = useState(1)
  const [full, fullscreen] = useState(false)
  const input = useRef()
  const saved = 'tempo:' + song.id
  const printed = 'printed:' + song.id
  const p = usePlayer(
    score,
    +preference(saved) || +preference(printed) || 80,
    midi,
  )
  const [manual, markManual] = useState(!!preference(saved))
  const [preview, setPreview] = useState(false)
  const loading = pending === song.id || !!(xml && !score && !error)
  useEffect(() => {
    if (!loading) setPreview(false)
  }, [loading])
  useEffect(() => {
    let stale = false
    if (!xml) return
    setScore(null)
    fail('')
    p.stop()
    engrave(xml)
      .then((data) => {
        if (stale) return
        p.seek(0)
        p.setTempo(
          +preference(saved) ||
            (!data.explicitTempo && +preference(printed)) ||
            data.tempo,
        )
        setScore(data)
        viewPDF(false)
      })
      .catch((e) => {
        if (stale) return
        console.error(e)
        onUnreadable()
        fail(
          'No playable music was found. Try a clearer score or attach MusicXML.',
        )
        viewPDF(!!song.pdf)
      })
    return () => {
      stale = true
    }
  }, [xml])
  useEffect(() => {
    if (blocked) p.stop()
  }, [blocked])
  useEffect(() => {
    function shortcuts(e) {
      if (e.key === 'Escape' && p.selection && !blocked) p.toggleLoop()
      if (
        blocked ||
        ['INPUT', 'BUTTON', 'SELECT'].includes(e.target.tagName) ||
        !score
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        p.toggle()
      }
      if (e.code === 'ArrowLeft') p.skip(-1)
      if (e.code === 'ArrowRight') p.skip(1)
    }
    function sync() {
      fullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('keydown', shortcuts)
    document.addEventListener('fullscreenchange', sync)
    return () => {
      document.removeEventListener('keydown', shortcuts)
      document.removeEventListener('fullscreenchange', sync)
    }
  })
  const showPDF = pdf && song.pdf
  const importing = showPDF && !preview && loading
  return (
    <>
      <div className="landscape">
        <h1>{song.title}</h1>
        {song.composer && <p>{song.composer}</p>}
      </div>
      <section
        className={
          importing ? 'work importing' : showPDF ? 'work original' : 'work'
        }
      >
        {importing && (
          <ImportProgress
            onPreview={() => setPreview(true)}
            onCancel={cancelScan}
          />
        )}
        {p.selection ? (
          <div className="loopBar">
            <strong role="status">
              {p.selection.first == null
                ? 'Drag across the notes or tap the first and last notes.'
                : 'Tap the last note. Drag to scroll.'}
            </strong>
            <button onClick={p.repeatSong}>Whole song</button>
            <button onClick={p.toggleLoop}>Cancel</button>
          </div>
        ) : (
          <div className="scoreTop">
            <div className="status">
              {score && (
                <PracticePrompt
                  player={p}
                  connected={midi.connected}
                  complete={p.position >= score.length}
                />
              )}
              {score && !showPDF && !p.waiting && p.hasNotes && (
                <span>
                  Measure <b>{p.bar + 1}</b> <span className="of">/</span>{' '}
                  {score.measures.length}
                </span>
              )}
              {score &&
                !p.waiting &&
                !score.explicitTempo &&
                !preference(printed) &&
                !manual && (
                  <button
                    className="setTempo"
                    onClick={() =>
                      document.querySelector('.tempo input').focus()
                    }
                  >
                    Tempo unknown · Set BPM
                  </button>
                )}
              {song.checking ? (
                <span className="reading">Checking local copies…</span>
              ) : loading ? (
                <span className="reading">
                  <LoaderCircle className="spin" />
                  Reading notes…
                  {cancelScan && <button onClick={cancelScan}>Cancel</button>}
                </span>
              ) : (
                song.pdf && (
                  <>
                    {score && (
                      <button
                        className="textButton"
                        onClick={() => {
                          viewPDF(!pdf)
                          scale(1)
                        }}
                      >
                        {pdf ? <Music2 /> : <FileText />}
                        {pdf ? 'Follow notes' : 'Original PDF'}
                      </button>
                    )}
                    {showPDF && requestScan && (
                      <button
                        className="textButton"
                        disabled={!!pending}
                        onClick={requestScan}
                      >
                        Read notes
                      </button>
                    )}
                    {song.parts?.length > 1 && (
                      <select
                        value={part}
                        onChange={(e) => choose(+e.target.value)}
                      >
                        {song.parts.map((_, i) => (
                          <option key={i} value={i}>
                            Part {i + 1}
                          </option>
                        ))}
                      </select>
                    )}
                    {showPDF && (
                      <>
                        <input
                          ref={input}
                          type="file"
                          hidden
                          accept=".mxl,.musicxml,.xml"
                          onChange={(e) => {
                            attach(e.target.files[0])
                            e.target.value = ''
                          }}
                        />
                        <button
                          className="textButton"
                          disabled={pending === song.id}
                          onClick={() => input.current.click()}
                        >
                          Attach MusicXML
                        </button>
                      </>
                    )}
                  </>
                )
              )}
            </div>
            {score && <PracticeTools player={p} score={score} />}
            <div className="viewTools">
              <button
                aria-label="Zoom out"
                disabled={zoom <= 0.65}
                onClick={() => scale(zoom - 0.15)}
              >
                <ZoomOut />
              </button>
              <button
                aria-label="Zoom in"
                disabled={zoom >= 1.7}
                onClick={() => scale(zoom + 0.15)}
              >
                <ZoomIn />
              </button>
              <span className="divider" />
              <button
                aria-label={full ? 'Exit full screen' : 'Full screen'}
                onClick={() =>
                  full
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                }
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </div>
        )}
        {!loading && (error || song.error) && (
          <p role="alert">{error || song.error}</p>
        )}
        {showPDF ? (
          <Pdf
            file={song.pdf}
            zoom={zoom}
            onTempo={(tempo) => {
              remember(printed, tempo)
              if (!preference(saved) && !score?.explicitTempo) p.setTempo(tempo)
            }}
          />
        ) : score ? (
          <Sheet
            score={score}
            zoom={zoom}
            position={p.position}
            hand={p.hand}
            seek={p.seek}
            loop={p.loop}
            selection={p.selection}
            selectNotes={p.selectNotes}
          />
        ) : (
          !error && (
            <div className="loading">
              <LoaderCircle className="spin" />
            </div>
          )
        )}
      </section>
      <Controls
        player={p}
        onLoop={() => {
          if (!p.loop && showPDF) {
            viewPDF(false)
            scale(1)
          }
          p.toggleLoop()
        }}
        score={score}
        keyboard={keyboard}
        showKeys={(value) => {
          remember('keyboard', String(value))
          showKeys(value)
        }}
        tempoChange={(value) => {
          remember(saved, value)
          markManual(true)
        }}
      />
      {keyboard && (
        <Piano
          upcoming={p.upcoming}
          score={score}
          notes={p.notes}
          target={p.target}
          position={p.position}
          held={midi.held}
        />
      )}
    </>
  )
}
createRoot(document.querySelector('#root')).render(<App />)
