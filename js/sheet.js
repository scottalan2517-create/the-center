// The sheet: settings, reminders, your record, and the wallpaper.
import * as D from './data.js';
import * as reminders from './reminders.js';
import { renderWallpaper } from './wallpaper.js';
import { sound, setHaptics } from './audio.js';
import { Seal } from './hold.js';
import { h, download, dateKey } from './util.js';

export class Sheet {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('sheet');
    this.scrim = document.getElementById('scrim');
    this.isOpen = false;
    this.scrim.addEventListener('click', () => this.close());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
  }

  open(title, ...content) {
    const head = h(
      'div.sheet-head',
      h('h3#sheet-title', { tabindex: '-1' }, title),
      h('button.quiet', { type: 'button', onclick: () => this.close() }, 'Close')
    );
    this.el.replaceChildren(h('div.sheet-inner', head, ...content));
    this.el.hidden = false;
    this.el.scrollTop = 0;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        this.el.classList.add('open');
        this.scrim.classList.add('open');
      })
    );
    if (!this.isOpen) history.pushState({ view: 'sheet' }, '');
    this.isOpen = true;
    this.lastFocus = document.activeElement;
    setTimeout(() => head.firstChild.focus({ preventScroll: true }), 400);
  }

  close(fromPop = false) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.remove('open');
    this.scrim.classList.remove('open');
    if (this.eraseTick) {
      this.app.tickers.delete(this.eraseTick);
      this.eraseTick = null;
    }
    if (this.url) {
      const u = this.url;
      setTimeout(() => URL.revokeObjectURL(u), 1000);
      this.url = null;
    }
    setTimeout(() => {
      if (!this.isOpen) this.el.hidden = true;
    }, 800);
    if (this.lastFocus && this.lastFocus.focus) this.lastFocus.focus({ preventScroll: true });
    if (!fromPop) history.back();
  }

  switchEl(on, label, onChange) {
    const b = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label });
    b.addEventListener('click', async () => {
      const v = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(v));
      const ok = await onChange(v);
      if (ok === false) b.setAttribute('aria-checked', String(!v));
    });
    return b;
  }

  openSettings() {
    const s = D.data.settings;
    const app = this.app;

    // reminders
    const status = h('p.note', reminders.statusText());
    const remSwitch = this.switchEl(s.reminders.on, 'Morning and evening reminders', async (v) => {
      const res = await reminders.setEnabled(v);
      status.textContent = res.msg;
      status.classList.toggle('ok', res.ok && v);
      return res.ok;
    });
    const timeInput = (period) => {
      const inp = h('input', { type: 'time', value: s.reminders[period], 'aria-label': `${period} reminder time` });
      inp.addEventListener('change', async () => {
        if (!inp.value) return;
        await D.setSetting(`reminders.${period}`, inp.value);
        await reminders.schedule();
        status.textContent = reminders.statusText();
      });
      return inp;
    };

    // desire
    const desire = h('input.ink', { type: 'text', value: D.data.desire, maxlength: 80, placeholder: '$8,000 a month', 'aria-label': 'What you are calling in' });
    desire.addEventListener('change', () => D.setDesire(desire.value));

    // record
    const recordNote = h('p.note', 'Everything you write stays on this phone. There is no account and no server, so keep a copy somewhere safe.');
    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        await D.importJson(await f.text());
        recordNote.textContent = 'Restored. Your constellation is back.';
        recordNote.classList.add('ok');
        app.sky.streak.fill = D.streakFill();
      } catch (e) {
        recordNote.textContent = e.message || 'That file could not be read.';
      }
      file.value = '';
    });

    const erase = new Seal({
      label: 'Hold to erase everything',
      duration: 3,
      onComplete: async () => {
        await D.eraseAll();
        sound.setEnabled(D.data.settings.sound);
        setHaptics(D.data.settings.haptics);
        this.close();
        setTimeout(() => location.reload(), 900);
      },
    });
    erase.el.classList.add('erase-seal');
    this.eraseTick = (dt) => erase.update(dt);
    app.tickers.add(this.eraseTick);

    this.open(
      'Settings',
      h(
        'section',
        h('h4', 'Reminders'),
        h('div.row', h('span', 'Morning and evening'), remSwitch),
        h('div.row', h('span', 'Morning'), timeInput('morning')),
        h('div.row', h('span', 'Evening'), timeInput('evening')),
        status,
        h('p.note', 'Android can hold notifications back while the app is closed. A calendar alarm always arrives on time.'),
        h('div.actions', h('button.btn', { type: 'button', onclick: () => reminders.downloadIcs() }, 'Add both to my calendar'))
      ),
      h(
        'section',
        h('h4', 'Sound and touch'),
        h('div.row', h('span', 'Sound'), this.switchEl(s.sound, 'Sound', (v) => {
          D.setSetting('sound', v);
          sound.setEnabled(v);
          if (v) sound.ensure();
        })),
        h('div.row', h('span', 'Vibration'), this.switchEl(s.haptics, 'Vibration', (v) => {
          D.setSetting('haptics', v);
          setHaptics(v);
        })),
        h('div.row', h('span', 'Speak the mantra in pocket mode'), this.switchEl(s.voice, 'Speak the mantra in pocket mode', (v) => D.setSetting('voice', v)))
      ),
      h('section', h('h4', 'What you are calling in'), desire),
      h(
        'section',
        h('h4', 'Your record'),
        recordNote,
        h(
          'div.actions',
          h('button.btn', { type: 'button', onclick: () => download(D.exportJson(), `the-center-${dateKey()}.json`) }, 'Download a copy'),
          h('button.btn', { type: 'button', onclick: () => file.click() }, 'Restore from a copy'),
          file
        ),
        h('div', { style: { marginTop: '1.2rem', textAlign: 'center' } }, erase.el)
      ),
      app.canInstall()
        ? h('section', h('h4', 'Home screen'), h('div.actions', h('button.btn.primary', { type: 'button', onclick: () => app.install() }, 'Install The Center')))
        : null,
      h(
        'section',
        h('h4', 'About'),
        h('p.note', 'THE CENTER is a daily practice built on Genevieve Behrend’s Your Invisible Power (1921), where she set down the Mental Science she learned from Thomas Troward: that the mind is a center through which creative power works, and that a desire pictured exactly and held steadily moves toward form.'),
        h('p.note', 'Behrend kept the practice morning and evening. So does this.'),
        h('p.note', 'Typeset in Sorts Mill Goudy and Pinyon Script, both under the SIL Open Font License.')
      )
    );
  }

  async openWallpaper() {
    const img = h('img', { alt: 'Your constellation and the mantra, as a phone wallpaper' });
    const note = h('p.note', 'Drawing your constellation as it stands right now…');
    const actions = h('div.actions', { style: { justifyContent: 'center' } });
    this.open(
      'Wallpaper',
      h('p.note', 'Your center, your ring of practice, every star and ember where it is this moment, and the mantra. Sized for a phone screen.'),
      h('div.wall-preview', img),
      note,
      actions
    );
    try {
      const blob = await renderWallpaper();
      if (!this.isOpen) return;
      this.url = URL.createObjectURL(blob);
      img.src = this.url;
      note.textContent = 'To set it, open the image in Photos or Files and choose Set as wallpaper.';
      const name = `the-center-${dateKey()}.png`;
      actions.append(h('button.btn.primary', { type: 'button', onclick: () => download(blob, name) }, 'Download'));
      const fileObj = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [fileObj] })) {
        actions.append(
          h('button.btn', {
            type: 'button',
            onclick: () => navigator.share({ files: [fileObj], title: 'THE CENTER' }).catch(() => {}),
          }, 'Share')
        );
      }
    } catch (e) {
      note.textContent = e.message || 'The image could not be drawn.';
    }
  }
}
