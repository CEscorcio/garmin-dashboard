// Offline support: the app files are served from cache and refreshed in the background;
// the data files are fetched fresh when online and fall back to the last copy offline.
const CACHE = 'garmin-dashboard-v30';
const SHELL = ['./', 'index.html', 'theme.css', 'dashboard.css', 'runtime.js', 'dashboard.js', 'vendor/d3.min.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const DATA = ['activities', 'all_sessions', 'body_battery', 'daily_load', 'health', 'health_long', 'profile', 'run_history', 'sleep', 'zones']
  .map((n) => 'data/' + n + '.csv');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...SHELL, ...DATA])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isData = new URL(req.url).pathname.includes('/data/');
  if (isData || req.mode === 'navigate') {
    // Network first, so new data and page changes show up as soon as they are online.
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  // App files: answer from cache at once, refresh the copy in the background.
  e.respondWith(caches.match(req).then((cached) => {
    const fresh = fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; }).catch(() => cached);
    return cached || fresh;
  }));
});
