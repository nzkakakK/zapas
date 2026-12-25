// Po każdej zmianie plików aplikacji podbij numer wersji.
const CACHE = 'przepisy-v1';
// Duże, niezmienne biblioteki pobierane dopiero przy pierwszym użyciu. Zmień numer po ich podmianie.
const LIBS = 'przepisy-biblioteki-1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'parse.js', 'read.js', 'pdf.js', 'manifest.webmanifest',
  'fonts/figtree.woff2', 'fonts/youngserif.woff2', 'fonts/youngserif.ttf', 'fonts/figtree-400.ttf', 'fonts/figtree-700.ttf',
  'ikona-180.png', 'ikona-192.png', 'ikona-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('przepisy-') && k !== CACHE && k !== LIBS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const lib = url.pathname.includes('/vendor/');
    const cache = await caches.open(lib ? LIBS : CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (lib && res.ok) e.waitUntil(cache.put(e.request, res.clone()));
    return res;
  })());
});
