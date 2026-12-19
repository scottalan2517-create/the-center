// IndexedDB key/value store. The service worker reads the same database
// (settings + days) to decide whether a reminder is due, which is why the
// data lives here rather than in localStorage. If IndexedDB is unavailable
// (some private modes), everything falls back to localStorage.

const DB_NAME = 'the-center';
const STORE = 'kv';
const LS_PREFIX = 'the-center:';

let dbPromise = null;
let useLocal = false;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  }).catch((err) => {
    useLocal = true;
    console.warn('IndexedDB unavailable, using localStorage', err);
    return null;
  });
  return dbPromise;
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const out = fn(store);
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function getAll() {
  const db = await openDb();
  if (useLocal || !db) {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        try {
          out[k.slice(LS_PREFIX.length)] = JSON.parse(localStorage.getItem(k));
        } catch {
          /* ignore corrupt entry */
        }
      }
    }
    return out;
  }
  return new Promise((resolve, reject) => {
    const out = {};
    const t = db.transaction(STORE, 'readonly');
    const req = t.objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) {
        out[c.key] = c.value;
        c.continue();
      }
    };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  });
}

export async function set(key, value) {
  const db = await openDb();
  if (useLocal || !db) {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    return;
  }
  // structuredClone strips proxies / functions and protects against later mutation
  await tx(db, 'readwrite', (s) => s.put(JSON.parse(JSON.stringify(value)), key));
}

export async function clearAll() {
  const db = await openDb();
  if (useLocal || !db) {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
    return;
  }
  await tx(db, 'readwrite', (s) => s.clear());
}

// Ask the browser not to evict our data under storage pressure.
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const already = await navigator.storage.persisted();
      if (!already) await navigator.storage.persist();
    }
  } catch {
    /* not critical */
  }
}
