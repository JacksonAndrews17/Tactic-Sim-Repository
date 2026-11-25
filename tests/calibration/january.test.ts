import { describe, expect, it } from 'vitest';
import { engineTactic } from '../../src/engine/archetypes';
import { famPath, chemPath, profileTeam, seasonPoints } from '../../src/engine/labs';
import { buildLeague, staticEngineTeam } from '../../src/engine/league';
import { familiarityAfter } from '../../src/engine/tactics';
import { RECOVERY_TAU } from '../../src/engine/familiarity';
import { PARAMS, TEMPLATE } from '../../src/engine/params';
import type { EngineTactic } from '../../src/engine/types';

/**
 * docs/08 section 5, item 6 (research/january_lab.py) against a generated real-player league, with
 * the production familiarity rules (convex cost, 10-match recovery).
 */
const league = buildLeague('january-league');
const opps = league.clubs.map((c) => staticEngineTeam(c, c.tactics[0], league.norm, 0.9));
const s = TEMPLATE.true_net_strength_by_rank[9] * PARAMS.rating_scale;
const REPS = 3000;
const NEUTRAL = engineTactic(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
const TECH = { BU: 0.18, PG: 0.12, CR: 0.1, TR: -0.18, RD: -0.18, PR: -0.06 };
const BAD_FOR_TECH = engineTactic(0.85, 0.6, 0.6, 0.5, 0.8, 0.4);
const BEST_TECH = engineTactic(0.15, 0.85, 0.5, 0.5, 0.5, 0.15);

function run(tilt: Record<string, number>, first: EngineTactic, second: EngineTactic, d: number, chemDrop = 0): number {
  const me = profileTeam(s, tilt, 0, first);
  const f0 = d > 0 ? familiarityAfter(0.95, d) : 0.95;
  const tacticPath = [...Array(19).fill(first), ...Array(19).fill(second)];
  return seasonPoints(me, opps, { reps: REPS, seed: 'january', famPath: famPath(f0, 0.95, RECOVERY_TAU), chemPath: chemPath(chemDrop), tacticPath }).points;
}

describe('January (item 6)', () => {
  it('cost rises with distance, an overhaul costs 3 to 6 points, fixing a misfit pays', () => {
    const keep = run({}, NEUTRAL, NEUTRAL, 0);
    const costs = [0.1, 0.25, 0.5, 0.75, 1.0].map((d) => ({ d, cost: keep - run({}, NEUTRAL, NEUTRAL, d) }));
    const keepBad = run(TECH, BAD_FOR_TECH, BAD_FOR_TECH, 0);
    const fix25 = run(TECH, BAD_FOR_TECH, BEST_TECH, 0.25) - keepBad;
    const fix50 = run(TECH, BAD_FOR_TECH, BEST_TECH, 0.5) - keepBad;
    console.log(`costs over the run-in: ${costs.map((x) => `d=${x.d}: ${x.cost.toFixed(2)}`).join(', ')}\nfix a misfit: d=0.25 ${fix25 >= 0 ? '+' : ''}${fix25.toFixed(2)}, d=0.5 ${fix50 >= 0 ? '+' : ''}${fix50.toFixed(2)}`);
    for (let i = 1; i < costs.length; i++) expect(costs[i].cost).toBeGreaterThan(costs[i - 1].cost);
    expect(costs[4].cost).toBeGreaterThanOrEqual(3);
    expect(costs[4].cost).toBeLessThanOrEqual(6);
    expect(fix25).toBeGreaterThan(0);
    expect(fix50).toBeGreaterThan(0);
  });
});
