import { describe, expect, it } from 'vitest';
import { simulateLeagueSeasons } from '../../src/engine/labs';
import { buildLeague, computePar, staticEngineTeam } from '../../src/engine/league';
import { TEMPLATE } from '../../src/engine/params';
import { REAL_CURVE, curveByPosition, fmt, rmse } from './helpers';

/** Phase C gate: generated leagues (real players, roles, shapes) land on the strength template. */
describe('league generation', () => {
  for (const seed of ['gen-A', 'gen-B']) {
    it(`par by rank within 2 points of the template (${seed}) and real-player league calibration`, () => {
      const r = buildLeague(seed);
      const teams = new Map(r.clubs.map((c) => [c.id, staticEngineTeam(c, c.tactics[0], r.norm, 0.9)]));
      const par = computePar(teams, 300, `${seed}:check`);
      const byRank = r.clubs.map((c) => par[c.id]).sort((a, b) => b - a);
      const dev = byRank.map((x, i) => x - TEMPLATE.expected_points_by_rank[i]);
      console.log(`${seed}: ${r.log.join(' | ')}\npar by rank ${fmt(byRank)}\ntemplate    ${fmt(TEMPLATE.expected_points_by_rank)}\nmax deviation ${Math.max(...dev.map(Math.abs)).toFixed(2)}`);
      expect(Math.max(...dev.map(Math.abs))).toBeLessThanOrEqual(2);

      // calibration item 1 with real players driving the ratings (static XIs, AI styles, AI chemistry)
      const list = r.clubs.map((c) => staticEngineTeam(c, c.tactics[0], r.norm, 0.9));
      const s = simulateLeagueSeasons(list, 300, `${seed}:seasons`);
      const curve = curveByPosition(s.points);
      const gpg = (s.goalsHome + s.goalsAway) / s.matches;
      const draw = s.draws / s.matches;
      const shots = s.shots / (2 * s.matches);
      const conv = (s.goalsHome + s.goalsAway) / s.shots;
      const home = s.goalsHome / s.goalsAway;
      const err = rmse(curve, REAL_CURVE);
      const maxOff = Math.max(...curve.map((v, i) => Math.abs(v - REAL_CURVE[i])));
      console.log(`sim  ${fmt(curve)}\nreal ${fmt(REAL_CURVE)}\nRMSE ${err.toFixed(2)} max off ${maxOff.toFixed(2)} draw ${(draw * 100).toFixed(1)}% gpg ${gpg.toFixed(2)} shots ${shots.toFixed(2)} conv ${conv.toFixed(3)} home x${home.toFixed(3)}`);
      expect(err).toBeLessThan(2.0);
      expect(maxOff).toBeLessThanOrEqual(4.5);
      expect(draw).toBeGreaterThanOrEqual(0.215);
      expect(draw).toBeLessThanOrEqual(0.255);
      expect(gpg).toBeGreaterThanOrEqual(2.7);
      expect(gpg).toBeLessThanOrEqual(3.0);
      expect(shots).toBeGreaterThanOrEqual(12.0);
      expect(shots).toBeLessThanOrEqual(13.5);
      expect(conv).toBeGreaterThanOrEqual(0.1);
      expect(conv).toBeLessThanOrEqual(0.125);
      expect(home).toBeGreaterThanOrEqual(1.15);
      expect(home).toBeLessThanOrEqual(1.3);
    });
  }
});
