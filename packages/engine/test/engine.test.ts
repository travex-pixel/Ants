import { describe, expect, it } from 'vitest';
import { K, createEngine, foodLedger, restoreEngine, emptySummary, S_NEST, T_STONE } from '../src/index.ts';

describe('determinism', () => {
  it('gives identical hashes for the same seed and inputs', () => {
    const a = createEngine(42, { workers: 400 }), b = createEngine(42, { workers: 400 });
    for (let k = 0; k < 10; k++) { a.step(1000); b.step(1000); expect(a.hash()).toBe(b.hash()); }
  });
  it('differs between seeds', () => {
    const a = createEngine(1, { workers: 200 }), b = createEngine(2, { workers: 200 });
    a.step(500); b.step(500);
    expect(a.hash()).not.toBe(b.hash());
  });
  it('step(n) equals n calls of step(1)', () => {
    const a = createEngine(7, { workers: 200 }), b = createEngine(7, { workers: 200 });
    a.step(600); for (let i = 0; i < 600; i++) b.step(1);
    expect(a.hash()).toBe(b.hash());
  });
  it('matches a recorded golden hash', () => {
    const e = createEngine(20261202, { workers: 300 });
    e.step(5000);
    expect(e.hash()).toMatchInlineSnapshot(`1359889038`);
  });
});

describe('save transparency', () => {
  it('a restored engine continues exactly like the original', () => {
    const a = createEngine(99, { workers: 500 });
    a.step(3217);
    const b = restoreEngine(a.serialise());
    expect(b.hash()).toBe(a.hash());
    a.step(4000); b.step(4000);
    expect(b.hash()).toBe(a.hash());
  });
  it('commands are part of the deterministic input', () => {
    const run = () => { const e = createEngine(5, { workers: 200 }); e.enqueue({ tick: 100, type: 'place', kind: 'sugar', x: 280, y: 250 }); e.step(3000); return e.hash(); };
    expect(run()).toBe(run());
  });
});

describe('invariants', () => {
  it('conserves food: taken = stored + carried', () => {
    const e = createEngine(11, { workers: 600 });
    for (let k = 0; k < 12; k++) {
      e.step(1000);
      const l = foodLedger(e);
      expect(l.taken).toBe(l.stored + l.carried);
    }
    expect(foodLedger(e).stored).toBeGreaterThan(0);
  });
  it('never leaves an ant inside stone or outside the plane', () => {
    const e = createEngine(3, { workers: 800 }), s = e.state;
    for (let k = 0; k < 20; k++) {
      e.step(400);
      for (let i = 0; i < 800; i++) {
        if (s.aState[i] === S_NEST) continue;
        const x = s.aX[i] >> K.FP, y = s.aY[i] >> K.FP;
        expect(x >= 0 && y >= 0 && x < K.SURFACE_W && y < K.SURFACE_H).toBe(true);
        expect(s.terrain[y * K.SURFACE_W + x]).not.toBe(T_STONE);
      }
    }
  });
  it('trail scent decays away when no one reinforces it', () => {
    const e = createEngine(8, { workers: 0 }), s = e.state;
    s.trail[200 * K.SURFACE_W + 200] = 60000; s.tileActive[(200 >> 4) * K.TILES_W + (200 >> 4)] = 1; s.c[14] = 1;
    e.step(600);
    const half = s.trail[200 * K.SURFACE_W + 200];
    expect(half).toBeGreaterThan(28000); expect(half).toBeLessThan(32000);
    e.step(12000);
    expect(s.trail[200 * K.SURFACE_W + 200]).toBe(0);
    const sum = emptySummary(); e.readSummary(sum);
    expect(sum.activeTiles).toBe(0);
  });
});

describe('emergence', () => {
  it('finds the starter food and forms a trail within three minutes at 1x, in most seeds', () => {
    let found = 0; const seeds = 20;
    for (let seed = 1; seed <= seeds; seed++) {
      const e = createEngine(seed * 7919, { workers: 300 });
      e.step(1800);
      const sum = emptySummary(); e.readSummary(sum);
      if (sum.firstFoodTick >= 0 && sum.trips >= 10) found++;
    }
    expect(found).toBeGreaterThanOrEqual(Math.ceil(seeds * 0.9));
  });
});
