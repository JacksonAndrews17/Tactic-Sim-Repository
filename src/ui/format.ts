/** Formatting and small derived values for the UI. All numbers come from the engine. */
import { seasonLabel } from '../engine/career';
import type { Career, Club } from '../engine/model';
import { POSITION_LABEL, type Player, type Position } from '../engine/players';

export const f0 = (x: number) => Math.round(x).toString();
export const f1 = (x: number) => x.toFixed(1);
export const f2 = (x: number) => x.toFixed(2);
export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const signed = (x: number, d = 1) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}`;

export function human(c: Career): Club {
  return c.clubs.find((x) => x.id === c.humanId)!;
}
export function clubOf(c: Career, id: string): Club | undefined {
  return c.clubs.find((x) => x.id === id);
}
export function clubName(c: Career, id: string): string {
  return clubOf(c, id)?.name ?? id;
}
export function playerById(c: Career, id: string): Player | undefined {
  for (const club of c.clubs) {
    const p = club.squad.find((x) => x.id === id) ?? club.academy.find((x) => x.id === id);
    if (p) return p;
  }
  return c.departedPlayers?.[id];
}
export function posLabel(p: Position): string {
  return POSITION_LABEL[p];
}
export function positionsOf(p: Player): string {
  const keys = (Object.keys(p.positions) as Position[]).filter((k) => p.positions[k] === 'natural' || p.positions[k] === 'accomplished');
  const ordered = [p.primary, ...keys.filter((k) => k !== p.primary)];
  return ordered.map(posLabel).join(', ');
}
export const PHASE_NAME: Record<Career['phase'], string> = {
  preseason: 'Pre-season', 'first-half': 'First half', january: 'January', 'second-half': 'Second half', review: 'Season review', summer: 'Summer', over: 'Career over',
};
export function seasonName(c: Career): string {
  return seasonLabel(c.season);
}
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
export function stars(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
}
/** Colour scale for 1-20 attributes (neutral to accent). */
export function attrColour(v: number): string {
  const t = Math.max(0, Math.min(1, (v - 4) / 14));
  return `color-mix(in srgb, var(--accent) ${Math.round(t * 55)}%, var(--panel-2))`;
}
export function verdict(gf: number, ga: number, xgf: number, xga: number): string {
  const res = gf > ga ? 'W' : gf === ga ? 'D' : 'L';
  const dx = xgf - xga;
  if (res === 'W' && dx < -0.5) return 'Fortunate';
  if (res === 'L' && dx > 0.5) return 'Unlucky';
  if (res === 'W') return dx > 1 ? 'Dominant' : 'Deserved';
  if (res === 'L') return dx < -1 ? 'Outplayed' : 'Beaten';
  return Math.abs(dx) < 0.4 ? 'Even' : dx > 0 ? 'Frustrating' : 'Hard-earned';
}
