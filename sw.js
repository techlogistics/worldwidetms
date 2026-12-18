/* TECH LOGISTICS63 service worker: keeps the app shell cached so it opens offline and installs as an app. */
const CACHE = 'tl63-tms-v4'
// Paths are relative to the folder that holds index.html, so the app also works in a sub-folder (VS Code Live Server).
const SHELL = new URL('./index.html', self.location.href).href
const CORE = ['index.html', 'manifest.webmanifest', 'logo.webp', 'pwa-192.png', 'pwa-512.png', 'apple-touch-icon.png'].map(
  (p) => new URL(p, self.location.href).href,
)

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // Never cache dev server modules, so a local test always runs the latest files.
  if (url.pathname.includes('/src/') || url.pathname.includes('/@vite/') || url.pathname.includes('/@fs/') || url.pathname.includes('/node_modules/')) return

  // Pages: network first, fall back to the cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(SHELL, copy))
          return res
        })
        .catch(() => caches.match(SHELL)),
    )
    return
  }

  // Static files: cache first, then network (and save the copy for offline use).
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(req, copy))
          }
          return res
        }),
    ),
  )
})
