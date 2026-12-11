const CACHE_VERSION = 'venrin-c73783bb73';
const FONT_CACHE = 'venrin-fonts-v1';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.ico',
  './css/styles.css',
  './js/app.js',
  './js/parser.js',
  './js/storage.js',
  './js/sync.js',
  './js/seeos.js',
  './js/speech.js',
  './js/shortcuts.js',
  './js/metrics.js',
  './js/sample-data.js',
  './icons/venrin-logo-32.png',
  './icons/venrin-logo-180.png',
  './icons/venrin-logo-192.png',
  './icons/venrin-logo-512.png',
  './icons/venrin-logo-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.all(
        APP_SHELL_ASSETS.map((url) =>
          fetch(new Request(url, { cache: 'reload' }))
            .then((res) => (res && res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      )
    )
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
              key !== CACHE_VERSION &&
              key !== FONT_CACHE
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

  // Cache Google Fonts CSS & woff2 subsets for offline rendering on iPhone / iPad
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const networkPromise = fetch(request)
            .then((response) => {
              if (response && (response.ok || response.type === 'opaque')) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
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
