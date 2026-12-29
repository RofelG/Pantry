const CACHE = `pantry-${__VERSION__}`
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

async function page(request) {
  const cached = await caches.match('/', { cacheName: CACHE })
  if (!cached) return fetch(request)
  const timeout = new Promise((_, reject) => setTimeout(reject, 3000))
  try {
    const res = await Promise.race([fetch(request), timeout])
    return res.status >= 500 ? cached : res
  } catch {
    return cached
  }
}

async function asset(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request, { ignoreVary: true })
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok) await cache.put(request, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = new URL(request.url)
  // Household data and the session never go through the cache.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') e.respondWith(page(request))
  else if (url.pathname.startsWith('/assets/')) e.respondWith(asset(request))
})

self.addEventListener('push', (e) => {
  let message = {}
  try { message = e.data.json() } catch { /* an empty or unreadable message still has to show something */ }
  e.waitUntil(self.registration.showNotification(message.title || 'Pantry', {
    body: message.body, icon: '/icon-192.png', tag: 'daily',
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('/'))))
})
