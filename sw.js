const CACHE_NAME = 'kkp-reader-shell-v1.6.5-covers';
const FONT_CACHE_NAME = 'kkp-reader-fonts-v1';
const COVER_CACHE_NAME = 'kkp-reader-covers-v1';
const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './db.js',
  './sync.js',
  './app.js',
  './manifest.json',
  './covers/covers_manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map(async (u) => {
            const res = await fetch(new Request(u, { cache: 'reload' }));
            if (!res || !res.ok) throw new Error(`Precache failed: ${u}`);
            await cache.put(u, res);
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== FONT_CACHE_NAME && key !== COVER_CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          if (url.origin === 'https://fonts.googleapis.com') {
            event.waitUntil(networkPromise);
          }
          return cached;
        }
        return (await networkPromise) || Response.error();
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (/\/covers\/[^/]+\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(COVER_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request, { ignoreSearch: true });
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        return (await networkPromise) || Response.error();
      })
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached =
          (await cache.match('./index.html')) ||
          (await cache.match('./'));

        const networkUpdate = fetch(new Request(request, { cache: 'no-cache' }))
          .then(async (res) => {
            if (res && res.ok) {
              await cache.put('./index.html', res.clone());
              return res;
            }
            return null;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkUpdate);
          return cached;
        }
        return (await networkUpdate) || new Response('離線且尚無快取頁面', { status: 503 });
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const networkUpdate = fetch(new Request(request, { cache: 'no-cache' }))
        .then(async (res) => {
          if (res && res.ok && res.type === 'basic') {
            await cache.put(request, res.clone());
            return res;
          }
          return null;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }
      return (await networkUpdate) || Response.error();
    })
  );
});
