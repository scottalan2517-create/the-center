// THE CENTER: bootstrap and orchestration.
import { Sky } from './sky.js';
import { Door } from './door.js';
import { Dust, OrbitLayer, Flow } from './particles.js';
import { sound, setHaptics } from './audio.js';
import * as D from './data.js';
import { ensureFont } from './text.js';
import { h, sleep, periodNow, reducedMotion, easeInOutCubic, clamp } from './util.js';
import { Threshold, Intro } from './stages/threshold.js';
import { CenterStage } from './stages/center.js';
import { SceneStage } from './stages/scene.js';
import { WeightStage } from './stages/weight.js';
import { MoveStage, NoStage } from './stages/move.js';
import { ReceiveStage, PocketStage } from './stages/receive.js';
import { Sheet } from './sheet.js';
import * as reminders from './reminders.js';

const RITUAL = [
  { make: (a) => new CenterStage(a), num: 'I', name: 'The Center' },
  { make: (a) => new SceneStage(a), num: 'II', name: 'The Scene' },
  { make: (a) => new WeightStage(a), num: 'III', name: 'The Weight' },
  { make: (a) => new MoveStage(a), num: 'IV', name: 'Move' },
  { make: (a) => new NoStage(a), num: 'V', name: 'Expect the No' },
  { make: (a) => new ReceiveStage(a), num: 'VI', name: 'Receive' },
];

const $ = (id) => document.getElementById(id);

const app = {
  sound,
  data: D.data,
  stageEl: $('stage'),
  current: null,
  busy: false,
  pending: null,
  period: periodNow(),
  ritual: null,
  view: 'home',
  installEvent: null,
  tickers: new Set(),
};
window.__center = app; // handy for debugging on device

// --- tweens ---------------------------------------------------------------
const tweens = [];
app.tween = (obj, prop, to, dur, ease = easeInOutCubic) =>
  new Promise((resolve) => {
    for (let i = tweens.length - 1; i >= 0; i--) {
      if (tweens[i].obj === obj && tweens[i].prop === prop) {
        tweens[i].resolve();
        tweens.splice(i, 1);
      }
    }
    if (!(dur > 0)) {
      obj[prop] = to;
      resolve();
      return;
    }
    tweens.push({ obj, prop, from: obj[prop], to, t: 0, dur, ease, resolve });
  });

function runTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t = Math.min(1, tw.t + dt / tw.dur);
    tw.obj[tw.prop] = tw.from + (tw.to - tw.from) * tw.ease(tw.t);
    if (tw.t >= 1) {
      tweens.splice(i, 1);
      tw.resolve();
    }
  }
}

// --- screen reader announcements -----------------------------------------
app.announce = (text) => {
  const el = $('sr');
  el.textContent = '';
  setTimeout(() => (el.textContent = text), 60);
};

// --- transitions -----------------------------------------------------------
async function titleCard({ num, name }) {
  const el = $('card');
  el.replaceChildren(h('span.card-num', num), h('span.card-name', name));
  el.classList.add('shown');
  app.announce(`${name}.`);
  await sleep(reducedMotion() ? 1300 : 2000);
  el.classList.remove('shown');
  await sleep(850);
}

async function go(make, card) {
  if (app.busy) {
    app.pending = [make, card];
    return;
  }
  app.busy = true;
  try {
    const prev = app.current;
    if (prev) await prev.exit();
    app.current = null;
    const next = make(app);
    await next.setup();
    if (card) await titleCard(card);
    app.current = next;
    next.enter();
  } catch (e) {
    console.error(e);
  } finally {
    app.busy = false;
  }
  if (app.pending) {
    const [m, c] = app.pending;
    app.pending = null;
    go(m, c);
  }
}

function setChrome(inRitual) {
  $('leave').hidden = !inRitual;
  $('path').hidden = !inRitual;
}

function updatePath(index) {
  [...$('path').children].forEach((li, i) => {
    li.className = i < index ? 'done' : i === index ? 'now' : '';
  });
}

function pushView(view) {
  history.pushState({ view }, '');
  app.view = view;
}

function fadeOutPlanes() {
  for (const p of [...app.sky.planes]) {
    app.tween(p, 'alpha', 0, 0.8).then(() => app.sky.removePlane(p));
  }
}

app.startRitual = () => {
  if (app.ritual) return;
  app.period = periodNow();
  app.ritual = { index: -1, period: app.period, plane: null, raster: null };
  pushView('ritual');
  setChrome(true);
  sound.ensure();
  sound.start(0.4);
  app.next();
};

app.next = () => {
  const r = app.ritual;
  if (!r) return;
  r.index++;
  if (r.index >= RITUAL.length) return app.home();
  const st = RITUAL[r.index];
  updatePath(r.index);
  go(st.make, { num: st.num, name: st.name });
};

function goHome() {
  app.ritual = null;
  app.view = 'home';
  setChrome(false);
  fadeOutPlanes();
  app.door.visible = false;
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  go((a) => new Threshold(a));
}

app.home = () => {
  if (history.state && history.state.view && history.state.view !== 'sheet') {
    history.back(); // popstate routes home, keeping Android's back stack tidy
    return;
  }
  goHome();
};

app.pocket = () => {
  pushView('pocket');
  go((a) => new PocketStage(a));
};

app.openSettings = () => app.sheet.openSettings();
app.openWallpaper = () => app.sheet.openWallpaper();
app.canInstall = () => !!app.installEvent;
app.install = async () => {
  const e = app.installEvent;
  if (!e) return;
  e.prompt();
  try {
    await e.userChoice;
  } catch {
    /* ignore */
  }
  app.installEvent = null;
};

window.addEventListener('popstate', () => {
  if (app.sheet && app.sheet.isOpen) {
    app.sheet.close(true);
    return;
  }
  if (app.view !== 'home') goHome();
});

$('leave').addEventListener('click', () => app.home());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  app.installEvent = e;
});
window.addEventListener('appinstalled', () => (app.installEvent = null));

// --- frame loop ---------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  runTweens(dt);
  for (const t of app.tickers) t(dt);
  if (app.current && app.current.update) {
    try {
      app.current.update(dt);
    } catch (e) {
      console.error(e);
    }
  }
  const { sky, door } = app;
  sky.update(dt);
  sky.render();
  sky.watchPerformance(dt);
  door.update(dt);
  door.render();
  requestAnimationFrame(frame);
}

// --- environment ------------------------------------------------------------
function onResize() {
  app.sky.resize();
  app.door.resize();
  const c = app.current;
  if (c && c.placeZone) c.placeZone();
  if (c && c.placeBody) c.placeBody();
}

function bindEnvironment() {
  window.addEventListener('resize', onResize);
  // On touch screens only the release counts as a gesture; resume audio then.
  document.addEventListener(
    'pointerup',
    () => {
      if (sound.ctx && sound.ctx.state === 'suspended' && sound.enabled) sound.ctx.resume();
    },
    true
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      sound.suspend();
      return;
    }
    if (sound.running) sound.ensure();
    // a new morning or evening since we were last looked at
    if (app.view === 'home' && !app.busy && periodNow() !== app.period) {
      app.period = periodNow();
      go((a) => new Threshold(a));
    }
  });
  // a little parallax in the starfield as the phone tilts
  window.addEventListener(
    'deviceorientation',
    (e) => {
      if (reducedMotion() || e.gamma == null || e.beta == null) return;
      app.sky.par.tx = clamp(e.gamma, -30, 30) * 0.5;
      app.sky.par.ty = clamp(e.beta - 50, -30, 30) * 0.35;
    },
    { passive: true }
  );
}

async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    app.swReg = reg;
    reminders.init(reg);
  } catch (e) {
    console.warn('service worker not registered', e);
  }
}

// --- boot --------------------------------------------------------------------
async function boot() {
  await D.load();
  sound.setEnabled(D.data.settings.sound);
  setHaptics(D.data.settings.haptics);
  await Promise.race([
    Promise.all([ensureFont('20px Goudy'), ensureFont('italic 20px Goudy'), ensureFont('20px Pinyon')]),
    sleep(3000),
  ]);

  app.sky = new Sky($('sky'));
  app.door = new Door($('door'));
  app.dust = app.sky.addLayer(new Dust());
  app.orbits = app.sky.addLayer(new OrbitLayer(D.data));
  app.flow = app.sky.addLayer(new Flow(1100));
  app.sheet = new Sheet(app);
  app.sky.veil = 1;
  app.sky.tveil = 0;
  bindEnvironment();
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });

  const params = new URLSearchParams(location.search);
  const wantPocket = params.has('pocket');
  if (params.toString()) history.replaceState(null, '', location.pathname);

  if (!D.data.settings.introSeen) go((a) => new Intro(a));
  else if (wantPocket) app.pocket();
  else go((a) => new Threshold(a));

  registerWorker();
}

boot().catch((e) => {
  console.error(e);
  document.body.append(h('p.noscript', 'The light could not be drawn on this device. Try reopening the app.'));
});
