/**
 * Plain-language descriptions of a placed shape (docs/DEVIATIONS.md D22): an FM-style name from
 * where the outfield players actually stand, and notes on space the shape leaves unguarded.
 * Descriptive only: nothing here feeds the ratings.
 */
import type { Point } from '../engine/positions';
import type { Shape } from '../engine/shapes';

type Stratum = 'D' | 'DM' | 'M' | 'AM' | 'ST';
const STRATA: Stratum[] = ['D', 'DM', 'M', 'AM', 'ST'];

/** The line a player stands in, like the rows of an FM tactics board (wide players sit a row higher). */
function stratum(p: Point): Stratum {
  const wide = Math.abs(p.x - 50) >= 30;
  if (p.y < 28 || (wide && p.y < 40)) return 'D';
  if (!wide && p.y < 35) return 'DM';
  if (wide ? p.y < 48 : p.y < 52) return 'M';
  if (wide ? p.y < 74 : p.y < 58) return 'AM';
  return 'ST';
}

function describe(pts: Point[]): { counts: number[]; dm: boolean; width: '' | 'Wide' | 'Narrow'; lean: '' | 'left' | 'right' } {
  const out = pts.slice(1);
  const counts = STRATA.map((s) => out.filter((p) => stratum(p) === s).length);
  const wide = (s: Stratum) => out.some((p) => stratum(p) === s && Math.abs(p.x - 50) >= 30);
  const width = wide('AM') ? 'Wide' : !wide('M') && !wide('ST') ? 'Narrow' : '';
  const mean = out.reduce((a, p) => a + p.x, 0) / out.length;
  return { counts, dm: counts[1] > 0, width, lean: mean < 42 ? 'left' : mean > 58 ? 'right' : '' };
}

/**
 * The name to show for one phase's shape: the preset's own name while nobody has moved, the
 * preset's name marked "adjusted" while the lines are unchanged, otherwise an FM-style name such as
 * "4-1-4-1 DM Wide" built from the lines the players now stand in.
 */
export function shapeLabel(anchor: Shape, effective: Shape, moved: boolean): string {
  if (!moved) return anchor.name;
  const a = describe(anchor.slots), e = describe(effective.slots);
  const lean = e.lean ? `, leaning ${e.lean}` : '';
  if (a.counts.join() === e.counts.join() && a.width === e.width) return `${anchor.name} (adjusted${lean})`;
  return `${e.counts.filter((n) => n > 0).join('-')}${e.dm ? ' DM' : ''}${e.width ? ` ${e.width}` : ''} (custom${lean})`;
}

/** Space a placed shape leaves unguarded, in plain words. `who` names the player in a slot. */
export function spaceNotes(side: 'ip' | 'oop', pts: Point[], who: (slot: number) => string): string[] {
  const out = pts.map((p, i) => ({ ...p, i })).slice(1);
  const phase = side === 'ip' ? 'In possession' : 'Out of possession';
  const notes: string[] = [];
  const none = (f: (p: Point) => boolean) => !out.some(f);
  if (side === 'oop') {
    if (none((p) => p.x <= 30 && p.y < 60)) notes.push(`${phase} nobody guards the left flank.`);
    if (none((p) => p.x >= 70 && p.y < 60)) notes.push(`${phase} nobody guards the right flank.`);
    if (out.filter((p) => Math.abs(p.x - 50) <= 22 && p.y < 28).length < 2) notes.push(`${phase} fewer than two players protect the middle of your box.`);
    if (none((p) => Math.abs(p.x - 50) < 22 && p.y >= 28 && p.y < 52)) notes.push(`${phase} nobody screens the space in front of your defence.`);
  } else {
    if (none((p) => p.x <= 25 && p.y >= 55)) notes.push(`${phase} nobody gives you width on the left.`);
    if (none((p) => p.x >= 75 && p.y >= 55)) notes.push(`${phase} nobody gives you width on the right.`);
    if (none((p) => Math.abs(p.x - 50) <= 20 && p.y >= 75)) notes.push(`${phase} nobody attacks the box.`);
  }
  const mean = out.reduce((a, p) => a + p.x, 0) / out.length;
  if (Math.abs(mean - 50) > 8) notes.push(`${phase} your shape leans to the ${mean < 50 ? 'left' : 'right'}, leaving the ${mean < 50 ? 'right' : 'left'} side exposed.`);
  for (let a = 0; a < out.length; a++) {
    for (let b = a + 1; b < out.length; b++) {
      if (Math.hypot(out[a].x - out[b].x, out[a].y - out[b].y) < 4) notes.push(`${phase} ${who(out[a].i)} and ${who(out[b].i)} stand on almost the same spot, so space is left somewhere else.`);
    }
  }
  return notes;
}
