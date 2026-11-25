import { describe, expect, it } from 'vitest';
import { createCareer } from '../../src/engine/career';
import { humanClub } from '../../src/engine/season';
import { cloneTactic } from '../../src/engine/tactics';
import { bestIndex, compareSections } from '../../src/ui/compare';

/** The tactic comparison is a straight render of these rows (docs/DEVIATIONS.md D19). */
describe('tactic comparison rows', () => {
  const career = createCareer('compare-unit', { quick: true });
  const club = humanClub(career);
  const a = club.tactics[0];
  const name = (id: string) => club.squad.find((p) => p.id === id)?.name ?? 'Unknown';

  it('has one value per tactic in every row, unique row ids, and no differences between copies', () => {
    const rows = compareSections([a, cloneTactic(a), cloneTactic(a)], name).flatMap((s) => s.rows);
    expect(rows.length).toBeGreaterThan(40);
    expect(rows.every((r) => r.values.length === 3)).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(rows.filter((r) => r.differs)).toEqual([]);
  });

  it('flags exactly the settings that changed', () => {
    const b = cloneTactic(a);
    b.sliders.directness = a.sliders.directness > 0.5 ? 0.1 : 0.9;
    b.setPieces.corners = a.setPieces.corners === 'short' ? 'near' : 'short';
    b.situational.leadFrom = a.situational.leadFrom === 60 ? 80 : 60;
    const differs = compareSections([a, b], name).flatMap((s) => s.rows).filter((r) => r.differs).map((r) => r.id);
    expect(differs.sort()).toEqual(['corners', 'directness', 'lead']);
  });

  it('marks a best rating only when one tactic is ahead', () => {
    expect(bestIndex([0.1, 0.3, 0.2])).toBe(1);
    expect(bestIndex([0.3, 0.3, 0.2])).toBe(-1);
    expect(bestIndex([0.3])).toBe(-1);
  });
});
