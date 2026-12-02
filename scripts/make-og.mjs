// Renders the link-preview image and the app icons from the real, running simulation.
//   pnpm build && node scripts/make-og.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

const server = spawn('pnpm', ['--filter', '@anthill/web', 'preview'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  await page.goto('http://127.0.0.1:4173/?intro=0&workers=700&seed=20261202');
  await page.waitForFunction(() => window.__anthill && window.__anthill.ui.getState().summary, null, { timeout: 20000 });
  await page.keyboard.press('4');
  await page.waitForTimeout(16000); // let real trails establish
  await page.keyboard.press('l');
  await page.evaluate(() => {
    const v = window.__anthill.view;
    v.cam.x = 236; v.cam.y = 262; v.cam.zoom = 4.6;
    document.querySelector('.chrome').style.display = 'none';
    const card = document.createElement('div');
    card.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:56px 64px;background:linear-gradient(90deg,rgba(12,9,6,.86) 0%,rgba(12,9,6,.55) 38%,rgba(12,9,6,0) 68%);color:#efe8da;font-family:"Instrument Serif",serif';
    card.innerHTML = '<div style="font-size:124px;line-height:1;letter-spacing:.09em">ANTHILL</div><div style="font-size:40px;line-height:1.2;margin-top:14px;color:#e0d6c4">A living ant colony you keep.</div><div style="font:500 20px/1 \'IBM Plex Mono\',monospace;letter-spacing:.06em;margin-top:26px;color:#e8b64a">REAL ANTS · REAL TRAILS · NOTHING STAGED</div>';
    document.body.appendChild(card);
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'apps/web/public/og.png' });
  await page.close();

  // Icons: the porthole mark on the instrument's dark ground.
  for (const size of [512, 192, 180]) {
    const icon = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await icon.setContent(`<body style="margin:0;background:#15110D"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}"><rect width="32" height="32" fill="#15110D"/><circle cx="16" cy="16" r="9.5" fill="none" stroke="#F3E6C4" stroke-width="1.2"/><ellipse cx="12" cy="16" rx="3.4" ry="2.3" fill="#F3E6C4"/><ellipse cx="17" cy="16" rx="2" ry="1.3" fill="#F3E6C4"/><circle cx="20.5" cy="16" r="1.7" fill="#F3E6C4"/></svg></body>`);
    await icon.screenshot({ path: `apps/web/public/icon-${size}.png` });
    await icon.close();
  }
} finally { await browser.close(); process.kill(-server.pid); }
console.log('wrote og.png and icons to apps/web/public');
