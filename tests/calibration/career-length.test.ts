import { describe, expect, it } from 'vitest';
import { autoCareer } from '../../src/engine/autoplay';

/**
 * Phase E gate (docs/08 section 4): career length under par play has a median of 5 to 7 seasons.
 * Par play = the autopilot manages with the board's own best-fit preset. Measured on the board's
 * years-left rule, as docs/01 section 4 simulated it (relegation set aside: see docs/DEVIATIONS.md D6).
 */
describe('career length (Phase E)', () => {
  it('career length under par play has a median of 5 to 7 seasons (the board rule)', () => {
    const lens: number[] = [];
    const zs: number[] = [];
    for (let k = 0; k < 24; k++) {
      const c = autoCareer(`len-${k}`, 14, { quick: true, parSeasons: 40, boardRuleOnly: true });
      lens.push(c.careerOver ? c.history.length : 15);
      zs.push(...c.history.map((h) => h.z));
    }
    const sorted = [...lens].sort((a, b) => a - b);
    const median = (sorted[11] + sorted[12]) / 2;
    const m = zs.reduce((a, b) => a + b, 0) / zs.length;
    const sd = Math.sqrt(zs.reduce((a, b) => a + (b - m) ** 2, 0) / zs.length);
    console.log(`career lengths ${sorted.join(' ')}; median ${median}; Z under par play: mean ${m.toFixed(2)}, SD ${sd.toFixed(2)} (${zs.length} seasons)`);
    expect(median).toBeGreaterThanOrEqual(5);
    expect(median).toBeLessThanOrEqual(7);
    expect(Math.abs(m)).toBeLessThan(0.35);
  });
});
