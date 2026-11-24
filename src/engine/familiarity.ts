/**
 * Tactical familiarity (per player, per tactic) and squad chemistry (pairwise shared minutes),
 * docs/02 section 5. The tactic distance and the convex January cost live in tactics.ts.
 */
import type { Club, Tactic } from './model';
import type { Player } from './players';
import { NEIGHBOUR_PAIRS } from './shapes';

export { familiarityAfter, tacticDistance } from './tactics';

export const FULL_FAMILIARITY = 0.95;
export const NEW_SIGNING_FAMILIARITY = 0.4;
export const RECOVERY_TAU = 10; // matches

/** AI clubs' drilled familiarity, as in the calibrated reference league (research/lab_common.py). */
export const AI_FAMILIARITY = 0.9;

/** Familiarity ceiling: every extra trained tactic splits training time. */
export function familiarityCap(nTactics: number, human = true): number {
  return (human ? FULL_FAMILIARITY : AI_FAMILIARITY) - 0.05 * Math.max(0, nTactics - 1);
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Chemistry of a pair from shared minutes: grows and saturates, 0.30 for strangers up to 0.90 for an
 * established pair. The time constant (about 8 matches together) is the January lab's chemistry recovery.
 */
export function pairChemistry(minutes: number, adaptA = 12, adaptB = 12, boost = 1): number {
  const speed = (0.7 + 0.3 * (adaptA + adaptB) / 20) * boost;
  return 0.3 + 0.6 * (1 - Math.exp((-minutes * speed) / 720));
}

/** Team chemistry: the average over the starting XI's neighbour pairs (canonical slots). */
export function teamChemistry(club: Club, xi: (Player | null)[], boost = 1): number {
  let s = 0;
  let n = 0;
  for (const [i, j] of NEIGHBOUR_PAIRS) {
    const a = xi[i], b = xi[j];
    if (!a || !b) continue;
    s += pairChemistry(club.pairMinutes[pairKey(a.id, b.id)] ?? 0, a.hidden.adaptability, b.hidden.adaptability, boost);
    n++;
  }
  return n ? s / n : 0.6;
}

/**
 * Expected average chemistry over the next `matches` games if this XI keeps playing together:
 * every neighbour pair gains about 90 shared minutes a match. Par uses this, so a squad's settling-in
 * period is part of par while the time it takes is still visible in the matches.
 */
export function expectedChemistry(club: Club, xi: (Player | null)[], matches: number, boost = 1): number {
  let total = 0;
  let n = 0;
  for (const [i, j] of NEIGHBOUR_PAIRS) {
    const a = xi[i], b = xi[j];
    if (!a || !b) continue;
    const m0 = club.pairMinutes[pairKey(a.id, b.id)] ?? 0;
    let s = 0;
    for (let k = 0; k < matches; k++) s += pairChemistry(m0 + 90 * k, a.hidden.adaptability, b.hidden.adaptability, boost);
    total += s / matches;
    n++;
  }
  return n ? total / n : 0.6;
}

/** Credit shared minutes to every neighbour pair that was on the pitch together. */
export function addSharedMinutes(club: Club, slotPlayers: { slot: number; playerId: string; from: number; to: number }[]): void {
  const bySlot = new Map<number, { playerId: string; from: number; to: number }[]>();
  for (const e of slotPlayers) {
    if (!bySlot.has(e.slot)) bySlot.set(e.slot, []);
    bySlot.get(e.slot)!.push(e);
  }
  for (const [i, j] of NEIGHBOUR_PAIRS) {
    for (const a of bySlot.get(i) ?? []) {
      for (const b of bySlot.get(j) ?? []) {
        const overlap = Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));
        if (overlap <= 0) continue;
        const k = pairKey(a.playerId, b.playerId);
        club.pairMinutes[k] = (club.pairMinutes[k] ?? 0) + overlap;
      }
    }
  }
}

/** Summer: pairs that have broken up fade a little; pairs involving departed players are dropped. */
export function agePairs(club: Club): void {
  const ids = new Set(club.squad.map((p) => p.id));
  for (const k of Object.keys(club.pairMinutes)) {
    const [a, b] = k.split('|');
    if (!ids.has(a) || !ids.has(b)) delete club.pairMinutes[k];
    else club.pairMinutes[k] *= 0.85;
  }
}

export function playerFamiliarity(p: Player, tacticId: string): number {
  return p.tacticFamiliarity[tacticId] ?? NEW_SIGNING_FAMILIARITY;
}

/** Team familiarity: average over the starting XI (they all play roughly the full match). */
export function teamFamiliarity(xi: Player[], tacticId: string): number {
  if (!xi.length) return FULL_FAMILIARITY;
  return xi.reduce((s, p) => s + playerFamiliarity(p, tacticId), 0) / xi.length;
}

/** Pre-season: every trained tactic is drilled to the ceiling. */
export function preseasonDrill(club: Club): void {
  const cap = familiarityCap(club.tactics.length, club.human);
  for (const p of club.squad) for (const t of club.tactics) p.tacticFamiliarity[t.id] = cap;
}

/** In-season training after a matchday: recovery toward the ceiling with a 10-match time constant. */
export function trainingTick(club: Club, boost = 1): void {
  const cap = familiarityCap(club.tactics.length, club.human);
  for (const p of club.squad) {
    const speed = (1 - Math.exp(-1 / RECOVERY_TAU)) * (0.8 + 0.4 * p.hidden.adaptability / 20) * boost;
    for (const t of club.tactics) {
      const f = p.tacticFamiliarity[t.id] ?? NEW_SIGNING_FAMILIARITY;
      p.tacticFamiliarity[t.id] = f + (cap - f) * Math.min(1, speed);
    }
  }
}

/** Apply a tactic change: everyone's familiarity with that tactic drops by the convex cost. */
export function applyTacticChange(club: Club, tactic: Tactic, distance: number): void {
  for (const p of club.squad) {
    const f = p.tacticFamiliarity[tactic.id] ?? NEW_SIGNING_FAMILIARITY;
    p.tacticFamiliarity[tactic.id] = Math.max(0.2, f - (0.3 * distance + 0.55 * distance * distance));
  }
}
