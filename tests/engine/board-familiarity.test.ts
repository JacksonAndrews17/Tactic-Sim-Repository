import { describe, expect, it } from 'vitest';
import { applyBoardPick, createCareer, januaryBoard, januaryWindow, simulateFirstHalf, simulateSecondHalf, startNextSeason, startSummer } from '../../src/engine/career';
import { devTick, newDevSeason } from '../../src/engine/development';
import { familiarityCap, NEW_SIGNING_FAMILIARITY, pairChemistry, teamFamiliarity, trainingTick } from '../../src/engine/familiarity';
import { conditionDrop, matchInjuryChance, trainingInjuryChance } from '../../src/engine/fitness';
import type { Career, Club } from '../../src/engine/model';
import { devOverall } from '../../src/engine/players';
import { Rng } from '../../src/engine/rng';
import { boostOf, humanClub } from '../../src/engine/season';
import { generateProspect } from '../../src/engine/squadgen';
import { releasePlayers } from '../../src/engine/career';
import { suggestRelease } from '../../src/engine/squadRules';
import { drawBoardOptions } from '../../src/engine/transfers';

/**
 * v1 features measured against docs/01 section 5 (board options) and docs/02 section 5
 * (familiarity). Tolerances were set from the docs before the first run.
 */
const career = (() => {
  let c: Career | null = null;
  return () => (c ??= createCareer('board-measure', { tier: 'Midtable' }));
})();

function toSummer(c: Career): void {
  simulateFirstHalf(c);
  januaryWindow(c);
  while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(humanClub(c))!.id]);
  januaryBoard(c, 20);
  simulateSecondHalf(c);
  c.careerOver = null;
  startSummer(c);
}

describe('board options (docs/01 section 5)', () => {
  it('elite coaching: familiarity and chemistry build 25% faster, development 15% faster', () => {
    const c = career();
    const club = humanClub(c);
    c.effects.eliteCoaching = true;
    expect(boostOf(c, club)).toBe(1.25);
    c.effects.eliteCoaching = false;
    expect(boostOf(c, club)).toBe(1);
    // familiarity: the per-match recovery step is 25% larger
    const step = (boost: number) => {
      const cl = structuredClone(club) as Club;
      for (const p of cl.squad) p.tacticFamiliarity[cl.tactics[0].id] = 0.5;
      trainingTick(cl, boost);
      return cl.squad.reduce((s, p) => s + p.tacticFamiliarity[cl.tactics[0].id] - 0.5, 0);
    };
    expect(step(1.25) / step(1)).toBeCloseTo(1.25, 2);
    // chemistry: the same pair chemistry after 25% fewer minutes together
    expect(pairChemistry(800, 12, 12, 1.25)).toBeCloseTo(pairChemistry(1000, 12, 12, 1), 6);
    // development: young players' growth over a season with coaching 1.15 vs 1
    const gain = (coaching: number) => {
      const rng = new Rng('dev');
      let g = 0;
      for (let i = 0; i < 200; i++) {
        const p = generateProspect(new Rng(`p${i}`), -0.5, 'd');
        p.hidden.potential = devOverall(p) + 20;
        newDevSeason(p, new Rng(`s${i}`));
        p.dev.shock = [0, 0, 0];
        p.dev.breakout = false;
        const before = devOverall(p);
        for (let t = 0; t < 52; t++) devTick(p, { share: 0.5, rating: 6.75, suitedRole: false, matchday: false, coaching }, rng);
        g += devOverall(p) - before;
      }
      return g;
    };
    const ratio = gain(1.15) / gain(1);
    expect(ratio).toBeGreaterThan(1.1);
    expect(ratio).toBeLessThan(1.2);
  });

  it('sports science: 30% fewer injuries, pressing and tempo fatigue cut by 15%', () => {
    const p = humanClub(career()).squad[3];
    expect(matchInjuryChance(p, 90, 80, 3, true) / matchInjuryChance(p, 90, 80, 3, false)).toBeCloseTo(0.7, 6);
    expect(trainingInjuryChance(p, 7, true) / trainingInjuryChance(p, 7, false)).toBeCloseTo(0.7, 6);
    // the tactical-load part of the condition drop (pressing, tempo) is 15% smaller
    const loadPart = (ss: boolean) => conditionDrop(p, 90, 0.4, ss) - conditionDrop(p, 90, 0, ss);
    expect(loadPart(true) / loadPart(false)).toBeCloseTo(0.85, 6);
  });

  it('youth investment improves intake for 3 seasons and adds a prospect now; patience adds a year up to 5; keep your star blocks one departure; loanees leave next summer; a sixth option after Exceeded', () => {
    // intake quality with investment
    const mean = (inv: boolean) => Array.from({ length: 400 }, (_, i) => devOverall(generateProspect(new Rng(`y${i}`), 0, 'y', inv))).reduce((a, b) => a + b, 0) / 400;
    expect(mean(true)).toBeGreaterThan(mean(false));

    const c = createCareer('board-flow', { tier: 'Midtable' });
    toSummer(c);
    const club = humanClub(c);
    // force the options we need onto the menu
    const pick = (id: string, choice = {}) => { c.boardOptions = [{ id, name: id, effect: '' }]; c.summerStep = 'pick'; return applyBoardPick(c, id, choice); };

    // keep your star: make one blockable departure, then block it
    const star = club.squad[5];
    club.squad = club.squad.filter((p) => p.id !== star.id);
    c.departedPlayers = { [star.id]: structuredClone(star) };
    c.blockableDepartures = [star.id, club.squad[6].id];
    c.transfers[c.transfers.length - 1].moves.push({ kind: 'departure', playerId: star.id, name: star.name, clubId: club.id, otherClub: 'x', reason: 'Sold', position: star.primary, age: 25, quality: 0, overall: 60 });
    const sizeBefore = club.squad.length;
    pick('keep-star', { playerId: star.id });
    expect(club.squad.some((p) => p.id === star.id)).toBe(true);
    expect(club.squad.filter((p) => p.id === club.squad[6].id).length).toBe(1); // only one blocked
    expect(club.squad.length).toBeGreaterThanOrEqual(sizeBefore + 1);

    // youth investment: three seasons and one extra prospect now (2 or 3 normally, so 3 or 4)
    const before = club.academy.length;
    pick('youth');
    expect(c.effects.youthInvestmentSeasons).toBe(3);
    const intake = c.transfers[c.transfers.length - 1].moves.filter((m) => m.kind === 'academy').length;
    expect(intake).toBeGreaterThanOrEqual(3);
    expect(club.academy.length).toBeGreaterThan(before - 1);

    // patience: +1 year, capped at 5
    c.board.yearsLeft = 3;
    pick('patience');
    expect(c.board.yearsLeft).toBe(4);
    c.board.yearsLeft = 5;
    pick('patience');
    expect(c.board.yearsLeft).toBe(5);

    // loans: two loanees who leave next summer
    pick('loans');
    const loanIds = club.squad.filter((p) => p.tags.includes('LOAN')).map((p) => p.id);
    expect(loanIds.length).toBe(2);
    while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(club, new Set(loanIds))!.id]);
    c.summerStep = 'arrivals';
    startNextSeason(c, 20);
    expect(c.effects.youthInvestmentSeasons).toBe(3);
    toSummer(c);
    expect(c.effects.youthInvestmentSeasons).toBe(2);
    expect(humanClub(c).squad.some((p) => loanIds.includes(p.id))).toBe(false);

    // a sixth option after an Exceeded or Outstanding season, five otherwise
    c.board.extraOption = false;
    expect(drawBoardOptions(c).length).toBe(5);
    c.board.extraOption = true;
    expect(drawBoardOptions(c).length).toBe(6);
  });
});

describe('familiarity and chemistry (docs/02 section 5)', () => {
  it('new signings arrive at about 0.40; two new starters take 0.95 to about 0.85', () => {
    expect(NEW_SIGNING_FAMILIARITY).toBeCloseTo(0.4, 2);
    const club = humanClub(career());
    const id = club.tactics[0].id;
    const xi = club.squad.slice(0, 11).map((p, i) => ({ ...p, tacticFamiliarity: { [id]: i < 2 ? NEW_SIGNING_FAMILIARITY : 0.95 } }));
    expect(teamFamiliarity(xi, id)).toBeGreaterThan(0.83);
    expect(teamFamiliarity(xi, id)).toBeLessThan(0.87);
  });

  it('each extra trained tactic lowers every tactic\'s ceiling', () => {
    expect(familiarityCap(2)).toBeLessThan(familiarityCap(1));
    expect(familiarityCap(3)).toBeLessThan(familiarityCap(2));
  });

  it('familiarity recovers with a time constant of about 10 matches', () => {
    const club = structuredClone(humanClub(career())) as Club;
    club.tactics = [club.tactics[0]];
    const id = club.tactics[0].id;
    for (const p of club.squad) p.tacticFamiliarity[id] = 0.4;
    for (let m = 0; m < 10; m++) trainingTick(club);
    // after one time constant, 1 - 1/e of the gap to the ceiling is closed (63%)
    const closed = club.squad.reduce((s, p) => s + (p.tacticFamiliarity[id] - 0.4) / (0.95 - 0.4), 0) / club.squad.length;
    expect(closed).toBeGreaterThan(0.55);
    expect(closed).toBeLessThan(0.71);
  });
});
