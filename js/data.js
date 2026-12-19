// The user's record, kept in memory and written through to IndexedDB.
import * as store from './store.js';
import { dateKey, addDays, uid } from './util.js';

const DEFAULT_SETTINGS = {
  sound: true,
  haptics: true,
  voice: true,
  introSeen: false,
  reminders: { on: false, morning: '06:30', evening: '21:30' },
};

// Days needed to close one ring of light. Lifetime rings stack outward.
export const RING_DAYS = 21;
export const MAX_RINGS = 5;

export const data = {
  settings: structuredClone(DEFAULT_SETTINGS),
  desire: '',
  scenes: [], // { date, period, text, ts }
  signs: [], // { id, ts, text, acted }
  nos: [], // { id, ts, text }
  days: {}, // { 'YYYY-MM-DD': { morning: ts, evening: ts } }
};

export async function load() {
  let all = {};
  try {
    all = await store.getAll();
  } catch (e) {
    console.warn('Could not read saved data', e);
  }
  data.settings = {
    ...structuredClone(DEFAULT_SETTINGS),
    ...(all.settings || {}),
    reminders: { ...DEFAULT_SETTINGS.reminders, ...((all.settings && all.settings.reminders) || {}) },
  };
  data.desire = typeof all.desire === 'string' ? all.desire : '';
  data.scenes = Array.isArray(all.scenes) ? all.scenes : [];
  data.signs = Array.isArray(all.signs) ? all.signs : [];
  data.nos = Array.isArray(all.nos) ? all.nos : [];
  data.days = all.days && typeof all.days === 'object' ? all.days : {};
  store.persist();
  return data;
}

const save = (key) => store.set(key, data[key]).catch((e) => console.warn('save failed', key, e));

export function setSetting(path, value) {
  const parts = path.split('.');
  let o = data.settings;
  while (parts.length > 1) o = o[parts.shift()];
  o[parts[0]] = value;
  return save('settings');
}

export function setDesire(text) {
  data.desire = text.trim();
  return save('desire');
}

export function addScene(text, period) {
  data.scenes.push({ date: dateKey(), period, text: text.trim(), ts: Date.now() });
  if (data.scenes.length > 400) data.scenes.splice(0, data.scenes.length - 400);
  return save('scenes');
}

export const lastScene = () => (data.scenes.length ? data.scenes[data.scenes.length - 1].text : '');

export function addSign(text, acted) {
  const item = { id: uid(), ts: Date.now(), text: text.trim(), acted: !!acted };
  data.signs.push(item);
  save('signs');
  return item;
}

export function addNo(text) {
  const item = { id: uid(), ts: Date.now(), text: text.trim() };
  data.nos.push(item);
  save('nos');
  return item;
}

export function completeRitual(period) {
  const k = dateKey();
  data.days[k] = { ...(data.days[k] || {}), [period]: Date.now() };
  return save('days');
}

const practiced = (k) => !!(data.days[k] && (data.days[k].morning || data.days[k].evening));

export const keptToday = (period) => !!(data.days[dateKey()] && data.days[dateKey()][period]);

// Consecutive practiced days, ending today, or yesterday if today is not yet kept
// (so the ring never looks broken before the morning ritual).
export function streak() {
  let k = dateKey();
  if (!practiced(k)) k = addDays(k, -1);
  let n = 0;
  while (practiced(k)) {
    n++;
    k = addDays(k, -1);
  }
  return n;
}

// Ring fill in "rings" units for the shader: 1.0 = one closed ring.
export const streakFill = (n = streak()) => Math.min(n / RING_DAYS, MAX_RINGS);

// Brighter when both rituals were kept today, as Behrend practiced.
export function streakGlow() {
  const d = data.days[dateKey()];
  if (d && d.morning && d.evening) return 1.0;
  if (d && (d.morning || d.evening)) return 0.85;
  return 0.65;
}

export function exportJson() {
  const payload = {
    app: 'the-center',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      settings: data.settings,
      desire: data.desire,
      scenes: data.scenes,
      signs: data.signs,
      nos: data.nos,
      days: data.days,
    },
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function importJson(text) {
  const parsed = JSON.parse(text);
  if (!parsed || parsed.app !== 'the-center' || !parsed.data) {
    throw new Error('This file is not a copy from The Center.');
  }
  const d = parsed.data;
  const keys = ['settings', 'desire', 'scenes', 'signs', 'nos', 'days'];
  for (const k of keys) if (k in d) await store.set(k, d[k]);
  await load();
}

export async function eraseAll() {
  await store.clearAll();
  await load();
}
