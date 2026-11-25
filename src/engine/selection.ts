/**
 * Matchday selection (docs/05 section 3): favourite XI, replacements for the unavailable, forced
 * rest, planned rotation by playing-time role and opponent strength, minutes correction, a 9-man
 * bench covering every position group, and up to 5 substitutions from 60 minutes.
 */
import type { Club, Tactic } from './model';
import { POSITION_GROUP, ROLE_START_BAND, ROTATION, isGoalkeeper, type Player, type PlayingTimeRole } from './players';
import { slotScore, type PopStats, type XiEntry } from './ratings';
import type { Rng } from './rng';
import { tacticGeometry } from './positions';
import { MATCHDAY_SUBS, MAX_SUBSTITUTIONS } from './squadRules';
import { isAvailable } from './fitness';

export interface PlannedSub {
  minute: number;
  slot: number;
  off: Player;
  on: Player;
  reason: 'tired' | 'tactical' | 'protect' | 'push';
}

export interface MatchSelection {
  tactic: Tactic;
  xi: Player[]; // by canonical slot
  bench: Player[];
  subs: PlannedSub[];
  entries: XiEntry[];
  rested: string[];
}

export interface SelectionContext {
  importance: number; // 1 strongest opponent ... 0 weakest
  restDays: number;
  round: number;
  rng: Rng;
  pop: PopStats;
  /** Tactical load of the tactic (for expected late condition). */
  load: number;
}

/** Start share so far against the role's band (only once there is enough of the season to judge). */
export function startShare(p: Player): number {
  return p.season.availableMatches > 0 ? p.season.starts / p.season.availableMatches : 0;
}

/**
 * Minutes correction for players coming into the side: below the role's band raises the chance of
 * rotating in; well above it (a squad player starting most weeks) lowers it. It never benches an XI
 * player to hit a band.
 */
function correction(p: Player, round: number): number {
  if (round < 6) return 0;
  const [lo, hi] = ROLE_START_BAND[p.role];
  const share = startShare(p);
  const ramp = Math.min(1, (round - 5) / 6);
  if (share < lo && lo > 0) return 1.2 * ((lo - share) / lo) * ramp;
  if (share > hi) return -1.6 * Math.min(1.5, (share - hi) / Math.max(0.1, hi)) * ramp;
  return 0;
}

function roleBias(role: PlayingTimeRole): number {
  return role === 'emergency' ? -1.5 : role === 'fringe' ? -0.6 : role === 'prospect' ? 0.3 : 0;
}

/** Planned rotation chance for a fit XI player (docs/05 section 3, step 4). */
export function restChance(p: Player, importance: number, restDays: number, round: number): number {
  const r = ROTATION[p.role];
  let base = r.base * (1 - 0.6 * importance) + (restDays <= 4 ? r.congestion : 0);
  // minutes correction only pushes minutes up: an XI player below his band rotates less
  if (round >= 8 && startShare(p) < ROLE_START_BAND[p.role][0]) base *= 0.5;
  // breakthrough prospects: minutes protected from overload (docs/05 section 2)
  if (p.role === 'prospect' && round >= 4 && startShare(p) > 0.6) base += 0.2;
  return Math.min(0.9, base * (0.5 + Math.max(0, 100 - p.condition) / 20));
}

export function selectTeam(club: Club, tactic: Tactic, ctx: SelectionContext): MatchSelection {
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const geo = tacticGeometry(tactic);
  const { ip, oop } = geo;
  const benchPref = new Map(tactic.bench.map((id, i) => [id, i]));
  const used = new Set<string>();
  const xi: (Player | null)[] = new Array(11).fill(null);
  const rested: string[] = [];
  const needs: { slot: number; kind: 'unavailable' | 'forced' | 'rotation'; fav: Player | null }[] = [];

  tactic.slots.forEach((s, i) => {
    const fav = s.playerId ? byId.get(s.playerId) ?? null : null;
    if (!fav || !isAvailable(fav)) { needs.push({ slot: i, kind: 'unavailable', fav }); return; }
    if (fav.condition < ROTATION[fav.role].threshold) { needs.push({ slot: i, kind: 'forced', fav }); return; }
    if (ctx.rng.float() < restChance(fav, ctx.importance, ctx.restDays, ctx.round)) { needs.push({ slot: i, kind: 'rotation', fav }); return; }
    xi[i] = fav;
    used.add(fav.id);
  });

  const candidateScore = (p: Player, slot: number) => {
    const tier = benchPref.has(p.id) ? -0.03 * (benchPref.get(p.id)! / 10) : -0.25; // substitutes first, then reserves
    return slotScore(p, ip.slots[slot].pos, oop.slots[slot].pos, ctx.pop) + tier + roleBias(p.role) + correction(p, ctx.round) + ctx.rng.normal(0, 0.08);
  };
  // fill the hardest slots first (unavailable and forced), then rotations
  needs.sort((a, b) => (a.kind === 'rotation' ? 1 : 0) - (b.kind === 'rotation' ? 1 : 0));
  for (const n of needs) {
    const gkSlot = n.slot === 0;
    let best: Player | null = null;
    let bestS = -Infinity;
    for (const p of club.squad) {
      if (used.has(p.id) || !isAvailable(p) || p.id === n.fav?.id) continue;
      if (gkSlot !== isGoalkeeper(p) && club.squad.some((q) => !used.has(q.id) && isAvailable(q) && isGoalkeeper(q) === gkSlot && q.id !== n.fav?.id)) continue;
      if (n.kind === 'rotation' && p.condition < 80) continue;
      const s = candidateScore(p, n.slot) - (p.condition < 75 ? 0.5 : 0);
      if (s > bestS) { bestS = s; best = p; }
    }
    const tolerance = n.fav?.role === 'prospect' ? 3.0 : 2.2;
    // (a resting favourite may already have been picked to cover another slot: then he cannot play twice)
    if (n.kind === 'rotation' && n.fav && !used.has(n.fav.id) && (!best || bestS < slotScore(n.fav, ip.slots[n.slot].pos, oop.slots[n.slot].pos, ctx.pop) - tolerance)) {
      // no sensible replacement with fresh legs: the favourite plays
      best = n.fav;
    } else if (n.fav && n.kind !== 'unavailable') {
      rested.push(n.fav.id);
    }
    if (!best && n.fav && isAvailable(n.fav) && !used.has(n.fav.id)) best = n.fav;
    if (best) { xi[n.slot] = best; used.add(best.id); }
  }

  // bench: nine named, covering each position group first, then by preference and quality
  const pool = club.squad.filter((p) => !used.has(p.id) && isAvailable(p));
  const pref = (p: Player) => (benchPref.has(p.id) ? 100 - benchPref.get(p.id)! : 0) + Math.max(...ip.slots.map((sl, i) => slotScore(p, sl.pos, oop.slots[i].pos, ctx.pop))) + roleBias(p.role) * 2;
  pool.sort((a, b) => pref(b) - pref(a));
  const bench: Player[] = [];
  for (const g of ['GK', 'DEF', 'MID', 'FWD'] as const) {
    const p = pool.find((q) => POSITION_GROUP[q.primary] === g && !bench.includes(q));
    if (p && bench.length < MATCHDAY_SUBS) bench.push(p);
  }
  for (const p of pool) {
    if (bench.length >= MATCHDAY_SUBS) break;
    if (!bench.includes(p) && !(isGoalkeeper(p) && bench.some(isGoalkeeper))) bench.push(p);
  }

  const xiFilled = xi.map((p, i) => p ?? club.squad.find((q) => !used.has(q.id)) ?? club.squad[i]);
  const entries: XiEntry[] = xiFilled.map((p, i) => ({
    player: p, ipPos: ip.slots[i].pos, oopPos: oop.slots[i].pos, ipRole: tactic.slots[i].ipRole, oopRole: tactic.slots[i].oopRole, condition: p.condition,
    ...(geo.slots ? { geo: geo.slots[i] } : {}),
  }));

  // substitutions: the most tired outfield starters, like for like, in three windows
  const drop = (p: Player) => (60 / 90) * (24 + 12 * ctx.load) * (1.25 - p.attrs.stamina / 40);
  const order = entries
    .map((e, slot) => ({ slot, p: e.player, at60: e.player.condition - drop(e.player) }))
    .filter((x) => x.slot !== 0)
    .sort((a, b) => a.at60 - b.at60 || (b.slot >= 7 ? 1 : 0) - (a.slot >= 7 ? 1 : 0));
  const minutes = [60 + ctx.rng.int(6), 60 + ctx.rng.int(6), 70 + ctx.rng.int(6), 70 + ctx.rng.int(6), 80 + ctx.rng.int(6)];
  const subs: PlannedSub[] = [];
  const benchLeft = bench.filter((p) => !isGoalkeeper(p));
  for (const o of order) {
    if (subs.length >= MAX_SUBSTITUTIONS || !benchLeft.length) break;
    let best = benchLeft[0];
    let bs = -Infinity;
    for (const b of benchLeft) {
      const s = slotScore(b, entries[o.slot].ipPos, entries[o.slot].oopPos, ctx.pop) + roleBias(b.role) * 0.5 + correction(b, ctx.round) * 0.5;
      if (s > bs) { bs = s; best = b; }
    }
    // like for like: skip a change that would weaken the side unless the starter is really tired
    const offScore = slotScore(o.p, entries[o.slot].ipPos, entries[o.slot].oopPos, ctx.pop);
    if (bs < offScore - 1.0 && o.at60 >= 78) continue;
    benchLeft.splice(benchLeft.indexOf(best), 1);
    subs.push({ minute: minutes[subs.length], slot: o.slot, off: o.p, on: best, reason: o.at60 < 85 ? 'tired' : 'tactical' });
  }
  subs.sort((a, b) => a.minute - b.minute);
  return { tactic, xi: xiFilled, bench, subs, entries, rested };
}

/** Minutes on the pitch per player and per-slot intervals (for chemistry and attribution). */
export function minutesPlayed(sel: MatchSelection): { minutes: Map<string, number>; intervals: { slot: number; playerId: string; from: number; to: number }[] } {
  const intervals: { slot: number; playerId: string; from: number; to: number }[] = [];
  sel.xi.forEach((p, slot) => {
    const sub = sel.subs.find((s) => s.slot === slot);
    intervals.push({ slot, playerId: p.id, from: 0, to: sub ? sub.minute : 90 });
    if (sub) intervals.push({ slot, playerId: sub.on.id, from: sub.minute, to: 90 });
  });
  const minutes = new Map<string, number>();
  for (const iv of intervals) minutes.set(iv.playerId, (minutes.get(iv.playerId) ?? 0) + iv.to - iv.from);
  return { minutes, intervals };
}
