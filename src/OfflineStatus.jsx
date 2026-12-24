import React, { useSyncExternalStore } from 'react'
import { CheckCircle2, CloudDownload } from 'lucide-react'

// Start on either entry point, even when My library hasn't been opened yet.
let registration
let state = 'preparing'
const listeners = new Set()
function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
function show(next) {
  state = next
  for (const listener of listeners) listener()
}

function checkActive(worker) {
  const { port1, port2 } = new MessageChannel()
  function complete(ready) {
    clearTimeout(timeout)
    port1.close()
    if (
      worker === registration.active &&
      !registration.installing &&
      !registration.waiting
    )
      show(ready ? 'ready' : 'failed')
  }
  const timeout = setTimeout(() => complete(false), 15000)
  port1.onmessage = (event) => complete(event.data)
  worker.postMessage('check-offline', [port2])
}

function watchInstall() {
  const worker =
    registration.installing || registration.waiting || registration.active
  if (!worker) return show('failed')
  if (worker.state === 'activated') return checkActive(worker)
  function report() {
    if (worker.state === 'activated') {
      worker.onstatechange = null
      show('ready')
    }
    if (worker.state === 'installed' && registration.active) show('waiting')
    if (worker.state === 'installing')
      show(registration.active ? 'updating' : 'preparing')
    if (worker.state === 'redundant')
      show(registration.active ? 'updateFailed' : 'failed')
  }
  worker.onstatechange = report
  report()
}

async function setup() {
  try {
    if (registration?.active && state === 'failed') {
      show('preparing')
      return checkActive(registration.active)
    } else if (registration?.active) {
      show('updating')
      await registration.update()
    } else {
      show('preparing')
      registration = await navigator.serviceWorker.register('/sw.js')
      registration.onupdatefound = watchInstall
    }
    watchInstall()
  } catch {
    show(navigator.serviceWorker.controller ? 'updateFailed' : 'failed')
  }
}

if (import.meta.env.PROD) {
  if (!navigator.serviceWorker) show('unsupported')
  else if (document.readyState === 'complete') setup()
  else window.addEventListener('load', setup, { once: true })
}

const labels = {
  preparing: 'Preparing offline practice…',
  ready: 'Ready offline',
  failed: 'Offline setup interrupted',
  updating: 'Ready offline · Updating…',
  updateFailed: 'Ready offline · Update failed',
  waiting: 'Ready offline · Close all Keyleaf tabs to update',
  unsupported: 'Offline setup unavailable in this browser',
}

export function OfflineStatus() {
  const status = useSyncExternalStore(subscribe, () => state)
  if (!import.meta.env.PROD) return null
  const retry = status === 'failed' || status === 'updateFailed'
  return (
    <div className="offlineStatus" role="status">
      {status === 'ready' && <CheckCircle2 aria-hidden="true" />}
      {status === 'preparing' && <CloudDownload aria-hidden="true" />}
      {labels[status]}
      {retry && <button onClick={setup}>Retry</button>}
    </div>
  )
}
