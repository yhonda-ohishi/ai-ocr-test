// Service Worker for AI OCR Processor PWA

const CACHE_NAME = 'ai-ocr-v9';
const STATIC_CACHE_URLS = [
  '/',
  '/index.html',
  '/app.js',
  '/manifest.json',
  '/icon.svg',
];

// Track active notifications and their sound intervals
const notificationSoundIntervals = new Map();

// Helper function to play notification sound repeatedly
async function startNotificationSound(notificationTag) {
  console.log('[SW] Starting continuous sound for:', notificationTag);

  // Mark as active
  notificationSoundIntervals.set(notificationTag, true);

  // Recursive function to keep playing sound
  const playLoop = async () => {
    // Check if we should still be playing
    if (!notificationSoundIntervals.has(notificationTag)) {
      console.log('[SW] Stopping sound loop for:', notificationTag);
      return;
    }

    console.log('[SW] Playing sound for:', notificationTag);
    await broadcastSoundPlay();

    // Schedule next play after 3 seconds
    setTimeout(playLoop, 3000);
  };

  // Start the loop
  playLoop();
}

// Broadcast sound play message to all clients
async function broadcastSoundPlay() {
  try {
    const allClients = await self.clients.matchAll({
      includeUncontrolled: true,
      type: 'window'
    });

    console.log('[SW] Broadcasting sound to', allClients.length, 'clients');

    if (allClients.length === 0) {
      console.warn('[SW] No clients found to play sound');
    }

    for (const client of allClients) {
      client.postMessage({
        type: 'PLAY_NOTIFICATION_SOUND'
      });
    }
  } catch (error) {
    console.error('[SW] Failed to broadcast sound:', error);
  }
}

// Helper function to stop notification sound
function stopNotificationSound(notificationTag) {
  console.log('[SW] Stopping sound for:', notificationTag);
  // Just remove from map - the playLoop will check and stop
  notificationSoundIntervals.delete(notificationTag);
}

// Install event - cache static assets
self.addEventListener('install', (event) => {
  console.log('[SW] Install event');
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Caching static assets');
      return cache.addAll(STATIC_CACHE_URLS).catch((error) => {
        console.error('[SW] Failed to cache:', error);
      });
    })
  );
  // Don't force immediate activation - wait for user to close all tabs
  // This prevents disrupting the current session
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('[SW] Activate event');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('[SW] Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      // Only claim clients after cache cleanup is complete
      // This ensures a smooth transition
      return self.clients.claim();
    })
  );
});

// Fetch event - network first, fallback to cache
self.addEventListener('fetch', (event) => {
  // Skip non-GET requests
  if (event.request.method !== 'GET') {
    return;
  }

  // Skip API requests (always fetch from network)
  if (event.request.url.includes('/api/')) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Clone the response
        const responseToCache = response.clone();

        // Cache successful responses
        if (response.status === 200) {
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }

        return response;
      })
      .catch(() => {
        // Network failed, try cache
        return caches.match(event.request).then((response) => {
          if (response) {
            return response;
          }

          // If not in cache, return offline page or error
          return new Response('Offline - Content not available', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: new Headers({
              'Content-Type': 'text/plain',
            }),
          });
        });
      })
  );
});

// Push notification event
self.addEventListener('push', (event) => {
  console.log('[SW] ===== PUSH EVENT RECEIVED =====');
  console.log('[SW] Push received:', event);
  console.log('[SW] Has data:', !!event.data);
  if (event.data) {
    console.log('[SW] Data text:', event.data.text());
  }

  let notificationData = {
    title: 'AI OCR Processor',
    body: '新しい通知があります',
    icon: '/icon.svg',
    data: {},
  };

  // Parse push data if available
  if (event.data) {
    try {
      const data = event.data.json();
      notificationData = {
        title: data.title || notificationData.title,
        body: data.body || notificationData.body,
        icon: data.icon || notificationData.icon,
        data: data.data || {},
      };
    } catch (error) {
      console.error('[SW] Failed to parse push data:', error);
    }
  }

  const notificationTag = `${notificationData.data.jobId || 'default'}-${Date.now()}`;

  event.waitUntil(
    (async () => {
      // Show notification
      await self.registration.showNotification(notificationData.title, {
        body: notificationData.body,
        icon: notificationData.icon,
        badge: notificationData.icon,
        data: notificationData.data,
        tag: notificationTag,
        requireInteraction: true,
        silent: true, // Silent because we play sound via Web Audio API
      });

      // Start playing sound continuously via Web Audio API
      console.log('[SW] About to start notification sound for:', notificationTag);
      await startNotificationSound(notificationTag);
      console.log('[SW] Notification sound started for:', notificationTag);
    })()
  );
});

// Notification click event
self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event);

  // Stop the continuous sound
  stopNotificationSound(event.notification.tag);

  event.notification.close();

  const data = event.notification.data || {};
  const url = data.url || '/';

  event.waitUntil(
    clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Check if there's already a window open
        for (const client of clientList) {
          if (client.url === url && 'focus' in client) {
            return client.focus();
          }
        }

        // Open new window
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      })
  );
});

// Notification close event
self.addEventListener('notificationclose', (event) => {
  console.log('[SW] Notification closed:', event);

  // Stop the continuous sound
  stopNotificationSound(event.notification.tag);
});

// Background sync event (for future use)
self.addEventListener('sync', (event) => {
  console.log('[SW] Background sync:', event.tag);

  if (event.tag === 'sync-jobs') {
    event.waitUntil(
      // Sync job data when connection is restored
      fetch('/api/jobs')
        .then((response) => response.json())
        .then((data) => {
          console.log('[SW] Jobs synced:', data);
        })
        .catch((error) => {
          console.error('[SW] Sync failed:', error);
        })
    );
  }
});

// Message event - communicate with clients
self.addEventListener('message', (event) => {
  console.log('[SW] Message received:', event.data);

  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
