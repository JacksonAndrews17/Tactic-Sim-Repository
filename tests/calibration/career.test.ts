import { describe, expect, it } from 'vitest';
import { autoSeason } from '../../src/engine/autoplay';
import { createCareer } from '../../src/engine/career';
import { isGoalkeeper } from '../../src/engine/players';
import { squadViolations } from '../../src/engine/squadRules';
import { PHASE_KEYS } from '../../src/engine/types';

/** Phase E gate (docs/08 section 4): a 10-season headless autoplay, and career length under par play. */
describe('career (Phase E)', () => {
  it('a 10-season headless autoplay completes with no errors and the league stays healthy', () => {
    const c = createCareer('autoplay-10', { quick: true });
    const lines: string[] = [];
    for (let s = 0; s < 10; s++) {
      autoSeason(c, { parSeasons: 30, endless: true });
      const pars = Object.values(c.board.parByClub);
      lines.push(`season ${c.season}: par spread ${Math.max(...pars).toFixed(0)} to ${Math.min(...pars).toFixed(0)}, your par ${c.board.par.toFixed(1)}, tier ${c.board.tier}`);
      expect(c.clubs.length).toBe(20);
      expect(new Set(c.clubs.map((x) => x.id)).size).toBe(20);
      for (const club of c.clubs) {
        expect(squadViolations(club)).toEqual([]);
        expect(club.squad.filter(isGoalkeeper).length).toBeGreaterThanOrEqual(2);
      }
      for (const k of PHASE_KEYS) expect(Number.isFinite(c.normalisation.mu[k])).toBe(true);
      // the league keeps a realistic spread (template expected points run 85 to 25)
      expect(Math.max(...pars)).toBeLessThan(100);
      expect(Math.min(...pars)).toBeGreaterThan(12);
    }
    console.log(lines.join('\n'));
    expect(c.history.length).toBe(10);
    expect(c.season).toBe(11);
  });
});
