/**
 * The career: creation and the season rhythm (docs/01 section 2). Pre-season, matchdays 1 to 19, the
 * January checkpoint, matchdays 20 to 38, the season review and the summer.
 */
import { applyRoles, defaultRoles, refreshAiTactic } from './ai';
import { gradeFor, januaryMood, januaryPar, preseasonBoard, tierForRank, yearsAfter, zScore, HALF_LUCK_SD } from './board';
import { JANUARY_AFTER_ROUND } from './calendar';
import { buildLeague, fitStyle, type Norm } from './league';
import type { Career, Club, Grade, SeasonRecord, Tier } from './model';
import { Rng } from './rng';
import { humanClub, offseasonTicks, phaseStatsForHalf, playRounds, startSeasonState, table } from './season';
import { TIERS } from './board';
import { overall } from './ratings';
import { OVERALL_PER_Q } from './transfers';

export const SAVE_VERSION = 1;

export interface NewCareerOptions {
  tier?: Tier | 'random';
  /** Faster settings for tests (fewer calibration iterations and par replays). */
  quick?: boolean;
}

export function createCareer(seed: string, opts: NewCareerOptions = {}): Career {
  const rng = Rng.derive(seed, 'career');
  let rank: number;
  if (!opts.tier || opts.tier === 'random') rank = 1 + rng.int(20);
  else {
    const t = TIERS.find((x) => x.tier === opts.tier)!;
    rank = t.from + rng.int(t.to - t.from + 1);
  }
  const built = buildLeague(seed, opts.quick ? { iterations: 2, parSeasons: 40, fitN: 200 } : {});
  const clubs = built.clubs;
  const human = clubs[rank - 1];
  human.human = true;
  const norm: Norm = built.norm;
  // your starting tactic is the best-fitting preset for your squad (the board's own par method); edit freely
  const fit = fitStyle(human, norm, `${seed}:human`, 400);
  human.style = fit.style;
  human.tactics = [{ ...fit.tactic, id: `${human.id}-t1`, name: 'Tactic A' }];
  human.activeTacticId = human.tactics[0].id;
  for (const c of clubs) applyRoles(c, defaultRoles(c, norm.pop));
  // every club starts with an academy of 4 to 8 prospects outside the 25 (docs/04 section 3)
  for (const c of clubs) {
    const r = Rng.derive(seed, 'academy-start', c.id);
    const level = c.squad.reduce((s, p) => s + p.quality, 0) / c.squad.length + 0.25;
    const n = 4 + r.int(5);
    for (let i = 0; i < n; i++) c.academy.push(generateProspect(r, level, `${c.id}a`));
  }
  const tier = tierForRank(rank);
  const career: Career = {
    version: SAVE_VERSION,
    seed,
    season: 1,
    phase: 'preseason',
    round: 0,
    humanId: human.id,
    clubs,
    calendar: [],
    results: {},
    matches: [],
    seasonStats: {},
    board: {
      tier: tier.tier, strengthRank: rank, targetPosition: tier.target, par: 0, parSecondHalf: null, parFirstHalf: 0,
      yearsLeft: 3, mood: null, halfZ: null, extraOption: false, parByClub: {},
    },
    effects: { youthInvestmentSeasons: 0, eliteCoaching: false, sportsScience: false, targetedScouting: false, keepStarId: null },
    history: [],
    transfers: [],
    injuryLog: [],
    notifications: [],
    boardOptions: [],
    pendingRelease: 0,
    januaryEdits: null,
    pace: [],
    nameCounter: 0,
    careerOver: null,
    normalisation: norm,
    ovAnchor: anchorOf(clubs),
    summerStep: null,
    blockableDepartures: [],
    departedPlayers: {},
    playerHistory: {},
    lastSeasonDev: [],
  };
  startSeasonState(career);
  preseasonBoard(career, opts.quick ? 40 : 120);
  return career;
}

function anchorOf(clubs: Club[]): number {
  const ps = clubs.flatMap((c) => c.squad);
  return ps.reduce((s, p) => s + (overall(p) - OVERALL_PER_Q * p.quality), 0) / ps.length;
}

export function position(c: Career, clubId = c.humanId): number {
  return table(c).findIndex((r) => r.clubId === clubId) + 1;
}

/** Simulate August to December (matchdays 1 to 19). */
export function simulateFirstHalf(c: Career): void {
  if (c.phase !== 'preseason') throw new Error(`cannot simulate the first half from ${c.phase}`);
  c.phase = 'first-half';
  playRounds(c, 1, JANUARY_AFTER_ROUND);
  c.phase = 'january';
}

/** January checkpoint: board mood, half-season Z, sacking rule, second-half par. Transfers run before this (transfers.ts). */
export function januaryBoard(c: Career, parSeasons = 120): void {
  const row = table(c).find((r) => r.clubId === c.humanId)!;
  const z = (row.points - c.board.parFirstHalf) / HALF_LUCK_SD;
  const pos = position(c);
  const m = januaryMood(z, pos);
  c.board.halfZ = z;
  c.board.mood = m.mood;
  for (const club of c.clubs) if (!club.human) refreshAiTactic(club, (c.normalisation as Norm).pop);
  januaryPar(c, parSeasons);
  if (m.sacked) {
    c.careerOver = { reason: `Sacked in January: half-season score ${z.toFixed(2)} and ${ordinal(pos)} in the table.` };
    c.phase = 'over';
    recordSeason(c, true);
  }
}

export function simulateSecondHalf(c: Career): void {
  if (c.phase !== 'january') throw new Error(`cannot simulate the second half from ${c.phase}`);
  c.phase = 'second-half';
  playRounds(c, JANUARY_AFTER_ROUND + 1, 38);
  c.phase = 'review';
  recordSeason(c, false);
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Season review: grade, years left, relegation ends the career. */
export function recordSeason(c: Career, sackedMidSeason: boolean): SeasonRecord {
  const tbl = table(c);
  const row = tbl.find((r) => r.clubId === c.humanId)!;
  const pos = tbl.indexOf(row) + 1;
  const human = humanClub(c);
  const champion = tbl[0].clubId;
  const z = sackedMidSeason ? (c.board.halfZ ?? zScore(row.points, c.board.parFirstHalf, HALF_LUCK_SD)) : zScore(row.points, c.board.par);
  const grade: Grade = sackedMidSeason ? 'Failed' : gradeFor(z, champion === c.humanId);
  const before = c.board.yearsLeft;
  const after = sackedMidSeason ? 0 : yearsAfter(before, grade);
  const relegated = tbl.slice(17).map((r) => r.clubId);
  const rec: SeasonRecord = {
    season: c.season,
    clubId: human.id,
    clubName: human.name,
    tier: c.board.tier,
    strengthRank: c.board.strengthRank,
    targetPosition: c.board.targetPosition,
    position: pos,
    points: row.points,
    par: sackedMidSeason ? c.board.parFirstHalf : c.board.par,
    xPoints: row.xPoints,
    z,
    grade,
    yearsBefore: before,
    yearsAfter: after,
    champion,
    relegated,
    trophies: champion === c.humanId ? [`League champions ${seasonLabel(c.season)}`] : [],
    phaseStats: [phaseStatsForHalf(c, c.humanId, 1), phaseStatsForHalf(c, c.humanId, 2)].filter(Boolean) as SeasonRecord['phaseStats'],
  };
  c.history = c.history.filter((h) => h.season !== c.season);
  c.history.push(rec);
  if (sackedMidSeason) c.board.yearsLeft = 0;
  if (!sackedMidSeason) {
    c.board.yearsLeft = after;
    c.board.extraOption = grade === 'Exceeded' || grade === 'Outstanding';
    if (relegated.includes(c.humanId)) {
      c.careerOver = { reason: `Relegated in ${ordinal(pos)} place. The career ends with relegation.` };
    } else if (after <= 0) {
      c.careerOver = { reason: `Sacked after the season: the board's patience ran out (grade ${grade}).` };
    }
  }
  return rec;
}

export function seasonLabel(season: number): string {
  const y = 2026 + season - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

export { offseasonTicks };
export type { Club };

// ======================================================================= January window

import {
  academyIntake, aiConverge, aiPromote, aiTargetGap, bandCap, coupQuality, departures, drawBoardOptions, enforceSquadRules, evolveResources, joinClub, neededPositions,
  moveOf, promoteProspect, randomArrivals, releasePlayer, signPlayer, summerArrivalCount, xiQuality,
} from './transfers';
import { agePairs, applyTacticChange } from './familiarity';
import { overCap, MAX_SQUAD } from './squadRules';
import { activeTactic, bestRolesFor, benchOrder, cloneTactic, pickXi, tacticDistance, validateRoles } from './tactics';
import { tacticShapes } from './positions';
import { isAvailable } from './fitness';
import { devOverall, type Position } from './players';
import type { LoanSpell, Tactic, TransferMove } from './model';
import { generateProspect, generateSquad } from './squadgen';
import { clubName } from './names';
import { computeFixturePar, depthGapForRank, LEVEL_PER_STRENGTH, PROFILE_STYLES, seedPairMinutes, startersForStyle, staticEngineTeam } from './league';
import { PARAMS, TEMPLATE } from './params';
import { meanRating } from './league';
import { phaseRatings, slotScore, teamPhaseValues } from './ratings';
import { xiEntries } from './tactics';
import { PHASE_KEYS } from './types';
import { recentreNormalisation } from './normalise';

function notify(c: Career, text: string, kind: 'info' | 'transfer' | 'board' | 'academy' | 'injury' | 'special' = 'info'): void {
  c.notifications.push({ id: `n${c.season}-${c.notifications.length}`, season: c.season, round: c.round, text, kind });
}

/** Remove departed players from a tactic and fill the holes with the best available players. */
export function repairTactic(club: Club, t: Tactic, pop: Norm['pop']): void {
  const ids = new Set(club.squad.map((p) => p.id));
  const { ip, oop } = tacticShapes(t);
  const used = new Set(t.slots.map((s) => s.playerId).filter((id): id is string => !!id && ids.has(id)));
  t.slots.forEach((s, i) => {
    if (s.playerId && ids.has(s.playerId)) return;
    const cand = club.squad.filter((p) => !used.has(p.id) && isAvailable(p))
      .map((p) => ({ p, sc: slotScore(p, ip.slots[i].pos, oop.slots[i].pos, pop) }))
      .sort((a, b) => b.sc - a.sc)[0];
    s.playerId = cand ? cand.p.id : null;
    if (cand) used.add(cand.p.id);
  });
  const xi = t.slots.map((s) => club.squad.find((p) => p.id === s.playerId) ?? null);
  const keep = t.bench.filter((id) => ids.has(id) && !used.has(id));
  const fresh = benchOrder(club.squad, xi, ip, oop, pop).filter((id) => !keep.includes(id));
  t.bench = [...keep, ...fresh].slice(0, 10);
  validateRoles(t, club.squad, pop);
}

/** The January window happens instantly at the checkpoint: fewer, smaller moves than summer. */
export function januaryWindow(c: Career): TransferMove[] {
  const all: TransferMove[] = [];
  const pop = (c.normalisation as Norm).pop;
  for (const club of c.clubs) {
    const rng = Rng.derive(c.seed, 's', c.season, 'january', club.id);
    const moves = [...departures(c, club, rng, { window: 'january' }), ...randomArrivals(c, club, rng, 'january')];
    moves.push(...enforceSquadRules(c, club, rng));
    for (const t of club.tactics) repairTactic(club, t, pop);
    if (club.human) all.push(...moves);
  }
  c.transfers.push({ season: c.season, window: 'january', moves: all });
  for (const m of all) notify(c, m.kind === 'arrival' ? `${m.name} (${m.position}, ${m.age}) joined from ${clubLabel(c, m.otherClub)}.` : `${m.name} left: ${m.reason.toLowerCase()}.`, 'transfer');
  c.pendingRelease = overCap(humanClub(c));
  return all;
}

export function clubLabel(c: Career, id: string): string {
  return c.clubs.find((x) => x.id === id)?.name ?? id;
}

/** January: confirm an edited tactic. The familiarity cost is the convex function of tactic distance. */
export function confirmJanuaryTactic(c: Career, edited: Tactic): { distance: number; familiarityAfter: number } {
  const club = humanClub(c);
  const idx = club.tactics.findIndex((t) => t.id === edited.id);
  if (idx < 0) throw new Error('unknown tactic');
  const before = club.tactics[idx];
  const d = tacticDistance(before, edited);
  club.tactics[idx] = cloneTactic(edited);
  if (d > 0) applyTacticChange(club, club.tactics[idx], d);
  const xi = club.tactics[idx].slots.map((s) => club.squad.find((p) => p.id === s.playerId)).filter(Boolean) as Club['squad'];
  const fam = xi.reduce((s, p) => s + (p.tacticFamiliarity[edited.id] ?? 0.4), 0) / Math.max(1, xi.length);
  c.januaryEdits = { tacticDistance: d, familiarityAfter: fam };
  return { distance: d, familiarityAfter: fam };
}

// ======================================================================= summer

/** Promoted clubs start at roughly -0.44 net strength (docs/04 section 5). */
function promotedClub(c: Career, rng: Rng, idx: number, used: Set<string>): Club {
  const s = Math.max(-1.2, Math.min(0.2, rng.normal(TEMPLATE.promoted_net_strength_mean, TEMPLATE.promoted_net_strength_sd)));
  const profile = rng.pick(['balanced', 'balanced', 'pace-press', 'technical', 'physical', 'young'] as const);
  const intended = rng.pick(PROFILE_STYLES[profile]);
  const nm = clubName(rng, used);
  const id = `c${idx}`;
  const leagueQ = c.clubs.reduce((sum, x) => sum + xiQuality(c, x), 0) / c.clubs.length;
  const club: Club = {
    id, name: nm.name, short: nm.short, colours: nm.colours, human: false,
    squad: generateSquad(rng, { level: leagueQ + s * LEVEL_PER_STRENGTH, profile, depthGap: depthGapForRank(17), idPrefix: `${id}p`, starters: startersForStyle(intended) }),
    academy: [], tactics: [], activeTacticId: '', style: intended, profile, resources: s, pairMinutes: {},
    aiChemistry: 0.85, seasonsInLeague: 0, promoted: true,
  };
  return club;
}

function usedNames(c: Career): Set<string> {
  return new Set(c.clubs.map((x) => x.name.split(' ')[0]));
}

/** Start the summer: relegation and promotion, resources, contracts, loans back, off-season development, departures. */
export function startSummer(c: Career): void {
  if (c.phase !== 'review') throw new Error(`cannot start the summer from ${c.phase}`);
  if (c.careerOver) { c.phase = 'over'; return; }
  const rng = Rng.derive(c.seed, 's', c.season, 'summer');
  const pop = (c.normalisation as Norm).pop;
  const rec = c.history[c.history.length - 1];
  // relegation of AI clubs, replaced by promoted clubs
  const used = usedNames(c);
  let nextIdx = Math.max(...c.clubs.map((x) => Number(x.id.slice(1)))) + 1;
  for (const id of rec.relegated) {
    if (id === c.humanId) continue;
    const i = c.clubs.findIndex((x) => x.id === id);
    const fresh = promotedClub(c, rng, nextIdx++, used);
    const fit = fitStyle(fresh, c.normalisation as Norm, `${c.seed}:s${c.season}:promoted:${fresh.id}`, 300);
    fresh.style = fit.style;
    fresh.tactics = [{ ...fit.tactic, id: `${fresh.id}-t1`, name: fit.style }];
    fresh.activeTacticId = fresh.tactics[0].id;
    seedPairMinutes(rng, fresh, fresh.tactics[0].slots.map((sl) => sl.playerId));
    applyRoles(fresh, defaultRoles(fresh, pop));
    c.clubs[i] = fresh;
    notify(c, `${fresh.name} were promoted.`, 'info');
  }
  for (const club of c.clubs) club.seasonsInLeague++;
  evolveResources(c, rng);
  // the season's development summary (before off-season changes)
  c.lastSeasonDev = humanClub(c).squad.map((p) => ({ playerId: p.id, name: p.name, change: devOverall(p) - p.dev.seasonStartOverall })).sort((a, b) => b.change - a.change);
  for (const p of humanClub(c).squad) (c.playerHistory[p.id] ??= []).push({ season: c.season, overallStart: p.dev.seasonStartOverall, overallEnd: devOverall(p) });
  // effects that last one season expire
  c.effects.eliteCoaching = false;
  c.effects.sportsScience = false;
  c.effects.targetedScouting = false;
  c.effects.keepStarId = null;
  if (c.effects.youthInvestmentSeasons > 0) c.effects.youthInvestmentSeasons--;
  // contracts, loans returning, last season's NEW tags
  for (const club of c.clubs) {
    club.squad = club.squad.filter((p) => !(p.tags.includes('LOAN')));
    for (const p of club.squad) {
      p.contractYears -= 1;
      p.tags = p.tags.filter((t) => t !== 'NEW');
    }
  }
  offseasonTicks(c);
  // departures for every club
  c.departedPlayers = {};
  const humanMoves: TransferMove[] = [];
  const aiDeparted = new Map<string, number>();
  for (const club of c.clubs) {
    const r = Rng.derive(c.seed, 's', c.season, 'summer-out', club.id);
    const before = new Map(club.squad.map((p) => [p.id, p]));
    const moves = departures(c, club, r, { window: 'summer' });
    aiDeparted.set(club.id, moves.length);
    if (club.human) {
      humanMoves.push(...moves);
      for (const m of moves) c.departedPlayers[m.playerId] = structuredClone(before.get(m.playerId)!);
      c.blockableDepartures = moves.filter((m) => m.reason !== 'Retired' && m.reason !== 'Contract expired').map((m) => m.playerId);
    }
  }
  // AI clubs complete their windows now: arrivals (tracking resources), academy, promotions, cap
  for (const club of c.clubs) {
    if (club.human) continue;
    const r = Rng.derive(c.seed, 's', c.season, 'summer-ai', club.id);
    if (!club.tactics.length) {
      const fit = fitStyle(club, c.normalisation as Norm, `${c.seed}:s${c.season}:promoted:${club.id}`, 300);
      club.style = fit.style;
      club.tactics = [{ ...fit.tactic, id: `${club.id}-t1`, name: fit.style }];
      club.activeTacticId = club.tactics[0].id;
      seedPairMinutes(r, club, club.tactics[0].slots.map((s) => s.playerId));
    }
    const gap = aiTargetGap(c, club);
    const n = summerArrivalCount(r, aiDeparted.get(club.id) ?? 0, club.squad.length);
    const rank = Object.keys(c.board.parByClub).length ? Object.keys(c.board.parByClub).sort((a, b) => c.board.parByClub[b] - c.board.parByClub[a]).indexOf(club.id) + 1 || 17 : 10;
    const needs = neededPositions(c, club, false);
    for (let i = 0; i < n; i++) {
      const coup = r.chance(0.03);
      const q = coup ? coupQuality(rank, r) : Math.min(bandCap(rank), r.normal(-0.3 + 0.5 * Math.max(-0.6, Math.min(0.6, gap)), 0.6));
      signPlayer(c, club, r, { position: r.chance(0.65) ? needs[i % needs.length] : r.pick(['CB', 'CM', 'ST', 'WL', 'WR', 'FBL', 'FBR', 'DM', 'AM'] as Position[]), quality: q, reason: coup ? 'Coup signing' : 'Summer signing' });
    }
    academyIntake(c, club, r);
    aiPromote(club);
    for (const t of club.tactics) repairTactic(club, t, pop);
    aiConverge(c, club, r);
    enforceSquadRules(c, club, r);
    for (const t of club.tactics) repairTactic(club, t, pop);
  }
  // your players out on loan: contracts run down while away; those due back wait for your call
  // after the board pick, unless the contract ran out (D21)
  const human = humanClub(c);
  for (const l of c.loansOut ?? []) {
    l.player.contractYears -= 1;
    if (l.backSeason > c.season) continue;
    if (l.player.contractYears <= 0) {
      humanMoves.push(moveOf(c, 'departure', l.player, human, '', LOAN_EXPIRED, xiQuality(c, human)));
      l.due = false;
      l.backSeason = -1;
    } else {
      l.due = true;
      l.player.injury = undefined; // a season to recover
    }
  }
  if (c.loansOut) c.loansOut = c.loansOut.filter((l) => l.backSeason !== -1);
  c.transfers.push({ season: c.season, window: 'summer', moves: humanMoves });
  for (const m of humanMoves) notify(c, `${m.name} left: ${m.reason.toLowerCase()}.`, 'transfer');
  for (const l of c.loansOut ?? []) if (l.due) notify(c, `${l.player.name} is back from loan: bring him back, loan him again or release him.`, 'transfer');
  c.boardOptions = drawBoardOptions(c);
  c.summerStep = 'pick';
  c.phase = 'summer';
}

export interface BoardPickChoice {
  positions?: Position[];
  playerId?: string;
}

/** Apply the board pick, then the human's arrivals and academy intake. */
export function applyBoardPick(c: Career, optionId: string, choice: BoardPickChoice = {}): TransferMove[] {
  if (c.phase !== 'summer' || c.summerStep !== 'pick') throw new Error('no board pick pending');
  const opt = c.boardOptions.find((o) => o.id === optionId);
  if (!opt) throw new Error(`option ${optionId} was not offered`);
  const club = humanClub(c);
  const rng = Rng.derive(c.seed, 's', c.season, 'summer-human');
  const moves: TransferMove[] = [];
  const rank = c.board.strengthRank;
  let extraProspect = 0;
  switch (optionId) {
    case 'marquee': {
      const pos = choice.positions?.[0] ?? neededPositions(c, club, true)[0];
      moves.push(signPlayer(c, club, rng, { position: pos, quality: bandCap(rank) + 0.3, age: 25 + rng.int(4), reason: 'Marquee signing (board)' }));
      break;
    }
    case 'two-squad': {
      const ps = choice.positions?.length ? choice.positions : neededPositions(c, club, true).slice(0, 2);
      for (const pos of ps.slice(0, 2)) moves.push(signPlayer(c, club, rng, { position: pos, quality: rng.normal(0, 0.15), reason: 'Squad signing (board)' }));
      break;
    }
    case 'keep-star': {
      const id = choice.playerId ?? c.blockableDepartures[0];
      const p = id ? c.departedPlayers[id] : undefined;
      if (p && c.blockableDepartures.includes(id!)) {
        for (const other of c.clubs) other.squad = other.squad.filter((x) => x.id !== p.id);
        club.squad.push(p);
        c.effects.keepStarId = p.id;
        const t = c.transfers[c.transfers.length - 1];
        t.moves = t.moves.filter((m) => m.playerId !== p.id);
        notify(c, `The board blocked ${p.name}'s departure. He stays.`, 'board');
      }
      break;
    }
    case 'youth': c.effects.youthInvestmentSeasons = 3; extraProspect = 1; break;
    case 'coaching': c.effects.eliteCoaching = true; break;
    case 'science': c.effects.sportsScience = true; break;
    case 'scouting': c.effects.targetedScouting = true; break;
    case 'patience': c.board.yearsLeft = Math.min(5, c.board.yearsLeft + 1); break;
    case 'loans': {
      const needs = neededPositions(c, club, true);
      for (let i = 0; i < 2; i++) moves.push(signPlayer(c, club, rng, { position: needs[i % needs.length], quality: -0.2, age: 19 + rng.int(3), tag: 'LOAN', reason: 'Loan signing (board)' }));
      break;
    }
  }
  // departures from the 25 (a contract that ran out on loan was not in it)
  const departedCount = (c.transfers[c.transfers.length - 1]?.moves ?? []).filter((m) => m.kind === 'departure' && m.reason !== LOAN_EXPIRED).length;
  moves.push(...randomArrivals(c, club, rng, 'summer', c.effects.targetedScouting, departedCount));
  // your club's resources buy signings too: if the squad has fallen well below them, the board funds a move
  for (const tt of club.tactics) repairTactic(club, tt, (c.normalisation as Norm).pop);
  moves.push(...aiConverge(c, club, rng, true));
  const academy = academyIntake(c, club, rng, extraProspect);
  moves.push(...enforceSquadRules(c, club, rng));
  const t = c.transfers[c.transfers.length - 1];
  t.moves.push(...moves, ...academy);
  for (const m of moves) if (m.kind === 'arrival') notify(c, `${m.name} (${m.position}, ${m.age}) joined: ${m.reason.toLowerCase()}.`, 'transfer');
  for (const m of academy) notify(c, `Academy: ${m.name} (${m.position}, ${m.age}) joined the academy.`, 'academy');
  for (const tt of club.tactics) repairTactic(club, tt, (c.normalisation as Norm).pop);
  c.pendingRelease = overCap(club);
  c.summerStep = 'arrivals';
  return moves;
}

/** Release or loan players until the squad is within 25. */
export function releasePlayers(c: Career, ids: string[], loan = false): TransferMove[] {
  const club = humanClub(c);
  const moves: TransferMove[] = [];
  for (const id of ids) {
    const p = club.squad.find((x) => x.id === id);
    const m = releasePlayer(c, club, id, loan);
    if (!m) continue;
    moves.push(m);
    // a loan is a season away, not a release: he is back the next summer, when you decide (D21).
    // Someone you only have on loan yourself goes back to his club instead.
    if (loan && p && !p.tags.includes('LOAN')) (c.loansOut ??= []).push({ player: p, backSeason: c.phase === 'summer' ? c.season + 1 : c.season, due: false });
  }
  const t = c.transfers[c.transfers.length - 1];
  if (t) t.moves.push(...moves);
  for (const tt of club.tactics) repairTactic(club, tt, (c.normalisation as Norm).pop);
  c.pendingRelease = overCap(club);
  return moves;
}

export function promoteAcademyPlayer(c: Career, id: string): boolean {
  const club = humanClub(c);
  const ok = promoteProspect(club, id);
  if (ok) for (const t of club.tactics) repairTactic(club, t, (c.normalisation as Norm).pop);
  return ok;
}

export type LoanChoice = 'return' | 'loan' | 'release';
export const LOAN_EXPIRED = 'Contract expired while on loan';

/** Players back from loan this summer, waiting for your decision. */
export function loansDue(c: Career): LoanSpell[] {
  return (c.loansOut ?? []).filter((l) => l.due);
}

/**
 * Your call on a player back from loan (after the board pick, so the summer's signings are already
 * in): bring him back into the 25 (the cap check follows), loan him out for another season, or release him.
 */
export function decideLoanReturn(c: Career, playerId: string, choice: LoanChoice): TransferMove | null {
  if (c.phase !== 'summer') throw new Error('loan decisions are made in the summer');
  if (c.summerStep === 'pick') throw new Error('pick a board option first');
  const l = loansDue(c).find((x) => x.player.id === playerId);
  if (!l) throw new Error('that player is not back from loan');
  const club = humanClub(c);
  const p = l.player;
  if (choice === 'loan') {
    l.due = false;
    l.backSeason = c.season + 1;
    notify(c, `${p.name} goes out on loan again until next summer.`, 'transfer');
    return null;
  }
  c.loansOut = (c.loansOut ?? []).filter((x) => x !== l);
  const t = c.transfers[c.transfers.length - 1];
  const xiQ = xiQuality(c, club);
  if (choice === 'release') {
    const m = moveOf(c, 'release', p, club, 'released', 'Released after his loan', xiQ);
    t.moves.push(m);
    notify(c, `${p.name} was released after his loan.`, 'transfer');
    return m;
  }
  joinClub(club, p);
  const m = moveOf(c, 'arrival', p, club, '', 'Back from loan', xiQ);
  t.moves.push(m);
  for (const tt of club.tactics) repairTactic(club, tt, (c.normalisation as Norm).pop);
  c.pendingRelease = overCap(club);
  notify(c, `${p.name} (${p.primary}, ${Math.floor(p.age)}) is back from loan.`, 'transfer');
  return m;
}

/** Start the next season: new calendar, re-centred ratings, drilled tactics, new par and tier. */
export function startNextSeason(c: Career, parSeasons = 120): void {
  if (c.phase !== 'summer') throw new Error(`cannot start a season from ${c.phase}`);
  if (c.pendingRelease > 0) throw new Error(`squad is over the cap by ${c.pendingRelease}`);
  if (c.summerStep === 'pick') throw new Error('pick a board option first');
  if (loansDue(c).length) throw new Error('decide on the players back from loan first');
  c.season += 1;
  c.summerStep = null;
  c.januaryEdits = null;
  c.boardOptions = [];
  for (const club of c.clubs) {
    agePairs(club);
    for (const t of club.tactics) repairTactic(club, t, (c.normalisation as Norm).pop);
  }
  recentreNormalisation(c);
  startSeasonState(c);
  preseasonBoard(c, parSeasons);
  for (const club of c.clubs) if (!club.human) applyRoles(club, defaultRoles(club, (c.normalisation as Norm).pop));
  c.phase = 'preseason';
}

export { joinClub, MAX_SQUAD, bestRolesFor, pickXi, activeTactic, xiEntries, phaseRatings, teamPhaseValues, meanRating, staticEngineTeam, computeFixturePar, PARAMS, PHASE_KEYS };
