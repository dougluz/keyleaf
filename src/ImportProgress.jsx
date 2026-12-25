import React from 'react'
import { FileText } from 'lucide-react'
import './import-progress.css'

function ScoreIllustration() {
  return (
    <svg className="scoreArt" viewBox="0 0 360 144" aria-hidden="true">
      <defs>
        <linearGradient id="staffInk">
          <stop stopColor="#51886e" stopOpacity=".7" />
          <stop offset=".72" stopColor="#79aa91" stopOpacity=".48" />
          <stop offset="1" stopColor="#79aa91" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="scanLight" x2="0" y2="1">
          <stop stopColor="#7bd5a2" stopOpacity="0" />
          <stop offset="1" stopColor="#7bd5a2" stopOpacity=".5" />
        </linearGradient>
        <g id="crotchet">
          <ellipse rx="6.8" ry="4.6" transform="rotate(-25)" />
          <path d="M5 -2v-23" stroke="currentColor" strokeWidth="2.4" />
        </g>
        <g id="quaver">
          <use href="#crotchet" />
          <path d="M4 -25h2c1 7 14 9 6 21 3-9-4-11-8-13Z" />
        </g>
        <g id="beam">
          <use href="#crotchet" />
          <use href="#crotchet" x="18" y="-4" />
          <path d="M4 -25 24 -29v6L4 -19Z" />
        </g>
        <g id="printedMusic">
          <path d="M0 0h56M0 4h56M0 8h56M0 12h56M0 16h56" stroke="#96b4a1" />
          <g fill="currentColor" transform="scale(.48)">
            <use href="#crotchet" x="10" y="26" />
            <use href="#beam" x="37" y="18" />
            <use href="#quaver" x="74" y="26" />
            <use href="#crotchet" x="101" y="12" />
          </g>
        </g>
        <path id="glint" d="M0 -7Q1 0 6 0Q1 0 0 7Q-1 0 -6 0Q-1 0 0 -7" />
      </defs>

      <g fill="none" stroke="url(#staffInk)" strokeWidth="1.25">
        {[0, 8, 16, 24, 32].map((y) => (
          <path
            key={y}
            transform={`translate(0 ${y})`}
            d="M112 70C190 -5 205 122 321 24"
          />
        ))}
      </g>
      <g transform="translate(63 22) rotate(-7 40 50)">
        <g className="scorePaper">
          <rect
            x="-7"
            y="4"
            width="78"
            height="100"
            rx="7"
            fill="#d9e9dc"
            transform="rotate(-6 40 50)"
          />
          <g stroke="#326a54" strokeWidth="2.2" strokeLinejoin="round">
            <path
              fill="#fffefa"
              d="M7 0H61L80 19V93Q80 100 73 100H7Q0 100 0 93V7Q0 0 7 0Z"
            />
            <path fill="#cae7d5" d="M61 0V13Q61 19 67 19H80Z" />
          </g>
          <rect
            x="12"
            y="15"
            width="32"
            height="3"
            rx="1.5"
            fill="currentColor"
          />
          <use href="#printedMusic" x="12" y="35" />
          <use href="#printedMusic" x="12" y="67" />
          <g className="scoreScan">
            <rect x="2" width="76" height="22" fill="url(#scanLight)" />
            <path
              d="M-4 22H84"
              stroke="#48b385"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        </g>
      </g>
      <g fill="currentColor">
        {['beam', 'quaver', 'crotchet', 'beam', 'quaver'].map((note, index) => (
          <g
            key={index}
            className="flyingNote"
            style={{ animationDelay: `-${index * 0.8}s` }}
          >
            <use href={'#' + note} />
          </g>
        ))}
      </g>
      <g fill="#bc9451" className="sparks">
        {['38 36', '208 109', '262 28'].map((point) => (
          <g key={point} transform={`translate(${point})`}>
            <use className="spark" href="#glint" />
          </g>
        ))}
      </g>
    </svg>
  )
}

export function ImportProgress({ onPreview, onCancel }) {
  return (
    <div className="importProgress">
      <ScoreIllustration />
      <h2 role="status">Reading your score…</h2>
      <button onClick={onPreview}>
        <FileText /> View original PDF
      </button>
      {onCancel && <button onClick={onCancel}>Cancel</button>}
    </div>
  )
}
