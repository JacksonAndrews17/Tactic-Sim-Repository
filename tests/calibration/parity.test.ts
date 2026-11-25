import { describe, expect, it } from 'vitest';
import fixtures from '../../src/engine/calibration/parity_fixtures.json';
import { simulateMatch } from '../../src/engine/match';
import { PROTOTYPE_PARAMS } from '../../src/engine/params';
import { Rng } from '../../src/engine/rng';
import type { EngineTeam, PhaseRatings, StartMinute } from '../../src/engine/types';

type PyTeam = { ratings: Record<string, number>; tactic: Record<string, number>; chemistry: number; familiarity: number; bench_gap: number };

function toTeam(t: PyTeam): EngineTeam {
  const tc = t.tactic;
  return {
    ratings: t.ratings as unknown as PhaseRatings,
    tactic: {
      directness: tc.directness, tempo: tc.tempo, width: tc.width, engagement: tc.engagement, line: tc.line, counterpress: tc.counterpress,
      leadMode: tc.lead_mode, leadFrom: tc.lead_from as StartMinute, trailMode: tc.trail_mode, trailFrom: tc.trail_from as StartMinute,
      levelMode: tc.level_mode, levelFrom: tc.level_from as StartMinute,
    },
    chemistry: t.chemistry, familiarity: t.familiarity, benchGap: t.bench_gap,
  };
}

const N = 40000;
describe('parity with the Python reference engine v0.5', () => {
  it('uses the same parameters', () => {
    expect(PROTOTYPE_PARAMS).toEqual(fixtures.params);
  });
  const rows: string[] = [];
  for (const [name, c] of Object.entries(fixtures.cases)) {
    it(name, () => {
      const h = toTeam(c.home as PyTeam);
      const a = toTeam(c.away as PyTeam);
      const rng = new Rng(`parity:${name}`);
      let hg = 0, ag = 0, hs = 0, as = 0, hx = 0, ax = 0, hw = 0, dr = 0, aw = 0;
      for (let i = 0; i < N; i++) {
        const m = simulateMatch(h, a, rng, PROTOTYPE_PARAMS);
        hg += m.goals[0]; ag += m.goals[1]; hs += m.shots[0]; as += m.shots[1]; hx += m.xg[0]; ax += m.xg[1];
        if (m.goals[0] > m.goals[1]) hw++; else if (m.goals[0] === m.goals[1]) dr++; else aw++;
      }
      const e = c.expected, tol = c.tolerance;
      const got = { hg: hg / N, ag: ag / N, hs: hs / N, as: as / N, hx: hx / N, ax: ax / N, hw: hw / N, dr: dr / N, aw: aw / N };
      rows.push(`${name.padEnd(26)} goals ${got.hg.toFixed(3)}-${got.ag.toFixed(3)} (py ${e.home_goals.toFixed(3)}-${e.away_goals.toFixed(3)}) ` +
        `shots ${got.hs.toFixed(2)}-${got.as.toFixed(2)} (py ${e.home_shots.toFixed(2)}-${e.away_shots.toFixed(2)}) ` +
        `H/D/A ${got.hw.toFixed(3)}/${got.dr.toFixed(3)}/${got.aw.toFixed(3)} (py ${e.home_win.toFixed(3)}/${e.draw.toFixed(3)}/${e.away_win.toFixed(3)})`);
      console.log(rows[rows.length - 1]);
      expect(Math.abs(got.hg - e.home_goals)).toBeLessThanOrEqual(tol.goals_abs);
      expect(Math.abs(got.ag - e.away_goals)).toBeLessThanOrEqual(tol.goals_abs);
      expect(Math.abs(got.hs / e.home_shots - 1)).toBeLessThanOrEqual(tol.shots_rel);
      expect(Math.abs(got.as / e.away_shots - 1)).toBeLessThanOrEqual(tol.shots_rel);
      expect(Math.abs(got.hx / e.home_xg - 1)).toBeLessThanOrEqual(tol.xg_rel);
      expect(Math.abs(got.ax / e.away_xg - 1)).toBeLessThanOrEqual(tol.xg_rel);
      expect(Math.abs(got.hw - e.home_win)).toBeLessThanOrEqual(tol.result_abs);
      expect(Math.abs(got.dr - e.draw)).toBeLessThanOrEqual(tol.result_abs);
      expect(Math.abs(got.aw - e.away_win)).toBeLessThanOrEqual(tol.result_abs);
    });
  }
});
