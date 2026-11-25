import { describe, expect, it } from 'vitest';
import posJson from '../../src/engine/calibration/positions.json';
import type { Tactic } from '../../src/engine/model';
import { clampPoint, type Point } from '../../src/engine/positions';
import { validateRoles } from '../../src/engine/tactics';
import { exploitLeague, presetCandidates, ratingsOf, value } from '../../scripts/positions/squads';

/**
 * Sandbox positions exploit bound (docs/DEVIATIONS.md D18), deterministic: no simulation beyond
 * building the exploit test's league. The full search is scripts/positions/exploit-bound.ts; this
 * re-checks its stored result against the current engine: for each of the five exploit squads the
 * stored best custom shape beats the best preset by at most +1.5 points of J . ratings, the five
 * shapes differ, and one more pass of small steps around each finds no meaningful gain.
 */
interface Stored {
  profile: string;
  preset: { name: string; value: number };
  custom: { anchor: string; value: number; gain: number; positions: { ip: Point[]; oop: Point[] } };
}
const EB = (posJson as unknown as { exploitBound: { bound: number; squads: Stored[] } }).exploitBound;

const { league, clubs } = exploitLeague();
const norm = league.norm;

describe('sandbox positions: exploit bound', () => {
  it('best custom shape vs best preset: at most +1.5 points per squad, five different shapes, a local optimum', () => {
    expect(EB.squads.length).toBe(5);
    for (const club of clubs) {
      const s = EB.squads.find((x) => x.profile === club.profile)!;
      const cands = presetCandidates(club, norm);
      const best = cands.reduce((a, b) => (value(ratingsOf(club, b, norm)) > value(ratingsOf(club, a, norm)) ? b : a));
      expect(best.name).toBe(s.preset.name);
      const presetValue = value(ratingsOf(club, best, norm));
      const anchor = cands.find((t) => t.name === s.custom.anchor)!;
      const evalAt = (pos: { ip: Point[]; oop: Point[] }) => {
        const t: Tactic = { ...anchor, slots: anchor.slots.map((x) => ({ ...x })), positions: pos };
        validateRoles(t, club.squad, norm.pop);
        return value(ratingsOf(club, t, norm));
      };
      const v = evalAt(s.custom.positions);
      expect(v).toBeCloseTo(s.custom.value, 2); // stored to 3 decimals
      expect(v - presetValue, `${club.profile} custom gain`).toBeLessThanOrEqual(EB.bound);
      // one pass of 0.75-unit steps over every slot, phase and axis
      let bestStep = v;
      for (const side of ['ip', 'oop'] as const) {
        for (let i = 0; i < 11; i++) {
          for (const [dx, dy] of [[0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]]) {
            const pts = s.custom.positions[side].map((q, j) => (j === i ? clampPoint(j, { x: q.x + dx, y: q.y + dy }) : q));
            bestStep = Math.max(bestStep, evalAt({ ...s.custom.positions, [side]: pts }));
          }
        }
      }
      expect(bestStep - v, `${club.profile} local step`).toBeLessThan(0.05);
    }
    const dist = (a: Stored, b: Stored) => (['ip', 'oop'] as const).reduce((t, side) => t + a.custom.positions[side].reduce((u, q, i) => u + Math.hypot(q.x - b.custom.positions[side][i].x, q.y - b.custom.positions[side][i].y), 0), 0) / 22;
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(dist(EB.squads[i], EB.squads[j])).toBeGreaterThan(2);
  });
});
