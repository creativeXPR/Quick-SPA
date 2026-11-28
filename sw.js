/**
 * Offline support. Bump VERSION with every release: open tabs then offer "Reload"
 * (apps/services/offline.js) and the old cache is cleared once the new one takes over.
 *
 * - Same-site files: served from the cache, refreshed in the background (stale-while-revalidate),
 *   so the app opens instantly and works offline after its first visit.
 * - Page loads (navigation): network first, the cached index.html when offline.
 * - Other sites (fonts, Firebase): cached as they're used, when they allow it.
 */
const VERSION = 1
const CACHE = `spa-v${VERSION}`
const INDEX = new URL('./index.html', self.location).href

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(INDEX)).catch(() => {}))
  // The first install takes over at once; later ones wait for "Reload".
  if (!self.registration.active) self.skipWaiting()
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('spa-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('message', (e) => { if (e.data === 'skip-waiting') self.skipWaiting() })

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (/firestore\.googleapis|identitytoolkit|securetoken|googleapis\.com\/.*token|recaptcha|firebaseappcheck/.test(url.href)) return // live services: never cached
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(INDEX, copy)); return r }).catch(() => caches.match(INDEX)))
    return
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req)
    const fresh = fetch(req).then((r) => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r }).catch(() => hit)
    return hit || fresh
  }))
})
