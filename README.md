# THE CENTER

A morning and evening ritual of light, after Genevieve Behrend's *Your Invisible Power* (1921), the book in which she set down what Thomas Troward taught her about mental science. It is an installable web app for Android: it works offline, keeps everything on the phone, and has no accounts and no server-side code.

**Open it at https://scottalan2517-create.github.io/the-center/**. On an Android phone, open that address in Chrome and choose **Install app** (the steps are below).

The ritual has six stages, one full screen at a time. Each one moves forward when you touch and hold, never with a tap.

1. **The Center.** A single point of light. Hold it for eleven seconds and rings of particles radiate from it until they form the words *My mind is a center of Divine operation*, letter by letter. If you let go early, the light dims, then waits for you.
2. **The Scene.** Name exactly what you are calling in, then write one sentence about the day after it arrived, in the present tense. The sentence is written into the dark in glowing ink.
3. **The Weight.** Six slow breaths, four seconds in and six out, with a soft pulse on each breath and a drone generated live. The sentence rises with every exhale until it dissolves into the center.
4. **Move.** Log one small sign you noticed today and whether you acted on it. It becomes a star that orbits your center for good: gold if you acted, silver if you only noticed.
5. **Expect the No.** A door stands ajar with light behind it. Log a refusal and it turns to embers that feed the light, and the door opens a little wider. It never closes again.
6. **Receive.** Every sign and every no orbiting the center, your number in gold, and the closing line: *The best there is, is mine. There is no limit to me.*

Also included:

- **Streak as light.** Days in a row grow a ring of light around the center. It shows no numbers. Each full ring is 21 days, and up to five rings nest.
- **Pocket mode.** Touch anywhere and the mantra forms once and is spoken, then the screen goes still. On the home screen, long-press the app icon and choose *Pocket*.
- **Wallpaper.** Renders your constellation, ring and mantra to a 1080 × 2400 PNG to download or share.
- **Reminders.** Morning and evening notifications, plus a one-tap calendar file with daily alarms (see the reminders section below).
- **Your record.** Download a copy of everything as a file, restore it on another phone, or erase it all with a three-second hold.
- Reduced motion is respected, the back button behaves like Android expects, and the screen-reader announces each stage.

## Run it on your computer

You need Node.js 18 or newer. The app has no dependencies to install.

```sh
npm start
```

Open http://localhost:8080. To use another port, set it first: `PORT=3000 npm start`.

A phone on your Wi-Fi network can't install the app from your computer, because Android only installs web apps served over HTTPS. Deploy it with one of the two free options below to try it on your phone.

## Deploy for free

The app is plain static files, so any static host works. Both options below give you an HTTPS address, which installing requires.

### Option A: GitHub Pages

This repository is already published with GitHub Pages, at https://scottalan2517-create.github.io/the-center/. Pages rebuilds the site a minute or so after every push to `main`.

To publish your own copy:

1. Create a **public** repository on GitHub (free Pages needs a public repository) and push these files to the root of its `main` branch.
2. In the repository, open **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, pick `main` and `/ (root)`, and select **Save**.
3. After a minute or two the site is live at `https://<you>.github.io/<repository>/`.

The app uses relative paths throughout, so it works under a sub-path like `/the-center/` without changes. The included `.nojekyll` file tells Pages to serve the files exactly as they are.

### Option B: Railway

Railway can also run the app from this repository. A new account starts with a 30-day trial. After that, Railway's Free plan comes with $5 of usage a month, far more than this tiny server needs. On the Free plan the server sleeps after a few idle minutes and wakes on the next visit. That doesn't matter once the app is installed, because it runs from the phone's offline copy and only goes to the server to check for updates.

1. In Railway, create a **New Project → Deploy from GitHub repo** and pick this repository.
2. Railway detects `package.json` and runs `npm start`. The server reads Railway's `PORT` variable on its own, so no settings are needed.
3. In the service's **Settings**, under **Networking**, select **Generate Domain**.
4. The app is live at the `*.up.railway.app` address Railway gives you. Every push to the branch you deployed redeploys it.

`serve.mjs` is a small static server with no dependencies. It serves only the app's own files, sends the service worker, page and manifest uncached so updates arrive, and lets everything else cache for an hour.

## Install it on your Android phone

1. Open your deployed address in **Chrome** on the phone.
2. Install it:
   - If Chrome offers it, use the **Install** link at the bottom of the app's home screen, or
   - open Chrome's **⋮** menu and choose **Install app** (on some phones it says **Add to Home screen**, then **Install**).
3. The Center now opens from its own icon, full screen, with no browser bar, and works with no connection.
4. Long-press the icon for two shortcuts: **Pocket** (the mantra, once) and **Ritual** (straight to the ritual).

The first open after installing caches everything for offline use. After that the app needs no network at all.

## Reminders

Open **Settings → Reminders**, turn on *Morning and evening*, choose your times, and allow notifications when Android asks.

The app has no server, so it can't push messages to you. It uses everything Android offers a local app:

- **While the app is open**, a reminder fires exactly on time.
- **While it's closed**, the installed app asks Chrome for periodic background sync, and the service worker sends the reminder when Chrome next wakes it near your chosen time. Chrome decides how often that happens based on how much you use the app, so a reminder can come late or be skipped. This is a limit of Android web apps without a server, not a setting you can change.
- **For reminders that always arrive on time**, select **Add both to my calendar**. It downloads a small calendar file with a daily morning and evening event, each with an alarm. Open it with your calendar app to add them. The times are in your local time zone, so they move with you when you travel.

## Your data

Everything you write stays on your phone, in the app's own storage (IndexedDB). Nothing is sent anywhere, and there are no accounts, analytics or trackers. The app asks Android to keep its storage persistent so it isn't cleared to free up space.

Uninstalling the app or clearing Chrome's site data erases it. To keep a copy, or to move to a new phone, use **Settings → Your record → Download a copy**, then **Restore from a copy** on the other phone.

## Changing the app

- **After editing any file, bump `VERSION` in `sw.js`** (for example `the-center-v2`). Installed copies then fetch the new files on their next open. If a file is added, also add it to the `ASSETS` list in `sw.js` so it works offline.
- Icons are drawn in code. To change them, edit `scripts/icons.html` and run `npm run icons` (this needs Playwright and Chromium).
- The words of each stage live in `js/stages/`. The mantra and closing lines are at the top of `js/stages/mantra.js`.

## How it's built

Plain HTML, CSS and JavaScript modules: no framework and no build step.

- The night sky, rings, particle letters and ink are drawn with WebGL in one full-screen canvas (`js/sky.js`, `js/particles.js`). Text is rasterised once, then sampled so particles can find their letters. The renderer lowers its resolution on its own if a phone can't hold 60 frames a second, and falls back to a 2D canvas where WebGL isn't available.
- The drone, breath, bells and chimes are synthesised live with the Web Audio API (`js/audio.js`). The app ships no audio files.
- Orbits are worked out from each star's ID and the current time, so your constellation is always where it should be, in the app and on the wallpaper alike.

## Credits

- Type: **Sorts Mill Goudy** by Barry Schwartz, a revival of Frederic Goudy's 1915 Goudy Old Style, and **Pinyon Script** by the Pinyon Script Project Authors. Both are used under the SIL Open Font License (`fonts/OFL.txt`).
- Words: after Genevieve Behrend, *Your Invisible Power* (1921), which is in the public domain.
