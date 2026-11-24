/** Summer re-centring: the club mean of each phase value goes back to the league average (0). */
import type { Career } from './model';
import { teamPhaseValues } from './ratings';
import { activeTactic, xiEntries } from './tactics';
import { PHASE_KEYS } from './types';

export function recentreNormalisation(c: Career): void {
  const n = c.normalisation;
  const vals = c.clubs.map((club) => {
    const t = activeTactic(club);
    const xi = xiEntries(t, new Map(club.squad.map((p) => [p.id, p])));
    return teamPhaseValues(xi, t.setPieces, n.pop);
  });
  for (const k of PHASE_KEYS) n.mu[k] = vals.reduce((s, v) => s + v[k], 0) / vals.length;
}
