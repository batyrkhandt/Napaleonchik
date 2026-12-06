/* Офлайн-кэш: оболочка приложения и карта. Данные базы всегда берутся из сети. */
const CACHE = 'napo-v1';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'map.js', 'data.js', 'config.js', 'manifest.webmanifest',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/supabase.js', 'vendor/d3-delaunay.min.js', 'vendor/polygon-clipping.umd.min.js', 'vendor/xlsx.full.min.js',
  'data/map.json', 'data/demo.json', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;           // база и шрифты — напрямую
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
