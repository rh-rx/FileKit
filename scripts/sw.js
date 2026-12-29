// Cache only app assets, scoped to this deployment path. No imported files or user output.
const prefix = 'filekit-' + self.registration.scope + '-'
const name = prefix + '__VERSION__'
const files = '__ASSETS__'.map((path) => new URL(path, self.registration.scope).href)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(name)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== name) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.hash = ''
  url.search = ''
  const key = url.href === self.registration.scope ? files[0] : url.href
  if (!files.includes(key)) return
  if (event.request.mode === 'navigate') {
    // Prefer a current app shell. Never force a reload while a user is editing.
    event.respondWith(
      fetch(event.request)
        .then((r) => {
          if (!r.ok) throw new Error('unavailable')
          return r
        })
        .catch(async () => (await (await caches.open(name)).match(key)) || Response.error()),
    )
    return
  }
  event.respondWith(
    caches.open(name).then(async (cache) => (await cache.match(key)) || fetch(event.request)),
  )
})
