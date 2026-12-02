// Enforces two hard prohibitions until the full lint plugins exist:
//  1. no scrolling: `overflow: auto|scroll` must not appear in the web app;
//  2. a pure engine: no DOM, clock, random or timers in packages/engine/src.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === 'node_modules' || f === 'dist' ? [] : walk(p)) : [p]; });
const problems = [];
const scan = (files, pattern, why) => {
  for (const file of files) readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    if (pattern.test(code)) problems.push(`${file}:${i + 1}  ${why}: ${line.trim()}`);
  });
};
scan([...walk('apps/web/src'), 'apps/web/index.html'], /overflow(-[xy])?\s*:\s*(auto|scroll)|overflow(X|Y)?\s*:\s*['"](auto|scroll)/, 'scrolling is prohibited');
scan(walk('packages/engine/src'), /Math\.random|\bDate\b|performance\.|setTimeout|setInterval|\bdocument\b|\bwindow\b|\bfetch\(|indexedDB|localStorage/, 'the engine must be pure');
scan(walk('packages/engine/src').filter((f) => !f.endsWith('engine.ts')), /Math\.(sin|cos|tan|atan2?|exp|log|pow|sqrt)\b/, 'no transcendental functions in simulation state');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('rules ok: no scroll containers, engine is pure');
