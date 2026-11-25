/**
 * Light morale (docs/05 section 6): one value per player from -1 to +1. Playing well and winning push
 * it up; missing a role's target share by a lot or a big demotion push it down. It only changes
 * consistency (match-to-match variance) and, when very low, the chance of a summer transfer request.
 */
import { ROLE_RANK, ROLE_START_BAND, type Player, type PlayingTimeRole } from './players';

function clamp(x: number): number {
  return Math.max(-1, Math.min(1, x));
}

export function afterMatch(p: Player, played: boolean, result: 'W' | 'D' | 'L', rating: number | null): void {
  let d = 0;
  if (played) {
    d += result === 'W' ? 0.04 : result === 'L' ? -0.04 : 0;
    if (rating !== null) d += rating >= 7.5 ? 0.05 : rating <= 6.0 ? -0.04 : 0;
  }
  if (p.demotionDent > 0) {
    p.demotionDent--;
    d -= 0.02;
  }
  p.morale = clamp(p.morale * 0.97 + d);
}

/** Mid-season check: well below the role's band hurts. */
export function shareCheck(p: Player): void {
  const [lo] = ROLE_START_BAND[p.role];
  const share = p.season.availableMatches > 0 ? p.season.starts / p.season.availableMatches : 0;
  if (lo > 0 && share < lo * 0.6) p.morale = clamp(p.morale - 0.15);
}

/** Role change: a big demotion (two or more steps, e.g. Star to Squad player) dents morale for a few matches. */
export function roleChanged(p: Player, from: PlayingTimeRole, to: PlayingTimeRole): void {
  const steps = ROLE_RANK[to] - ROLE_RANK[from];
  if (steps >= 2) {
    p.morale = clamp(p.morale - 0.1 * steps);
    p.demotionDent = 5;
  } else if (steps <= -1) {
    p.morale = clamp(p.morale + 0.05);
  }
}

export function moraleLabel(m: number): string {
  return m >= 0.5 ? 'Superb' : m >= 0.2 ? 'Good' : m > -0.2 ? 'Okay' : m > -0.5 ? 'Poor' : 'Very poor';
}
