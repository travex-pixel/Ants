// Headless tick benchmark: node --experimental-strip-types packages/engine/bench/bench.ts
import { createEngine, emptySummary } from '../src/index.ts';

for (const workers of [500, 2000, 10000]) {
  const e = createEngine(1234, { workers });
  e.step(3000); // warm up and let foraging establish
  const ticks = 3000, t0 = performance.now();
  e.step(ticks);
  const ms = performance.now() - t0, sum = emptySummary();
  e.readSummary(sum);
  console.log(`${String(workers).padStart(6)} ants  ${(ms / ticks).toFixed(3)} ms/tick  ${Math.round(ticks / (ms / 1000))} ticks/s  outside ${sum.outside}  trips ${sum.trips}  tiles ${sum.activeTiles}`);
}
