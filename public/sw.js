// Service worker : met en cache uniquement les ressources publiques (styles, scripts, polices, icônes)
// et une page hors connexion. Aucun contenu payant ni donnée privée n’est mis en cache.
const VERSION = 'v1';
const PUBLIC = ['/static/app.css', '/static/app.js', '/static/offline.html', '/static/img/icone.svg', '/static/fonts/dm-sans-latin-400-normal.woff2', '/static/fonts/dm-serif-display-latin-400-normal.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PUBLIC)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/static/')) { e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))); return; }
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/static/offline.html')));
});
