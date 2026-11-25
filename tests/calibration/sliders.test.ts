import { describe, expect, it } from 'vitest';
import { NEUTRAL_TACTIC } from '../../src/engine/archetypes';
import { seasonPoints, strengthByRank, teamFromStrength, templateLeague } from '../../src/engine/labs';
import { SLIDER_KEYS } from '../../src/engine/types';
import { league, LEVERS, leverGap } from '../../scripts/balance-instructions';

/** docs/08 section 5, item 3: for a neutral squad, each slider's high end minus low end within 1.5 points a season. */
describe('slider balance', () => {
  it('item 3: both ends of every slider are worth about the same to a neutral squad', () => {
    const { teams } = templateLeague('balance-league', { tiltSd: 0.08, chemSd: 0 });
    for (const t of teams) t.chemistry = 0.85;
    const s = strengthByRank()[9];
    const lines: string[] = [];
    for (const key of SLIDER_KEYS) {
      const val = (v: number) => {
        const me = teamFromStrength(s, { tactic: { ...NEUTRAL_TACTIC, [key]: v } });
        return seasonPoints(me, teams, { reps: 1200, seed: 'balance' }).points;
      };
      const hi = val(0.85);
      const lo = val(0.15);
      lines.push(`${key.padEnd(13)} high ${hi.toFixed(2)} low ${lo.toFixed(2)} diff ${(hi - lo).toFixed(2)}`);
      expect(Math.abs(hi - lo)).toBeLessThanOrEqual(1.5);
    }
    console.log(lines.join('\n'));
  });

  it('item 3, extended: both ends of every instruction and of restart pressing are worth about the same', () => {
    const teams = league();
    const lines: string[] = [];
    for (const l of LEVERS) {
      const { hi, lo } = leverGap(l, 1200, teams);
      lines.push(`${l.name.padEnd(13)} high ${hi.toFixed(2)} low ${lo.toFixed(2)} diff ${(hi - lo).toFixed(2)}`);
      expect(Math.abs(hi - lo)).toBeLessThanOrEqual(1.5);
    }
    console.log(lines.join('\n'));
  });
});
