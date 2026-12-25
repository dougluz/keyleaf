import { useEffect, useState } from 'react'
import { engrave } from './score'

// This probe carries no file or library data. Static hosts can return HTML
// instead of a 404, so require an explicit positive response.
export function useRecognition(pdfId) {
  const [enabledFor, setEnabledFor] = useState(null)
  useEffect(() => {
    if (!pdfId) {
      setEnabledFor(null)
      return
    }
    let probe
    async function check() {
      probe?.abort()
      setEnabledFor(null)
      if (!navigator.onLine) return
      probe = new AbortController()
      const { signal } = probe
      try {
        const response = await fetch('/api/recognition', {
          cache: 'no-store',
          redirect: 'error',
          signal,
        })
        const config = response.ok && (await response.json())
        if (!signal.aborted && config?.enabled === true) setEnabledFor(pdfId)
      } catch {
        // The original and local attachment stay usable without a server.
      }
    }
    check()
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      probe?.abort()
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [pdfId])
  async function recognize(pdf, signal) {
    const response = await fetch('/api/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: pdf,
      redirect: 'error',
      signal,
    })
    // The service can be disabled after a successful availability check.
    if (response.status === 503) setEnabledFor(null)
    if (!response.ok) throw new Error((await response.text()).slice(0, 160))
    try {
      const parts = await response.json()
      if (!Array.isArray(parts) || !parts.length) throw new Error()
      // Validate every movement before replacing a playable score. Finish on
      // the first so the player can reuse its cached engraving.
      for (let i = parts.length - 1; i >= 0; i--) {
        signal.throwIfAborted()
        if (
          typeof parts[i] !== 'string' ||
          !parts[i].includes('<score-partwise')
        )
          throw new Error()
        await engrave(parts[i])
      }
      return parts
    } catch {
      throw new Error(
        'The server returned unreadable notes. Your saved score is unchanged.',
      )
    }
  }
  return { canRead: !!pdfId && enabledFor === pdfId, recognize }
}
