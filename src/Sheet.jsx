import { passage } from './passage'
import { printedTempo } from './tempo'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react'

const Engraving = React.memo(function Engraving({ markup }) {
  return (
    <div className="engraving" dangerouslySetInnerHTML={{ __html: markup }} />
  )
})

// Invert the playhead's interpolation so the paper follows every pixel of a drag,
// including the space between consecutive notes.
function beatAt(points, x) {
  if (x <= points[0].x) return 0
  const i = points.findIndex((point) => point.x >= x)
  if (i < 0) return points.at(-1).beat
  const a = points[i - 1],
    b = points[i]
  return a.beat + ((x - a.x) / (b.x - a.x)) * (b.beat - a.beat)
}

function xAt(points, position) {
  const index = points.findLastIndex((p) => p.beat <= position)
  const a = points[Math.max(0, index)],
    b = points[index + 1]
  if (!a) return 0
  if (!b || b.x <= a.x) return a.x
  return (
    a.x + (b.x - a.x) * Math.max(0, (position - a.beat) / (b.beat - a.beat))
  )
}

export function Sheet({
  score,
  hand,
  position,
  seek,
  zoom,
  selection,
  selectNotes,
  loop,
}) {
  const [draft, setDraft] = useState(null)
  useEffect(() => setDraft(null), [selection])
  const strip = useRef(),
    area = useRef()
  const gesture = useRef(null)
  const [followAt, setFollowAt] = useState(null)
  const [layout, layoutTo] = useState(null)
  useLayoutEffect(() => {
    const root = strip.current
    const svg = root.querySelector('svg')
    const size = () => {
      const box = svg.getBoundingClientRect()
      if (!box.height) return // The library temporarily hides the player.
      const natural = Number.parseFloat(svg.getAttribute('height'))
      // The previous scale is still applied during a resize.
      const ratio = natural / box.height
      const scale =
        Math.min(
          area.current.clientWidth < 500 ? 0.9 : 1.28,
          Math.max(0.28, (area.current.clientHeight - 16) / natural),
        ) * zoom
      const offsets = new Map()
      root.querySelectorAll('.note').forEach((el) => {
        const r = (el.querySelector('.notehead') || el).getBoundingClientRect()
        offsets.set(el.id, (r.left + r.width / 2 - box.left) * ratio)
      })
      const points = []
      for (const note of score.notes) {
        if (points.at(-1)?.beat === note.start) continue
        const x = offsets.get(note.id.replace(/-rend\d+$/, ''))
        if (x !== undefined) points.push({ beat: note.start, x: x * scale })
      }
      if (!points.length) points.push({ beat: 0, x: 0 })
      points.push({ x: box.width * ratio * scale - 20, beat: score.length })
      layoutTo({
        scale,
        points,
        width: area.current.clientWidth,
        height: natural * scale,
      })
    }
    const observer = new ResizeObserver(size)
    observer.observe(area.current)
    size()
    return () => observer.disconnect()
  }, [score, zoom])
  const { points = [], scale = 1, width = 0, height = 0 } = layout || {}
  const x = xAt(points, position)
  const anchor = Math.max(
    width * 0.27,
    Math.min(width * 0.52, points[0]?.x || 0),
  )
  // Keep short passages still across repeats. Long passages continue scrolling.
  const section = loop && !loop.whole
  const loopStart = section ? xAt(points, loop.start) : 0
  const loopWidth = section ? xAt(points, loop.end) - loopStart : 0
  const focus = section && loopWidth < width - anchor - 30 ? loopStart : x
  const offset = Math.min(0, Math.min(followAt ?? anchor, anchor) - focus)

  function nearest(clientX) {
    const loc = clientX - area.current.getBoundingClientRect().left - offset
    let best = points[0]
    for (let i = 1; i < points.length - 1; i++) {
      if (Math.abs(points[i].x - loc) < Math.abs(best.x - loc)) best = points[i]
    }
    return best.beat
  }
  const range = draft ?? loop
  const first = selection?.first ?? range?.start
  const left = first == null ? null : xAt(points, first) + offset - 10
  const right = range ? xAt(points, range.end) + offset - 10 : left + 20

  function start(event) {
    if (!points.length || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { id: event.pointerId, start: event.clientX, x, offset }
    if (event.target.dataset.edge && section) {
      const first = event.target.dataset.edge === 'start'
      const last = score.notes.findLast((n) => n.start < loop.end).start
      gesture.current.fixed = first ? last : loop.start
      gesture.current.edgeX =
        xAt(points, first ? loop.start : last) +
        offset +
        area.current.getBoundingClientRect().left
      seek(position, { preview: true })
    } else if (selection && selection.first == null)
      gesture.current.first = nearest(event.clientX)
  }
  function slide(event) {
    const drag = gesture.current
    if (!drag || drag.id !== event.pointerId) return
    const distance = drag.start - event.clientX
    if (drag.fixed != null) {
      drag.last = nearest(drag.edgeX - distance)
      setDraft(passage(score, drag.fixed, drag.last))
      return
    }
    if (selection && drag.first != null) {
      if (Math.abs(distance) >= 4 || drag.last != null) {
        drag.last = nearest(event.clientX)
        setDraft(passage(score, drag.first, drag.last))
      }
      return
    }
    if (drag.beat == null) {
      if (Math.abs(distance) < 4) return
      // Near the opening clef the playhead hasn't yet reached its usual
      // scrolling position. Keep it where it is so even short drags move.
      setFollowAt(drag.x + drag.offset)
    }
    drag.beat = beatAt(points, drag.x + distance)
    seek(drag.beat, { preview: true })
  }
  function finish(event) {
    const drag = gesture.current
    if (!drag || drag.id !== event.pointerId) return
    gesture.current = null
    if (drag.beat != null) {
      seek(drag.beat)
      return
    }
    setDraft(null)
    if (drag.fixed != null) {
      if (event.type === 'pointerup' && drag.last != null)
        selectNotes(drag.fixed, drag.last)
      else seek(position)
      return
    }
    if (event.type !== 'pointerup') return
    const note = nearest(event.clientX)
    if (selection) {
      if (selection.first != null) selectNotes(selection.first, note)
      else if (drag.last != null) selectNotes(drag.first, note)
      else selectNotes(note)
    } else seek(note)
  }
  return (
    <div
      className={selection ? 'notation selecting' : 'notation'}
      data-hand={hand}
      ref={area}
      onPointerDown={start}
      onPointerMove={slide}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      title={
        selection
          ? 'Select the first and last notes'
          : 'Drag the score or tap a note to move to it'
      }
    >
      <div
        className="staffWindow"
        style={{ height: Math.max(height, area.current?.clientHeight || 0) }}
      >
        <div
          className="paper"
          ref={strip}
          style={{
            transform: 'translateX(' + offset + 'px)',
            opacity: layout ? 1 : 0,
          }}
        >
          <div
            style={{
              transform: 'scale(' + scale + ')',
              transformOrigin: 'left center',
            }}
          >
            <Engraving markup={score.markup} />
          </div>
        </div>
        {layout && left != null && !range?.whole && (
          <div
            className="loopShade"
            style={{
              left,
              width: Math.max(20, right - left),
              height: height * 0.85,
            }}
          >
            {section && (
              <>
                <span data-edge="start" title="Drag to adjust loop start" />
                <span data-edge="end" title="Drag to adjust loop end" />
              </>
            )}
          </div>
        )}
        {layout && !selection && (
          <div
            className="playhead"
            style={{ left: x + offset, height: height * 0.76 }}
          />
        )}
      </div>
    </div>
  )
}

export function Pdf({ file, zoom, onTempo }) {
  const canvas = useRef()
  const [page, setPage] = useState(1)
  const [doc, setDoc] = useState()
  const [error, setError] = useState(false)
  useEffect(() => {
    let task,
      gone = false
    async function load() {
      const pdf = await import('pdfjs-dist')
      pdf.GlobalWorkerOptions.workerSrc = (
        await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      ).default
      const data = await file.arrayBuffer()
      if (gone) return
      task = pdf.getDocument({ data })
      const doc = await task.promise
      if (gone) return
      setDoc(doc)
      doc
        .getPage(1)
        .then((page) => page.getTextContent())
        .then((content) => {
          const tempo = printedTempo(
            content.items.map((item) => item.str).join(' '),
          )
          if (tempo && !gone) onTempo(tempo)
        })
        .catch(() => {})
    }
    load().catch(() => !gone && setError(true))
    return () => {
      gone = true
      task?.destroy()
    }
  }, [file])
  useEffect(() => {
    if (!doc) return
    let render,
      done = false
    doc
      .getPage(page)
      .then((p) => {
        if (done) return
        const viewport = p.getViewport({
          scale: Math.min(3, 2200 / p.getViewport({ scale: 1 }).width),
        })
        const el = canvas.current
        el.width = viewport.width
        el.height = viewport.height
        el.parentElement.scrollTop = 0
        render = p.render({
          canvas: el,
          canvasContext: el.getContext('2d'),
          viewport,
        })
        return render.promise
      })
      .catch(() => !done && setError(true))
    return () => {
      done = true
      render?.cancel()
    }
  }, [doc, page])
  return (
    <div className="pdf">
      {error ? (
        <p>
          Unable to display this PDF. Check that it opens without a password.
        </p>
      ) : !doc ? (
        <LoaderCircle className="spin" />
      ) : (
        <div className="pdfNav">
          <button
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          {page} / {doc.numPages}
          <button
            aria-label="Next page"
            disabled={page >= doc.numPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="pdfPages">
        <canvas
          ref={canvas}
          style={{ width: 'min(' + zoom * 100 + '%, ' + zoom * 920 + 'px)' }}
        />
      </div>
    </div>
  )
}
