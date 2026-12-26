/* Offline support for the website / home-screen version.
   App files: network first (so updates arrive as soon as you're online), cached copy when offline.
   The Claude SDK from jsDelivr is cached after first use. Calls to the Claude API are never cached. */
const CACHE = 'spreads-valuation-v16';
const SHELL = [
  './', 'index.html', 'app.html', 'manifest.webmanifest',
  'css/styles.css', 'css/report.css', 'css/assistant.css', 'css/site.css',
  'js/model.js', 'js/store.js', 'js/charts.js', 'js/report.js', 'js/app.js', 'js/assistant.js', 'js/site.js', 'js/i18n.js', 'js/i18n-ar.js', 'js/risks.js', 'js/grow.js', 'js/checks.js', 'js/plan.js', 'js/months.js',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-180.png', 'assets/icon-256.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.anthropic.com') return;                   // never cache API traffic
  const sameOrigin = url.origin === self.location.origin;
  const isSdk = url.hostname === 'cdn.jsdelivr.net';
  if (!sameOrigin && !isSdk) return;
  if (isSdk) {                                                        // versioned file: cache first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res; })));
    return;
  }
  e.respondWith(fetch(req).then(res => {                              // app files: network first
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match(url.pathname.endsWith('app.html') ? 'app.html' : 'index.html'))));
});
