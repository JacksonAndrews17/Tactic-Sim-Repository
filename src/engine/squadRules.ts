/** Squad rules (docs/05 section 1): max 25 = 11 starters, 10 substitutes, 4 reserves; 2 GK; academy outside. */
import type { Club } from './model';
import type { Player, SquadTier } from './players';
import { isGoalkeeper } from './players';
import { overall } from './ratings';
import { activeTactic } from './tactics';

export const MAX_SQUAD = 25;
export const STARTERS = 11;
export const SUBSTITUTES = 10;
export const RESERVES = 4;
export const MIN_GOALKEEPERS = 2;
export const MATCHDAY_SUBS = 9;
export const MAX_SUBSTITUTIONS = 5;

export function squadTiers(club: Club): Map<string, SquadTier> {
  const t = activeTactic(club);
  const out = new Map<string, SquadTier>();
  const inSquad = new Set(club.squad.map((p) => p.id));
  for (const s of t.slots) if (s.playerId && inSquad.has(s.playerId)) out.set(s.playerId, 'starter');
  let subs = 0;
  for (const id of t.bench) {
    if (subs >= SUBSTITUTES) break;
    if (!inSquad.has(id) || out.has(id)) continue;
    out.set(id, 'substitute');
    subs++;
  }
  for (const p of club.squad) if (!out.has(p.id)) out.set(p.id, 'reserve');
  return out;
}

export function tierCounts(club: Club): Record<SquadTier, number> {
  const c = { starter: 0, substitute: 0, reserve: 0 };
  for (const t of squadTiers(club).values()) c[t]++;
  return c;
}

export function squadViolations(club: Club): string[] {
  const errs: string[] = [];
  if (club.squad.length > MAX_SQUAD) errs.push(`squad has ${club.squad.length} players, the cap is ${MAX_SQUAD}`);
  const gks = club.squad.filter(isGoalkeeper).length;
  if (gks < MIN_GOALKEEPERS) errs.push(`only ${gks} goalkeepers, at least ${MIN_GOALKEEPERS} are required`);
  const c = tierCounts(club);
  if (c.starter > STARTERS) errs.push('more than 11 starters');
  if (c.substitute > SUBSTITUTES) errs.push('more than 10 substitutes');
  if (c.reserve > RESERVES && club.squad.length <= MAX_SQUAD) errs.push(`more than ${RESERVES} reserves`);
  const ids = new Set(club.squad.map((p) => p.id));
  for (const a of club.academy) if (ids.has(a.id)) errs.push(`${a.name} is in both the academy and the 25`);
  return errs;
}

export function overCap(club: Club): number {
  return Math.max(0, club.squad.length - MAX_SQUAD);
}

/** Release suggestion: the lowest-value player, never dropping below two goalkeepers. */
export function suggestRelease(club: Club, protect: Set<string> = new Set()): Player | null {
  const gks = club.squad.filter(isGoalkeeper).length;
  const value = (p: Player) => overall(p) + Math.max(0, 24 - p.age) * 0.8 + (p.hidden.potential - 50) * 0.05;
  const candidates = club.squad.filter((p) => !protect.has(p.id) && !(isGoalkeeper(p) && gks <= MIN_GOALKEEPERS));
  candidates.sort((a, b) => value(a) - value(b));
  return candidates[0] ?? null;
}
