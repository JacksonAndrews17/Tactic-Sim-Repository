/**
 * AI clubs (docs/01 section 6): best-fit preset style with roles and situational defaults (league.ts
 * fitStyle and tactics.ts buildPresetTactic), playing-time roles by rank in the squad, and January
 * and summer refreshes of the favourite XI.
 */
import type { Club } from './model';
import type { Player, PlayingTimeRole } from './players';
import { slotScore, type PopStats } from './ratings';
import { getShape } from './shapes';
import { activeTactic, bestRolesFor, benchOrder, pickXi, ARCHETYPE_SETUP } from './tactics';
import { isAvailable } from './fitness';

/** Playing-time roles from the favourite XI and bench order: 2 Star, 4 Important, 5 Regular, then Squad, prospects, Fringe, Emergency. */
export function defaultRoles(club: Club, pop: PopStats): Record<string, PlayingTimeRole> {
  const t = activeTactic(club);
  const ip = getShape(t.ipShape, 'ip');
  const oop = getShape(t.oopShape, 'oop');
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const out: Record<string, PlayingTimeRole> = {};
  const xi = t.slots
    .map((s, i) => ({ p: s.playerId ? byId.get(s.playerId) : undefined, i }))
    .filter((x): x is { p: Player; i: number } => !!x.p)
    .map((x) => ({ p: x.p, s: slotScore(x.p, ip.slots[x.i].pos, oop.slots[x.i].pos, pop) }))
    .sort((a, b) => b.s - a.s);
  xi.forEach((x, rank) => (out[x.p.id] = rank < 2 ? 'star' : rank < 6 ? 'important' : 'regular'));
  // a manager develops one or two breakthrough prospects, not every teenager: the two under-21s
  // outside the XI with the most potential
  const prospects = new Set(
    club.squad.filter((p) => !out[p.id] && p.age < 21).sort((a, b) => b.hidden.potential - a.hidden.potential).slice(0, 2).map((p) => p.id),
  );
  let benchRank = 0;
  for (const id of t.bench) {
    const p = byId.get(id);
    if (!p || out[id]) continue;
    out[id] = prospects.has(id) ? 'prospect' : benchRank < 5 ? 'squad' : 'fringe';
    benchRank++;
  }
  for (const p of club.squad) if (!out[p.id]) out[p.id] = prospects.has(p.id) ? 'prospect' : 'emergency';
  return out;
}

export function applyRoles(club: Club, roles: Record<string, PlayingTimeRole>): void {
  for (const p of club.squad) if (roles[p.id]) p.role = roles[p.id];
}

/** Refresh an AI club's favourite XI, roles and bench for its style (after transfers or development). */
export function refreshAiTactic(club: Club, pop: PopStats): void {
  const t = activeTactic(club);
  const ip = getShape(t.ipShape, 'ip');
  const oop = getShape(t.oopShape, 'oop');
  const xi = pickXi(club.squad, ip, oop, pop, isAvailable);
  const prefer = ARCHETYPE_SETUP[club.style].prefer;
  t.slots = xi.map((p, i) => (p ? { playerId: p.id, ...bestRolesFor(p, ip.slots[i].pos, oop.slots[i].pos, pop, prefer) } : t.slots[i]));
  t.bench = benchOrder(club.squad, xi, ip, oop, pop);
  applyRoles(club, defaultRoles(club, pop));
}
