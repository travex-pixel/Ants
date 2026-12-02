import * as K from './constants.ts';
import { COS, SIN } from './tables.ts';
import { STREAM_GENETICS, STREAM_WORLD, below, seedStreams } from './rng.ts';
import {
  type State, C_ANT_HIGH, C_ENTRANCE_X, C_ENTRANCE_Y, C_FIRST_FOOD_TICK, C_FOOD_HIGH, C_NEXT_ID,
  C_SEED, C_WORKERS, FOOD_INSECT, FOOD_PLANT, S_NEST, T_GROUND, T_STONE,
} from './state.ts';

export interface WorldConfig {
  /** Number of workers the placeholder nest releases (Phase 1). */
  workers: number;
  entranceX?: number;
  entranceY?: number;
}

const W = K.SURFACE_W, H = K.SURFACE_H;

/** Adds a food source and claims its ground cells. Returns the slot, or -1 when the pool is full. */
export function addFood(s: State, kind: number, x: number, y: number, radius: number, amount: number, expire: number): number {
  let slot = -1;
  for (let i = 0; i < K.FOOD_CAPACITY; i++) if (!s.fAlive[i]) { slot = i; break; }
  if (slot < 0) return -1;
  s.fAlive[slot] = 1; s.fKind[slot] = kind; s.fX[slot] = x; s.fY[slot] = y; s.fRadius[slot] = radius;
  s.fAmount[slot] = amount; s.fAcc[slot] = 0; s.fExpire[slot] = expire;
  if (slot >= s.c[C_FOOD_HIGH]) s.c[C_FOOD_HIGH] = slot + 1;
  const r2 = radius * radius + 1;
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx < 2 || cy < 2 || cx >= W - 2 || cy >= H - 2 || dx * dx + dy * dy > r2) continue;
    const idx = cy * W + cx;
    if (s.terrain[idx] === T_GROUND && s.foodAt[idx] === 0) s.foodAt[idx] = slot + 1;
  }
  return slot;
}

export function removeFood(s: State, slot: number): void {
  const x = s.fX[slot], y = s.fY[slot], r = s.fRadius[slot];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
    const idx = cy * W + cx;
    if (s.foodAt[idx] === slot + 1) s.foodAt[idx] = 0;
  }
  s.fAlive[slot] = 0; s.fAmount[slot] = 0;
}

function clearGround(s: State, x: number, y: number, r: number): void {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx >= 0 && cy >= 0 && cx < W && cy < H) s.terrain[cy * W + cx] = T_GROUND;
  }
}

export function generateWorld(s: State, seed: number, cfg: WorldConfig): void {
  const c = s.c, rng = s.rng;
  seedStreams(rng, seed);
  c[C_SEED] = seed | 0;
  const ex = cfg.entranceX ?? (W >> 1), ey = cfg.entranceY ?? (H >> 1);
  c[C_ENTRANCE_X] = ex; c[C_ENTRANCE_Y] = ey;
  c[C_FIRST_FOOD_TICK] = -1;

  // Stones: irregular blobs that shape every territory differently.
  const stones = 28 + below(rng, STREAM_WORLD, 14);
  for (let n = 0; n < stones; n++) {
    const sx = 10 + below(rng, STREAM_WORLD, W - 20), sy = 10 + below(rng, STREAM_WORLD, H - 20);
    const r = 2 + below(rng, STREAM_WORLD, 6);
    for (let dy = -r - 1; dy <= r + 1; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) {
      const cx = sx + dx, cy = sy + dy;
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
      if (dx * dx + dy * dy <= r * r + below(rng, STREAM_WORLD, r * 2 + 1) - r) s.terrain[cy * W + cx] = T_STONE;
    }
  }
  clearGround(s, ex, ey, 12);

  // Starter food: one sugar source and one protein item guaranteed within reach.
  // This guarantees a condition, not an outcome: the ants still have to find it.
  const a1 = below(rng, STREAM_WORLD, 256), d1 = K.STARTER_MIN_DIST + below(rng, STREAM_WORLD, K.STARTER_SPREAD);
  const p1x = ex + ((COS[a1] * d1) >> 14), p1y = ey + ((SIN[a1] * d1) >> 14);
  clearGround(s, p1x, p1y, 4);
  addFood(s, FOOD_PLANT, p1x, p1y, 2, K.PLANT_CAP, 0);
  const a2 = (a1 + 70 + below(rng, STREAM_WORLD, 116)) & 255, d2 = K.STARTER_MIN_DIST + below(rng, STREAM_WORLD, K.STARTER_SPREAD);
  const p2x = ex + ((COS[a2] * d2) >> 14), p2y = ey + ((SIN[a2] * d2) >> 14);
  clearGround(s, p2x, p2y, 3);
  addFood(s, FOOD_INSECT, p2x, p2y, 1, 40, K.INSECT_LIFETIME);

  // Further aphid plants, away from the nest.
  const plants = 3 + below(rng, STREAM_WORLD, 2);
  for (let n = 0, tries = 0; n < plants && tries < 400; tries++) {
    const px = 24 + below(rng, STREAM_WORLD, W - 48), py = 24 + below(rng, STREAM_WORLD, H - 48);
    const dx = px - ex, dy = py - ey;
    if (dx * dx + dy * dy < 80 * 80) continue;
    clearGround(s, px, py, 4);
    addFood(s, FOOD_PLANT, px, py, 2, K.PLANT_CAP, 0);
    n++;
  }

  // The placeholder nest's workers, all resting inside with staggered timers.
  const n = Math.min(cfg.workers | 0, K.ANT_CAPACITY);
  for (let i = 0; i < n; i++) {
    s.aAlive[i] = 1; s.aId[i] = i + 1; s.aState[i] = S_NEST;
    s.aTimer[i] = below(rng, STREAM_WORLD, 600);
    s.aSiteX[i] = -1; s.aSiteY[i] = -1;
    s.aBold[i] = 96 + below(rng, STREAM_GENETICS, 64);
    s.aSize[i] = 112 + below(rng, STREAM_GENETICS, 32);
  }
  c[C_ANT_HIGH] = n; c[C_WORKERS] = n; c[C_NEXT_ID] = n + 1;
}
