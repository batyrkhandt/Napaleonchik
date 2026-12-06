/* Офлайн-кэш. Водителю нужна только лёгкая оболочка — карта и Excel кэшируются лишь у диспетчера, когда он их открыл.
   Данные базы всегда берутся из сети. */
const CACHE = 'napo-v2';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'data.js', 'report.js', 'config.js', 'manifest.webmanifest',
  'vendor/supabase.js', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
/* старый кэш (с картой ~3 МБ) удаляется — освобождает память телефона */
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;           // база и шрифты — напрямую
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
