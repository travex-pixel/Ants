import * as K from './constants.ts';

// Scalar slots inside state.c (Int32Array). Everything is in typed arrays so that
// hashing, saving and restoring are a walk over one fixed list.
export const C_TICK = 0;
export const C_SEED = 1;
export const C_ENTRANCE_X = 2;
export const C_ENTRANCE_Y = 3;
export const C_SUGAR = 4; // units in store
export const C_PROTEIN = 5;
export const C_NEXT_ID = 6;
export const C_ANT_HIGH = 7; // one past the highest slot ever used
export const C_WORKERS = 8;
export const C_TAKEN_SUGAR = 9; // lifetime units removed from the world
export const C_TAKEN_PROTEIN = 10;
export const C_TRIPS = 11;
export const C_FIRST_FOOD_TICK = 12; // -1 until the first load reaches the nest
export const C_FOOD_HIGH = 13;
export const C_ACTIVE_TILES = 14;
export const C_SPOILED = 15;
export const C_COUNT = 32;

export const S_NEST = 0;
export const S_OUT = 1;
export const S_LOAD = 2;
export const S_RETURN = 3;

export const CARRY_NONE = 0;
export const CARRY_SUGAR = 1;
export const CARRY_PROTEIN = 2;

export const FOOD_PLANT = 1; // renewable sugar
export const FOOD_INSECT = 2; // one-off protein
export const FOOD_DROP = 3; // keeper-placed sugar

export const T_GROUND = 0;
export const T_STONE = 1;

export interface State {
  c: Int32Array;
  rng: Uint32Array;
  terrain: Uint8Array;
  foodAt: Int16Array; // food slot + 1, or 0
  trail: Uint16Array;
  footprint: Uint16Array;
  tileActive: Uint8Array;
  aAlive: Uint8Array;
  aId: Uint32Array;
  aX: Int32Array;
  aY: Int32Array;
  aHeading: Uint8Array;
  aState: Uint8Array;
  aCarry: Uint8Array;
  aTimer: Uint16Array;
  aSearch: Int16Array;
  aSiteX: Int16Array;
  aSiteY: Int16Array;
  aBold: Uint8Array;
  aSize: Uint8Array;
  aTrips: Uint16Array;
  aBirth: Uint32Array;
  fAlive: Uint8Array;
  fKind: Uint8Array;
  fX: Int16Array;
  fY: Int16Array;
  fRadius: Uint8Array;
  fAmount: Int32Array;
  fAcc: Int32Array;
  fExpire: Uint32Array;
}

/** Fixed section order: the save format, the hash and restore all follow it. */
export const SECTIONS: ReadonlyArray<keyof State> = [
  'c', 'rng', 'terrain', 'foodAt', 'trail', 'footprint', 'tileActive',
  'aAlive', 'aId', 'aX', 'aY', 'aHeading', 'aState', 'aCarry', 'aTimer', 'aSearch',
  'aSiteX', 'aSiteY', 'aBold', 'aSize', 'aTrips', 'aBirth',
  'fAlive', 'fKind', 'fX', 'fY', 'fRadius', 'fAmount', 'fAcc', 'fExpire',
];

export function allocState(): State {
  const A = K.ANT_CAPACITY, F = K.FOOD_CAPACITY, N = K.SURFACE_CELLS;
  return {
    c: new Int32Array(C_COUNT),
    rng: new Uint32Array(16),
    terrain: new Uint8Array(N),
    foodAt: new Int16Array(N),
    trail: new Uint16Array(N),
    footprint: new Uint16Array(K.FOOT_W * K.FOOT_H),
    tileActive: new Uint8Array(K.TILES_W * K.TILES_H),
    aAlive: new Uint8Array(A),
    aId: new Uint32Array(A),
    aX: new Int32Array(A),
    aY: new Int32Array(A),
    aHeading: new Uint8Array(A),
    aState: new Uint8Array(A),
    aCarry: new Uint8Array(A),
    aTimer: new Uint16Array(A),
    aSearch: new Int16Array(A),
    aSiteX: new Int16Array(A),
    aSiteY: new Int16Array(A),
    aBold: new Uint8Array(A),
    aSize: new Uint8Array(A),
    aTrips: new Uint16Array(A),
    aBirth: new Uint32Array(A),
    fAlive: new Uint8Array(F),
    fKind: new Uint8Array(F),
    fX: new Int16Array(F),
    fY: new Int16Array(F),
    fRadius: new Uint8Array(F),
    fAmount: new Int32Array(F),
    fAcc: new Int32Array(F),
    fExpire: new Uint32Array(F),
  };
}

type Bytes = { buffer: ArrayBufferLike; byteOffset: number; byteLength: number };

/** 32-bit FNV-1a over every state array, in section order. */
export function hashState(s: State): number {
  let h = 0x811c9dc5;
  for (const name of SECTIONS) {
    const a = s[name] as unknown as Bytes;
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < b.length; i++) {
      h ^= b[i];
      h = Math.imul(h, 0x01000193);
    }
  }
  return h >>> 0;
}

export type SaveSections = Record<string, ArrayBuffer>;

export function serialiseState(s: State): SaveSections {
  const out: SaveSections = {};
  for (const name of SECTIONS) {
    const a = s[name] as unknown as Bytes;
    out[name] = (a.buffer as ArrayBuffer).slice(a.byteOffset, a.byteOffset + a.byteLength);
  }
  return out;
}

export function restoreState(sections: SaveSections): State {
  const s = allocState();
  for (const name of SECTIONS) {
    const src = sections[name];
    const dst = s[name] as unknown as Bytes;
    if (!src || src.byteLength !== dst.byteLength) throw new Error(`save section ${name} is missing or the wrong size`);
    new Uint8Array(dst.buffer, dst.byteOffset, dst.byteLength).set(new Uint8Array(src));
  }
  return s;
}
