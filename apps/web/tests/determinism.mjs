// The browser must compute the same state hash as Node for the golden run.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const golden = Number(/toMatchInlineSnapshot\(`(\d+)`\)/.exec(readFileSync('packages/engine/test/engine.test.ts', 'utf8'))[1]);
const server = spawn('pnpm', ['--filter', '@anthill/web', 'preview'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch();
let hash;
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/?selftest');
  await page.waitForFunction(() => window.__selftest !== undefined, null, { timeout: 30000 });
  hash = await page.evaluate(() => window.__selftest);
} finally { await browser.close(); process.kill(-server.pid); }
console.log(`node golden ${golden}  chromium ${hash}`);
if (hash !== golden) process.exit(1);
console.log('determinism ok: Chromium matches Node after 5,000 ticks');
