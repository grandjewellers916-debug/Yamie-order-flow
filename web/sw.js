// Price Check (Yamie / Grand) — offline shell. Rates are always fetched fresh; the app falls back to the last saved rate.
const CACHE = 'ypc-v273';
const SHELL = ['./', 'index.html', 'parser.js', 'cz/cz.js', 'ybk.js', 'brand.js', 'brand-id.js', 'manifest.webmanifest', 'manifest-grand.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/grand-192.png', 'icons/grand-512.png', 'brand/yamie/header-w.png', 'brand/yamie/logo-red.png', 'brand/yamie/logo-cream.png', 'brand/yamie/mark-w.png', 'brand/yamie/mark-red.png', 'brand/yamie/header-red.png', 'brand/yamie/logo-2026.png', 'brand/yamie/app-icon.png', 'brand/grand/logo-black.png', 'brand/klaro/lock-red.png', 'brand/klaro/lock-w.png', 'brand/klaro/mark-w.png', 'brand/klaro/mark-red.png', 'brand/klaro/logo-cream.png', 'brand/klaro/logo-red.png', 'brand/klaro/app-icon.png', 'vendor/fonts/gsf-latin.woff2', 'vendor/fonts/gsf-latin-ext.woff2', 'diamond/index.html', 'diamond/style.css', 'diamond/gems.js', 'diamond/render.js', 'diamond/app.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  // Own files: network first so updates arrive, cache when offline
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('/index.html'))));
    return;
  }
  // OCR engine, language data and fonts: cache first (large, rarely change)
  if (/cdn\.jsdelivr\.net|tessdata|fonts\.(googleapis|gstatic)\.com/.test(url.host + url.pathname)) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    })));
  }
});
