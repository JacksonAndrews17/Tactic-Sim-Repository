/**
 * Transfers, academy and squad turnover (docs/04 sections 5 to 7, docs/01 section 5).
 * Quality is measured relative to the club's current starting eleven, in league SD units.
 */
import { NEW_SIGNING_FAMILIARITY } from './familiarity';
import type { BoardOption, Career, Club, TransferMove } from './model';
import { devOverall, isGoalkeeper, POSITION_GROUP, type Player, type Position } from './players';
import { overall, slotScore } from './ratings';
import { Rng } from './rng';
import type { Shape } from './shapes';
import { tacticShapes } from './positions';
import { generatePlayer, generateProspect } from './squadgen';
import { MAX_SQUAD, MIN_GOALKEEPERS, suggestRelease } from './squadRules';
import { activeTactic, pickXi } from './tactics';
import { tierForRank } from './board';

/** Overall points per unit of latent quality (5 x attribute points per quality unit). */
export const OVERALL_PER_Q = 16;

/** Current quality estimate of a player from his overall, in league SD units. */
export function qualityOf(c: Career, p: Player): number {
  return (overall(p) - c.ovAnchor) / OVERALL_PER_Q;
}

export function xiQuality(c: Career, club: Club): number {
  const t = club.tactics.length ? activeTactic(club) : null;
  const ids = new Set(t ? t.slots.map((s) => s.playerId) : []);
  const xi = t ? club.squad.filter((p) => ids.has(p.id)) : [...club.squad].sort((a, b) => overall(b) - overall(a)).slice(0, 11);
  if (!xi.length) return 0;
  return xi.reduce((s, p) => s + qualityOf(c, p), 0) / xi.length;
}

/** Market band: the most a club can sign, relative to its starting eleven, by tier rank. */
export function bandCap(rank: number): number {
  return rank <= 2 ? 0.8 : rank <= 6 ? 0.6 : rank <= 14 ? 0.5 : 0.45;
}

/** The next market band up (a coup comes from here, never two bands up). */
export function bandAbove(rank: number): number {
  return rank <= 6 ? bandCap(1) : rank <= 14 ? bandCap(3) : bandCap(7);
}

/** A coup signing (about 3% of summer signings): from one band above the club's band, never two. */
export function coupQuality(rank: number, rng: Rng): number {
  const lo = bandCap(rank), hi = Math.max(lo, bandAbove(rank));
  return lo + rng.range(0, hi - lo);
}

function poisson(rng: Rng, mean: number): number {
  return rng.poisson(mean);
}

/** Optional observer for every club's moves (measurement tests only; no effect on the game). */
export const transferObserver: { onMove: ((move: TransferMove, club: Club) => void) | null } = { onMove: null };

export function moveOf(c: Career, kind: TransferMove['kind'], p: Player, club: Club, other: string, reason: string, xiQ: number): TransferMove {
  const m: TransferMove = { kind, playerId: p.id, name: p.name, clubId: club.id, otherClub: other, reason, position: p.primary, age: Math.floor(p.age), quality: qualityOf(c, p) - xiQ, overall: overall(p) };
  transferObserver.onMove?.(m, club);
  return m;
}

function clubRank(c: Career, club: Club): number {
  const order = Object.keys(c.board.parByClub).sort((a, b) => c.board.parByClub[b] - c.board.parByClub[a]);
  const r = order.indexOf(club.id) + 1;
  return r > 0 ? r : 15;
}

const OUTSIDE = ['an overseas club', 'a club abroad', 'a Championship side', 'a newly rich club abroad'];

// ---------------------------------------------------------------- departures

export interface DepartureOptions {
  window: 'summer' | 'january';
  keepStarId?: string | null;
}

/** Decide departures for a club. Returns the moves; players are removed from the squad. */
export function departures(c: Career, club: Club, rng: Rng, o: DepartureOptions): TransferMove[] {
  const moves: TransferMove[] = [];
  const xiQ = xiQuality(c, club);
  const rank = clubRank(c, club);
  const t = activeTactic(club);
  const wanted = new Set([...t.slots.map((s) => s.playerId), ...t.bench.slice(0, 7)]);
  const bigger = c.clubs.filter((x) => clubRank(c, x) < rank && x.id !== club.id);
  const leaving: { p: Player; reason: string; to: string }[] = [];
  for (const p of club.squad) {
    if (p.tags.includes('LOAN')) continue;
    const q = qualityOf(c, p) - xiQ;
    if (o.window === 'summer') {
      // retirement: rising chance from 33, higher for outfield players than goalkeepers
      if (p.age >= 33) {
        const r = isGoalkeeper(p) ? 0.05 + 0.08 * (p.age - 33) : 0.15 + 0.14 * (p.age - 33);
        if (rng.chance(Math.min(0.95, r))) { leaving.push({ p, reason: 'Retired', to: 'retirement' }); continue; }
      }
      // contract expiry: leaves unless renewed (60 to 80% of wanted players are renewed)
      if (p.contractYears <= 0) {
        // wanted players are renewed 60 to 80% of the time (docs/04); squad fillers half the time;
        // renewals run 2 to 5 years (docs/DEVIATIONS.md D16: keeps summer churn near the docs' volumes)
        const renew = (wanted.has(p.id) ? 0.6 + 0.2 * rng.float() : 0.5) * (p.age >= 31 ? 0.8 : 1);
        if (!rng.chance(renew)) { leaving.push({ p, reason: 'Contract expired', to: rng.pick(OUTSIDE) }); continue; }
        p.contractYears = 2 + rng.int(4);
      }
    }
    // poaching: a player clearly above the club's band attracts bigger clubs
    if (q > bandCap(rank) * 0.8 && bigger.length && p.id !== o.keepStarId) {
      const chance = o.window === 'summer' ? 0.3 + 0.1 * rng.float() : 0.05;
      if (rng.chance(chance)) { leaving.push({ p, reason: 'Poached by a bigger club', to: rng.pick(bigger).id }); continue; }
    }
    // random sale or the player wants out (more likely when morale is very low)
    const base = (o.window === 'summer' ? 0.03 : 0.012) + (p.morale < -0.6 ? 0.12 : 0);
    if (p.id !== o.keepStarId && rng.chance(base)) leaving.push({ p, reason: p.morale < -0.6 ? 'Asked to leave' : 'Sold', to: rng.chance(0.5) && bigger.length ? rng.pick([...c.clubs.filter((x) => x.id !== club.id)]).id : rng.pick(OUTSIDE) });
  }
  // January: departures Poisson mean 0.5, so thin out the list
  let list = leaving;
  if (o.window === 'january') {
    const n = poisson(rng, 0.5);
    list = rng.shuffle([...leaving]).slice(0, n);
    // docs/04: January departures are Poisson 0.5 per club, so top up with sales of squad players
    // outside the favourite XI when too few were leaving anyway
    const xiIds = new Set(t.slots.map((s) => s.playerId));
    const pool = rng.shuffle(club.squad.filter((p) => !xiIds.has(p.id) && !p.tags.includes('LOAN') && p.id !== o.keepStarId && !list.some((x) => x.p.id === p.id)));
    while (list.length < n && pool.length) {
      const p = pool.pop()!;
      list.push({ p, reason: 'Sold', to: rng.chance(0.5) && bigger.length ? rng.pick(c.clubs.filter((x) => x.id !== club.id)).id : rng.pick(OUTSIDE) });
    }
  }
  const ids = new Set(list.map((x) => x.p.id));
  // never leave fewer than two goalkeepers
  let gks = club.squad.filter((p) => isGoalkeeper(p) && !ids.has(p.id)).length;
  for (const x of list) {
    if (isGoalkeeper(x.p) && gks < MIN_GOALKEEPERS && x.reason !== 'Retired') { ids.delete(x.p.id); gks++; }
  }
  for (const x of list) if (ids.has(x.p.id)) moves.push(moveOf(c, 'departure', x.p, club, x.to, x.reason, xiQ));
  club.squad = club.squad.filter((p) => !ids.has(p.id));
  // a poached or sold player joins the bigger club, but never yours: your arrivals are your own
  // window's recorded signings (a silent join used up the room your arrivals needed; D20)
  for (const m of moves) {
    const dest = c.clubs.find((x) => x.id === m.otherClub);
    const p = list.find((x) => x.p.id === m.playerId)!.p;
    if (dest && !dest.human && dest.squad.length < MAX_SQUAD) joinClub(dest, p);
  }
  return moves;
}

// ---------------------------------------------------------------- arrivals

/** Positions a club most needs: thinnest groups for its shape, then the weakest slots for its tactic. */
export function neededPositions(c: Career, club: Club, targeted: boolean): Position[] {
  const t = activeTactic(club);
  const { ip, oop } = tacticShapes(t);
  const pop = c.normalisation.pop;
  const scores = oop.slots.map((sl, i) => {
    const best = club.squad.map((p) => slotScore(p, ip.slots[i].pos, sl.pos, pop)).sort((a, b) => b - a);
    return { pos: sl.pos, depth: (best[0] ?? -3) + 0.6 * (best[1] ?? -3) };
  });
  scores.sort((a, b) => a.depth - b.depth);
  const out: Position[] = scores.slice(0, targeted ? 3 : 6).map((x) => x.pos);
  if (club.squad.filter(isGoalkeeper).length < 3) out.unshift('GK');
  return out;
}

export function joinClub(club: Club, p: Player, familiarity = NEW_SIGNING_FAMILIARITY): void {
  p.tags = [...p.tags.filter((x) => x !== 'NEW'), 'NEW'];
  for (const t of club.tactics) p.tacticFamiliarity[t.id] = familiarity;
  p.morale = 0.2;
  p.role = 'squad';
  club.squad.push(p);
}

export interface SigningSpec {
  position: Position;
  quality: number; // relative to the XI
  age?: number;
  tag?: 'LOAN';
  reason: string;
}

export function signPlayer(c: Career, club: Club, rng: Rng, spec: SigningSpec): TransferMove {
  const xiQ = xiQuality(c, club);
  const age = spec.age ?? Math.round(Math.min(32, Math.max(19, rng.normal(25.5, 3.2))));
  const p = generatePlayer(rng, { position: spec.position, quality: xiQ + spec.quality + ageAdjust(age), age: age + rng.float(), profile: club.profile, idPrefix: `${club.id}s`, tags: spec.tag ? [spec.tag] : [], potentialBoost: spec.tag === 'LOAN' ? 12 : 0 });
  p.contractYears = spec.tag === 'LOAN' ? 1 : 2 + rng.int(4);
  if (spec.tag === 'LOAN') p.loanReturns = true;
  joinClub(club, p);
  const from = spec.tag === 'LOAN' ? 'on loan from a bigger club' : rng.chance(0.4) ? rng.pick(c.clubs.filter((x) => x.id !== club.id)).name : rng.pick(OUTSIDE);
  return moveOf(c, 'arrival', p, club, from, spec.reason, xiQ);
}

/** Young players look worse than their latent quality (age effects in generation); correct so quality means current level. */
function ageAdjust(age: number): number {
  return age < 23 ? (23 - age) * 0.12 : 0;
}

/**
 * Summer arrivals: Poisson 3.5 (docs/04), at least the departures minus one so a squad is never
 * gutted, and never more than the room left under the 25 cap, so random signings never force a
 * release (docs/DEVIATIONS.md D16).
 */
export function summerArrivalCount(rng: Rng, departed: number, squadSize: number): number {
  const n = Math.max(poisson(rng, 3.5), departed - 1);
  return Math.max(0, Math.min(n, MAX_SQUAD - squadSize));
}

export function randomArrivals(c: Career, club: Club, rng: Rng, window: 'summer' | 'january', targeted = false, departed = 0): TransferMove[] {
  const rank = clubRank(c, club);
  // Poisson volumes (docs/04 section 6); in summer a club at least replaces most of who left
  const n = window === 'summer' ? summerArrivalCount(rng, departed, club.squad.length) : poisson(rng, 0.6);
  // squad quality follows the club's resources through its signings (docs/04 section 5)
  const drift = window === 'summer' ? 0.5 * Math.max(-0.6, Math.min(0.6, aiTargetGap(c, club))) : 0;
  const moves: TransferMove[] = [];
  const needs = neededPositions(c, club, targeted);
  for (let i = 0; i < n; i++) {
    const pos = rng.chance(targeted ? 0.85 : 0.6) ? needs[i % needs.length] : rng.pick(['CB', 'FBL', 'FBR', 'DM', 'CM', 'AM', 'WL', 'WR', 'ST'] as Position[]);
    let q: number;
    let reason = window === 'summer' ? 'Summer signing' : 'January signing';
    if (window === 'summer') {
      const coup = rng.chance(0.03);
      q = coup ? coupQuality(rank, rng) : Math.min(bandCap(rank), rng.normal(-0.3 + drift, 0.6));
      if (coup) reason = 'Coup signing';
    } else {
      q = Math.min(bandCap(rank) - 0.2, rng.normal(-0.5, 0.5));
    }
    moves.push(signPlayer(c, club, rng, { position: pos, quality: q, reason }));
  }
  return moves;
}

// ---------------------------------------------------------------- AI club evolution

/** Quality units per unit of net strength (the league calibration's mapping). */
export const Q_PER_STRENGTH = 1.05;

/** A club's XI level relative to the league average, in quality units. */
export function relativeLevel(c: Career, club: Club): number {
  const mean = c.clubs.reduce((s, x) => s + xiQuality(c, x), 0) / c.clubs.length;
  return xiQuality(c, club) - mean;
}

/**
 * AI clubs follow a slow-moving resources value (docs/04 section 5): next season's level is about
 * 0.85 x this season's relative to the league average, plus a smaller shock than the real 0.30 (the
 * rest of the variation comes through transfers and ageing). Squad quality then follows resources
 * through transfers (aiConverge), not by editing ratings.
 */
export function evolveResources(c: Career, rng: Rng): void {
  for (const club of c.clubs) {
    const now = relativeLevel(c, club) / Q_PER_STRENGTH;
    club.resources = 0.85 * now + rng.normal(0, 0.2);
  }
  const mean = c.clubs.reduce((s, x) => s + x.resources, 0) / c.clubs.length;
  for (const club of c.clubs) club.resources -= mean;
}

export function aiTargetGap(c: Career, club: Club): number {
  return club.resources * Q_PER_STRENGTH - relativeLevel(c, club);
}

/**
 * After an AI club's window: if its XI is still well away from what its resources buy, it makes one
 * or two more moves (sells its best player abroad, or signs above its XI level).
 */
export function aiConverge(c: Career, club: Club, rng: Rng, signOnly = false): TransferMove[] {
  const moves: TransferMove[] = [];
  for (let i = 0; i < 3; i++) {
    const gap = aiTargetGap(c, club);
    if (Math.abs(gap) < 0.12) break;
    if (gap < 0 && signOnly) break;
    if (gap < 0) {
      const t = activeTactic(club);
      const xiIds = new Set(t.slots.map((s) => s.playerId));
      const best = club.squad.filter((p) => xiIds.has(p.id) && !isGoalkeeper(p)).sort((a, b) => overall(b) - overall(a))[0];
      if (!best) break;
      club.squad = club.squad.filter((p) => p.id !== best.id);
      moves.push(moveOf(c, 'departure', best, club, rng.pick(OUTSIDE), 'Sold', xiQuality(c, club)));
      moves.push(signPlayer(c, club, rng, { position: best.primary, quality: -0.4, reason: 'Replacement signing' }));
    } else {
      const needs = neededPositions(c, club, true);
      if (club.squad.length >= MAX_SQUAD + 2) break;
      moves.push(signPlayer(c, club, rng, { position: needs[0], quality: Math.min(0.9, 0.3 + gap), reason: 'Summer signing' }));
    }
    const t = activeTactic(club);
    const { ip, oop } = tacticShapes(t);
    const xi = pickXiFor(club, ip, oop, c);
    t.slots.forEach((s, k) => (s.playerId = xi[k]?.id ?? s.playerId));
  }
  return moves;
}

function pickXiFor(club: Club, ip: Shape, oop: Shape, c: Career) {
  return pickXi(club.squad, ip, oop, c.normalisation.pop);
}

// ---------------------------------------------------------------- academy

export function academyIntake(c: Career, club: Club, rng: Rng, extra = 0): TransferMove[] {
  const moves: TransferMove[] = [];
  const invest = club.human && c.effects.youthInvestmentSeasons > 0;
  const n = 2 + (rng.chance(0.5) ? 1 : 0) + extra;
  const xiQ = xiQuality(c, club);
  for (let i = 0; i < n; i++) {
    const generational = rng.chance(0.005 / n);
    const p = generateProspect(rng, xiQ, `${club.id}a`, invest, generational);
    club.academy.push(p);
    moves.push(moveOf(c, 'academy', p, club, 'academy', generational ? 'Generational talent' : 'Academy intake', xiQ));
    if (generational && club.human) c.notifications.push({ id: `n${c.notifications.length}`, season: c.season, round: c.round, text: `Generational talent: ${p.name} (${Math.floor(p.age)}, ${p.primary}) has joined your academy. His potential is exceptional; he is still raw.`, kind: 'special' });
  }
  // academy players who are too old and never promoted are released
  club.academy = club.academy.filter((p) => p.age < 19.5);
  return moves;
}

export function promoteProspect(club: Club, id: string): boolean {
  if (club.squad.length >= MAX_SQUAD) return false;
  const p = club.academy.find((x) => x.id === id);
  if (!p) return false;
  club.academy = club.academy.filter((x) => x.id !== id);
  p.tags = p.tags.filter((t) => t !== 'NEW');
  for (const t of club.tactics) p.tacticFamiliarity[t.id] = 0.7;
  // in the 25 now; he can be given the Breakthrough prospect role (docs/04 section 7), starts as cover
  p.role = 'emergency';
  club.squad.push(p);
  return true;
}

/** AI: promote the best academy prospect when the squad needs bodies (below 23). */
export function aiPromote(club: Club): void {
  while (club.squad.length < 23 && club.academy.length) {
    const best = [...club.academy].sort((a, b) => devOverall(b) - devOverall(a))[0];
    if (best.age < 17) break;
    promoteProspect(club, best.id);
  }
}

// ---------------------------------------------------------------- cap

/** Ensure at least two goalkeepers (emergency free-agent signing) and, for AI clubs, the 25 cap. */
export function enforceSquadRules(c: Career, club: Club, rng: Rng): TransferMove[] {
  const moves: TransferMove[] = [];
  while (club.squad.filter(isGoalkeeper).length < MIN_GOALKEEPERS) {
    moves.push(signPlayer(c, club, rng, { position: 'GK', quality: -0.8, reason: 'Free agent goalkeeper' }));
  }
  if (!club.human) {
    while (club.squad.length > MAX_SQUAD) {
      const p = suggestRelease(club);
      if (!p) break;
      club.squad = club.squad.filter((x) => x.id !== p.id);
      moves.push(moveOf(c, 'release', p, club, 'released', 'Released (squad cap)', xiQuality(c, club)));
    }
  }
  return moves;
}

export function releasePlayer(c: Career, club: Club, id: string, loan = false): TransferMove | null {
  const p = club.squad.find((x) => x.id === id);
  if (!p) return null;
  if (isGoalkeeper(p) && club.squad.filter(isGoalkeeper).length <= MIN_GOALKEEPERS) return null;
  const xiQ = xiQuality(c, club);
  club.squad = club.squad.filter((x) => x.id !== id);
  return moveOf(c, 'release', p, club, loan ? 'on loan' : 'released', loan ? 'Loaned out (squad cap)' : 'Released (squad cap)', xiQ);
}

// ---------------------------------------------------------------- board options

export const BOARD_POOL: Omit<BoardOption, 'effect'>[] = [
  { id: 'marquee', name: 'Marquee signing', needsPosition: 1 },
  { id: 'two-squad', name: 'Two squad signings', needsPosition: 2 },
  { id: 'keep-star', name: 'Keep your star' },
  { id: 'youth', name: 'Youth investment' },
  { id: 'coaching', name: 'Elite coaching staff' },
  { id: 'science', name: 'Sports science' },
  { id: 'scouting', name: 'Targeted scouting' },
  { id: 'patience', name: 'Board patience' },
  { id: 'loans', name: 'Loan market access' },
];

export function boardOptionEffect(c: Career, id: string): string {
  const rank = c.board.strengthRank;
  const tier = tierForRank(rank).tier;
  switch (id) {
    case 'marquee': return `You choose the position. A player at the top of a ${tier.toLowerCase()} club's market band, about ${(bandCap(rank) + 0.3).toFixed(1)} SD above your current starting eleven.`;
    case 'two-squad': return 'You choose two positions. Two players at the level of your current starting eleven.';
    case 'keep-star': return 'Blocks one departure this summer: pick a player who was sold, poached or wanted out, and he stays.';
    case 'youth': return 'Better academy intake for the next 3 seasons, plus one extra prospect now.';
    case 'coaching': return 'Next season: familiarity and chemistry build 25% faster and players develop 15% faster.';
    case 'science': return 'Next season: 30% fewer injuries, and pressing and tempo fatigue cut by 15%.';
    case 'scouting': return "This summer's random signings are weighted toward your weakest positions for your tactic.";
    case 'patience': return `+1 year left (from ${c.board.yearsLeft} to ${Math.min(5, c.board.yearsLeft + 1)}).`;
    case 'loans': return 'Two young loanees with high potential join for one season (they return to their clubs next summer).';
    default: return '';
  }
}

export function drawBoardOptions(c: Career): BoardOption[] {
  const rng = Rng.derive(c.seed, 's', c.season, 'board-options');
  const n = c.board.extraOption ? 6 : 5;
  const pool = rng.shuffle([...BOARD_POOL]);
  return pool.slice(0, n).map((o) => ({ ...o, effect: boardOptionEffect(c, o.id) }));
}

export { POSITION_GROUP };
