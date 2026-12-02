// Every word the keeper reads is built here from engine codes. The engine emits numbers only.
import { CARRY_PROTEIN, CARRY_SUGAR, K, S_LOAD, S_OUT, S_RETURN, type AntInfo } from '@anthill/engine';

const CM_PER_CELL = 0.4;

export function distanceText(cells: number): string {
  const cm = Math.round(cells * CM_PER_CELL);
  return cm < 1 ? 'at the entrance' : `${cm} cm from the nest`;
}

export function antSentence(a: AntInfo): string {
  const where = distanceText(a.distance);
  if (a.state === S_LOAD) return `Loading up at a food source, ${where}.`;
  if (a.state === S_RETURN) {
    if (a.carry === CARRY_SUGAR) return `Carrying sugar home and marking the way, ${where}.`;
    if (a.carry === CARRY_PROTEIN) return `Carrying a piece of insect home and marking the way, ${where}.`;
    return `Heading home with nothing, ${where}.`;
  }
  if (a.state === S_OUT) return a.hasSite ? `Going back to food she remembers, ${where}.` : `Scouting for food, ${where}.`;
  return 'Resting inside the nest.';
}

export function antRole(a: AntInfo): string {
  return a.trips === 0 ? 'Forager. No loads yet.' : `Forager. ${a.trips} ${a.trips === 1 ? 'load' : 'loads'} carried.`;
}

export function clockText(tick: number): { day: number; time: string; night: boolean } {
  const day = Math.floor(tick / K.TICKS_PER_DAY) + 1, minutes = Math.floor((tick % K.TICKS_PER_DAY) / 5);
  const hh = Math.floor(minutes / 60), mm = minutes % 60;
  return { day, time: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, night: hh < 6 || hh >= 20 };
}

export const copy = {
  colonyName: 'Ember Hollow',
  waking: 'Waking the colony',
  workers: 'Workers', outside: 'Outside', sugar: 'Sugar', protein: 'Protein',
  natural: 'Natural', trails: 'Trails', lens: 'Lens',
  pause: 'Pause', play: 'Play', follow: 'Follow', following: 'Following', close: 'Close',
  tools: 'Tools', feedSugar: 'Sugar', feedInsect: 'Insect', wipe: 'Wipe', done: 'Done',
  wild: 'Wild colony', tended: 'Tended colony',
  placingSugar: 'Placing a sugar drop. Tap the ground.',
  placingInsect: 'Placing a dead insect. Tap the ground.',
  wiping: 'Wiping scent. Tap a trail.',
  firstFood: 'The first food has reached the nest.',
  wildConfirm: 'Using a tool ends Wild status for this colony. This cannot be undone.',
  useTool: 'Use tool', cancel: 'Cancel',
  noWebgl: 'Your browser cannot draw the world: WebGL 2 is unavailable.',
  tooSmall: 'ANTHILL needs a little more room.',
} as const;
