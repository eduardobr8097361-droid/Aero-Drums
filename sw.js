const CACHE_PREFIX = 'aero-drums-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}v2`;
const APP_ROOT = new URL('./', self.registration.scope);
const APP_ENTRY = APP_ROOT.href;
const shellFiles = [
  '',
  'manifest.json',
  'aero-drums-logo.svg',
  'icons/aero-drums-icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

const appUrl = (relativePath) => new URL(relativePath, APP_ROOT).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const path of shellFiles) {
      const url = appUrl(path);
      try {
        const response = await fetch(url, { cache: 'reload' });
        if (response.ok) await cache.put(url, response);
      } catch {
        // A visita inicial online preencherá o cache quando a rede estiver disponível.
      }
    }

    try {
      const response = await fetch(APP_ENTRY, { cache: 'reload' });
      if (response.ok) {
        const html = await response.clone().text();
        await cache.put(APP_ENTRY, response);
        const assets = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
          .map((match) => new URL(match[1], APP_ENTRY))
          .filter((url) => url.origin === APP_ROOT.origin && url.pathname.startsWith(APP_ROOT.pathname));
        await Promise.all(assets.map(async (url) => {
          try {
            const asset = await fetch(url.href, { cache: 'reload' });
            if (asset.ok) await cache.put(url.href, asset);
          } catch {
            // Falha de um asset não deve impedir a instalação do service worker.
          }
        }));
      }
    } catch {
      // Instalação preservada; a primeira visita online preencherá o cache.
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== APP_ROOT.origin || !url.pathname.startsWith(APP_ROOT.pathname)) return;
  if (url.href === appUrl('sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
          await cache.put(APP_ENTRY, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request, { ignoreSearch: true }))
          || (await caches.match(APP_ENTRY))
          || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    } catch {
      return Response.error();
    }
  })());
});
