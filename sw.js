const CACHE_NAME = 'luz-araraquara-v153';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './Login.html',
  './Login-Servidor.html',
  './Abrir.html',
  './Finalizar.html',
  './Painel.html',
  './manifest.json',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Pré-carregando recursos estáticos...');
      return cache.addAll(ASSETS_TO_CACHE).catch((err) => {
        console.warn('[SW] Alguns recursos estáticos não puderam ser pré-cacheados:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[SW] Removendo cache antigo:', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  const requestUrl = new URL(event.request.url);

  // Não interceptar chamadas de API do Supabase (REST, Auth, Storage) ou CDNs / domínios externos
  if (requestUrl.pathname.startsWith('/rest/') || 
      requestUrl.pathname.startsWith('/auth/') || 
      requestUrl.pathname.startsWith('/storage/') ||
      requestUrl.hostname.includes('supabase') || 
      requestUrl.hostname.includes('jsdelivr.net') ||
      requestUrl.hostname.includes('unpkg.com') ||
      requestUrl.hostname.includes('cdnjs.cloudflare.com') ||
      requestUrl.hostname.includes('tailwindcss.com') ||
      requestUrl.hostname.includes('ngrok') ||
      requestUrl.origin !== self.location.origin) {
    return;
  }

  // Stale-While-Revalidate para fontes, CSS compilado e bibliotecas de vendor (carregamento instantâneo)
  if (requestUrl.pathname.includes('/fonts/') || requestUrl.pathname.includes('/css/') || requestUrl.pathname.includes('/js/vendor/')) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        const fetchPromise = fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        }).catch(() => {});
        return cachedResponse || fetchPromise;
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && (networkResponse.type === 'basic' || networkResponse.type === 'cors')) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }
        if (event.request.headers.get('accept') && event.request.headers.get('accept').includes('text/html')) {
          const loginCache = await caches.match('./Login.html');
          if (loginCache) return loginCache;
        }
        return new Response('Rede indisponível', { status: 503, statusText: 'Service Unavailable' });
      })
  );
});

// ==========================================
// WEB PUSH NOTIFICATIONS EVENT LISTENERS
// ==========================================
self.addEventListener('push', (event) => {
  let data = { title: 'Sistema OS', body: 'Nova notificação recebida' };
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data.body = event.data.text();
    }
  }

  const title = data.title || 'Sistema OS';
  const options = {
    body: data.body || 'Você possui uma nova notificação.',
    icon: data.icon || './icons/icon-192.png',
    badge: data.badge || './icons/icon-192.png',
    data: { url: data.url || './Painel.html' },
    vibrate: [200, 100, 200, 100, 200],
    tag: data.tag || 'os-push-notification',
    renotify: true
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || './Painel.html';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

