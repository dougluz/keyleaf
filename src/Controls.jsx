import React from 'react'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat2,
  Volume2,
  VolumeX,
  Minus,
  Plus,
  Piano,
  Metronome,
} from 'lucide-react'

function clock(s) {
  return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
}
export function Controls({
  player: p,
  score,
  keyboard,
  showKeys,
  tempoChange,
  onLoop,
}) {
  function update(next) {
    const bpm = Math.max(20, Math.min(Math.round(next), 300))
    p.setTempo(bpm)
    tempoChange(bpm)
  }
  const total = score?.length || 0
  const section = p.loop && !p.loop.whole ? p.loop : null
  const percent = (p.position / (total || 1)) * 100
  return (
    <div className="controls">
      <div className="timeline">
        <span>{clock((p.position * 60) / p.tempo)}</span>
        <input
          aria-label="Song position"
          type="range"
          min="0"
          max={total}
          step="any"
          disabled={!total}
          className={section ? 'withLoop' : ''}
          style={{
            '--progress': percent + '%',
            ...(section && {
              '--from': (section.start / total) * 100 + '%',
              '--to': (section.end / total) * 100 + '%',
            }),
          }}
          value={p.position}
          onChange={(e) => p.seek(+e.target.value)}
        />
        <span>{clock((total * 60) / p.tempo)}</span>
      </div>
      <div className="tools">
        <div className="toolGroup left">
          <div className="tempo">
            <button
              aria-label="Decrease tempo"
              disabled={p.tempo <= 20}
              onClick={() => update(p.tempo - 1)}
            >
              <Minus />
            </button>
            <label title="Edit tempo">
              <input
                aria-label="Tempo in BPM"
                type="number"
                key={p.tempo}
                min="20"
                max="300"
                defaultValue={p.tempo}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  update(+e.target.value || p.tempo)
                  e.target.value = Math.min(
                    300,
                    Math.max(20, +e.target.value || p.tempo),
                  )
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />{' '}
              BPM
            </label>
            <button
              aria-label="Increase tempo"
              disabled={p.tempo >= 300}
              onClick={() => update(p.tempo + 1)}
            >
              <Plus />
            </button>
          </div>
          <button
            className="feature"
            aria-pressed={p.metronome}
            aria-label="Metronome"
            title="Metronome"
            onClick={p.toggleMetro}
          >
            <Metronome />
            <span>Metronome</span>
          </button>
        </div>
        <div className="transport">
          <button
            disabled={!total}
            className="skip"
            aria-label="Previous measure"
            title="Previous measure"
            onClick={() => p.skip(-1)}
          >
            <SkipBack />
          </button>
          <button
            disabled={!total || !p.hasNotes}
            className="play"
            title={p.playing ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={p.playing ? 'Pause' : 'Play'}
            onClick={p.toggle}
          >
            {p.playing ? <Pause /> : <Play />}
          </button>
          <button
            disabled={!total}
            className="skip"
            aria-label="Next measure"
            title="Next measure"
            onClick={() => p.skip(1)}
          >
            <SkipForward />
          </button>
        </div>
        <div className="toolGroup right">
          <button
            className="feature"
            aria-label="Loop"
            title={
              p.loop
                ? 'Turn off loop'
                : p.selection
                  ? 'Cancel selection'
                  : 'Loop a passage or the whole song'
            }
            disabled={!total}
            aria-pressed={!!(p.loop || p.selection)}
            onClick={onLoop}
          >
            <Repeat2 />
            <span>Loop</span>
          </button>
          <button
            aria-label="Keyboard"
            className="feature"
            title={keyboard ? 'Hide keyboard' : 'Show keyboard'}
            aria-pressed={keyboard}
            onClick={() => showKeys(!keyboard)}
          >
            <Piano />
            <span>Keyboard</span>
          </button>
          <div className="volume">
            <button
              aria-label={p.volume ? 'Mute' : 'Unmute'}
              onClick={() => p.volumeTo(p.volume ? 0 : 0.85)}
            >
              {p.volume ? <Volume2 /> : <VolumeX />}
            </button>
            <input
              aria-label="Volume"
              type="range"
              min="0"
              max="1"
              step=".01"
              style={{ '--progress': p.volume * 100 + '%' }}
              value={p.volume}
              onChange={(e) => p.volumeTo(+e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
