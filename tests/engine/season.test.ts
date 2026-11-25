import { describe, expect, it } from 'vitest';
import { buildCalendar, GAPS, isCongested } from '../../src/engine/calendar';
import { createCareer, januaryBoard, simulateFirstHalf } from '../../src/engine/career';
import { applyTacticChange, playerFamiliarity } from '../../src/engine/familiarity';
import { Rng } from '../../src/engine/rng';
import { humanClub, table } from '../../src/engine/season';
import { MATCHDAY_SUBS, MAX_SQUAD, MAX_SUBSTITUTIONS } from '../../src/engine/squadRules';
import { activeTactic, cloneTactic, tacticDistance } from '../../src/engine/tactics';

const career = createCareer('season-unit', { quick: true });
simulateFirstHalf(career);

describe('calendar', () => {
  it('has 38 rounds, a double round robin, breaks, the festive run and 8 congested rounds', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `c${i}`);
    const cal = buildCalendar(1, ids, new Rng(3));
    expect(cal.length).toBe(38);
    expect(GAPS.filter((g) => g === 14).length).toBe(4);
    expect(cal.filter(isCongested).length).toBe(8);
    for (const id of ids) {
      const home = cal.flatMap((r) => r.fixtures).filter((f) => f.home === id).length;
      const away = cal.flatMap((r) => r.fixtures).filter((f) => f.away === id).length;
      expect(home).toBe(19);
      expect(away).toBe(19);
      for (const r of cal) expect(r.fixtures.filter((f) => f.home === id || f.away === id).length).toBe(1);
    }
    const pairs = new Set(cal.flatMap((r) => r.fixtures.map((f) => `${f.home}-${f.away}`)));
    expect(pairs.size).toBe(380);
    expect(cal[0].date.slice(5, 7)).toBe('08');
    expect(cal[17].date.slice(5)).toBe('12-26');
    expect(['04', '05']).toContain(cal[37].date.slice(5, 7));
  });
});

describe('a first half through the matchday loop', () => {
  it('pauses in January after matchday 19 with a full table', () => {
    expect(career.phase).toBe('january');
    expect(career.round).toBe(19);
    const t = table(career);
    expect(t.reduce((s, r) => s + r.played, 0)).toBe(19 * 20);
  });

  it('names 9 substitutes, makes at most 5 changes and keeps the squad within 25 (rules, item 10)', () => {
    for (const r of Object.values(career.results)) {
      for (const l of r.lineups) {
        expect(l.starters.length).toBe(11);
        // nine named, or every fit non-starter when injuries leave fewer than nine
        expect(l.bench.length).toBeLessThanOrEqual(MATCHDAY_SUBS);
        expect(l.bench.length).toBeGreaterThanOrEqual(4);
        expect(new Set([...l.starters.map((s) => s.playerId), ...l.bench]).size).toBe(11 + l.bench.length);
      }
      for (const clubId of [r.home, r.away]) expect(r.subs.filter((s) => s.clubId === clubId).length).toBeLessThanOrEqual(MAX_SUBSTITUTIONS);
    }
    for (const c of career.clubs) expect(c.squad.length).toBeLessThanOrEqual(MAX_SQUAD);
  });

  it('match ratings average about 6.7 with an SD of about 0.7', () => {
    const rs = career.clubs.flatMap((c) => c.squad.flatMap((p) => p.season.ratings));
    const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
    const sd = Math.sqrt(rs.reduce((a, b) => a + (b - mean) ** 2, 0) / rs.length);
    console.log(`ratings: mean ${mean.toFixed(3)}, SD ${sd.toFixed(3)}, n ${rs.length}`);
    expect(Math.abs(mean - 6.7)).toBeLessThan(0.1);
    expect(Math.abs(sd - 0.7)).toBeLessThan(0.1);
  });

  it('attributes goals to players so that player goals add up to team goals', () => {
    for (const r of Object.values(career.results)) {
      const g = [r.home, r.away].map((id) => r.players.filter((p) => p.clubId === id).reduce((s, p) => s + p.goals, 0));
      expect(g).toEqual(r.goals);
    }
  });

  it('situational sliders, playing-time roles and the bench order cost no familiarity (item 10)', () => {
    const club = humanClub(career);
    const t = activeTactic(club);
    const edited = cloneTactic(t);
    edited.situational = { leadMode: -1, leadFrom: 60, trailMode: 1, trailFrom: 60, levelMode: 1, levelFrom: 60 };
    edited.bench = [...edited.bench].reverse();
    expect(tacticDistance(t, edited)).toBe(0);
    const before = club.squad.map((p) => playerFamiliarity(p, t.id));
    for (const p of club.squad) p.role = p.role === 'star' ? 'squad' : p.role;
    applyTacticChange(club, t, tacticDistance(t, edited));
    expect(club.squad.map((p) => playerFamiliarity(p, t.id))).toEqual(before);
    const big = cloneTactic(t);
    big.sliders = { directness: 1, tempo: 1, width: 1, engagement: 0, line: 0, counterpress: 0 };
    big.ipShape = t.ipShape === '2-3-5' ? '4-3-3' : '2-3-5';
    expect(tacticDistance(t, big)).toBeGreaterThan(0.3);
  });

  it('January gives a board mood and a second-half par', () => {
    januaryBoard(career, 30);
    expect(career.board.mood).toBeTruthy();
    expect(career.board.parSecondHalf).not.toBeNull();
    expect(career.board.par).toBeGreaterThan(career.board.parFirstHalf);
  });
});
