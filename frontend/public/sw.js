// AURIVON PWA Service Worker
// Safe caching policy:
// - NEVER caches Supabase Auth/REST/Functions/Storage, Razorpay checkout/API, or private portal routes.
// - Precaches only the offline fallback page and static brand assets.

const CACHE_VERSION = 'aurivon-static-v1';
const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon-180.png',
];

const PRIVATE_ROUTE_PREFIXES = [
  '/account',
  '/orders',
  '/cart',
  '/checkout',
  '/wishlist',
  '/notifications',
  '/jeweller',
  '/admin',
  '/auth/',
];

const NEVER_CACHE_PATH_SEGMENTS = [
  '/auth/v1/',
  '/rest/v1/',
  '/functions/v1/',
  '/storage/v1/',
  '/realtime/v1/',
  '/api/',
];

function isSensitiveRequest(url) {
  if (url.origin !== self.location.origin) {
    // Allow caching only static font/image CDNs; never cache third-party payment/auth APIs
    if (url.hostname.includes('razorpay.com') || url.hostname.includes('supabase.co')) {
      return true;
    }
    return false;
  }
  const p = url.pathname;
  if (NEVER_CACHE_PATH_SEGMENTS.some((seg) => p.includes(seg))) return true;
  if (PRIVATE_ROUTE_PREFIXES.some((prefix) => p.startsWith(prefix))) return true;
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('aurivon-') && k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// FCM Web Push background notification handling (unified in /sw.js so only one SW owns scope '/')
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'AURIVON', body: event.data.text() } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || 'AURIVON';
  const options = {
    body: notif.body || 'You have a new update on AURIVON.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: {
      url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url;
  const targetPath = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then(() => {
            if ('navigate' in client) return client.navigate(targetUrl);
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (isSensitiveRequest(url)) return;

  // Navigation requests: network-first, fall back to offline.html when offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/offline.html'))
    );
    return;
  }

  // Only cache same-origin static assets (hashed /assets/*, /icons/*, /favicon.svg)
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/icons/') ||
      url.pathname === '/favicon.svg')
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
  }
});
