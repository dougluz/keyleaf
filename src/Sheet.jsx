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

export function Sheet({ score, position, seek, zoom }) {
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
  const index = points.findLastIndex((p) => p.beat <= position)
  const a = points[Math.max(0, index)],
    b = points[index + 1]
  const x = !a
    ? 0
    : !b || b.x <= a.x
      ? a.x
      : a.x + (b.x - a.x) * Math.max(0, (position - a.beat) / (b.beat - a.beat))
  const anchor = Math.max(
    width * 0.27,
    Math.min(width * 0.52, points[0]?.x || 0),
  )
  const offset = Math.min(0, Math.min(followAt ?? anchor, anchor) - x)

  function start(event) {
    if (!points.length || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { id: event.pointerId, start: event.clientX, x, offset }
  }
  function slide(event) {
    const drag = gesture.current
    if (!drag || drag.id !== event.pointerId) return
    const distance = drag.start - event.clientX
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
    if (event.type !== 'pointerup') return
    const loc =
      event.clientX - area.current.getBoundingClientRect().left - offset
    const point = points
      .slice(0, -1)
      .reduce((best, p) =>
        Math.abs(p.x - loc) < Math.abs(best.x - loc) ? p : best,
      )
    seek(point.beat)
  }
  return (
    <div
      className="notation"
      ref={area}
      onPointerDown={start}
      onPointerMove={slide}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      title="Drag the score or tap a note to move to it"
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
        {layout && (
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
