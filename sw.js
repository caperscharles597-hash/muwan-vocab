const CACHE_VERSION = 'venrin-v3.0.0';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/parser.js',
  './js/storage.js',
  './js/sync.js',
  './js/seeos.js',
  './js/speech.js',
  './js/sample-data.js',
  './icons/favicon.svg',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith('venrin-') || key.startsWith('muwan-vocab-')) &&
              key !== CACHE_VERSION
          )
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept or cache GitHub API / Gist or SEEOS API requests
  if (
    url.hostname === 'api.github.com' ||
    url.hostname === 'gist.githubusercontent.com' ||
    url.hostname.endsWith('.githubusercontent.com') ||
    url.pathname.includes('/api/v1/')
  ) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first for all app shell assets so updates appear immediately on first refresh,
  // with instant offline Cache Storage fallback.
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          const cacheKey = request.mode === 'navigate' ? './index.html' : request;
          caches.open(CACHE_VERSION).then((cache) => cache.put(cacheKey, copy));
        }
        return response;
      })
      .catch(() => {
        if (request.mode === 'navigate') {
          return caches.match('./index.html').then((r) => r || caches.match('./'));
        }
        return caches.match(request);
      })
  );
});
