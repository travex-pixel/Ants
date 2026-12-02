// Message types shared by the worker host and the main thread. Bulk data travels as
// transferred buffers that are handed back and reused, so nothing is copied or queued.
import type { AntInfo, Summary } from '@anthill/engine';

export type KeeperCommand =
  | { type: 'place'; kind: 'sugar' | 'insect'; x: number; y: number }
  | { type: 'wipe'; x: number; y: number; radius: number };

export type ToWorker =
  | { type: 'init'; seed: number; workers: number }
  | { type: 'setSpeed'; speed: number }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'command'; command: KeeperCommand }
  | { type: 'query'; slot: number }
  | { type: 'returnSnapshot'; buffer: ArrayBuffer }
  | { type: 'returnSurface'; buffer: ArrayBuffer };

export type FromWorker =
  | { type: 'ready'; width: number; height: number; capacity: number; entranceX: number; entranceY: number }
  | { type: 'snapshot'; tick: number; count: number; buffer: ArrayBuffer }
  | { type: 'surface'; buffer: ArrayBuffer }
  | { type: 'summary'; summary: Summary; tickMs: number; speed: number; paused: boolean }
  | { type: 'ant'; info: AntInfo | null };

export const SNAPSHOT_RECORD_BYTES = 12;
