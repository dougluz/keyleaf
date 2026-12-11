import React, { useEffect, useState } from 'react'

import { noteName } from './audio'

export function Midi({ held, setHeld }) {
  const [access, setAccess] = useState(null)
  const [message, setMessage] = useState('')
  const [connected, setConnected] = useState(false)
  async function connect() {
    if (access && connected) {
      setAccess(null)
      setConnected(false)
      setHeld([])
      return
    }
    if (!navigator.requestMIDIAccess) {
      setMessage('Use a MIDI-capable browser on localhost or HTTPS.')
      return
    }
    try {
      setAccess(await navigator.requestMIDIAccess())
    } catch {
      setMessage('Allow MIDI access in your browser and try again.')
    }
  }
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(''), 5000)
    return () => clearTimeout(t)
  }, [message])
  useEffect(() => {
    if (!access) return
    function identify({ data: [status, pitch, velocity] }) {
      const type = status & 240
      if (type === 144 || type === 128)
        setHeld((before) => {
          const rest = before.filter((n) => n !== pitch)
          return type === 144 && velocity ? [...rest, pitch] : rest
        })
    }
    function bind() {
      const inputs = [...access.inputs.values()].filter(
        (input) => input.state === 'connected',
      )
      setConnected(inputs.length > 0)
      setHeld([])
      setMessage(
        inputs.length
          ? ''
          : 'No MIDI keyboard found. Connect a device to see its notes here.',
      )
      inputs.forEach((input) => (input.onmidimessage = identify))
    }
    access.onstatechange = bind
    bind()
    return () => {
      access.onstatechange = null
      access.inputs.forEach((input) => (input.onmidimessage = null))
    }
  }, [access])
  return (
    <div className="midi">
      <button
        onClick={connect}
        aria-label={connected ? 'Disconnect MIDI' : 'Connect MIDI'}
        title={connected ? 'Disconnect MIDI' : 'Connect a MIDI keyboard'}
      >
        <i className={connected ? 'connected' : ''} />
        {held.length ? (
          held.map(noteName).join(' ')
        ) : connected ? (
          'MIDI connected'
        ) : (
          <>
            <span>Connect </span>MIDI
          </>
        )}
      </button>
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
