// Smoke test: load the built app, let the colony run, report errors and stats, take screenshots.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';

const server = spawn('pnpm', ['--filter', '@anthill/web', 'preview'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  const shots = [['desktop', 1440, 900, 2], ['phone', 390, 844, 2]];
  for (const [name, width, height, dsf] of shots) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dsf });
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${name}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(`http://127.0.0.1:4173/?intro=0&workers=${process.env.WORKERS || 400}`);
    await page.waitForFunction(() => window.__anthill, null, { timeout: 15000 });
    await page.keyboard.press('4'); // 8x
    await page.waitForTimeout(Number(process.env.WAIT || 9000));
    await page.keyboard.press('1');
    await page.screenshot({ path: `apps/web/tests/shots/${name}-natural.png` });
    await page.keyboard.press('l');
    await page.waitForTimeout(700);
    await page.screenshot({ path: `apps/web/tests/shots/${name}-trails.png` });
    const stats = await page.evaluate(() => { const a = window.__anthill, s = a.ui.getState(); return { fps: a.view.fps, drawn: a.view.antsDrawn, tickMs: s.tickMs, summary: s.summary, mode: s.mode }; });
    console.log(name, JSON.stringify(stats));
    await page.close();
  }
} finally {
  await browser.close();
  process.kill(-server.pid);
}
console.log(errors.length ? `ERRORS:\n${errors.slice(0, 12).join('\n')}` : 'no console errors');
