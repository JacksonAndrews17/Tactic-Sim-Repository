import { describe, expect, it } from 'vitest';
import { applyBoardPick, createCareer, januaryBoard, januaryWindow, releasePlayers, simulateFirstHalf, simulateSecondHalf, startSummer } from '../../src/engine/career';
import { humanClub } from '../../src/engine/season';
import { suggestRelease } from '../../src/engine/squadRules';

/**
 * Your squad only changes through recorded moves, and a summer with targeted scouting signs at least
 * the departures minus one (docs/DEVIATIONS.md D20). Seed R6 is one where players leaving AI clubs
 * used to join your squad unrecorded (three of them), which used up the room the arrivals needed.
 */
describe('summer arrivals', () => {
  const c = createCareer('R6', { quick: true });
  const h = () => humanClub(c);
  simulateFirstHalf(c);
  const beforeJan = new Set(h().squad.map((p) => p.id));
  const jan = januaryWindow(c);
  const janIn = h().squad.filter((p) => !beforeJan.has(p.id)).map((p) => p.id).sort();
  while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(h())!.id]);
  januaryBoard(c, 30);
  simulateSecondHalf(c);

  it('January: every new player in your squad is a recorded arrival', () => {
    expect(janIn).toEqual(jan.filter((m) => m.kind === 'arrival').map((m) => m.playerId).sort());
  });

  it('summer: nobody joins your squad unrecorded, and targeted scouting signs at least departures minus one', () => {
    expect(c.careerOver).toBeFalsy();
    const end = new Set(h().squad.filter((p) => !p.tags.includes('LOAN')).map((p) => p.id));
    expect(end.size).toBeLessThanOrEqual(25);
    startSummer(c);
    expect(h().squad.filter((p) => !end.has(p.id)).map((p) => p.name)).toEqual([]);
    const departures = c.transfers[c.transfers.length - 1].moves.filter((m) => m.kind === 'departure').length;
    expect(departures).toBeGreaterThan(1);
    if (!c.boardOptions.some((o) => o.id === 'scouting')) c.boardOptions.push({ id: 'scouting', name: 'Targeted scouting', effect: '' });
    const arrivals = applyBoardPick(c, 'scouting').filter((m) => m.kind === 'arrival').length;
    expect(arrivals).toBeGreaterThanOrEqual(departures - 1);
  });
});
