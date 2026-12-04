'use strict';

const scope = new URL(self.registration.scope);
const cachePrefix = 'nestivity-shell:' + scope.pathname + ':';
const cacheName = cachePrefix + '10';
const local = path => new URL(path, scope).href;
const index = local('index.html');
const configuration = local('config.js?v=10');
const assets = new Set([
  'index.html', 'manifest.webmanifest', 'styles.css?v=10', 'cloud.css?v=10',
  'config.js?v=10', 'pwa.js?v=10', 'finance.js?v=10', 'business.js?v=10', 'app.js?v=10', 'clarra-format.js?v=10', 'cloud.js?v=10',
  'assets/logo.png', 'assets/nestiara-character.webp', 'assets/clarra.webp',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/nestiara-treadmill-sprites.webp'
].map(local));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map(url => new Request(url, { cache:'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, cache, cacheKey, keepFreshCopy = false) {
  try {
    const response = await fetch(request);
    if (response.ok && keepFreshCopy) {
      try { await cache.put(cacheKey, response.clone()); } catch { /* Quota limits must not interrupt loading. */ }
    }
    if (response.status < 500) return response;
  } catch { /* Use the installed copy when the network is unavailable. */ }
  return await cache.match(cacheKey) || Response.error();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  const atAppHome = url.pathname === scope.pathname || url.pathname === new URL(index).pathname;
  if (request.mode === 'navigate' && atAppHome) {
    // Preserve the matching pre-cached index when a later deployment serves a newer shell.
    event.respondWith(caches.open(cacheName).then(cache => networkFirst(request, cache, index)));
  } else if (request.url === configuration) {
    event.respondWith(caches.open(cacheName).then(cache => networkFirst(request, cache, configuration, true)));
  } else if (assets.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(request) || fetch(request)));
  }
});

self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch { payload = null; }
  const count = Number.isSafeInteger(payload?.count) && payload.count > 0 ? payload.count : 0;
  const body = count
    ? 'Ada ' + count + ' tugas mendatang. Buka Nestivity untuk melihat jadwal dan tenggatnya.'
    : 'Buka Nestivity untuk memeriksa tugas mendatang.';
  event.waitUntil(self.registration.showNotification('Pengingat Clarra', {
    body, icon: new URL('assets/icon-192.png', self.registration.scope).href,
    tag: 'nestivity-upcoming', data: { target: new URL('./#clarra', self.registration.scope).href }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL('./#clarra', self.registration.scope);
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const scope = self.registration.scope;
    const match = clients.find(client => client.url.startsWith(scope));
    if (match) {
      if (match.url !== target.href) await match.navigate(target.href);
      await match.focus();
    } else {
      await self.clients.openWindow(target.href);
    }
  })());
});
