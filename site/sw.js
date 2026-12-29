self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch {}
  event.waitUntil(self.registration.showNotification(data.title || 'YOUSEF ELROUSY', {
    body: data.body || '', icon: 'about.jpg', image: 'about.jpg', badge: 'icon.png', dir: 'rtl', data: data.url || './',
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data));
});
