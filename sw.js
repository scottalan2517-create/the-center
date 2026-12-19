// THE CENTER service worker: offline app shell, and the reminder check.
// Bump VERSION whenever any file in ASSETS changes.
const VERSION = 'the-center-v1';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/main.js',
  './js/util.js',
  './js/store.js',
  './js/data.js',
  './js/orbits.js',
  './js/text.js',
  './js/sky.js',
  './js/particles.js',
  './js/audio.js',
  './js/hold.js',
  './js/door.js',
  './js/sheet.js',
  './js/reminders.js',
  './js/wallpaper.js',
  './js/stages/base.js',
  './js/stages/mantra.js',
  './js/stages/threshold.js',
  './js/stages/center.js',
  './js/stages/scene.js',
  './js/stages/weight.js',
  './js/stages/move.js',
  './js/stages/receive.js',
  './fonts/sorts-mill-goudy-400.woff2',
  './fonts/sorts-mill-goudy-400-italic.woff2',
  './fonts/pinyon-script-400.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/badge-96.png',
  './icons/shortcut-pocket-96.png',
  './icons/shortcut-ritual-96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('the-center-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache first, refresh in the background (stale-while-revalidate).
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const cached = (await cache.match('./index.html')) || (await cache.match('./'));
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put('./index.html', res.clone());
            return res;
          })
          .catch(() => null);
        return cached || (await network) || new Response('Offline', { status: 503 });
      })
    );
    return;
  }

  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      return (await network) || new Response('', { status: 504 });
    })
  );
});

// ---------------------------------------------------------------------------
// Reminders. The app stores settings and kept days in IndexedDB ('the-center'
// database, 'kv' store). When the browser wakes us for periodic sync, show a
// reminder if one is due within its window and the ritual is not yet kept.

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('the-center', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kvGet(db, key) {
  return new Promise((resolve, reject) => {
    const r = db.transaction('kv', 'readonly').objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function kvSet(db, key, value) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('kv', 'readwrite');
    t.objectStore('kv').put(value, key);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function checkReminder() {
  const db = await idb();
  const settings = await kvGet(db, 'settings');
  if (!settings || !settings.reminders || !settings.reminders.on) return;
  const days = (await kvGet(db, 'days')) || {};
  const notified = (await kvGet(db, 'notified')) || {};
  const now = new Date();
  const key = dateKey(now);
  for (const period of ['morning', 'evening']) {
    const [hh, mm] = String(settings.reminders[period] || '').split(':').map(Number);
    if (Number.isNaN(hh)) continue;
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm || 0).getTime();
    const windowEnd = at + 4 * 60 * 60 * 1000;
    const kept = days[key] && days[key][period];
    const tag = `${key}:${period}`;
    if (now.getTime() >= at && now.getTime() < windowEnd && !kept && !notified[tag]) {
      await self.registration.showNotification('THE CENTER', {
        body: period === 'morning' ? 'The morning ritual is waiting. My mind is a center of Divine operation.' : 'The evening ritual is waiting. Return to the center.',
        tag: `ritual-${period}`,
        icon: 'icons/icon-192.png',
        badge: 'icons/badge-96.png',
        data: { url: './?ritual' },
      });
      notified[tag] = Date.now();
      const keep = Object.keys(notified).sort().slice(-20);
      const pruned = {};
      keep.forEach((k) => (pruned[k] = notified[k]));
      await kvSet(db, 'notified', pruned);
    }
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'ritual-reminder') event.waitUntil(checkReminder());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
