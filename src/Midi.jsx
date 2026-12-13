import React, { useEffect, useRef, useState } from 'react'
import { noteName } from './audio'

export function useMidi() {
  const [access, setAccess] = useState(null)
  const [message, setMessage] = useState('')
  const [connected, setConnected] = useState(false)
  const [held, setHeld] = useState([])
  // Deliver every note edge, even when React batches several notes in one render.
  const receiver = useRef(null)
  async function connect() {
    if (!navigator.requestMIDIAccess) {
      setMessage('Use a MIDI-capable browser on localhost or HTTPS.')
      return
    }
    try {
      const device = await navigator.requestMIDIAccess()
      setAccess(device)
      if (!device.inputs.size)
        setMessage('No MIDI keyboard found. Connect a device to start.')
    } catch {
      setMessage('Allow MIDI access in your browser and try again.')
    }
  }
  function disconnect() {
    setAccess(null)
    setConnected(false)
    setHeld([])
    setMessage('')
  }
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(''), 5000)
    return () => clearTimeout(t)
  }, [message])
  useEffect(() => {
    if (!access) return
    const keys = new Set()
    let inputs = []
    function identify({ data: [status, pitch, velocity] }) {
      const type = status & 240
      if (type !== 144 && type !== 128) return
      const down = type === 144 && velocity > 0
      if (keys.has(pitch) === down) return
      if (down) keys.add(pitch)
      else keys.delete(pitch)
      setHeld([...keys])
      receiver.current?.(pitch, down)
    }
    function bind() {
      const next = [...access.inputs.values()].filter(
        (input) => input.state === 'connected',
      )
      if (
        next.length === inputs.length &&
        next.every((input) => inputs.includes(input))
      )
        return
      for (const input of inputs) input.onmidimessage = null
      for (const pitch of keys) receiver.current?.(pitch, false)
      keys.clear()
      setHeld([])
      inputs = next
      setConnected(inputs.length > 0)
      setMessage(inputs.length ? '' : 'MIDI keyboard disconnected.')
      for (const input of inputs) input.onmidimessage = identify
    }
    access.onstatechange = bind
    bind()
    return () => {
      access.onstatechange = null
      for (const input of inputs) input.onmidimessage = null
    }
  }, [access])
  return { connected, connect, disconnect, message, held, receiver }
}

export function Midi({ midi }) {
  const { held, connected, connect, disconnect, message } = midi
  return (
    <div className="midi">
      <button
        onClick={connected ? disconnect : connect}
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
