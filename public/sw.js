// Hors connexion : l'app et les sons sont mis en cache à l'installation.
const VERSION = 'foulee-v69';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/phrases.js', 'js/track.js', 'js/store.js', 'js/gps.js', 'js/account.js', 'js/config.js', 'vendor/simplewebauthn-browser.js',
  'audio/index.json?v=4', 'audio/pack.mp3?v=4', 'media/veille.mp4', 'js/plan.js', 'js/conseils.js', 'js/ia.js', 'js/muscu.js', 'js/map.js', 'js/cardio.js', 'js/extend.js', 'js/muscu-live.js', 'js/refaire.js', 'js/test-seance.js', 'js/libre.js', 'js/course-libre.js', 'js/share.js', 'js/mapstyle.js', 'js/parcours.js', 'js/coach.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-italic.woff2', 'fonts/barlow-condensed-latin-800-italic.woff2',
  'icons/f-180.png', 'icons/f-192.png', 'icons/f-512.png', 'icons/favicon-48.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' : jamais la copie du cache HTTP (GitHub Pages la garde 10 min après une mise en ligne).
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Sons : cache d'abord (4 Mo, ne changent qu'avec VERSION).
// Le reste : réseau d'abord pour recevoir les mises à jour, cache si hors connexion.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/audio/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  // no-cache : le navigateur redemande au serveur (réponse 304 légère si rien n'a changé) au lieu
  // de servir une ancienne version gardée 10 min : une mise à jour se voit dès la réouverture.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
