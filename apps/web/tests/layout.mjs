// The no-scroll layout matrix: 12 viewports x 3 states. Fails on any scrollable overflow,
// any control outside the viewport, overlapping top-band plates, small text or small touch targets.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

const VIEWPORTS = [[360, 560], [360, 640], [360, 800], [390, 844], [412, 915], [800, 360], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]];
const server = spawn('pnpm', ['--filter', '@anthill/web', 'preview'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const failures = [];

const audit = () => {
  const out = [], vw = window.innerWidth, vh = window.innerHeight, de = document.documentElement;
  if (de.scrollWidth > vw || de.scrollHeight > vh) out.push(`document scrolls: ${de.scrollWidth}x${de.scrollHeight}`);
  if (window.scrollX !== 0 || window.scrollY !== 0) out.push('window is scrolled');
  const touch = vw < 1024;
  for (const el of document.querySelectorAll('.shell *')) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    const name = `${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')}`;
    if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) out.push(`${name} has a scroll container`);
    if (r.width === 0 || r.height === 0 || el.tagName === 'CANVAS' || el.classList.contains('world')) continue;
    if (el.matches('button, .plate, .dialog')) {
      if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) out.push(`${name} leaves the viewport: ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.right)},${Math.round(r.bottom)}`);
    }
    if (el.matches('button') && touch && (r.width < 43.5 || r.height < 35.5)) out.push(`${name} "${el.textContent}" is a small target: ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (el.childElementCount === 0 && el.textContent.trim() && parseFloat(cs.fontSize) < 12) out.push(`${name} text is ${cs.fontSize}`);
    if (el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && cs.overflowX === 'visible' && el.matches('.plate')) out.push(`${name} content is wider than its plate`);
  }
  // No two floating plates may overlap.
  const plates = [...document.querySelectorAll('.plate')].filter((e) => !e.closest('.dialog-scrim')).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 0);
  for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) {
    const [ea, a] = plates[i], [eb, b] = plates[j];
    if (ea.contains(eb) || eb.contains(ea)) continue;
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`plates overlap: ${ea.className} and ${eb.className}`);
  }
  return out;
};

try {
  for (const [width, height] of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1024 });
    const check = async (state) => { for (const f of await page.evaluate(audit)) failures.push(`${width}x${height} [${state}] ${f}`); };
    // The first minute: title, then the coach line and its controls.
    await page.goto('http://127.0.0.1:4173/?workers=300');
    await page.waitForFunction(() => window.__anthill && window.__anthill.ui.getState().summary, null, { timeout: 20000 });
    await check('title');
    await page.getByRole('button', { name: 'Begin' }).click();
    await page.waitForTimeout(600);
    await check('coach');
    await page.evaluate(() => window.__anthill.ui.setState({ intro: 2 }));
    await page.waitForTimeout(300);
    await check('coach-action');
    // The settled interface.
    await page.goto('http://127.0.0.1:4173/?workers=300&intro=0');
    await page.waitForFunction(() => window.__anthill && window.__anthill.ui.getState().summary, null, { timeout: 20000 });
    await page.keyboard.press('4');
    await page.waitForTimeout(2500);
    await check('rest');
    // Select a real ant by clicking where the renderer drew one.
    const pos = await page.evaluate(() => { const v = window.__anthill.view, d = v.data, w = v.world; return v.count ? { x: w.position.x + d[2] * v.cam.zoom, y: w.position.y + d[3] * v.cam.zoom } : null; });
    await page.keyboard.press('Space');
    if (pos) { const p = await page.evaluate(() => { const v = window.__anthill.view, d = v.data, w = v.world; return { x: w.position.x + d[2] * v.cam.zoom, y: w.position.y + d[3] * v.cam.zoom }; }); await page.mouse.click(p.x, p.y); }
    await page.waitForTimeout(900);
    if (!(await page.$('.inspector'))) failures.push(`${width}x${height} could not select an ant`);
    await check('inspector');
    await page.keyboard.press('Escape'); // the tools tray and the inspector sheet never share a phone screen
    await page.getByRole('button', { name: 'Tools' }).click();
    await page.waitForTimeout(200);
    await check('tools');
    await page.getByRole('button', { name: 'Sugar' }).click();
    await page.mouse.click(width / 2, height / 2);
    await page.waitForTimeout(200);
    await check('confirm');
    await page.close();
  }
} finally {
  await browser.close();
  process.kill(-server.pid);
}
if (failures.length) { console.error(`${failures.length} layout failures:\n${[...new Set(failures)].slice(0, 40).join('\n')}`); process.exit(1); }
console.log(`layout ok: ${VIEWPORTS.length} viewports x 7 states, nothing scrolls, every control is in view`);
