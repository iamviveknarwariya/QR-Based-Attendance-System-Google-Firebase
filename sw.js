const CACHE = 'taproll-shell-dev';
const SHELL = ['/', '/roll-studio.css', '/roll-studio.js', '/pwa.css', '/pwa.js', '/updates.js', '/manifest.webmanifest', '/taproll-180.png', '/taproll-192.png', '/taproll-512.png'];
const QR = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    try { await cache.put(QR, await fetch(QR, {mode:'no-cors'})); } catch (_) {}
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('taproll-shell-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.url === QR) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(QR);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') await cache.put(QR, response.clone());
      return response;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch (_) { return (await caches.match('/')) || Response.error(); }
    })());
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) { return (await cache.match(request, {ignoreSearch:true})) || Response.error(); }
    })());
  }
});