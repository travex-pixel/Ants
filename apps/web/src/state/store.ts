// Interface state and the colony summary (updated twice a second). Per-frame data never comes here.
import type { AntInfo, Summary } from '@anthill/engine';
import { create } from 'zustand';

export type LayoutMode = 'compact' | 'landscape' | 'medium' | 'expanded' | 'wide';
export type Tool = 'none' | 'sugar' | 'insect' | 'wipe';

export interface UiState {
  ready: boolean;
  mode: LayoutMode;
  summary: Summary | null;
  tickMs: number;
  speed: number;
  paused: boolean;
  lens: 0 | 1;
  tool: Tool;
  toolsOpen: boolean;
  tended: boolean;
  selected: AntInfo | null;
  following: boolean;
  bulletin: string | null;
  /** First-minute sequence: -1 done, 0 title, 1 to 6 coach lines driven by real colony events. */
  intro: number;
  chromeHidden: boolean;
  confirm: boolean;
  narrow: boolean;
  set(patch: Partial<UiState>): void;
}

export const useUi = create<UiState>((set) => ({
  ready: false, mode: 'expanded', summary: null, tickMs: 0, speed: 1, paused: false, lens: 0, tool: 'none',
  toolsOpen: false, tended: false, selected: null, following: false, bulletin: null, intro: -1, chromeHidden: false, confirm: false, narrow: false,
  set: (patch) => set(patch),
}));

/** Layout mode from the visual viewport: width and height are both inputs (blueprint tab B). */
export function layoutMode(w: number, h: number): LayoutMode {
  if (h < 500) return 'landscape';
  if (w < 600) return 'compact';
  if (w < 1024) return 'medium';
  if (w < 1600) return 'expanded';
  return 'wide';
}
