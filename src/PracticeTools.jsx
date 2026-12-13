import React from 'react'
import { Hand } from 'lucide-react'
import { noteName } from './audio'

export function PracticeTools({ player: p, score }) {
  return (
    <div className="practiceTools">
      {score.splitHands ? (
        <div className="hands" role="group" aria-label="Hands to practice">
          {['left', 'both', 'right'].map((hand) => {
            const title =
              hand === 'both'
                ? 'Both hands'
                : hand === 'left'
                  ? 'Left hand'
                  : 'Right hand'
            return (
              <button
                key={hand}
                type="button"
                aria-label={title}
                title={title}
                aria-pressed={p.hand === hand}
                onClick={() => p.setHand(hand)}
              >
                {hand === 'left' && <Hand className="leftHand" />}
                {title.split(' ')[0]}
                {hand === 'right' && <Hand />}
              </button>
            )
          })}
        </div>
      ) : (
        <span
          className="unsplit"
          title="Hand selection needs two separate piano staves."
        >
          All notes
        </span>
      )}
      <button
        type="button"
        className="waitMode"
        aria-pressed={p.waiting}
        title="Advance one note or chord at a time using a MIDI keyboard"
        onClick={p.toggleWaiting}
      >
        <span className="waitSwitch" aria-hidden="true" />
        Wait for MIDI
      </button>
    </div>
  )
}

export function PracticePrompt({ player: p, connected, complete }) {
  if (!p.hasNotes)
    return <span role="status">No notes for this hand in the loop</span>
  if (!p.waiting) return null
  let prompt = 'Press Play to begin'
  if (!connected) prompt = 'Connect a MIDI keyboard'
  else if (complete) prompt = 'Complete · Play again'
  else if (p.playing && p.target)
    prompt = 'Play ' + p.target.pitches.map(noteName).join(' + ')
  return (
    <span role="status" className="practicePrompt">
      {prompt}
    </span>
  )
}
