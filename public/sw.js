const CACHE = 'ye-v7';
const SHELL = ['/', '/style.css', '/app.js', '/wallpaper.jpg', '/shahada.jpg', '/bismillah.jpg', '/cover.jpg', '/icon-192.png', '/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim()));
});
// Network first; the cache is the offline fallback. Admin is never cached.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/admin')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' && (await caches.match('/'))) || Response.error()),
  );
});

self.addEventListener('push', (e) => {
  const d = e.data?.json() ?? {};
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'YOUSEF ELROUSY', {
      body: d.body || '',
      icon: d.image || '/icon-192.png',
      image: d.image || undefined,
      badge: '/badge.png',
      tag: `ye-${d.id}`,
      dir: 'rtl',
      data: { url: d.url || '/' },
    }),
    clients.matchAll({ type: 'window' }).then((list) => list.forEach((c) => c.postMessage({ type: 'push' }))),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data.url));
});
// The browser replaced the subscription: re-register it. Visitor ids are re-synced on next open.
self.addEventListener('pushsubscriptionchange', (e) => {
  if (!e.oldSubscription) return;
  e.waitUntil((async () => {
    const sub = e.newSubscription || (await self.registration.pushManager.subscribe(e.oldSubscription.options));
    const id = crypto.randomUUID();
    await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON(), visitorId: id, deviceId: id }) });
  })());
});
