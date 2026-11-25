import { describe, expect, it } from 'vitest';
import { simulateLeagueSeasons, teamFromStrength, templateLeague } from '../../src/engine/labs';
import { simulateMatch } from '../../src/engine/match';
import { Rng } from '../../src/engine/rng';
import { ATT_KEYS, type PhaseRatings } from '../../src/engine/types';
import { REAL_CURVE, curveByPosition, fmt, rmse } from './helpers';

/** docs/08 section 5, items 1 and 2, on a template-strength league (engine level, before players). */
describe('league calibration (template league)', () => {
  it('item 1: 300 seasons reproduce real Premier League numbers', () => {
    const all: number[][] = [];
    let gh = 0, ga = 0, shots = 0, draws = 0, matches = 0;
    for (let L = 0; L < 6; L++) {
      const { teams } = templateLeague(`calib-league-${L}`);
      const r = simulateLeagueSeasons(teams, 50, `calib-seasons-${L}`);
      all.push(...r.points);
      gh += r.goalsHome; ga += r.goalsAway; shots += r.shots; draws += r.draws; matches += r.matches;
    }
    const curve = curveByPosition(all);
    const err = rmse(curve, REAL_CURVE);
    const maxOff = Math.max(...curve.map((v, i) => Math.abs(v - REAL_CURVE[i])));
    const drawRate = draws / matches;
    const gpg = (gh + ga) / matches;
    const spt = shots / (2 * matches);
    const gps = (gh + ga) / shots;
    const homeMult = gh / ga;
    console.log(`seasons ${all.length}\nsim  ${fmt(curve)}\nreal ${fmt(REAL_CURVE)}\nRMSE ${err.toFixed(2)} max off ${maxOff.toFixed(2)} ` +
      `draw ${(drawRate * 100).toFixed(1)}% gpg ${gpg.toFixed(2)} shots/team ${spt.toFixed(2)} goals/shot ${gps.toFixed(3)} home x${homeMult.toFixed(3)}`);
    expect(all.length).toBe(300);
    expect(err).toBeLessThan(2.0);
    expect(maxOff).toBeLessThanOrEqual(4.5);
    expect(drawRate).toBeGreaterThanOrEqual(0.215);
    expect(drawRate).toBeLessThanOrEqual(0.255);
    expect(gpg).toBeGreaterThanOrEqual(2.7);
    expect(gpg).toBeLessThanOrEqual(3.0);
    expect(spt).toBeGreaterThanOrEqual(12.0);
    expect(spt).toBeLessThanOrEqual(13.5);
    expect(gps).toBeGreaterThanOrEqual(0.1);
    expect(gps).toBeLessThanOrEqual(0.125);
    expect(homeMult).toBeGreaterThanOrEqual(1.15);
    expect(homeMult).toBeLessThanOrEqual(1.3);
  });

  it('item 2: strength response slopes', () => {
    const N = 60000;
    const a = teamFromStrength(0);
    const out: { shots: number; conv: number }[] = [];
    for (const x of [-0.25, 0.25]) {
      const tilt: Partial<PhaseRatings> = {};
      for (const k of ATT_KEYS) tilt[k] = x;
      const h = teamFromStrength(0, { tilt });
      const rng = new Rng('slope');
      let sh = 0, g = 0;
      for (let i = 0; i < N; i++) {
        const m = simulateMatch(h, a, rng);
        sh += m.shots[0]; g += m.goals[0];
      }
      out.push({ shots: sh / N, conv: g / sh });
    }
    const vol = Math.log(out[1].shots / out[0].shots) / 0.5;
    const qual = Math.log(out[1].conv / out[0].conv) / 0.5;
    console.log(`log-shots slope ${vol.toFixed(3)}, log-conversion slope ${qual.toFixed(3)}`);
    expect(vol).toBeGreaterThanOrEqual(0.4);
    expect(vol).toBeLessThanOrEqual(0.6);
    expect(qual).toBeGreaterThanOrEqual(0.4);
    expect(qual).toBeLessThanOrEqual(0.6);
  });
});
