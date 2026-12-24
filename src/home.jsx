import React from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Pause, Play } from 'lucide-react'
import study from 'virtual:study'
import { prepareScore } from './prepareScore'
import { Sheet } from './Sheet'
import { Piano } from './Piano'
import { Tempo, Timeline } from './Controls'
import { usePlayer } from './usePlayer'
import { OfflineStatus } from './OfflineStatus'

const score = prepareScore(study)
const demo = document.getElementById('demo')
const listen = document.getElementById('listen')

function Demo() {
  const p = usePlayer(score, score.tempo, { connected: false })
  const Icon = p.playing ? Pause : Play

  return (
    <>
      {createPortal(<OfflineStatus />, document.getElementById('offline'))}
      {createPortal(
        <button
          onClick={() => {
            if (!p.playing) demo.scrollIntoView({ block: 'center' })
            p.toggle()
          }}
        >
          <Icon fill="currentColor" />
          {p.playing ? 'Pause demo' : 'Play demo'}
        </button>,
        listen,
      )}
      <div className="demoBar">
        <button
          className="play"
          aria-label={p.playing ? 'Pause' : 'Play'}
          onClick={p.toggle}
        >
          <Icon fill="currentColor" />
        </button>
        <div className="piece">
          <h2>{score.title}</h2>
          <p>{score.composer}</p>
        </div>
        <Timeline player={p} score={score} />
        <Tempo player={p} />
      </div>
      <Sheet
        score={score}
        hand={p.hand}
        position={p.position}
        seek={p.seek}
        zoom={1}
      />
      <Piano
        notes={p.notes}
        score={score}
        position={p.position}
        upcoming={p.upcoming}
        held={[]}
      />
    </>
  )
}
createRoot(demo).render(<Demo />)
