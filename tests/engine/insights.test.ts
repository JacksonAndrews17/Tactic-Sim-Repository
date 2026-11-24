import { describe, expect, it } from 'vitest';
import { createCareer, simulateFirstHalf } from '../../src/engine/career';
import { matchInsights, seasonInsights } from '../../src/engine/insights';
import { buildReadout, januaryPointsCost, leagueAverageSliders, sliderTradeoff } from '../../src/engine/readout';
import { humanClub } from '../../src/engine/season';
import { activeTactic, cloneTactic } from '../../src/engine/tactics';
import type { Norm } from '../../src/engine/league';
import { EngineHost } from '../../src/worker/handlers';
import type { Career } from '../../src/engine/model';

const c = createCareer('insight-unit', { quick: true });

describe('readout (docs/02 section 7)', () => {
  it('rates the eleven, flags risks from engine terms and prices January changes', () => {
    const club = humanClub(c);
    const t = cloneTactic(activeTactic(club));
    t.sliders.engagement = 0.9;
    t.sliders.line = 0.2;
    const r = buildReadout(club, t, c.normalisation as Norm, activeTactic(club));
    expect(r.flags.some((f) => f.text.startsWith('Disconnected block'))).toBe(true);
    expect(r.situations.length).toBe(3);
    expect(r.january!.distance).toBeGreaterThan(0);
    expect(r.january!.familiarityAfter).toBeLessThan(0.95);
    expect(januaryPointsCost(0)).toBe(0);
    expect(januaryPointsCost(1)).toBeCloseTo(3.3, 1);
    expect(januaryPointsCost(0.5)).toBeGreaterThan(januaryPointsCost(0.25));
    const avg = leagueAverageSliders(c.clubs);
    expect(avg.tempo).toBeGreaterThan(0);
    expect(sliderTradeoff('line', 0.8, club)).toContain('(+)');
    for (const s of [...r.flags.map((f) => f.text), ...r.situations.map((x) => x.text)]) expect(s).not.toMatch(/—/);
  });
});

describe('insights', () => {
  it('produces linked, plain-language lines after matches', () => {
    simulateFirstHalf(c);
    const lines = seasonInsights(c, 1);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) {
      expect(l.stat).toBeTruthy();
      expect(l.text).not.toMatch(/—/);
    }
    const m = Object.values(c.results)[0];
    expect(matchInsights(m, c.humanId).length).toBeGreaterThan(0);
  });
});

describe('worker handlers', () => {
  it('runs a career through the message operations', () => {
    const host = new EngineHost();
    const career = host.run({ type: 'new', seed: 'host-unit', tier: 'Midtable' }) as Career;
    expect(career.phase).toBe('preseason');
    const club = humanClub(career);
    const t = cloneTactic(activeTactic(club));
    t.situational.leadMode = -0.5;
    host.run({ type: 'updateTactic', tactic: t });
    host.run({ type: 'addTactic', copyOf: t.id, use: 'stronger' });
    expect(humanClub(host.career!).tactics.length).toBe(2);
    const ro = host.run({ type: 'readout', tactic: t });
    expect('readout' in ro).toBe(true);
    const after = host.run({ type: 'toJanuary' }) as Career;
    expect(after.phase === 'january' || after.phase === 'over').toBe(true);
    expect(() => host.run({ type: 'updateTactic', tactic: { ...t, sliders: { ...t.sliders, tempo: 0.99 } } })).toThrow();
    expect(() => host.run({ type: 'load', career: { ...after, version: 999 } })).toThrow();
  });
});
