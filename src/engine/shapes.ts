/**
 * Shapes. Every shape has the same 11 canonical slots, so any in-possession shape pairs with any
 * out-of-possession shape of the same back-line family and the same eleven players:
 *   0 GK, 1 left defender lane, 2 left centre-back, 3 right centre-back, 4 right defender lane,
 *   5 holding midfielder, 6 central midfielder, 7 left wide, 8 right wide,
 *   9 flexible (attacking midfielder, second striker, or third centre-back), 10 striker.
 * Coordinates: x 0 (left touchline) to 100, y 0 (own goal line) to 100 (opponent goal line).
 */
import type { Position } from './players';

export interface ShapeSlot {
  pos: Position;
  x: number;
  y: number;
}
export type BackLine = 'back4' | 'back3';
export interface Shape {
  id: string;
  name: string;
  phase: 'ip' | 'oop';
  family: BackLine;
  slots: ShapeSlot[];
  note: string;
}

const s = (pos: Position, x: number, y: number): ShapeSlot => ({ pos, x, y });

export const OOP_SHAPES: Shape[] = [
  {
    id: '4-4-2', name: '4-4-2', phase: 'oop', family: 'back4', note: 'Two banks of four, two forwards to screen the pivot',
    slots: [s('GK', 50, 4), s('FBL', 14, 22), s('CB', 38, 18), s('CB', 62, 18), s('FBR', 86, 22), s('CM', 40, 40), s('CM', 60, 40), s('WL', 14, 42), s('WR', 86, 42), s('ST', 42, 62), s('ST', 58, 64)],
  },
  {
    id: '4-3-3', name: '4-3-3', phase: 'oop', family: 'back4', note: 'Front three press, holding midfielder screens',
    slots: [s('GK', 50, 4), s('FBL', 14, 22), s('CB', 38, 18), s('CB', 62, 18), s('FBR', 86, 22), s('DM', 50, 34), s('CM', 36, 46), s('WL', 18, 62), s('WR', 82, 62), s('CM', 64, 46), s('ST', 50, 70)],
  },
  {
    id: '4-2-3-1', name: '4-2-3-1', phase: 'oop', family: 'back4', note: 'Double pivot, number ten presses the pivot',
    slots: [s('GK', 50, 4), s('FBL', 14, 22), s('CB', 38, 18), s('CB', 62, 18), s('FBR', 86, 22), s('DM', 40, 34), s('DM', 60, 34), s('WL', 16, 50), s('WR', 84, 50), s('AM', 50, 54), s('ST', 50, 68)],
  },
  {
    id: '4-1-4-1', name: '4-1-4-1', phase: 'oop', family: 'back4', note: 'Compact mid block with a single screen',
    slots: [s('GK', 50, 4), s('FBL', 14, 22), s('CB', 38, 18), s('CB', 62, 18), s('FBR', 86, 22), s('DM', 50, 30), s('CM', 38, 44), s('WL', 14, 44), s('WR', 86, 44), s('CM', 62, 44), s('ST', 50, 64)],
  },
  {
    id: '5-4-1', name: '5-4-1', phase: 'oop', family: 'back3', note: 'Low block with five across the back',
    slots: [s('GK', 50, 4), s('WBL', 10, 22), s('CB', 32, 16), s('CB', 68, 16), s('WBR', 90, 22), s('CM', 40, 36), s('CM', 60, 36), s('WL', 16, 40), s('WR', 84, 40), s('CB', 50, 15), s('ST', 50, 60)],
  },
  {
    id: '3-4-3', name: '3-4-3', phase: 'oop', family: 'back3', note: 'Back three with wing-backs, front three press',
    slots: [s('GK', 50, 4), s('WBL', 10, 32), s('CB', 30, 18), s('CB', 70, 18), s('WBR', 90, 32), s('CM', 40, 40), s('CM', 60, 40), s('WL', 22, 62), s('WR', 78, 62), s('CB', 50, 16), s('ST', 50, 68)],
  },
  {
    id: '3-5-2', name: '3-5-2', phase: 'oop', family: 'back3', note: 'Wing-backs drop to make five, three in midfield, two up front',
    slots: [s('GK', 50, 4), s('WBL', 10, 24), s('CB', 30, 16), s('CB', 70, 16), s('WBR', 90, 24), s('DM', 50, 30), s('CM', 66, 40), s('CM', 34, 40), s('ST', 58, 62), s('CB', 50, 15), s('ST', 42, 60)],
  },
  {
    id: '3-2-5b', name: '3-2-5 (wing-backs)', phase: 'oop', family: 'back3', note: 'Wing-backs push up, five press high, three centre-backs cover',
    slots: [s('GK', 50, 4), s('WBL', 10, 56), s('CB', 30, 18), s('CB', 70, 18), s('WBR', 90, 56), s('DM', 42, 34), s('DM', 58, 34), s('AM', 36, 60), s('AM', 64, 60), s('CB', 50, 16), s('ST', 50, 70)],
  },
  {
    id: '4-2-3-1b', name: '4-2-3-1 (back four)', phase: 'oop', family: 'back3', note: 'Left wing-back drops into a back four, middle centre-back steps into the pivot',
    slots: [s('GK', 50, 4), s('FBL', 14, 22), s('CB', 38, 18), s('CB', 62, 18), s('FBR', 86, 22), s('DM', 58, 34), s('AM', 50, 54), s('WL', 16, 50), s('WR', 84, 50), s('DM', 42, 34), s('ST', 50, 68)],
  },
  {
    id: '3-2-5', name: '3-2-5', phase: 'oop', family: 'back4', note: 'Right-back tucks in to make three, five press high',
    slots: [s('GK', 50, 4), s('WBL', 12, 58), s('CB', 30, 18), s('CB', 50, 16), s('CB', 70, 18), s('DM', 40, 36), s('DM', 60, 36), s('AM', 34, 62), s('WR', 88, 60), s('AM', 66, 62), s('ST', 50, 72)],
  },
  {
    id: '2-3-5', name: '2-3-5', phase: 'oop', family: 'back4', note: 'Full-backs step into midfield, five press high, two centre-backs cover',
    slots: [s('GK', 50, 4), s('DM', 34, 36), s('CB', 38, 18), s('CB', 62, 18), s('DM', 66, 36), s('DM', 50, 32), s('AM', 36, 58), s('WL', 12, 60), s('WR', 88, 60), s('AM', 64, 58), s('ST', 50, 70)],
  },
  {
    id: '3-2-4-1', name: '3-2-4-1', phase: 'oop', family: 'back4', note: 'Back three and a box midfield, wingers tuck in to screen',
    slots: [s('GK', 50, 4), s('WBL', 12, 50), s('CB', 30, 18), s('CB', 50, 16), s('CB', 70, 18), s('DM', 40, 34), s('DM', 60, 34), s('AM', 36, 54), s('WR', 88, 52), s('AM', 64, 54), s('ST', 50, 68)],
  },
];

export const IP_SHAPES: Shape[] = [
  {
    id: '4-3-3', name: '4-3-3', phase: 'ip', family: 'back4', note: 'Full-backs hold, four behind the ball',
    slots: [s('GK', 50, 5), s('FBL', 12, 30), s('CB', 38, 22), s('CB', 62, 22), s('FBR', 88, 30), s('DM', 50, 38), s('CM', 36, 54), s('WL', 12, 76), s('WR', 88, 76), s('CM', 64, 56), s('ST', 50, 86)],
  },
  {
    id: '4-2-3-1', name: '4-2-3-1', phase: 'ip', family: 'back4', note: 'Double pivot behind a ten, four behind the ball',
    slots: [s('GK', 50, 5), s('FBL', 12, 32), s('CB', 38, 22), s('CB', 62, 22), s('FBR', 88, 32), s('DM', 40, 40), s('DM', 60, 40), s('WL', 14, 72), s('WR', 86, 72), s('AM', 50, 66), s('ST', 50, 86)],
  },
  {
    id: '3-2-5', name: '3-2-5', phase: 'ip', family: 'back4', note: 'Right-back tucks in, left-back flies, five across the front',
    slots: [s('GK', 50, 5), s('WBL', 8, 72), s('CB', 30, 24), s('CB', 52, 22), s('CB', 74, 26), s('DM', 42, 42), s('DM', 60, 42), s('AM', 34, 72), s('WR', 92, 78), s('AM', 66, 72), s('ST', 50, 86)],
  },
  {
    id: '2-3-5', name: '2-3-5', phase: 'ip', family: 'back4', note: 'Both full-backs invert, two centre-backs alone at the back',
    slots: [s('GK', 50, 5), s('DM', 34, 44), s('CB', 38, 24), s('CB', 62, 24), s('DM', 66, 44), s('DM', 50, 40), s('AM', 36, 70), s('WL', 8, 80), s('WR', 92, 80), s('AM', 64, 70), s('ST', 50, 88)],
  },
  {
    id: '3-2-4-1', name: '3-2-4-1', phase: 'ip', family: 'back4', note: 'Box midfield, wingers inside, three behind the ball',
    slots: [s('GK', 50, 5), s('WBL', 10, 62), s('CB', 30, 24), s('CB', 52, 22), s('CB', 74, 26), s('DM', 40, 42), s('DM', 60, 42), s('AM', 34, 68), s('WR', 90, 66), s('AM', 66, 68), s('ST', 50, 86)],
  },
  {
    id: '3-4-3', name: '3-4-3', phase: 'ip', family: 'back3', note: 'Wing-backs high and wide, three behind the ball',
    slots: [s('GK', 50, 5), s('WBL', 8, 62), s('CB', 30, 24), s('CB', 70, 24), s('WBR', 92, 62), s('CM', 40, 44), s('CM', 60, 44), s('WL', 26, 76), s('WR', 74, 76), s('CB', 50, 22), s('ST', 50, 86)],
  },
  {
    id: '3-2-5b', name: '3-2-5 (wing-backs)', phase: 'ip', family: 'back3', note: 'Wing-backs join a front five, inside forwards tuck in',
    slots: [s('GK', 50, 5), s('WBL', 8, 78), s('CB', 30, 24), s('CB', 70, 24), s('WBR', 92, 78), s('DM', 42, 42), s('DM', 58, 42), s('AM', 36, 72), s('AM', 64, 72), s('CB', 50, 22), s('ST', 50, 88)],
  },
  {
    id: '4-2-3-1b', name: '4-2-3-1 (back four)', phase: 'ip', family: 'back3', note: 'One wing-back drops to make a back four',
    slots: [s('GK', 50, 5), s('WBL', 10, 60), s('CB', 30, 24), s('CB', 54, 22), s('FBR', 84, 30), s('DM', 40, 40), s('DM', 60, 40), s('AM', 30, 70), s('WR', 86, 70), s('CB', 72, 26), s('ST', 50, 86)],
  },
  {
    id: '4-4-2', name: '4-4-2', phase: 'ip', family: 'back4', note: 'Two banks with two strikers, full-backs hold',
    slots: [s('GK', 50, 5), s('FBL', 12, 32), s('CB', 38, 22), s('CB', 62, 22), s('FBR', 88, 32), s('CM', 40, 46), s('CM', 60, 48), s('WL', 12, 64), s('WR', 88, 64), s('ST', 42, 82), s('ST', 58, 84)],
  },
  {
    id: '3-5-2', name: '3-5-2', phase: 'ip', family: 'back3', note: 'Wing-backs give the width, the right wide player becomes a second striker',
    slots: [s('GK', 50, 5), s('WBL', 10, 60), s('CB', 30, 20), s('CB', 70, 20), s('WBR', 90, 60), s('DM', 50, 36), s('CM', 66, 50), s('CM', 34, 50), s('ST', 58, 84), s('CB', 50, 16), s('ST', 42, 82)],
  },
  {
    id: '4-1-4-1', name: '4-1-4-1', phase: 'ip', family: 'back4', note: 'Single pivot, two eights and wingers high, four behind the ball',
    slots: [s('GK', 50, 5), s('FBL', 12, 30), s('CB', 38, 22), s('CB', 62, 22), s('FBR', 88, 30), s('DM', 50, 40), s('CM', 38, 58), s('WL', 12, 72), s('WR', 88, 72), s('CM', 62, 58), s('ST', 50, 86)],
  },
  {
    id: '5-4-1', name: '5-4-1', phase: 'ip', family: 'back3', note: 'Three centre-backs hold, wing-backs step up beside a compact four',
    slots: [s('GK', 50, 5), s('WBL', 10, 44), s('CB', 30, 22), s('CB', 70, 22), s('WBR', 90, 44), s('CM', 40, 48), s('CM', 60, 48), s('WL', 16, 66), s('WR', 84, 66), s('CB', 50, 18), s('ST', 50, 84)],
  },
];

export function getShape(id: string, phase: 'ip' | 'oop'): Shape {
  const list = phase === 'ip' ? IP_SHAPES : OOP_SHAPES;
  return list.find((x) => x.id === id) ?? list[0];
}

export function ipShapesFor(oopId: string): Shape[] {
  const fam = getShape(oopId, 'oop').family;
  return IP_SHAPES.filter((x) => x.family === fam);
}

/** Outfield bodies behind the ball in possession, continuous: each counts clamp((35 - y) / 3, 0, 1). */
export function restDefenceBodies(ip: Shape): number {
  let s = 0;
  for (let i = 1; i < ip.slots.length; i++) s += Math.min(1, Math.max(0, (35 - ip.slots[i].y) / 3));
  return s;
}

/**
 * Rest defence: outfield players behind the ball in possession (docs/DEVIATIONS.md D18), continuous
 * and within the docs' range of 2 to 4 (docs/02 section 2). No preset has a depth between 32 and 35
 * and every preset has 2 to 4 behind the ball, so at every preset this is exactly the number of
 * outfield players at depth 32 or less.
 */
export function restDefenceCount(ip: Shape): number {
  return Math.min(4, Math.max(2, restDefenceBodies(ip)));
}

/** Neighbour pairs (canonical slot indices) for chemistry: centre-backs, full-back and winger, midfield, front line. */
export const NEIGHBOUR_PAIRS: [number, number][] = [
  [0, 2], [0, 3], [2, 3], [1, 2], [3, 4], [2, 9], [3, 9], [1, 7], [4, 8], [5, 6], [5, 9], [6, 9], [2, 5], [3, 6], [7, 10], [8, 10], [9, 10], [7, 9], [8, 9],
];
