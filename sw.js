// Version du Service Worker
const CACHE_VERSION = 'v2.0.0';
const STATIC_CACHE = `static-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `dynamic-${CACHE_VERSION}`;
const OFFLINE_CACHE = `offline-${CACHE_VERSION}`;

// Ressources à mettre en cache lors de l'installation
const STATIC_ASSETS = [
  '/',
  './index.html',
  './manifest.json',
  './icon-72x72.png',
  './icon-96x96.png',
  'icon-128x128.png',
  'icon-144x144.png',
  'icon-152x152.png',
  './icon-192x192.png',
  'icon-384x384.png',
  'icon-512x512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/webfonts/fa-solid-900.woff2',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/webfonts/fa-brands-400.woff2',
  'https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/9.22.1/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js'
];

// Pages de secours pour le mode hors ligne
const FALLBACK_PAGES = {
  '/': 'offline.html',
  'dashboard': 'offline.html'
};

// Installation du Service Worker
self.addEventListener('install', (event) => {
  console.log('Service Worker: Installation en cours...');
  
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => {
        console.log('Service Worker: Mise en cache des ressources statiques');
        return cache.addAll(STATIC_ASSETS);
      })
      .then(() => {
        console.log('Service Worker: Installation terminée');
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error('Service Worker: Erreur lors de l\'installation', error);
      })
  );
});

// Activation du Service Worker
self.addEventListener('activate', (event) => {
  console.log('Service Worker: Activation en cours...');
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            // Supprimer les caches anciens
            if (cacheName !== STATIC_CACHE && 
                cacheName !== DYNAMIC_CACHE && 
                cacheName !== OFFLINE_CACHE) {
              console.log('Service Worker: Suppression de l\'ancien cache', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => {
        console.log('Service Worker: Activation terminée');
        return self.clients.claim();
      })
  );
});

// Stratégie de cache: Network First avec fallback au cache
self.addEventListener('fetch', (event) => {
  // Ignorer les requêtes non-GET et les requêtes Firebase
  if (event.request.method !== 'GET' || 
      event.request.url.includes('firebase') ||
      event.request.url.includes('cloudinary')) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Si la requête réussit, mettre à jour le cache
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(DYNAMIC_CACHE)
            .then((cache) => {
              cache.put(event.request, responseClone);
            });
        }
        return response;
      })
      .catch(() => {
        // En cas d'échec, chercher dans le cache
        return caches.match(event.request)
          .then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse;
            }
            
            // Si la ressource n'est pas en cache, retourner la page hors ligne
            if (event.request.destination === 'document') {
              return caches.match('/offline.html');
            }
            
            // Pour les autres ressources, retourner une réponse vide
            return new Response('', {
              status: 408,
              statusText: 'Ressource non disponible hors ligne'
            });
          });
      })
  );
});

// Gestion des messages depuis l'application
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CACHE_DATA') {
    // Stocker des données pour le mode hors ligne
    event.waitUntil(
      caches.open(OFFLINE_CACHE)
        .then((cache) => {
          return cache.put('offline-data', new Response(JSON.stringify(event.data.payload)));
        })
    );
  }
  
  if (event.data && event.data.type === 'GET_CACHED_DATA') {
    // Récupérer des données mises en cache
    event.ports[0].postMessage({
      type: 'CACHED_DATA_RESPONSE',
      payload: 'Données récupérées du cache'
    });
  }
});

// Gestion de la synchronisation en arrière-plan
self.addEventListener('sync', (event) => {
  if (event.tag === 'background-sync') {
    console.log('Service Worker: Synchronisation en arrière-plan');
    event.waitUntil(doBackgroundSync());
  }
});

// Fonction de synchronisation en arrière-plan
async function doBackgroundSync() {
  try {
    // Récupérer les données mises en cache pour le mode hors ligne
    const cache = await caches.open(OFFLINE_CACHE);
    const response = await cache.match('offline-queue');
    
    if (response) {
      const offlineData = await response.json();
      
      // Synchroniser les données avec Firebase
      for (const item of offlineData) {
        await syncOfflineItem(item);
      }
      
      // Supprimer la file d'attente après synchronisation
      await cache.delete('offline-queue');
      
      // Envoyer une notification de succès
      await self.registration.showNotification('Synchronisation terminée', {
        body: 'Les données hors ligne ont été synchronisées',
        icon: 'icon-192x192.png',
        tag: 'sync-complete'
      });
    }
  } catch (error) {
    console.error('Erreur lors de la synchronisation:', error);
  }
}

// Fonction pour synchroniser un élément hors ligne
async function syncOfflineItem(item) {
  // Implémentation de la synchronisation avec Firebase
  // Cette fonction sera appelée pour chaque élément de la file d'attente hors ligne
  console.log('Synchronisation de:', item);
  
  // Simuler une requête réseau
  return new Promise((resolve) => {
    setTimeout(() => {
      console.log('Élément synchronisé:', item);
      resolve();
    }, 1000);
  });
}

// Gestion des notifications push
self.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();
  const options = {
    body: data.body || 'Nouvelle notification de CS la Colombe',
    icon: 'icon-192x192.png',
    badge: 'icon-72x72.png',
    tag: data.tag || 'general-notification',
    data: data.data || {},
    actions: [
      {
        action: 'view',
        title: 'Voir'
      },
      {
        action: 'close',
        title: 'Fermer'
      }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'CS la Colombe', options)
  );
});

// Gestion des clics sur les notifications
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'view') {
    event.waitUntil(
      clients.matchAll({ type: 'window' })
        .then((clientList) => {
          for (const client of clientList) {
            if (client.url === '/' && 'focus' in client) {
              return client.focus();
            }
          }
          if (clients.openWindow) {
            return clients.openWindow('/');
          }
        })
    );
  }
});

// Fonction utilitaire pour mettre en cache dynamiquement
async function cacheDynamicResource(request, response) {
  const cache = await caches.open(DYNAMIC_CACHE);
  await cache.put(request, response.clone());
  return response;
}

// Gestion des erreurs globales
self.addEventListener('error', (event) => {
  console.error('Service Worker Error:', event.error);
});

self.addEventListener('unhandledrejection', (event) => {
  console.error('Service Worker Unhandled Rejection:', event.reason);
});