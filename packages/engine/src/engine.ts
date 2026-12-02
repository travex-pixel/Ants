import * as K from './constants.ts';
import { stepOnce } from './sim.ts';
import { addFood, generateWorld, type WorldConfig } from './world.ts';
import {
  type SaveSections, type State, allocState, hashState, restoreState, serialiseState,
  C_ACTIVE_TILES, C_ANT_HIGH, C_ENTRANCE_X, C_ENTRANCE_Y, C_FIRST_FOOD_TICK, C_FOOD_HIGH, C_PROTEIN, C_SPOILED,
  C_SUGAR, C_TAKEN_PROTEIN, C_TAKEN_SUGAR, C_TICK, C_TRIPS, C_WORKERS, CARRY_NONE, FOOD_DROP, FOOD_INSECT, S_NEST,
  T_GROUND, T_STONE,
} from './state.ts';

export const RECORD_BYTES = 12;

export type Command =
  | { tick: number; type: 'place'; kind: 'sugar' | 'insect'; x: number; y: number }
  | { tick: number; type: 'wipe'; x: number; y: number; radius: number };

export interface Summary {
  tick: number; workers: number; outside: number; carrying: number;
  sugar: number; protein: number; trips: number; firstFoodTick: number;
  activeTiles: number; foodSources: number; entranceX: number; entranceY: number;
}

export interface AntInfo {
  slot: number; id: number; state: number; carry: number; trips: number;
  x: number; y: number; distance: number; hasSite: boolean;
}

export interface Engine {
  readonly tick: number;
  readonly state: State;
  step(ticks: number): void;
  enqueue(command: Command): void;
  /** Writes one 12-byte record per ant on the surface. Returns the record count. */
  writeSnapshot(into: ArrayBuffer): number;
  /** Fills an RGBA surface texture: R stone, G trail, B sugar food, A protein food. */
  writeSurface(into: Uint8Array): void;
  readSummary(out: Summary): void;
  queryAnt(slot: number): AntInfo | null;
  hash(): number;
  serialise(): SaveSections;
}

export function emptySummary(): Summary {
  return { tick: 0, workers: 0, outside: 0, carrying: 0, sugar: 0, protein: 0, trips: 0, firstFoodTick: -1, activeTiles: 0, foodSources: 0, entranceX: 0, entranceY: 0 };
}

function wrap(s: State): Engine {
  const queue: Command[] = [];
  const W = K.SURFACE_W, H = K.SURFACE_H;

  function apply(cmd: Command): void {
    if (cmd.type === 'place') {
      const x = cmd.x | 0, y = cmd.y | 0;
      if (x < 4 || y < 4 || x >= W - 4 || y >= H - 4 || s.terrain[y * W + x] !== T_GROUND) return;
      if (cmd.kind === 'sugar') addFood(s, FOOD_DROP, x, y, 1, 60, s.c[C_TICK] + 3 * K.TICKS_PER_DAY);
      else addFood(s, FOOD_INSECT, x, y, 1, 40, s.c[C_TICK] + K.INSECT_LIFETIME);
    } else {
      const r = cmd.radius | 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const cx = (cmd.x | 0) + dx, cy = (cmd.y | 0) + dy;
        if (cx >= 0 && cy >= 0 && cx < W && cy < H && dx * dx + dy * dy <= r * r) s.trail[cy * W + cx] = 0;
      }
    }
  }

  return {
    get tick() { return s.c[C_TICK]; },
    state: s,
    step(ticks: number): void {
      for (let n = 0; n < ticks; n++) {
        if (queue.length > 0) {
          const now = s.c[C_TICK];
          for (let q = 0; q < queue.length;) {
            if (queue[q].tick <= now) { apply(queue[q]); queue.splice(q, 1); } else q++;
          }
        }
        stepOnce(s);
      }
    },
    enqueue(command: Command): void { queue.push(command); },
    writeSnapshot(into: ArrayBuffer): number {
      const u16 = new Uint16Array(into), u8 = new Uint8Array(into);
      const high = s.c[C_ANT_HIGH], max = (into.byteLength / RECORD_BYTES) | 0;
      let n = 0;
      for (let i = 0; i < high && n < max; i++) {
        if (!s.aAlive[i] || s.aState[i] === S_NEST) continue;
        const w = n * 6, b = n * RECORD_BYTES;
        u16[w] = s.aX[i] >> 10; u16[w + 1] = s.aY[i] >> 10; // sixty-fourths of a cell
        u8[b + 4] = s.aHeading[i];
        u8[b + 5] = s.aState[i] | (s.aCarry[i] << 2);
        u8[b + 6] = s.aSize[i];
        u8[b + 7] = 0;
        u16[w + 4] = i;
        u16[w + 5] = s.aId[i] & 0xffff;
        n++;
      }
      return n;
    },
    writeSurface(into: Uint8Array): void {
      const terrain = s.terrain, trail = s.trail, foodAt = s.foodAt;
      for (let i = 0, o = 0; i < K.SURFACE_CELLS; i++, o += 4) {
        into[o] = terrain[i] === T_STONE ? 255 : 0;
        const v = trail[i];
        into[o + 1] = v < 512 ? v >> 2 : 128 + (v - 512 > 8128 ? 127 : (v - 512) >> 6);
        const f = foodAt[i];
        if (f !== 0) {
          const amount = s.fAmount[f - 1], level = amount > 100 ? 255 : 155 + amount;
          if (s.fKind[f - 1] === FOOD_INSECT) { into[o + 2] = 0; into[o + 3] = level; } else { into[o + 2] = level; into[o + 3] = 0; }
        } else { into[o + 2] = 0; into[o + 3] = 0; }
      }
    },
    readSummary(out: Summary): void {
      const c = s.c, high = c[C_ANT_HIGH];
      let outside = 0, carrying = 0, sources = 0;
      for (let i = 0; i < high; i++) if (s.aAlive[i] && s.aState[i] !== S_NEST) { outside++; if (s.aCarry[i] !== CARRY_NONE) carrying++; }
      for (let f = 0; f < c[C_FOOD_HIGH]; f++) if (s.fAlive[f]) sources++;
      out.tick = c[C_TICK]; out.workers = c[C_WORKERS]; out.outside = outside; out.carrying = carrying;
      out.sugar = c[C_SUGAR]; out.protein = c[C_PROTEIN]; out.trips = c[C_TRIPS]; out.firstFoodTick = c[C_FIRST_FOOD_TICK];
      out.activeTiles = c[C_ACTIVE_TILES]; out.foodSources = sources; out.entranceX = c[C_ENTRANCE_X]; out.entranceY = c[C_ENTRANCE_Y];
    },
    queryAnt(slot: number): AntInfo | null {
      if (slot < 0 || slot >= K.ANT_CAPACITY || !s.aAlive[slot]) return null;
      const x = s.aX[slot] >> K.FP, y = s.aY[slot] >> K.FP;
      const dx = x - s.c[C_ENTRANCE_X], dy = y - s.c[C_ENTRANCE_Y];
      return {
        slot, id: s.aId[slot], state: s.aState[slot], carry: s.aCarry[slot], trips: s.aTrips[slot],
        x, y, distance: Math.round(Math.sqrt(dx * dx + dy * dy)), hasSite: s.aSiteX[slot] >= 0,
      };
    },
    hash(): number { return hashState(s); },
    serialise(): SaveSections { return serialiseState(s); },
  };
}

export function createEngine(seed: number, config: WorldConfig): Engine {
  const s = allocState();
  generateWorld(s, seed, config);
  return wrap(s);
}

export function restoreEngine(sections: SaveSections): Engine {
  return wrap(restoreState(sections));
}

/** Units of food that have left the world must equal units stored plus units being carried. */
export function foodLedger(e: Engine): { taken: number; stored: number; carried: number; spoiled: number } {
  const s = e.state, c = s.c;
  let carried = 0;
  for (let i = 0; i < c[C_ANT_HIGH]; i++) if (s.aAlive[i] && s.aCarry[i] !== CARRY_NONE) carried++;
  return { taken: c[C_TAKEN_SUGAR] + c[C_TAKEN_PROTEIN], stored: c[C_SUGAR] + c[C_PROTEIN], carried, spoiled: c[C_SPOILED] };
}
