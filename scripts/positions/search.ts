/**
 * The deterministic coordinate search shared by exploit-bound.ts and the analysis: random restarts
 * from a squad's best preset anchors, then coordinate ascent on J . ratings (no simulation).
 */
import type { Club, Tactic } from '../../src/engine/model';
import { clampPoint, type Point } from '../../src/engine/positions';
import { Rng } from '../../src/engine/rng';
import { validateRoles } from '../../src/engine/tactics';
import type { Norm } from '../../src/engine/league';
import { presetCandidates, presetCoords, ratingsOf, value } from './squads';

export const ANCHORS = 6, RESTARTS = 8, STEPS = [12, 6, 3, 1.5, 0.75];
export const SEARCH = { ANCHORS, RESTARTS, STEPS };

export interface Coords { ip: Point[]; oop: Point[] }
export interface SquadResult {
  profile: string;
  preset: { name: string; ip: string; oop: string; value: number };
  best: { anchor: string; value: number; gain: number; coords: Coords; ipShape: string; oopShape: string; slots: Tactic['slots'] };
  evals: number;
}

export function search(club: Club, norm: Norm, lambda: number, seed: string): SquadResult {
  const cands = presetCandidates(club, norm).map((t) => ({ t, v: value(ratingsOf(club, t, norm, lambda)) })).sort((a, b) => b.v - a.v);
  const best0 = cands[0];
  const rng = new Rng(seed);
  let evals = 0;
  let best = { anchor: best0.t.name, v: best0.v, t: best0.t, coords: presetCoords(best0.t) };
  // distinct anchors: the best candidate per shape pair
  const seen = new Set<string>();
  const anchors = cands.filter((c) => { const k = `${c.t.ipShape}|${c.t.oopShape}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, ANCHORS);
  for (const a of anchors) {
    const evalAt = (c: Coords): number => {
      evals++;
      const t: Tactic = { ...a.t, slots: a.t.slots.map((s) => ({ ...s })), positions: { ip: c.ip, oop: c.oop } };
      validateRoles(t, club.squad, norm.pop);
      return value(ratingsOf(club, t, norm, lambda));
    };
    for (let r = 0; r < RESTARTS; r++) {
      const start = presetCoords(a.t);
      let cur: Coords = r === 0 ? start : {
        ip: start.ip.map((p, i) => clampPoint(i, { x: p.x + rng.normal(0, i ? 12 : 3), y: p.y + rng.normal(0, i ? 12 : 3) })),
        oop: start.oop.map((p, i) => clampPoint(i, { x: p.x + rng.normal(0, i ? 12 : 3), y: p.y + rng.normal(0, i ? 12 : 3) })),
      };
      let v = evalAt(cur);
      for (const step of STEPS) {
        for (let pass = 0; pass < 20; pass++) {
          let improved = false;
          for (const side of ['ip', 'oop'] as const) {
            for (let slot = 0; slot < 11; slot++) {
              for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
                const p = cur[side][slot];
                const q = clampPoint(slot, { x: p.x + dx, y: p.y + dy });
                if (q.x === p.x && q.y === p.y) continue;
                const next: Coords = { ...cur, [side]: cur[side].map((x, i) => (i === slot ? q : x)) };
                const nv = evalAt(next);
                if (nv > v + 1e-12) { v = nv; cur = next; improved = true; }
              }
            }
          }
          if (!improved) break;
        }
      }
      if (v > best.v) best = { anchor: a.t.name, v, t: a.t, coords: cur };
    }
  }
  const t: Tactic = { ...best.t, slots: best.t.slots.map((s) => ({ ...s })), positions: best.coords };
  validateRoles(t, club.squad, norm.pop);
  return {
    profile: club.profile,
    preset: { name: best0.t.name, ip: best0.t.ipShape, oop: best0.t.oopShape, value: best0.v },
    best: { anchor: best.anchor, value: best.v, gain: best.v - best0.v, coords: best.coords, ipShape: t.ipShape, oopShape: t.oopShape, slots: t.slots },
    evals,
  };
}

