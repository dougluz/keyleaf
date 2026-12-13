import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { set, del, values } from 'idb-keyval'
import {
  LibraryBig,
  Upload,
  ChevronDown,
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
import { musicXML } from './archive'
import { matchingParts } from './reuse'
import { engrave } from './score'
import { Sheet, Pdf } from './Sheet'
import { ImportProgress } from './ImportProgress'
import { Piano } from './Piano'
import { Controls } from './Controls'
import { Midi, useMidi } from './Midi'
import { PracticeTools, PracticePrompt } from './PracticeTools'
import { Import, Library } from './Library'
import { usePlayer } from './usePlayer'

async function readXML(file) {
  return musicXML(new Uint8Array(await file.arrayBuffer()))
}

const openImport = new URLSearchParams(location.search).has('import')
if (openImport) history.replaceState(null, '', location.pathname)

function App() {
  const [songs, setSongs] = useState([demo])
  const [current, choose] = useState('demo')
  const [modal, show] = useState(openImport ? 'import' : null)
  const [pending, reading] = useState(null)
  const [message, alert] = useState('')
  const midi = useMidi()
  const song = songs.find((s) => s.id === current) || demo
  useEffect(() => {
    values()
      .then((items) => {
        setSongs([...items.sort((a, b) => b.date - a.date), demo])
        const last = localStorage.lastSong
        if (items.some((s) => s.id === last)) choose(last)
      })
      .catch(() =>
        alert('Your saved library could not be opened. Check browser storage.'),
      )
  }, [])
  function open(item) {
    choose(item.id)
    localStorage.lastSong = item.id
    show(null)
  }
  async function remove(item) {
    await del(item.id)
    setSongs((before) => before.filter((s) => s.id !== item.id))
    if (current === item.id) open(demo)
    localStorage.removeItem('tempo:' + item.id)
    localStorage.removeItem('printed:' + item.id)
  }
  async function replace(song) {
    await set(song.id, song)
    setSongs((before) => before.map((s) => (s.id === song.id ? song : s)))
  }
  async function scan(item, { reuse = false } = {}) {
    reading(item.id)
    try {
      const cached = reuse && (await matchingParts(item, songs))
      if (cached) {
        await replace({ ...item, parts: cached, error: null, xml: cached[0] })
        return
      }
      const response = await fetch('/api/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf' },
        body: item.pdf,
      })
      if (!response.ok) throw new Error((await response.text()).slice(0, 160))
      const parts = await response.json()
      await replace({ ...item, parts, error: null, xml: parts[0] })
    } catch (error) {
      await replace({
        ...item,
        error: error.message || 'Reading notes failed.',
      })
    } finally {
      reading(null)
    }
  }
  async function save(file, title, composer) {
    const item = { title, composer, id: crypto.randomUUID(), date: Date.now() }
    if (/\.pdf$/i.test(file.name)) item.pdf = file
    else {
      item.xml = await readXML(file)
      await engrave(item.xml).catch(() => {
        throw new Error('This score has no readable notes.')
      })
    }
    await set(item.id, item)
    setSongs((items) => [item, ...items])
    open(item)
    if (item.pdf && !pending) scan(item, { reuse: true })
  }
  async function attach(file) {
    if (!file) return
    try {
      const xml = await readXML(file)
      await engrave(xml)
      await replace({ ...song, parts: null, xml, error: null })
    } catch {
      alert('Could not open that MusicXML score. Check the file and try again.')
    }
  }
  return (
    <main>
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
            onClick={() => show('library')}
          >
            <LibraryBig />
            My library
            <ChevronDown size={15} />
          </button>
          <Midi midi={midi} />
          <button className="primary" onClick={() => show('import')}>
            <Upload />
            Import PDF
          </button>
        </div>
      </header>
      {message && (
        <button className="alert" onClick={() => alert('')}>
          {message} ×
        </button>
      )}
      <Practice
        key={song.id}
        song={song}
        pending={pending}
        midi={midi}
        scan={scan}
        attach={attach}
        modal={modal}
      />
      {modal === 'library' && (
        <Library
          songs={songs}
          pending={pending}
          current={current}
          open={open}
          remove={remove}
          add={() => show('import')}
          close={() => show(null)}
        />
      )}
      {modal === 'import' && <Import save={save} close={() => show(null)} />}
    </main>
  )
}

function Practice({ song, pending, scan, midi, attach, modal }) {
  const [part, choose] = useState(0)
  const xml = song.parts?.[part] || song.xml
  const [score, setScore] = useState(null)
  const [error, fail] = useState('')
  const [pdf, viewPDF] = useState(!xml)
  const [keyboard, showKeys] = useState(localStorage.keyboard !== 'false')
  const [zoom, scale] = useState(1)
  const [full, fullscreen] = useState(false)
  const input = useRef()
  const saved = 'tempo:' + song.id
  const printed = 'printed:' + song.id
  const p = usePlayer(
    score,
    +localStorage[saved] || +localStorage[printed] || 80,
    midi,
  )
  const [manual, markManual] = useState(!!localStorage[saved])
  const [preview, setPreview] = useState(false)
  const loading = pending === song.id || !!(pdf && xml && !score && !error)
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
          +localStorage[saved] ||
            (!data.explicitTempo && +localStorage[printed]) ||
            data.tempo,
        )
        setScore(data)
        viewPDF(false)
      })
      .catch((e) => {
        if (stale) return
        console.error(e)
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
    if (modal) p.stop()
  }, [modal])
  useEffect(() => {
    function shortcuts(e) {
      if (e.key === 'Escape' && p.selection && !modal) p.toggleLoop()
      if (
        modal ||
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
        {importing && <ImportProgress onPreview={() => setPreview(true)} />}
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
                !localStorage[printed] &&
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
              {loading ? (
                <span className="reading">
                  <LoaderCircle className="spin" />
                  Reading notes…
                </span>
              ) : (
                song.pdf && (
                  <>
                    {score ? (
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
                    ) : (
                      <button
                        className="textButton"
                        disabled={!!pending}
                        onClick={() => scan(song)}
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
              localStorage[printed] = tempo
              if (!localStorage[saved] && !score?.explicitTempo)
                p.setTempo(tempo)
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
          localStorage.keyboard = String(value)
          showKeys(value)
        }}
        tempoChange={(value) => {
          localStorage[saved] = value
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
