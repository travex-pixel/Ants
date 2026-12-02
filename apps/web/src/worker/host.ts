/// <reference lib="webworker" />
// Sim host: owns the engine, the clock and the message protocol. The engine knows only ticks.
import { K, RECORD_BYTES, createEngine, emptySummary, type Engine } from '@anthill/engine';
import type { FromWorker, ToWorker } from '@anthill/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromWorker, transfer: Transferable[] = []) => ctx.postMessage(m, transfer);

let engine: Engine | null = null;
let speed = 1, paused = false, acc = 0, last = 0, tickMs = 0;
let lastSnap = 0, lastSurf = 0, lastSum = 0, lastSnapTick = -1;
const snapPool: ArrayBuffer[] = [], surfPool: ArrayBuffer[] = [];
const summary = emptySummary();
const MAX_TICKS_PER_SLICE = 240;

function loop(): void {
  const e = engine;
  if (!e) return;
  const now = performance.now();
  let dt = now - last; last = now;
  if (dt > 250) dt = 250; // a stalled worker does not owe a burst
  if (!paused) {
    acc += (dt * speed) / K.TICKS_PER_DAY * (K.TICKS_PER_DAY / 100); // ten ticks a second at 1x
    let n = acc | 0;
    if (n > 0) {
      if (n > MAX_TICKS_PER_SLICE) { n = MAX_TICKS_PER_SLICE; acc = 0; } else acc -= n;
      const t0 = performance.now();
      e.step(n);
      const per = (performance.now() - t0) / n;
      tickMs = tickMs === 0 ? per : tickMs * 0.9 + per * 0.1;
    }
  }
  // Skip, never queue: with no free buffer this snapshot is simply not sent.
  if (now - lastSnap >= 33 && snapPool.length > 0 && e.tick !== lastSnapTick) {
    const buffer = snapPool.pop()!;
    const count = e.writeSnapshot(buffer);
    lastSnap = now; lastSnapTick = e.tick;
    post({ type: 'snapshot', tick: e.tick, count, buffer }, [buffer]);
  }
  if (now - lastSurf >= 250 && surfPool.length > 0) {
    const buffer = surfPool.pop()!;
    e.writeSurface(new Uint8Array(buffer));
    lastSurf = now;
    post({ type: 'surface', buffer }, [buffer]);
  }
  if (now - lastSum >= 500) {
    e.readSummary(summary);
    lastSum = now;
    post({ type: 'summary', summary, tickMs, speed, paused });
  }
  setTimeout(loop, 8);
}

ctx.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  switch (m.type) {
    case 'init': {
      engine = createEngine(m.seed, { workers: m.workers });
      for (let i = 0; i < 3; i++) snapPool.push(new ArrayBuffer(K.ANT_CAPACITY * RECORD_BYTES));
      for (let i = 0; i < 2; i++) surfPool.push(new ArrayBuffer(K.SURFACE_CELLS * 4));
      engine.readSummary(summary);
      post({ type: 'ready', width: K.SURFACE_W, height: K.SURFACE_H, capacity: K.ANT_CAPACITY, entranceX: summary.entranceX, entranceY: summary.entranceY });
      last = performance.now();
      loop();
      break;
    }
    case 'setSpeed': speed = m.speed; break;
    case 'setPaused': paused = m.paused; acc = 0; break;
    case 'command': engine?.enqueue({ ...m.command, tick: engine.tick }); break;
    case 'query': post({ type: 'ant', info: engine ? engine.queryAnt(m.slot) : null }); break;
    case 'returnSnapshot': snapPool.push(m.buffer); break;
    case 'returnSurface': surfPool.push(m.buffer); break;
  }
};
