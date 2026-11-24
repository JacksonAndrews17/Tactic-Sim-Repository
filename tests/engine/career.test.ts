import { describe, expect, it } from 'vitest';
import { gradeFor, januaryMood, tierForRank, yearsAfter, zScore } from '../../src/engine/board';
import {
  applyBoardPick, createCareer, januaryBoard, januaryWindow, promoteAcademyPlayer, releasePlayers, simulateFirstHalf, simulateSecondHalf, startNextSeason, startSummer,
} from '../../src/engine/career';
import { isGoalkeeper } from '../../src/engine/players';
import { humanClub } from '../../src/engine/season';
import { MAX_SQUAD, squadViolations, suggestRelease } from '../../src/engine/squadRules';
import { bandCap, BOARD_POOL } from '../../src/engine/transfers';

describe('board rules (docs/01 sections 3 and 4)', () => {
  it('tiers, Z, grades and years left', () => {
    expect(tierForRank(1).tier).toBe('Title contenders');
    expect(tierForRank(6).tier).toBe('Top 6');
    expect(tierForRank(9).tier).toBe('Upper midtable');
    expect(tierForRank(14).tier).toBe('Midtable');
    expect(tierForRank(15).target).toBe(17);
    expect(zScore(57.3, 50)).toBeCloseTo(1, 5);
    expect(gradeFor(1.5, false)).toBe('Outstanding');
    expect(gradeFor(0.5, false)).toBe('Exceeded');
    expect(gradeFor(-0.25, false)).toBe('Met');
    expect(gradeFor(-1.0, false)).toBe('Below');
    expect(gradeFor(-1.01, false)).toBe('Failed');
    expect(gradeFor(-2, true)).toBe('Exceeded'); // winning the league is at least Exceeded
    expect(yearsAfter(3, 'Outstanding')).toBe(4);
    expect(yearsAfter(5, 'Outstanding')).toBe(5); // cap 5
    expect(yearsAfter(3, 'Met')).toBe(3);
    expect(yearsAfter(3, 'Below')).toBe(2);
    expect(yearsAfter(1, 'Failed')).toBe(-1);
    expect(januaryMood(-2.1, 18).sacked).toBe(true);
    expect(januaryMood(-2.1, 17).sacked).toBe(false);
    expect(januaryMood(-1.9, 20).sacked).toBe(false);
  });
});

describe('a full career season with windows (Phase E)', () => {
  const c = createCareer('career-unit', { quick: true });
  const human = () => humanClub(c);
  simulateFirstHalf(c);
  const jan = januaryWindow(c);
  while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(human())!.id]);
  januaryBoard(c, 30);

  it('January is a small window', () => {
    expect(jan.filter((m) => m.kind === 'arrival').length).toBeLessThanOrEqual(3);
    for (const m of jan.filter((x) => x.kind === 'arrival')) expect(m.quality).toBeLessThanOrEqual(bandCap(c.board.strengthRank) + 0.05);
    for (const club of c.clubs) expect(club.squad.length).toBeLessThanOrEqual(MAX_SQUAD + 1);
  });

  it('runs the summer: departures, board pick, arrivals, academy, 25-man cap with a release choice', () => {
    if (c.careerOver) return;
    simulateSecondHalf(c);
    if (c.careerOver) return;
    const extra = c.board.extraOption;
    startSummer(c);
    expect(c.phase).toBe('summer');
    expect(c.boardOptions.length).toBe(extra ? 6 : 5);
    for (const o of c.boardOptions) expect(BOARD_POOL.map((p) => p.id)).toContain(o.id);
    expect(() => startNextSeason(c)).toThrow();
    const before = human().squad.length;
    const pick = c.boardOptions.find((o) => o.id === 'marquee') ?? c.boardOptions.find((o) => o.id !== 'keep-star')!;
    const moves = applyBoardPick(c, pick.id, pick.id === 'marquee' ? { positions: ['ST'] } : {});
    if (pick.id === 'marquee') {
      const m = moves.find((x) => x.reason.startsWith('Marquee'))!;
      expect(m.position).toBe('ST');
      expect(m.quality).toBeGreaterThan(0.3);
    }
    expect(human().academy.length).toBeGreaterThanOrEqual(2);
    const ids = new Set(human().squad.map((p) => p.id));
    for (const a of human().academy) expect(ids.has(a.id)).toBe(false);
    if (human().squad.length > MAX_SQUAD) {
      expect(c.pendingRelease).toBe(human().squad.length - MAX_SQUAD);
      expect(() => startNextSeason(c, 30)).toThrow();
      while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(human())!.id]);
    }
    expect(human().squad.length).toBeLessThanOrEqual(MAX_SQUAD);
    expect(before).toBeGreaterThan(10);
    if (human().squad.length < MAX_SQUAD && human().academy.length) expect(promoteAcademyPlayer(c, human().academy[0].id)).toBe(true);
    while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(human())!.id]);
    startNextSeason(c, 30);
    expect(c.season).toBe(2);
    expect(c.phase).toBe('preseason');
    for (const club of c.clubs) {
      expect(club.squad.length).toBeLessThanOrEqual(MAX_SQUAD);
      expect(club.squad.filter(isGoalkeeper).length).toBeGreaterThanOrEqual(2);
      expect(squadViolations(club)).toEqual([]);
    }
    expect(c.clubs.filter((x) => x.promoted).length).toBeGreaterThanOrEqual(c.history[0].relegated.includes(c.humanId) ? 2 : 3);
    expect(c.board.par).toBeGreaterThan(10);
    expect(c.history.length).toBe(1);
  });
});
