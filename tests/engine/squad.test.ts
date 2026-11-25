import { describe, expect, it } from 'vitest';
import { buildLeague } from '../../src/engine/league';
import { isGoalkeeper, POSITION_GROUP } from '../../src/engine/players';
import { overall, phaseRatings, roleStars } from '../../src/engine/ratings';
import { Rng } from '../../src/engine/rng';
import { getShape } from '../../src/engine/shapes';
import { generatePlayer, generateProspect } from '../../src/engine/squadgen';
import { MAX_SQUAD, squadViolations, suggestRelease, tierCounts } from '../../src/engine/squadRules';
import { activeTactic, xiEntries } from '../../src/engine/tactics';
import { PHASE_KEYS } from '../../src/engine/types';

const league = buildLeague('squad-test', { iterations: 1, parSeasons: 30, fitN: 150 });

describe('squad generation and rules', () => {
  it('generated squads respect the 25 cap, the 11/10/4 split, 2+ goalkeepers and the quotas', () => {
    for (const c of league.clubs) {
      expect(c.squad.length).toBeGreaterThanOrEqual(23);
      expect(c.squad.length).toBeLessThanOrEqual(MAX_SQUAD);
      expect(squadViolations(c)).toEqual([]);
      const tiers = tierCounts(c);
      expect(tiers.starter).toBe(11);
      expect(tiers.substitute).toBe(10);
      expect(tiers.reserve).toBeLessThanOrEqual(4);
      expect(c.squad.filter(isGoalkeeper).length).toBeGreaterThanOrEqual(2);
      const groups = c.squad.map((p) => POSITION_GROUP[p.primary]);
      expect(groups.filter((g) => g === 'GK').length).toBe(3);
      expect(groups.filter((g) => g === 'DEF').length).toBeGreaterThanOrEqual(8);
    }
  });

  it('flags a squad over the cap and an academy player inside the 25', () => {
    const c = structuredClone(league.clubs[3]);
    const rng = new Rng(1);
    while (c.squad.length <= MAX_SQUAD) c.squad.push(generatePlayer(rng, { position: 'CM', quality: 0, age: 24, profile: 'balanced', idPrefix: 'x' }));
    expect(squadViolations(c).some((e) => e.includes('cap'))).toBe(true);
    const kid = generateProspect(rng, 0, 'k');
    c.academy.push(kid);
    c.squad.push(kid);
    expect(squadViolations(c).some((e) => e.includes('academy'))).toBe(true);
    const gkCount = c.squad.filter(isGoalkeeper).length;
    for (let i = 0; i < 30; i++) {
      const r = suggestRelease(c);
      if (!r) break;
      c.squad = c.squad.filter((p) => p.id !== r.id);
      if (c.squad.filter(isGoalkeeper).length < 2) break;
    }
    expect(c.squad.filter(isGoalkeeper).length).toBeGreaterThanOrEqual(Math.min(2, gkCount));
  });

  it('better players give higher phase ratings; out of position costs', () => {
    const best = league.clubs[0];
    const worst = league.clubs[19];
    const rate = (c: typeof best) => {
      const t = activeTactic(c);
      const xi = xiEntries(t, new Map(c.squad.map((p) => [p.id, p]))).map((e) => ({ ...e, condition: 100 }));
      return phaseRatings(xi, t.setPieces, getShape(t.ipShape, 'ip'), league.norm);
    };
    const a = rate(best), b = rate(worst);
    for (const k of PHASE_KEYS) expect(a[k]).toBeGreaterThan(b[k]);
    // put the striker in goal
    const t = activeTactic(best);
    const byId = new Map(best.squad.map((p) => [p.id, p]));
    const xi = xiEntries(t, byId).map((e) => ({ ...e, condition: 100 }));
    const st = xi[10].player;
    const swapped = xi.map((e, i) => (i === 0 ? { ...e, player: st } : i === 10 ? { ...e, player: xi[0].player } : e));
    const r2 = phaseRatings(swapped, t.setPieces, getShape(t.ipShape, 'ip'), league.norm);
    expect(r2.GK).toBeLessThan(a.GK - 0.5);
    expect(r2.FN).toBeLessThan(a.FN);
  });

  it('condition lowers ratings a little', () => {
    const c = league.clubs[9];
    const t = activeTactic(c);
    const byId = new Map(c.squad.map((p) => [p.id, p]));
    const fresh = xiEntries(t, byId).map((e) => ({ ...e, condition: 100 }));
    const tired = fresh.map((e) => ({ ...e, condition: 70 }));
    const a = phaseRatings(fresh, t.setPieces, getShape(t.ipShape, 'ip'), league.norm);
    const b = phaseRatings(tired, t.setPieces, getShape(t.ipShape, 'ip'), league.norm);
    expect(a.BU - b.BU).toBeCloseTo(0.35 * 0.25, 5);
  });

  it('stars and overall behave', () => {
    const c = league.clubs[0];
    const gk = c.squad.find(isGoalkeeper)!;
    expect(roleStars(gk, 'gk', 'GK', league.norm.pop)).toBeGreaterThanOrEqual(2);
    expect(roleStars(gk, 'poacher', 'ST', league.norm.pop)).toBe(1);
    for (const p of c.squad) {
      const o = overall(p);
      expect(o).toBeGreaterThanOrEqual(1);
      expect(o).toBeLessThanOrEqual(100);
    }
    const avgTop = league.clubs[0].squad.reduce((s, p) => s + overall(p), 0) / league.clubs[0].squad.length;
    const avgBottom = league.clubs[19].squad.reduce((s, p) => s + overall(p), 0) / league.clubs[19].squad.length;
    expect(avgTop).toBeGreaterThan(avgBottom + 5);
  });

  it('every AI club has a style, roles for every slot and situational defaults', () => {
    for (const c of league.clubs) {
      const t = activeTactic(c);
      expect(t.slots.filter((s) => s.playerId).length).toBe(11);
      for (const s of t.slots) { expect(s.ipRole).toBeTruthy(); expect(s.oopRole).toBeTruthy(); }
      expect(t.name).toBe(c.style);
      expect(typeof t.situational.leadMode).toBe('number');
    }
  });

  it('generation is deterministic', () => {
    const a = buildLeague('det', { iterations: 1, parSeasons: 10, fitN: 50 });
    const b = buildLeague('det', { iterations: 1, parSeasons: 10, fitN: 50 });
    expect(JSON.stringify(a.clubs.map((c) => c.squad.map((p) => [p.name, p.attrs.passing])))).toBe(JSON.stringify(b.clubs.map((c) => c.squad.map((p) => [p.name, p.attrs.passing]))));
  });
});
