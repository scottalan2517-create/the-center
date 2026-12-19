// Renders the icons in scripts/icons.html to PNG files in icons/.
// Usage: node scripts/make-icons.cjs   (needs Playwright with Chromium)
// A plain CommonJS Node script, outside the app, so require() is how it loads modules.
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

(async () => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(root, 'scripts', 'icons.html'));
  const icons = await page.evaluate(() => window.icons);
  fs.mkdirSync(path.join(root, 'icons'), { recursive: true });
  for (const [name, url] of Object.entries(icons)) {
    fs.writeFileSync(path.join(root, 'icons', name), Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote icons/' + name);
  }
  await page.screenshot({ path: path.join(root, 'scripts', 'icons-preview.png'), fullPage: true });
  await browser.close();
})();
