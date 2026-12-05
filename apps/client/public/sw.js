const CACHE_PREFIX = 'morebit-offline-'
const CACHE_NAME = CACHE_PREFIX + 'finance-1.2.0'
const APP_SHELL = ['./', './index.html', './manifest.webmanifest']
const scope = new URL(self.registration.scope)
const shellUrl = new URL('index.html', scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || req.headers.has('authorization')) return
  const url = new URL(req.url)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const path = url.pathname.slice(scope.pathname.length)

  if (req.mode === 'navigate' && (path === '' || path === 'index.html')) {
    event.respondWith(fetch(req).catch(async () => (await (await caches.open(CACHE_NAME)).match(shellUrl)) || Response.error()))
    return
  }
  if (!path.startsWith('assets/') && !path.startsWith('static/') && !path.startsWith('ocr-runtime/') && path !== 'manifest.webmanifest') return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(req)
    if (hit) return hit
    const res = await fetch(req)
    if (res.ok && !res.redirected) await cache.put(req, res.clone()).catch(() => {})
    return res
  })())
})
