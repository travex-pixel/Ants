import * as K from './constants.ts';
import { COS, SIN } from './tables.ts';
import { STREAM_BEHAVIOUR, STREAM_WEATHER, below } from './rng.ts';
import { addFood, removeFood } from './world.ts';
import {
  type State, CARRY_NONE, CARRY_PROTEIN, CARRY_SUGAR, C_ACTIVE_TILES, C_ANT_HIGH, C_ENTRANCE_X, C_ENTRANCE_Y,
  C_FIRST_FOOD_TICK, C_FOOD_HIGH, C_PROTEIN, C_SPOILED, C_SUGAR, C_TAKEN_PROTEIN, C_TAKEN_SUGAR, C_TICK, C_TRIPS,
  FOOD_INSECT, FOOD_PLANT, S_LOAD, S_NEST, S_OUT, S_RETURN, T_GROUND,
} from './state.ts';

const W = K.SURFACE_W, H = K.SURFACE_H, FP = K.FP;
const HALF = 1 << (FP - 1);
const REACH = (K.SENSOR_REACH << 2); // Q14 unit vector times this gives 16.16 cells
const R2 = K.ENTRANCE_RADIUS * K.ENTRANCE_RADIUS;

/** Turn heading h toward the vector (dx, dy) by at most m steps of 256. Integer only. */
function steer(h: number, dx: number, dy: number, m: number): number {
  const c = COS[h], s = SIN[h];
  const cross = c * dy - s * dx, dot = c * dx + s * dy;
  const mag = cross < 0 ? -cross : cross;
  if (dot > 0 && mag * 8 < dot) return h;
  const t = dot < 0 || mag > dot ? m : m >> 1;
  return (cross >= 0 ? h + t : h - t) & 255;
}

/** Trail strength at a sensor. A reading that points back toward the nest is discounted:
 *  an outbound ant knows which way home is, so she follows trails away from it. */
function senseTrail(trail: Uint16Array, x: number, y: number, a: number, ex: number, ey: number, own: number): number {
  const sx = (x + COS[a] * REACH) >> FP, sy = (y + SIN[a] * REACH) >> FP;
  if (sx < 0 || sy < 0 || sx >= W || sy >= H) return 0;
  const v = trail[sy * W + sx];
  const ddx = sx - ex, ddy = sy - ey;
  return ddx * ddx + ddy * ddy < own ? v >> 2 : v;
}

function senseFoot(foot: Uint16Array, x: number, y: number, a: number): number {
  const sx = (x + COS[a] * (REACH << 1)) >> (FP + K.FOOT_SHIFT), sy = (y + SIN[a] * (REACH << 1)) >> (FP + K.FOOT_SHIFT);
  if (sx < 0 || sy < 0 || sx >= K.FOOT_W || sy >= K.FOOT_H) return 65535;
  return foot[sy * K.FOOT_W + sx];
}

function markTile(s: State, cx: number, cy: number): void {
  const t = (cy >> K.TILE_SHIFT) * K.TILES_W + (cx >> K.TILE_SHIFT);
  if (!s.tileActive[t]) { s.tileActive[t] = 1; s.c[C_ACTIVE_TILES]++; }
}

/** A deposit is a 3 x 3 stamp: full at the centre, half around it. No diffusion pass is needed. */
function stampTrail(s: State, cx: number, cy: number, amount: number): void {
  const trail = s.trail, half = amount >> 1;
  for (let dy = -1; dy <= 1; dy++) {
    const row = (cy + dy) * W + cx;
    for (let dx = -1; dx <= 1; dx++) {
      const v = trail[row + dx] + (dx === 0 && dy === 0 ? amount : half);
      trail[row + dx] = v > 65535 ? 65535 : v;
    }
  }
  markTile(s, cx - 1, cy - 1); markTile(s, cx + 1, cy - 1); markTile(s, cx - 1, cy + 1); markTile(s, cx + 1, cy + 1);
}

function foodSystem(s: State, tick: number): void {
  const c = s.c, high = c[C_FOOD_HIGH];
  for (let f = 0; f < high; f++) {
    if (!s.fAlive[f]) continue;
    if (s.fKind[f] === FOOD_PLANT) {
      const acc = s.fAcc[f] + K.PLANT_REFILL_PER_DAY;
      if (acc >= K.TICKS_PER_DAY) { s.fAcc[f] = acc - K.TICKS_PER_DAY; if (s.fAmount[f] < K.PLANT_CAP) s.fAmount[f]++; }
      else s.fAcc[f] = acc;
    } else if (s.fExpire[f] !== 0 && tick >= s.fExpire[f]) {
      c[C_SPOILED] += s.fAmount[f];
      removeFood(s, f);
    }
  }
  // Insects fall at random, from the weather stream so behaviour draws are not shifted.
  if (below(s.rng, STREAM_WEATHER, K.TICKS_PER_DAY) < K.INSECTS_PER_DAY) {
    const x = 16 + below(s.rng, STREAM_WEATHER, W - 32), y = 16 + below(s.rng, STREAM_WEATHER, H - 32);
    const amount = K.INSECT_MIN + below(s.rng, STREAM_WEATHER, K.INSECT_SPREAD);
    if (s.terrain[y * W + x] === T_GROUND && s.foodAt[y * W + x] === 0) addFood(s, FOOD_INSECT, x, y, 1, amount, tick + K.INSECT_LIFETIME);
  }
}

function antSystem(s: State, tick: number): void {
  const c = s.c, rng = s.rng, terrain = s.terrain, foodAt = s.foodAt, trail = s.trail, foot = s.footprint;
  const aAlive = s.aAlive, aX = s.aX, aY = s.aY, aHeading = s.aHeading, aState = s.aState, aCarry = s.aCarry;
  const aTimer = s.aTimer, aSearch = s.aSearch, aSiteX = s.aSiteX, aSiteY = s.aSiteY, aBold = s.aBold;
  const fAmount = s.fAmount, fKind = s.fKind;
  const high = c[C_ANT_HIGH], ex = c[C_ENTRANCE_X], ey = c[C_ENTRANCE_Y];
  const B = STREAM_BEHAVIOUR;

  for (let i = 0; i < high; i++) {
    if (!aAlive[i]) continue;
    const st = aState[i];

    if (st === S_NEST) {
      const t = aTimer[i];
      if (t > 0) { aTimer[i] = t - 1; continue; }
      aX[i] = (ex << FP) + HALF; aY[i] = (ey << FP) + HALF;
      aHeading[i] = below(rng, B, 256);
      aState[i] = S_OUT;
      aSearch[i] = K.SEARCH_MIN + below(rng, B, K.SEARCH_SPREAD);
      continue;
    }

    if (st === S_LOAD) {
      const t = aTimer[i];
      if (t > 0) { aTimer[i] = t - 1; continue; }
      const cxl = aX[i] >> FP, cyl = aY[i] >> FP;
      const f = foodAt[cyl * W + cxl] - 1;
      if (f >= 0 && fAmount[f] > 0) {
        fAmount[f]--;
        if (fKind[f] === FOOD_INSECT) { aCarry[i] = CARRY_PROTEIN; c[C_TAKEN_PROTEIN]++; }
        else { aCarry[i] = CARRY_SUGAR; c[C_TAKEN_SUGAR]++; }
        aSiteX[i] = cxl; aSiteY[i] = cyl;
        if (fAmount[f] === 0 && fKind[f] !== FOOD_PLANT) removeFood(s, f);
      } else {
        aSiteX[i] = -1; // someone else took the last of it: no trail will be laid
      }
      aState[i] = S_RETURN;
      aHeading[i] = (aHeading[i] + 128) & 255;
      continue;
    }

    const x = aX[i], y = aY[i];
    let h = aHeading[i];

    if (((i + tick) & (K.DECIDE_EVERY - 1)) === 0) {
      const cx = x >> FP, cy = y >> FP;
      if (st === S_OUT) {
        const f = foodAt[cy * W + cx];
        if (f !== 0 && fAmount[f - 1] > 0) { aState[i] = S_LOAD; aTimer[i] = K.LOAD_TICKS; continue; }
        const left = aSearch[i] - K.DECIDE_EVERY;
        aSearch[i] = left;
        if (left <= 0) { aState[i] = S_RETURN; aSiteX[i] = -1; continue; }

        const fi = (cy >> K.FOOT_SHIFT) * K.FOOT_W + (cx >> K.FOOT_SHIFT);
        const fv = foot[fi] + K.FOOT_DEPOSIT;
        foot[fi] = fv > 65535 ? 65535 : fv;

        const ddx = cx - ex, ddy = cy - ey, own = ddx * ddx + ddy * ddy;
        const hl = (h - K.SENSOR_ANGLE) & 255, hr = (h + K.SENSOR_ANGLE) & 255;
        const vl = senseTrail(trail, x, y, hl, ex, ey, own);
        const vc = senseTrail(trail, x, y, h, ex, ey, own);
        const vr = senseTrail(trail, x, y, hr, ex, ey, own);
        const best = vl > vc ? (vl > vr ? vl : vr) : (vc > vr ? vc : vr);
        // Bolder ants ignore a trail more often. Their straying is how shortcuts and new food are found.
        if (best >= K.TRAIL_SENSE_MIN && below(rng, B, 256) >= (aBold[i] >> 2)) {
          if (vl > vc && vl >= vr) h = (h - 14) & 255;
          else if (vr > vc) h = (h + 14) & 255;
          h = (h + below(rng, B, 7) - 3) & 255;
        } else if (aSiteX[i] >= 0) {
          const sdx = aSiteX[i] - cx, sdy = aSiteY[i] - cy;
          if (sdx * sdx + sdy * sdy <= 9) aSiteX[i] = -1; // arrived and found nothing: forget the site
          else h = (steer(h, sdx, sdy, 14) + below(rng, B, 9) - 4) & 255;
        } else {
          h = (h + below(rng, B, 41) - 20) & 255;
          const fl = senseFoot(foot, x, y, hl), fr = senseFoot(foot, x, y, hr);
          if (fl + 64 < fr) h = (h - 6) & 255; else if (fr + 64 < fl) h = (h + 6) & 255;
        }
      } else {
        const hdx = ex - cx, hdy = ey - cy;
        if (hdx * hdx + hdy * hdy <= R2) {
          const carry = aCarry[i];
          if (carry !== CARRY_NONE) {
            if (carry === CARRY_SUGAR) c[C_SUGAR]++; else c[C_PROTEIN]++;
            c[C_TRIPS]++;
            if (s.aTrips[i] < 65535) s.aTrips[i]++;
            if (c[C_FIRST_FOOD_TICK] < 0) c[C_FIRST_FOOD_TICK] = tick;
            // A successful forager rouses resting nestmates: recruitment by contact.
            for (let k = 0; k < K.RECRUITS_PER_RETURN; k++) {
              const j = below(rng, B, high);
              if (aAlive[j] && aState[j] === S_NEST && aTimer[j] > 30) aTimer[j] = below(rng, B, 30);
            }
            aTimer[i] = K.REST_AFTER_SUCCESS_MIN + below(rng, B, K.REST_AFTER_SUCCESS_SPREAD);
          } else {
            aTimer[i] = K.REST_AFTER_FAILURE_MIN + below(rng, B, K.REST_AFTER_FAILURE_SPREAD);
          }
          aCarry[i] = CARRY_NONE; aState[i] = S_NEST;
          continue;
        }
        h = (steer(h, hdx, hdy, 18) + below(rng, B, 9) - 4) & 255;
        const carry = aCarry[i];
        if (carry !== CARRY_NONE) stampTrail(s, cx, cy, carry === CARRY_SUGAR ? K.TRAIL_DEPOSIT_SUGAR : K.TRAIL_DEPOSIT_PROTEIN);
      }
      aHeading[i] = h;
    }

    const nx = x + ((COS[h] * K.WALK_SPEED) >> 14), ny = y + ((SIN[h] * K.WALK_SPEED) >> 14);
    const ncx = nx >> FP, ncy = ny >> FP;
    if (ncx < 2 || ncy < 2 || ncx >= W - 2 || ncy >= H - 2 || terrain[ncy * W + ncx] !== T_GROUND) {
      // Blocked: slide away. The side is fixed per ant so she follows the obstacle instead of dithering.
      aHeading[i] = (i & 1) === 0 ? (h + 40 + below(rng, B, 24)) & 255 : (h - 40 - below(rng, B, 24)) & 255;
    } else {
      aX[i] = nx; aY[i] = ny;
    }
  }
}

function scentSystem(s: State, tick: number): void {
  const trail = s.trail, active = s.tileActive, tiles = K.TILES_W * K.TILES_H, size = 1 << K.TILE_SHIFT;
  // Time-sliced: each tile is decayed every eighth tick, staggered by tile index.
  for (let t = tick & 7; t < tiles; t += 8) {
    if (!active[t]) continue;
    const x0 = (t % K.TILES_W) << K.TILE_SHIFT, y0 = ((t / K.TILES_W) | 0) << K.TILE_SHIFT;
    let peak = 0;
    for (let yy = 0; yy < size; yy++) {
      const row = (y0 + yy) * W + x0;
      for (let xx = 0; xx < size; xx++) {
        const v = trail[row + xx];
        if (v !== 0) {
          const d = (v * K.TRAIL_DECAY_K8) >>> 16;
          trail[row + xx] = d;
          if (d > peak) peak = d;
        }
      }
    }
    if (peak < K.TRAIL_FLOOR) {
      for (let yy = 0; yy < size; yy++) trail.fill(0, (y0 + yy) * W + x0, (y0 + yy) * W + x0 + size);
      active[t] = 0; s.c[C_ACTIVE_TILES]--;
    }
  }
  if ((tick & 63) === 0) {
    const foot = s.footprint;
    for (let i = 0; i < foot.length; i++) { const v = foot[i]; if (v !== 0) foot[i] = (v * K.FOOT_DECAY_K64) >>> 16; }
  }
}

export function stepOnce(s: State): void {
  const tick = s.c[C_TICK];
  foodSystem(s, tick);
  antSystem(s, tick);
  scentSystem(s, tick);
  s.c[C_TICK] = tick + 1;
}
