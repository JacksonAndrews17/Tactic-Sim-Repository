import { describe, expect, it } from 'vitest';
import {
  applyBoardPick, createCareer, decideLoanReturn, januaryBoard, januaryWindow, loansDue, releasePlayers, simulateFirstHalf, simulateSecondHalf, startNextSeason, startSummer,
} from '../../src/engine/career';
import { isGoalkeeper } from '../../src/engine/players';
import { humanClub } from '../../src/engine/season';
import { MAX_SQUAD, suggestRelease } from '../../src/engine/squadRules';

/**
 * Players you loan out come back the next summer, and you decide: bring him back, loan him again,
 * or release him (docs/DEVIATIONS.md D21).
 */
describe('players out on loan', () => {
  const c = createCareer('R6', { quick: true });
  const h = () => humanClub(c);
  const inSquad = (id: string) => h().squad.some((p) => p.id === id);
  simulateFirstHalf(c);
  januaryWindow(c);
  while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(h())!.id]);
  const out = h().squad.filter((p) => !isGoalkeeper(p) && !p.tags.includes('LOAN')).slice(-3);
  for (const p of out) p.contractYears = 3;
  const ids = out.map((p) => p.id);
  const agesBefore = out.map((p) => p.age);
  const loanMoves = releasePlayers(c, ids, true);
  const afterLoan = { inSquad: ids.map(inSquad), spells: (c.loansOut ?? []).map((l) => ({ id: l.player.id, backSeason: l.backSeason, due: l.due })) };
  januaryBoard(c, 30);
  simulateSecondHalf(c);

  it('a loaned player leaves the 25 but stays on record, due back this summer', () => {
    expect(loanMoves.map((m) => m.reason)).toEqual(['Loaned out (squad cap)', 'Loaned out (squad cap)', 'Loaned out (squad cap)']);
    expect(afterLoan.inSquad).toEqual([false, false, false]);
    expect(afterLoan.spells).toEqual(ids.map((id) => ({ id, backSeason: 1, due: false })));
  });

  it('in the summer he is due back, older, and you decide after the board pick', () => {
    expect(c.careerOver).toBeFalsy();
    startSummer(c);
    expect(loansDue(c).map((l) => l.player.id)).toEqual(ids);
    expect(ids.some(inSquad)).toBe(false);
    loansDue(c).forEach((l, i) => expect(l.player.age).toBeGreaterThan(agesBefore[i] + 0.3));
    expect(() => decideLoanReturn(c, ids[0], 'return')).toThrow(/board option/);
    const pick = c.boardOptions.find((o) => o.id !== 'keep-star')!;
    applyBoardPick(c, pick.id, pick.needsPosition ? { positions: ['CB', 'ST'] } : {});
    expect(() => startNextSeason(c, 30)).toThrow(/back from loan/);

    // bring him back: he rejoins the 25 as a recorded arrival, and the cap check follows
    const size = h().squad.length;
    const back = decideLoanReturn(c, ids[0], 'return')!;
    expect(back.kind).toBe('arrival');
    expect(back.reason).toBe('Back from loan');
    expect(inSquad(ids[0])).toBe(true);
    expect(h().squad.length).toBe(size + 1);
    expect(c.pendingRelease).toBe(Math.max(0, h().squad.length - MAX_SQUAD));

    // loan him again: away until next summer
    expect(decideLoanReturn(c, ids[1], 'loan')).toBeNull();
    expect(c.loansOut!.find((l) => l.player.id === ids[1])).toMatchObject({ backSeason: 2, due: false });

    // release him: gone, recorded
    expect(decideLoanReturn(c, ids[2], 'release')!.reason).toBe('Released after his loan');
    expect(c.loansOut!.some((l) => l.player.id === ids[2])).toBe(false);
    expect(() => decideLoanReturn(c, ids[2], 'return')).toThrow();

    while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(h())!.id]);
    startNextSeason(c, 30);
    expect(c.season).toBe(2);
    expect(c.loansOut!.map((l) => l.player.id)).toEqual([ids[1]]);
    expect(inSquad(ids[1])).toBe(false);
  });
});
