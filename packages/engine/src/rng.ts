// Seeded sfc32 streams. Four independent streams live in one Uint32Array so they are
// part of the saved, hashed state. No Math.random anywhere in the engine.
export const STREAM_WORLD = 0;
export const STREAM_BEHAVIOUR = 4;
export const STREAM_WEATHER = 8;
export const STREAM_GENETICS = 12;

function mix32(v: number): number {
  v = Math.imul(v ^ (v >>> 16), 0x21f0aaad);
  v = Math.imul(v ^ (v >>> 15), 0x735a2d97);
  return (v ^ (v >>> 15)) >>> 0;
}

export function seedStreams(rng: Uint32Array, seed: number): void {
  for (let i = 0; i < 16; i++) rng[i] = mix32((seed >>> 0) + Math.imul(i + 1, 0x9e3779b9));
  for (let s = 0; s < 16; s += 4) {
    rng[s + 3] = 1;
    for (let k = 0; k < 12; k++) next(rng, s);
  }
}

export function next(rng: Uint32Array, o: number): number {
  const a = rng[o], b = rng[o + 1], c = rng[o + 2], d = rng[o + 3];
  const t = (((a + b) | 0) + d) | 0;
  rng[o + 3] = (d + 1) | 0;
  rng[o] = b ^ (b >>> 9);
  rng[o + 1] = (c + (c << 3)) | 0;
  rng[o + 2] = (((c << 21) | (c >>> 11)) + t) | 0;
  return t >>> 0;
}

/** Uniform integer in [0, n) for n <= 65536. */
export function below(rng: Uint32Array, o: number, n: number): number {
  return ((next(rng, o) >>> 16) * n) >>> 16;
}
