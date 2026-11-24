import { describe, expect, it } from 'vitest';
import { Rng, hashString } from '../../src/engine/rng';

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng('career-1');
    const b = new Rng('career-1');
    for (let i = 0; i < 1000; i++) expect(a.nextU32()).toBe(b.nextU32());
  });

  it('matches the xoshiro128** reference sequence for a known state', () => {
    // Reference: state [1, 2, 3, 4] -> first outputs 11520, 0, 5927040, 70819200 (xoshiro128** spec)
    const r = new Rng([1, 2, 3, 4]);
    expect([r.nextU32(), r.nextU32(), r.nextU32(), r.nextU32()]).toEqual([11520, 0, 5927040, 70819200]);
  });

  it('derives independent streams per label', () => {
    const s1 = Rng.derive('seed', 'season', 1);
    const s2 = Rng.derive('seed', 'season', 2);
    const same = Rng.derive('seed', 'season', 1);
    const x1 = s1.nextU32();
    expect(x1).not.toBe(s2.nextU32());
    expect(x1).toBe(same.nextU32());
  });

  it('restores from state', () => {
    const a = new Rng('x');
    a.float();
    const b = new Rng(a.getState());
    expect(a.nextU32()).toBe(b.nextU32());
  });

  it('produces sane distributions', () => {
    const r = new Rng(42);
    const n = 200_000;
    let sum = 0, sq = 0, pois = 0, bin = 0;
    for (let i = 0; i < n; i++) {
      const u = r.float();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      const z = r.normal();
      sum += z; sq += z * z;
      pois += r.poisson(5.25);
      bin += r.binomial(10, 0.3);
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.01);
    expect(Math.abs(sq / n - 1)).toBeLessThan(0.02);
    expect(Math.abs(pois / n - 5.25)).toBeLessThan(0.03);
    expect(Math.abs(bin / n - 3)).toBeLessThan(0.02);
    expect(hashString('abc')).toBe(hashString('abc'));
  });
});
