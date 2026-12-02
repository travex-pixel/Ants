// Phase 1 gate measurements over many seeds: node --experimental-strip-types packages/engine/bench/gate.ts
import { createEngine, emptySummary, foodLedger } from '../src/index.ts';

const seeds = 200, sum = emptySummary();
let trail = 0, shifted = 0, firsts: number[] = [];
for (let n = 1; n <= seeds; n++) {
  const e = createEngine(n * 7919 + 13, { workers: 300 });
  e.step(1800); // three minutes at 1x
  e.readSummary(sum);
  if (sum.firstFoodTick >= 0 && sum.trips >= 10) trail++;
  if (sum.firstFoodTick >= 0) firsts.push(sum.firstFoodTick);
  // Does foraging move on after the starter insect is used up or expires?
  e.step(2 * 7200);
  const l = foodLedger(e);
  if (l.taken !== l.stored + l.carried) throw new Error('food not conserved');
  const before = l.stored;
  e.step(7200);
  if (foodLedger(e).stored - before > 100) shifted++;
}
firsts.sort((a, b) => a - b);
console.log(`trail within 1800 ticks: ${trail}/${seeds} (${Math.round((trail / seeds) * 100)}%)`);
console.log(`first food reaches nest: median ${firsts[firsts.length >> 1]} ticks, 90th percentile ${firsts[Math.floor(firsts.length * 0.9)]} ticks`);
console.log(`still gathering over 100 units in colony-day 3: ${shifted}/${seeds}`);
