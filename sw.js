const CACHE_NAME = 'tactile-crossword-v10';
const APP_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon.svg',
  './css/app.css',
  './js/app.js',
  './js/data/clues-hi.js',
  './js/data/clues-mr.js',
  './js/data/lexicon.js',
  './js/data/patterns.js',
  './js/lib/audio.js',
  './js/lib/game.js',
  './js/lib/generator.js',
  './js/lib/geometry.js',
  './js/lib/i18n.js',
  './js/lib/rng.js',
  './js/lib/speech.js',
  './js/lib/storage.js',
  './js/lib/voice.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('tactile-crossword-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || /\.stl$/i.test(url.pathname)) return;
  event.respondWith(
    fetch(event.request)
      .then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(event.request, response.clone());
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          const shell = await caches.match('./index.html');
          if (shell) return shell;
        }
        throw new Error(`Offline resource unavailable: ${event.request.url}`);
      })
  );
});
