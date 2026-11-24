import { describe, expect, it } from 'vitest';
import { createCareer, januaryBoard, simulateFirstHalf, simulateSecondHalf } from '../../src/engine/career';

/** docs/08 section 5, item 9: same seed and inputs give byte-identical career state after a season. */
describe('determinism (item 9)', () => {
  it('two careers from the same seed are byte-identical after a full season', () => {
    const run = () => {
      const c = createCareer('determinism-seed', { quick: true });
      simulateFirstHalf(c);
      januaryBoard(c, 30);
      simulateSecondHalf(c);
      return JSON.stringify(c);
    };
    const a = run();
    const b = run();
    console.log(`career state: ${(a.length / 1e6).toFixed(2)} MB, identical: ${a === b}`);
    expect(a).toBe(b);
    const c = createCareer('determinism-other', { quick: true });
    expect(JSON.stringify(c.clubs[0].squad[0])).not.toBe(JSON.stringify(JSON.parse(a).clubs[0].squad[0]));
  });
});
