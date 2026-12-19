// Morning and evening reminders without a server.
//
// A web app with no backend cannot push a notification at an exact time
// while it is closed. So this layers what the platform allows:
//  1. Periodic Background Sync (Chrome on Android, installed app): the
//     service worker wakes roughly hourly at the browser's discretion, checks
//     IndexedDB, and shows the reminder if one is due and the ritual not kept.
//  2. Notification Triggers, where a browser supports scheduled notifications.
//  3. A timer while the app is open.
// And it offers a calendar file with daily alarms, which always arrives.
import * as D from './data.js';
import { dateKey, addDays, download } from './util.js';
import { MANTRA } from './stages/mantra.js';

let reg = null;
let timer = null;

export const supported = () => 'Notification' in window && 'serviceWorker' in navigator;

export function init(registration) {
  reg = registration;
  if (D.data.settings.reminders.on && supported() && Notification.permission === 'granted') schedule();
}

const atTime = (key, hhmm) => {
  const [y, m, d] = key.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0).getTime();
};

const kept = (key, period) => !!(D.data.days[key] && D.data.days[key][period]);

export function nextReminder(now = Date.now()) {
  const r = D.data.settings.reminders;
  const today = dateKey();
  for (const key of [today, addDays(today, 1)]) {
    for (const period of ['morning', 'evening']) {
      const ts = atTime(key, r[period]);
      if (ts > now && !kept(key, period)) return { ts, period, key };
    }
  }
  return null;
}

function bodyFor(period) {
  return period === 'morning'
    ? 'The morning ritual is waiting. My mind is a center of Divine operation.'
    : 'The evening ritual is waiting. Return to the center.';
}

async function show(period) {
  if (!reg || Notification.permission !== 'granted') return;
  await reg.showNotification('THE CENTER', {
    body: bodyFor(period),
    tag: `ritual-${period}`,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    data: { url: './?ritual' },
  });
}

export async function schedule() {
  clearTimeout(timer);
  const r = D.data.settings.reminders;
  if (!r.on || !reg) return;

  try {
    if ('periodicSync' in reg) {
      const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (st.state === 'granted') await reg.periodicSync.register('ritual-reminder', { minInterval: 60 * 60 * 1000 });
    }
  } catch {
    /* not supported here */
  }

  try {
    if ('showTrigger' in Notification.prototype && 'TimestampTrigger' in window) {
      const today = dateKey();
      for (let i = 0; i < 7; i++) {
        const key = addDays(today, i);
        for (const period of ['morning', 'evening']) {
          const ts = atTime(key, r[period]);
          if (ts <= Date.now()) continue;
          await reg.showNotification('THE CENTER', {
            body: bodyFor(period),
            tag: `ritual-${key}-${period}`,
            icon: 'icons/icon-192.png',
            badge: 'icons/badge-96.png',
            data: { url: './?ritual' },
            showTrigger: new window.TimestampTrigger(ts),
          });
        }
      }
    }
  } catch {
    /* not supported here */
  }

  const next = nextReminder();
  if (next) {
    const wait = Math.min(next.ts - Date.now(), 2 ** 31 - 1);
    timer = setTimeout(async () => {
      if (!kept(next.key, next.period)) await show(next.period);
      schedule();
    }, wait);
  }
}

export async function setEnabled(on) {
  if (!on) {
    await D.setSetting('reminders.on', false);
    clearTimeout(timer);
    try {
      if (reg && 'periodicSync' in reg) await reg.periodicSync.unregister('ritual-reminder');
    } catch {
      /* ignore */
    }
    return { ok: true, msg: 'Reminders are off.' };
  }
  if (!supported()) {
    return { ok: false, msg: 'This browser cannot show notifications. Add the reminders to your calendar instead.' };
  }
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    return { ok: false, msg: 'Notifications are blocked for this app. Allow them in your phone’s settings, or add the reminders to your calendar.' };
  }
  await D.setSetting('reminders.on', true);
  await schedule();
  return { ok: true, msg: statusText() };
}

const fmt = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function statusText() {
  if (!D.data.settings.reminders.on) return 'Reminders are off.';
  const n = nextReminder();
  if (!n) return 'Reminders are on.';
  const day = n.key === dateKey() ? (n.period === 'morning' ? 'this morning' : 'this evening') : n.period === 'morning' ? 'tomorrow morning' : 'tomorrow evening';
  return `Next reminder ${day} at ${fmt(n.ts)}.`;
}

// A calendar file with two daily events and alarms. Floating local times, so
// the alarms follow the phone's time zone.
export function downloadIcs() {
  const r = D.data.settings.reminders;
  const url = location.origin + location.pathname;
  const tomorrow = addDays(dateKey(), 1).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ev = (period) => {
    const t = r[period].replace(':', '') + '00';
    return [
      'BEGIN:VEVENT',
      `UID:the-center-${period}-${stamp}@the-center.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${tomorrow}T${t}`,
      'DURATION:PT10M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:The Center: ${period} ritual`,
      `DESCRIPTION:${MANTRA}.\\nOpen The Center: ${url}`,
      `URL:${url}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:The ${period} ritual`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    ];
  };
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//The Center//Ritual//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...ev('morning'),
    ...ev('evening'),
    'END:VCALENDAR',
  ];
  download(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' }), 'the-center-rituals.ics');
}
