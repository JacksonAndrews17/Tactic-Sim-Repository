import { describe, expect, it } from 'vitest';
import rotationLab from '../../src/engine/calibration/rotation_lab.json';
import { createCareer } from '../../src/engine/career';
import type { Career } from '../../src/engine/model';
import { ROLE_START_BAND, isGoalkeeper, type PlayingTimeRole } from '../../src/engine/players';
import { slotScore } from '../../src/engine/ratings';
import { humanClub, normOf, playRound, startSeasonState } from '../../src/engine/season';
import { getShape } from '../../src/engine/shapes';
import { activeTactic } from '../../src/engine/tactics';

/** docs/08 section 5, item 7: rotation and fitness through the real selection loop with real players. */
const base = createCareer('rotation-lab', { tier: 'Midtable', quick: true });
{
  const t = activeTactic(humanClub(base));
  t.sliders = { directness: 0.5, tempo: 0.5, width: 0.5, engagement: 0.5, line: 0.5, counterpress: 0.5 }; // neutral load, as in the lab
}
const REPS = 90;

type Policy = 'never' | 'role' | 'heavy' | 'mixed';
function assignRoles(c: Career, policy: Policy): void {
  const club = humanClub(c);
  const t = activeTactic(club);
  const ip = getShape(t.ipShape, 'ip'), oop = getShape(t.oopShape, 'oop');
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const xi = t.slots.map((s, i) => ({ p: byId.get(s.playerId!)!, s: slotScore(byId.get(s.playerId!)!, ip.slots[i].pos, oop.slots[i].pos, normOf(c).pop) })).sort((a, b) => b.s - a.s);
  const xiRoles: PlayingTimeRole[] = policy === 'never' ? Array(11).fill('star') : policy === 'heavy' ? Array(11).fill('squad')
    : policy === 'role' ? ['star', 'star', 'important', 'important', 'important', 'important', 'regular', 'regular', 'regular', 'regular', 'regular']
    : ['star', 'star', 'important', 'important', 'important', 'regular', 'regular', 'regular', 'squad', 'squad', 'prospect'];
  if (policy === 'mixed') {
    // the breakthrough prospect is the youngest outfield starter
    const youngest = [...xi].filter((x) => !isGoalkeeper(x.p)).sort((a, b) => a.p.age - b.p.age)[0];
    const rest = xi.filter((x) => x !== youngest);
    rest.forEach((x, i) => (x.p.role = xiRoles[i]));
    youngest.p.role = 'prospect';
  } else xi.forEach((x, i) => (x.p.role = xiRoles[i]));
  const inXi = new Set(t.slots.map((s) => s.playerId));
  const others = club.squad.filter((p) => !inXi.has(p.id));
  const benchIdx = new Map(t.bench.map((id, i) => [id, i]));
  const outfield = others.filter((p) => !isGoalkeeper(p)).sort((a, b) => (benchIdx.get(a.id) ?? 99) - (benchIdx.get(b.id) ?? 99));
  const squad = outfield.slice(0, 4);
  const remaining = outfield.slice(4).sort((a, b) => a.age - b.age);
  const prospects = remaining.slice(0, 2);
  const fringe = remaining.slice(2, 6);
  for (const p of others) p.role = 'emergency';
  squad.forEach((p) => (p.role = 'squad'));
  prospects.forEach((p) => (p.role = 'prospect'));
  fringe.forEach((p) => (p.role = 'fringe'));
}

function run(policy: Policy) {
  let pts = 0, injuries = 0;
  const xiShares: Record<string, number[]> = {};
  const otherShares: Record<string, number[]> = {};
  for (let k = 0; k < REPS; k++) {
    const c: Career = structuredClone(base);
    c.seed = `rotation-rep-${k}`;
    startSeasonState(c);
    assignRoles(c, policy);
    const club = humanClub(c);
    const xiIds = new Set(activeTactic(club).slots.map((s) => s.playerId));
    for (let r = 1; r <= 38; r++) playRound(c, r, { onlyHuman: true, replays: 24 });
    for (const m of c.matches) pts += m.home === c.humanId ? m.expectedPoints![0] : m.expectedPoints![1];
    for (const res of Object.values(c.results)) injuries += res.injuries.filter((i) => i.clubId === c.humanId).length;
    for (const p of club.squad) {
      if (!p.season.availableMatches) continue;
      const share = p.season.starts / p.season.availableMatches;
      (xiIds.has(p.id) ? xiShares : otherShares)[p.role] ??= [];
      (xiIds.has(p.id) ? xiShares : otherShares)[p.role].push(share);
    }
  }
  const avg = (o: Record<string, number[]>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
  return { points: pts / REPS, injuries: injuries / REPS, xi: avg(xiShares), others: avg(otherShares) };
}

describe('rotation and fitness (item 7)', () => {
  it('role-based rotation is points-neutral, heavy rotation costs, rotation reduces injuries, roles mean something', () => {
    const never = run('never'), role = run('role'), heavy = run('heavy'), mixed = run('mixed');
    const fmt = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(', ');
    console.log(`never rotate: ${never.points.toFixed(2)} pts, ${never.injuries.toFixed(1)} match injuries\n` +
      `role-based:   ${role.points.toFixed(2)} pts, ${role.injuries.toFixed(1)} match injuries; XI shares ${fmt(role.xi)}; others ${fmt(role.others)}\n` +
      `heavy:        ${heavy.points.toFixed(2)} pts, ${heavy.injuries.toFixed(1)} match injuries\n` +
      `mixed XI shares: ${fmt(mixed.xi)}`);
    expect(role.points).toBeGreaterThanOrEqual(never.points - 0.5);
    expect(heavy.points).toBeLessThan(role.points);
    expect(role.injuries).toBeLessThan(never.injuries);
    const lab = rotationLab.results['role-based (2 Star, 4 Important, 5 Regular starter), neutral load'].match_injuries;
    expect(Math.abs(role.injuries / lab - 1)).toBeLessThanOrEqual(0.3);
    expect(mixed.xi.star).toBeGreaterThanOrEqual(0.85);
    const order: PlayingTimeRole[] = ['star', 'important', 'regular', 'squad', 'prospect'];
    for (let i = 1; i < order.length; i++) expect(mixed.xi[order[i]]).toBeLessThan(mixed.xi[order[i - 1]]);
    for (const r of ['squad', 'prospect', 'fringe', 'emergency'] as PlayingTimeRole[]) {
      const [lo, hi] = ROLE_START_BAND[r];
      expect(role.others[r]).toBeGreaterThanOrEqual(lo);
      expect(role.others[r]).toBeLessThanOrEqual(hi);
    }
  });
});
