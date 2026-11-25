import { describe, expect, it } from 'vitest';
import { engineTactic } from '../../src/engine/archetypes';
import { profileTeam, seasonPoints } from '../../src/engine/labs';
import { buildLeague, staticEngineTeam } from '../../src/engine/league';
import { PARAMS, TEMPLATE } from '../../src/engine/params';

/** docs/08 section 5, item 5 (research/situational_lab.py) against a generated real-player league. */
const league = buildLeague('situational-league');
const opps = league.clubs.map((c) => staticEngineTeam(c, c.tactics[0], league.norm, 0.9));
const s = TEMPLATE.true_net_strength_by_rank[9] * PARAMS.rating_scale;
const REPS = 1200;
const SQUADS = {
  attack_and_press: { tilt: { CR: 0.15, FN: 0.1, PR: 0.18, BX: -0.15, MB: -0.1, GK: -0.03 }, split: 0.1, tactic: engineTactic(0.45, 0.7, 0.55, 0.85, 0.75, 0.8) },
  solid_defence: { tilt: { BX: 0.15, MB: 0.12, GK: 0.05, PR: -0.12, CR: -0.05 }, split: -0.1, tactic: engineTactic(0.6, 0.45, 0.5, 0.35, 0.35, 0.3) },
};

describe('situational sliders (item 5)', () => {
  it('protecting a lead hurts an attacking, pressing side and does not hurt a solid one', () => {
    const res: Record<string, Record<string, number>> = {};
    for (const [name, cfg] of Object.entries(SQUADS)) {
      res[name] = {};
      for (const [label, mode] of [['protect', -1], ['keep', 0]] as const) {
        const me = profileTeam(s, cfg.tilt, cfg.split, { ...cfg.tactic, leadMode: mode, leadFrom: 70 });
        res[name][label] = seasonPoints(me, opps, { reps: REPS, seed: 'situational' }).points;
      }
    }
    console.log(Object.entries(res).map(([k, v]) => `${k}: protect ${v.protect.toFixed(2)}, keep playing ${v.keep.toFixed(2)} (${(v.protect - v.keep).toFixed(2)})`).join('\n'));
    expect(res.attack_and_press.protect).toBeLessThan(res.attack_and_press.keep);
    expect(res.solid_defence.protect).toBeGreaterThanOrEqual(res.solid_defence.keep - 0.3);
  });
});
