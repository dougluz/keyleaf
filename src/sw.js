// The production build prepends version and assets to this worker.
const prefix = 'keyleaf-app-'
const cacheName = prefix + version

self.addEventListener('install', (event) => {
  event.waitUntil(prepareCache())
})

// A rollback may target the same cache as the still-active worker. Never
// discard that cache if the network fails during installation or repair.
async function prepareCache() {
  const existing = await caches.has(cacheName)
  const cache = await caches.open(cacheName)
  const paths = new Set(
    (await cache.keys()).map((r) => new URL(r.url).pathname),
  )
  const requests = Object.entries(assets)
    .filter(([url]) => !paths.has(url))
    .map(
      ([url, integrity]) =>
        new Request(url, { cache: 'reload', integrity, redirect: 'error' }),
    )
  // addAll commits as a batch. Even a 200 fallback page cannot pass integrity.
  try {
    if (requests.length) await cache.addAll(requests)
  } catch (error) {
    if (!existing) await caches.delete(cacheName)
    throw error
  }
}

self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (event.data !== 'check-offline' || !port) return
  event.waitUntil(
    prepareCache().then(
      () => port.postMessage(true),
      () => port.postMessage(false),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

async function activate() {
  // Let open practice sessions finish on their original build before cleanup.
  const names = await caches.keys()
  await Promise.all(
    names
      .filter((name) => name.startsWith(prefix) && name !== cacheName)
      .map((name) => caches.delete(name)),
  )
  await self.clients.claim()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  let path = url.pathname
  if (request.mode === 'navigate') {
    // The page still receives the original query, including /practice/?import.
    if (path === '/') path = '/index.html'
    if (path === '/practice/' || path === '/practice')
      path = '/practice/index.html'
  } else if (url.search) return
  if (!Object.hasOwn(assets, path)) return
  event.respondWith(
    caches.match(path, { cacheName }).then((hit) => hit || fetch(request)),
  )
})
