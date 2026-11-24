import { describe, expect, it } from 'vitest';
import { devTick, newDevSeason, MATCHDAY_TICKS, TICKS_PER_YEAR } from '../../src/engine/development';
import { devOverall, groupMean, MENTAL, PHYSICAL, TECHNICAL, type Player } from '../../src/engine/players';
import { Rng } from '../../src/engine/rng';
import { generatePlayer } from '../../src/engine/squadgen';

/**
 * docs/08 section 5, item 8, using src/engine/development.ts with the same synthetic season
 * context as research/progression_model.py (minutes share and match rating drawn per season).
 */
const POSITIONS = ['CB', 'FBL', 'FBR', 'DM', 'CM', 'AM', 'WL', 'WR', 'ST'] as const;

function cohort(n: number, startAge: number, seed: string): Player[] {
  const rng = new Rng(seed);
  return Array.from({ length: n }, () => generatePlayer(rng, { position: rng.pick(POSITIONS), quality: rng.normal(-0.3, 0.45), age: startAge, profile: 'balanced', idPrefix: 'd' }));
}

interface Opts { share?: number; fit?: boolean; rating?: number }
function simulate(players: Player[], seasons: number, seed: string, o: Opts = {}) {
  const rng = new Rng(seed);
  const hist: { overall: number[]; phys: number[]; tech: number[]; ment: number[] }[] = [];
  const snap = () => hist.push({
    overall: players.map(devOverall), phys: players.map((p) => groupMean(p, PHYSICAL)), tech: players.map((p) => groupMean(p, TECHNICAL)), ment: players.map((p) => groupMean(p, MENTAL)),
  });
  snap();
  for (let yr = 0; yr < seasons; yr++) {
    const ovs = players.map(devOverall);
    const meanOv = ovs.reduce((a, b) => a + b, 0) / ovs.length;
    for (const [i, p] of players.entries()) {
      newDevSeason(p, rng);
      const ageTerm = [[17, -0.35], [19, -0.2], [21, -0.05], [23, 0.05], [26, 0.12], [30, 0.08], [33, -0.05], [36, -0.2]] as [number, number][];
      const at = (() => { const a = p.age; if (a <= 17) return -0.35; if (a >= 36) return -0.2; for (let k = 1; k < ageTerm.length; k++) if (a <= ageTerm[k][0]) { const [x0, y0] = ageTerm[k - 1], [x1, y1] = ageTerm[k]; return y0 + ((a - x0) / (x1 - x0)) * (y1 - y0); } return 0; })();
      const share = o.share ?? Math.min(1, Math.max(0, 0.45 + 0.02 * (ovs[i] - meanOv) + at + rng.normal(0, 0.18)));
      const rating = o.rating ?? 6.75 + 0.3 * (share - 0.5) + rng.normal(0, 0.22);
      const suited = o.fit ?? rng.chance(0.5);
      for (let t = 0; t < TICKS_PER_YEAR; t++) devTick(p, { share, rating, suitedRole: suited, matchday: t < MATCHDAY_TICKS, coaching: 1 }, rng);
    }
    snap();
  }
  return hist;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const argmax = (xs: number[]) => xs.indexOf(Math.max(...xs));

describe('progression (item 8)', () => {
  it('peak ages, minutes for the young, late bloom for well-fitting regulars', () => {
    const pl = cohort(2500, 17, 'prog-main');
    const h = simulate(pl, 20, 'prog-run');
    const ages = h.map((_, i) => 17 + i);
    const ov = h.map((x) => mean(x.overall));
    const peakOverall = ages[argmax(ov)];
    const peakPhys = ages[argmax(h.map((x) => mean(x.phys)))];
    const peakTech = ages[argmax(h.map((x) => mean(x.tech)))];
    const peakMent = ages[argmax(h.map((x) => mean(x.ment)))];

    const lo = simulate(cohort(1500, 18, 'prog-y'), 3, 'prog-y-run', { share: 0.1 });
    const hi = simulate(cohort(1500, 18, 'prog-y'), 3, 'prog-y-run', { share: 0.7 });
    const loGain = mean(lo[3].overall) - mean(lo[0].overall);
    const hiGain = mean(hi[3].overall) - mean(hi[0].overall);

    const withFit = simulate(cohort(1500, 29, 'prog-o'), 3, 'prog-o-run', { share: 0.8, fit: true, rating: 7.2 });
    const without = simulate(cohort(1500, 29, 'prog-o'), 3, 'prog-o-run', { share: 0.8, fit: false, rating: 7.2 });
    const fitChange = mean(withFit[3].overall) - mean(withFit[0].overall);
    const noFitChange = mean(without[3].overall) - mean(without[0].overall);
    console.log(`peak ages: overall ${peakOverall}, physical ${peakPhys}, technical ${peakTech}, mental ${peakMent}\n` +
      `mean overall by age: ${ov.map((v, i) => `${ages[i]}:${v.toFixed(1)}`).join(' ')}\n` +
      `18 to 21: 10% minutes ${loGain.toFixed(2)}, 70% minutes ${hiGain.toFixed(2)}\n` +
      `29 to 32 regulars: with a fitting system ${fitChange.toFixed(2)}, without ${noFitChange.toFixed(2)}`);
    expect(peakOverall).toBeGreaterThanOrEqual(26);
    expect(peakOverall).toBeLessThanOrEqual(28);
    expect(peakPhys).toBeGreaterThanOrEqual(24);
    expect(peakPhys).toBeLessThanOrEqual(26);
    expect(hiGain).toBeGreaterThan(loGain);
    expect(fitChange).toBeGreaterThan(noFitChange);
  });
});
