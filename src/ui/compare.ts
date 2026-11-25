/**
 * Rows for the tactic comparison: every setting of every tactic, grouped the way the Tactics screen
 * groups them, one value per tactic. Pure, so the table is a straight render of this.
 */
import { withDefaults, type Instructions } from '../engine/instructions';
import type { OpponentBand, Tactic } from '../engine/model';
import { getRole } from '../engine/roles';
import { getShape } from '../engine/shapes';
import { movedSlots } from '../engine/tactics';
import type { SliderKey } from '../engine/types';

export interface CompareRow { id: string; label: string; values: string[]; differs: boolean }
export interface CompareSection { title: string; rows: CompareRow[] }

export const USE_LABEL: Record<OpponentBand, string> = { all: 'All opponents', stronger: 'Vs stronger', similar: 'Vs similar', weaker: 'Vs weaker' };

const n100 = (v: number) => String(Math.round(v * 100));
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
const CORNERS: Record<string, string> = { near: 'Near post', far: 'Far post', short: 'Short' };
const MARKING: Record<string, string> = { zonal: 'Zonal', man: 'Man', hybrid: 'Hybrid' };

export function compareSections(ts: Tactic[], playerName: (id: string) => string): CompareSection[] {
  const ins = ts.map((t) => withDefaults(t.instructions));
  const row = (id: string, label: string, f: (t: Tactic, i: number) => string): CompareRow => {
    const values = ts.map(f);
    return { id, label, values, differs: values.some((v) => v !== values[0]) };
  };
  const slider = (k: SliderKey, label: string) => row(k, label, (t) => n100(t.sliders[k]));
  const instr = (k: Exclude<keyof Instructions, 'trapSide' | 'offsideTrap'>, label: string) => row(k, label, (_, i) => n100(ins[i][k]));

  return [
    { title: 'Shape', rows: [
      row('use', 'Used against', (t) => USE_LABEL[t.use]),
      row('oopShape', 'Out of possession', (t) => getShape(t.oopShape, 'oop').name),
      row('ipShape', 'In possession', (t) => getShape(t.ipShape, 'ip').name),
      row('movedIp', 'Players moved in possession', (t) => String(movedSlots(t, 'ip').length)),
      row('movedOop', 'Players moved out of possession', (t) => String(movedSlots(t, 'oop').length)),
    ] },
    { title: 'In possession', rows: [
      slider('directness', 'Directness'),
      instr('buildUp', 'Build-up route'),
      slider('tempo', 'Tempo'),
      instr('freedom', 'Creative freedom'),
      slider('width', 'Width'),
      instr('patience', 'Patience in final third'),
      instr('overload', 'Overload side'),
    ] },
    { title: 'Out of possession', rows: [
      slider('engagement', 'Line of engagement'),
      slider('line', 'Defensive line'),
      instr('trap', 'Pressing trap'),
      row('trapSide', 'Trap forces play', (_, i) => (ins[i].trap > 0.02 ? (ins[i].trapSide === 'wide' ? 'Wide' : 'Inside') : 'Off')),
      instr('tackling', 'Tackling'),
      instr('crossEngage', 'Cross engagement'),
      row('offsideTrap', 'Offside trap', (_, i) => (ins[i].offsideTrap ? 'On' : 'Off')),
      row('restart', 'Restarts from deep', (t) => (t.restartPress ? `${n100(t.restartPress.engagement)} / ${n100(t.restartPress.line)} / ${n100(t.restartPress.trap)}` : 'As open play')),
      slider('counterpress', 'Defensive transition'),
    ] },
    { title: 'Set pieces', rows: [
      row('corners', 'Corners', (t) => CORNERS[t.setPieces.corners] ?? t.setPieces.corners),
      row('marking', 'Marking', (t) => MARKING[t.setPieces.marking] ?? t.setPieces.marking),
    ] },
    { title: 'In-game situations', rows: [
      row('lead', 'When leading', (t) => `${signed(t.situational.leadMode)} from ${t.situational.leadFrom}`),
      row('trail', 'When trailing', (t) => `${signed(t.situational.trailMode)} from ${t.situational.trailFrom}`),
      row('level', 'When level', (t) => `${signed(t.situational.levelMode)} from ${t.situational.levelFrom}`),
    ] },
    { title: 'Players and roles', rows: ts[0].slots.flatMap((_, s) => [
      row(`p${s}`, `Slot ${s + 1} player`, (t) => (t.slots[s]?.playerId ? playerName(t.slots[s].playerId!) : 'Empty')),
      row(`ip${s}`, `Slot ${s + 1} in possession`, (t) => getRole(t.slots[s].ipRole).name),
      row(`oop${s}`, `Slot ${s + 1} out of possession`, (t) => getRole(t.slots[s].oopRole).name),
    ]) },
  ];
}

/** Index of the best value in a row of ratings (higher is better), or -1 when they tie. */
export function bestIndex(values: number[]): number {
  if (values.length < 2) return -1;
  const top = Math.max(...values);
  const at = values.flatMap((v, i) => (Math.abs(v - top) < 0.005 ? [i] : []));
  return at.length === 1 ? at[0] : -1;
}
