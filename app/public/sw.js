// Offline support. The page and the data are fetched fresh when online and fall back to the
// last copy offline. Built files in assets/ have a hash in their name, so a cached copy is
// always the right one: they are served from cache and stored on first use.
const CACHE = 'garmin-recovery-react-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const DATA = ['activities', 'all_sessions', 'body_battery', 'daily_load', 'health', 'health_long', 'hrv', 'profile', 'run_history', 'sleep', 'zones']
  .map((n) => 'data/' + n + '.csv');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...SHELL, ...DATA])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const put = (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(put)));
    return;
  }
  // Page, data, icons: network first, so new data and new versions show up at once.
  e.respondWith(fetch(req).then(put).catch(() =>
    caches.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
