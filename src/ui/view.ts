/** Derived per-player view data for tables and the drawer (main thread; cheap pure engine helpers). */
import type { Career, Club } from '../engine/model';
import { averageRating, isGoalkeeper, type Player, type SquadTier } from '../engine/players';
import { bestRole, overall } from '../engine/ratings';
import { getRole } from '../engine/roles';
import { squadTiers } from '../engine/squadRules';
import { activeTactic } from '../engine/tactics';
import { qualityOf, bandCap } from '../engine/transfers';

export interface PlayerRow {
  p: Player;
  tier: SquadTier;
  ipRole: string;
  ipStars: number;
  oopRole: string;
  oopStars: number;
  overall: number;
  avgRating: number | null;
  flags: string[];
  slot: number | null;
}

export function playerRows(c: Career, club: Club): PlayerRow[] {
  const tiers = squadTiers(club);
  const t = activeTactic(club);
  const pop = c.normalisation.pop;
  const xiQ = (() => {
    const ids = new Set(t.slots.map((s) => s.playerId));
    const xi = club.squad.filter((p) => ids.has(p.id));
    return xi.length ? xi.reduce((s, p) => s + qualityOf(c, p), 0) / xi.length : 0;
  })();
  const band = bandCap(c.board.strengthRank || 10);
  return club.squad.map((p) => {
    const slot = t.slots.findIndex((s) => s.playerId === p.id);
    // best roles at his natural position (docs/07: best IP role and stars, best OOP role and stars)
    const a = bestRole(p, p.primary, 'ip', pop), b = bestRole(p, p.primary, 'oop', pop);
    const ipRole = a.id, oopRole = b.id, ipStars = a.stars, oopStars = b.stars;
    const flags: string[] = [];
    if (p.tags.includes('NEW')) flags.push('NEW');
    if (p.tags.includes('ACADEMY')) flags.push('ACADEMY');
    if (p.tags.includes('LOAN')) flags.push('LOAN');
    if (p.injury) flags.push('INJURED');
    if (!isGoalkeeper(p) && qualityOf(c, p) - xiQ > band * 0.8 && !p.tags.includes('LOAN')) flags.push('POACH RISK');
    return { p, tier: tiers.get(p.id) ?? 'reserve', ipRole, ipStars, oopRole, oopStars, overall: overall(p), avgRating: averageRating(p), flags, slot: slot >= 0 ? slot : null };
  });
}

export function roleName(id: string): string {
  return getRole(id).name;
}
