/**
 * The five squads of tests/calibration/exploit.test.ts, rebuilt exactly (same league seed, squad
 * seeds and level), their preset candidates, and the linear points valuation J . ratings.
 */
import posJson from '../../src/engine/calibration/positions.json';
import { ARCHETYPE_NAMES, type ArchetypeName } from '../../src/engine/archetypes';
import { buildLeague, depthGapForRank, startersForStyle, type Norm } from '../../src/engine/league';
import type { Club, SquadProfile, Tactic } from '../../src/engine/model';
import { Rng } from '../../src/engine/rng';
import type { Player } from '../../src/engine/players';
import { phaseRatings } from '../../src/engine/ratings';
import { getShape, ipShapesFor, OOP_SHAPES, type Shape } from '../../src/engine/shapes';
import { generateSquad } from '../../src/engine/squadgen';
import { tacticGeometry } from '../../src/engine/positions';
import { benchOrder, bestRolesFor, bestSetPieces, buildPresetTactic, pickXi, xiEntries } from '../../src/engine/tactics';
import { PHASE_KEYS, type PhaseRatings } from '../../src/engine/types';

export const J = (posJson as unknown as { J: { value: Record<string, number> } }).J.value as PhaseRatings;

export const PROFILES: { profile: SquadProfile; style: ArchetypeName }[] = [
  { profile: 'balanced', style: 'Balanced' },
  { profile: 'pace-press', style: 'Gegenpress' },
  { profile: 'technical', style: 'Control possession' },
  { profile: 'physical', style: 'Direct' },
  { profile: 'young', style: 'Vertical possession' },
];

export function exploitLeague() {
  const league = buildLeague('exploit-league');
  const midClub = league.clubs[9];
  const level = midClub.squad.reduce((s, p) => s + p.quality, 0) / midClub.squad.length + 0.25;
  const clubs = PROFILES.map(({ profile, style }): Club => {
    const rng = new Rng(`exploit-squad-${profile}`);
    return {
      ...midClub, id: 'cX', human: true, profile, style,
      squad: generateSquad(rng, { level, profile, depthGap: depthGapForRank(10), idPrefix: `x${profile}`, starters: startersForStyle(style) }),
      tactics: [], pairMinutes: {}, aiChemistry: 0.85,
    };
  });
  return { league, clubs };
}

/** Phase ratings of a club's static, fully fit XI in a tactic (staticEngineTeam's ratings). */
export function ratingsOf(club: Club, t: Tactic, norm: Norm, lambda?: number): PhaseRatings {
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const xi = xiEntries(t, byId).map((e) => ({ ...e, condition: 100 }));
  return phaseRatings(xi, t.setPieces, tacticGeometry(t, lambda), norm);
}

export const value = (r: PhaseRatings): number => PHASE_KEYS.reduce((s, k) => s + J[k] * r[k], 0);

/** A preset tactic for an explicit shape pair: best XI, best-suited roles, best set pieces. */
export function pairTactic(club: Club, ip: Shape, oop: Shape, norm: Norm): Tactic {
  const pop = norm.pop;
  const xi = pickXi(club.squad, ip, oop, pop);
  const base = buildPresetTactic(club.squad, club.style, pop, 'pair');
  return {
    ...base, id: `pair-${ip.id}-${oop.id}`, name: `${oop.id} / ${ip.id}`, ipShape: ip.id, oopShape: oop.id,
    slots: xi.map((p, i) => ({ playerId: p!.id, ...bestRolesFor(p!, ip, oop, i, pop) })),
    bench: benchOrder(club.squad, xi, ip, oop, pop),
    setPieces: bestSetPieces(xi.filter(Boolean) as Player[]),
  };
}

/** Every preset a squad can play: the 32 shape pairs with best-suited roles, plus the 8 styles' own presets. */
export function presetCandidates(club: Club, norm: Norm): Tactic[] {
  const pairs = OOP_SHAPES.flatMap((oop) => ipShapesFor(oop.id).map((ip) => pairTactic(club, ip, oop, norm)));
  const styles = ARCHETYPE_NAMES.map((s) => ({ ...buildPresetTactic(club.squad, s, norm.pop, `style-${s}`), name: s }));
  return [...pairs, ...styles];
}

export const presetCoords = (t: Tactic) => ({
  ip: getShape(t.ipShape, 'ip').slots.map((s) => ({ x: s.x, y: s.y })),
  oop: getShape(t.oopShape, 'oop').slots.map((s) => ({ x: s.x, y: s.y })),
});
