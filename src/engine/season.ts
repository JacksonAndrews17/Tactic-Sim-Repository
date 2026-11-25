/**
 * The matchday loop (docs/01 section 2, docs/05): calendar, selection and rotation, ratings
 * recomputed every matchday, the match engine, player events and ratings, condition, injuries,
 * chemistry, familiarity, morale and development ticks, the table, and the January pause.
 */
import { buildCalendar, JANUARY_AFTER_ROUND } from './calendar';
import { addSharedMinutes, playerFamiliarity, preseasonDrill, teamChemistry, teamFamiliarity, trainingTick } from './familiarity';
import { conditionDrop, injure, isAvailable, matchInjuryChance, passDays, trainingInjuryChance } from './fitness';
import { devTick, minutesShare, newDevSeason, OFFSEASON_TICKS, rollingRating } from './development';
import { meanRating, type Norm } from './league';
import { simulateMatch } from './match';
import type { Career, Club, CompactResult, Lineup, MatchResult, PhaseSeasonStats, SubEvent, TableRow, Tactic } from './model';
import { afterMatch, shareCheck } from './morale';
import { attribute } from './playerEvents';
import { devOverall, emptySeasonStats, POSITION_GROUP, type Player } from './players';
import { formNoise, phaseRatings, roleStars, type XiEntry } from './ratings';
import { Rng } from './rng';
import { selectTeam, minutesPlayed, type MatchSelection, type PlannedSub } from './selection';
import { tacticalLoad, sliderArray } from './situational';
import { tacticGeometry, tacticShapes } from './positions';
import { activeTactic, toEngineTactic } from './tactics';
import type { EngineTeam, SituationalSubs, TeamMatchStats } from './types';
import { COEFS, instructionFit } from './instructions';

export function normOf(c: Career): Norm {
  return c.normalisation as Norm;
}

export function clubById(c: Career, id: string): Club {
  const club = c.clubs.find((x) => x.id === id);
  if (!club) throw new Error(`no club ${id}`);
  return club;
}

export function humanClub(c: Career): Club {
  return clubById(c, c.humanId);
}

/** Expected points from xG (independent Poisson goals), for the luck split. */
export function xPointsFromXg(a: number, b: number): [number, number] {
  const pmf = (l: number) => {
    const out: number[] = [];
    let p = Math.exp(-l);
    for (let k = 0; k < 11; k++) { out.push(p); p *= l / (k + 1); }
    return out;
  };
  const pa = pmf(a), pb = pmf(b);
  let win = 0, draw = 0, loss = 0;
  for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) {
    const q = pa[i] * pb[j];
    if (i > j) win += q; else if (i === j) draw += q; else loss += q;
  }
  return [3 * win + draw, 3 * loss + draw];
}

const isDefensive = (p: Player) => POSITION_GROUP[p.primary] === 'DEF' || p.primary === 'DM';
const isAttacking = (p: Player) => POSITION_GROUP[p.primary] === 'FWD' || p.primary === 'AM';
const ATTACK_SLOTS = [10, 9, 7, 8, 6];
const DEFENCE_SLOTS = [5, 2, 3, 1, 4];

/**
 * Situational substitutions (docs/05 section 3, step 7): the rating shift a protecting side gets
 * from bringing on a defender for an attacker, and a chasing side from the reverse. Only possible
 * when the bench has the right kind of player; never more changes than were planned.
 */
export function situationalSubsFor(sel: MatchSelection): SituationalSubs {
  const plannedOn = new Set(sel.subs.map((s) => s.on.id));
  const free = sel.bench.filter((p) => !plannedOn.has(p.id) && p.primary !== 'GK');
  return {
    protect: free.some(isDefensive) ? COEFS.sub_shift : 0,
    push: free.some(isAttacking) ? COEFS.sub_shift : 0,
    max: sel.subs.length,
  };
}

/** Turn the engine's situational changes into actual substitutions, replacing that window's planned change. */
export function applySituationalSubs(sel: MatchSelection, events: { minute: number; kind: 'protect' | 'push' }[]): void {
  for (const ev of events) {
    const w0 = ev.minute - 1;
    const i = sel.subs.findIndex((s) => s.minute >= w0 && s.minute < w0 + 10 && s.reason !== 'protect' && s.reason !== 'push');
    if (i < 0) continue;
    const taken = new Set(sel.subs.filter((_, k) => k !== i).map((s) => s.slot));
    const usedOn = new Set(sel.subs.filter((_, k) => k !== i).map((s) => s.on.id));
    const slots = ev.kind === 'protect' ? ATTACK_SLOTS : DEFENCE_SLOTS;
    const slot = slots.find((sl) => !taken.has(sl));
    const want = ev.kind === 'protect' ? isDefensive : isAttacking;
    const on = sel.bench.find((p) => !usedOn.has(p.id) && p.primary !== 'GK' && want(p));
    if (slot === undefined || !on) continue;
    sel.subs[i] = { minute: sel.subs[i].minute, slot, off: sel.xi[slot], on, reason: ev.kind };
  }
  sel.subs.sort((a, b) => a.minute - b.minute);
}

/** Bench gap for the planned substitutions (rating units per substitute). */
export function plannedBenchGap(entries: XiEntry[], subs: PlannedSub[], t: Tactic, norm: Norm): number {
  if (!subs.length) return 0.35;
  const ip = tacticGeometry(t);
  const before = meanRating(phaseRatings(entries, t.setPieces, ip, norm));
  // the starters' late tiredness is the engine's fatigue term; the gap is about quality only
  const swapped = entries.map((e) => ({ ...e }));
  for (const s of subs) swapped[s.slot] = { ...swapped[s.slot], player: s.on, condition: entries[s.slot].condition };
  const after = meanRating(phaseRatings(swapped, t.setPieces, ip, norm));
  // the engine applies the gap per substitution slot on its 5-change schedule, so fewer changes mean less gap
  return Math.min(0.8, Math.max(0, ((before - after) * 11) / 5));
}

/** Opponent bands and importance from par ranks. */
function strengthOrder(c: Career): string[] {
  return [...c.clubs].sort((a, b) => (c.board.parByClub[b.id] ?? 0) - (c.board.parByClub[a.id] ?? 0)).map((x) => x.id);
}

export function importanceOf(c: Career, clubId: string, oppId: string): number {
  const order = strengthOrder(c).filter((id) => id !== clubId);
  const r = order.indexOf(oppId);
  return r < 0 ? 0.5 : 1 - r / Math.max(1, order.length - 1);
}

/** Opponent variants: pick the tactic trained for this kind of opponent, else the active one. */
export function tacticFor(c: Career, club: Club, oppId: string): Tactic {
  if (club.tactics.length === 1) return club.tactics[0];
  const diff = (c.board.parByClub[oppId] ?? 50) - (c.board.parByClub[club.id] ?? 50);
  const band = diff > 5 ? 'stronger' : diff < -5 ? 'weaker' : 'similar';
  return club.tactics.find((t) => t.use === band) ?? activeTactic(club);
}

export function boostOf(c: Career, club: Club): number {
  return club.human && c.effects.eliteCoaching ? 1.25 : 1;
}

function buildEngineTeam(c: Career, club: Club, sel: MatchSelection, rng: Rng): { team: EngineTeam; lineup: Lineup } {
  const norm = normOf(c);
  const t = sel.tactic;
  const ip = tacticGeometry(t);
  const noise = formNoise(sel.entries, rng);
  const ratings = phaseRatings(sel.entries, t.setPieces, ip, norm, noise);
  const fam = teamFamiliarity(sel.xi, t.id);
  const chem = club.human ? teamChemistry(club, sel.xi, boostOf(c, club)) : club.aiChemistry;
  const gap = plannedBenchGap(sel.entries, sel.subs, t, norm);
  const tactic = toEngineTactic(t);
  const situSubs = situationalSubsFor(sel);
  return {
    team: { ratings, tactic, chemistry: chem, familiarity: fam, benchGap: gap, fit: instructionFit(sel.entries), situSubs },
    lineup: {
      clubId: club.id,
      starters: sel.entries.map((e, slot) => ({ slot, playerId: e.player.id, pos: e.oopPos, ipRole: e.ipRole, oopRole: e.oopRole, condition: Math.round(e.player.condition) })),
      bench: sel.bench.map((p) => p.id),
      ratings,
      tactic,
      tacticId: t.id,
      familiarity: fam,
      chemistry: chem,
      benchGap: gap,
    },
  };
}

const STAT_KEYS: (keyof TeamMatchStats)[] = [
  'sequences', 'pastBuildUp', 'pastProgression', 'shots', 'bigChances', 'xg', 'goals', 'highTurnoversWon', 'highTurnoversConceded',
  'transitionShots', 'transitionXg', 'transitionShotsConceded', 'transitionXgConceded', 'setPieceXg', 'openPlayXg', 'counterpressRegains', 'lateFatigue', 'possession', 'lateXgAgainst',
  'fouls', 'yellows', 'setPiecesConceded', 'offsideCatches', 'trapBeaten', 'crossesFaced', 'highTurnoversFromRestarts',
];

function accumulateStats(c: Career, clubId: string, half: 1 | 2, st: TeamMatchStats, against: TeamMatchStats): void {
  const s = c.seasonStats[clubId] ?? (c.seasonStats[clubId] = [{ matches: 0 }, { matches: 0 }]);
  const h = s[half - 1];
  h.matches = (h.matches ?? 0) + 1;
  for (const k of STAT_KEYS) h[k] = (h[k] ?? 0) + (st[k] as number);
  h.xgAgainst = (h.xgAgainst ?? 0) + against.xg;
  h.goalsAgainst = (h.goalsAgainst ?? 0) + against.goals;
  h.shotsAgainst = (h.shotsAgainst ?? 0) + against.shots;
}

/** Per-match, per-team averages for a half, for one club and the league. */
export function phaseStatsForHalf(c: Career, clubId: string, half: 1 | 2): PhaseSeasonStats | null {
  const mine = c.seasonStats[clubId]?.[half - 1];
  if (!mine || !mine.matches) return null;
  const norm = (h: Record<string, number>) => Object.fromEntries(Object.entries(h).filter(([k]) => k !== 'matches').map(([k, v]) => [k, v / h.matches]));
  const league: Record<string, number> = {};
  let n = 0;
  for (const id of Object.keys(c.seasonStats)) {
    const h = c.seasonStats[id][half - 1];
    if (!h.matches) continue;
    n++;
    for (const [k, v] of Object.entries(norm(h))) league[k] = (league[k] ?? 0) + v;
  }
  for (const k of Object.keys(league)) league[k] /= n;
  return { half, mine: norm(mine), league };
}

function recordPlayerLine(p: Player, line: { minutes: number; rating: number; goals: number; assists: number; xg: number; xa: number; started: boolean; shots: number; highTurnovers: number }): void {
  const s = p.season;
  if (line.started) s.starts++; else s.subApps++;
  s.minutes += line.minutes;
  s.goals += line.goals;
  s.assists += line.assists;
  s.xg += line.xg;
  s.xa += line.xa;
  s.shots += line.shots;
  s.highTurnovers += line.highTurnovers;
  s.ratings.push(line.rating);
  p.form.push(line.rating);
  if (p.form.length > 10) p.form.shift();
}

export interface FixtureOptions {
  /** Extra engine replays of the same selections: expected points for low-noise labs (rotation test). */
  replays?: number;
}

export function playFixture(c: Career, round: number, home: Club, away: Club, restDays: number, opts: FixtureOptions = {}): MatchResult | CompactResult {
  const base = ['s', c.season, 'r', round, home.id, away.id];
  const mrng = Rng.derive(c.seed, ...base, 'match');
  const srng = Rng.derive(c.seed, ...base, 'select');
  const drng = Rng.derive(c.seed, ...base, 'detail');
  const irng = Rng.derive(c.seed, ...base, 'injury');
  const norm = normOf(c);
  const sels = [home, away].map((club, i) => {
    const opp = i === 0 ? away : home;
    const t = tacticFor(c, club, opp.id);
    for (const p of club.squad) if (isAvailable(p)) p.season.availableMatches++;
    return selectTeam(club, t, { importance: importanceOf(c, club.id, opp.id), restDays, round, rng: srng, pop: norm.pop, load: tacticalLoad(sliderArray(t.sliders)) });
  }) as [MatchSelection, MatchSelection];
  const built = [buildEngineTeam(c, home, sels[0], srng), buildEngineTeam(c, away, sels[1], srng)];
  const sim = simulateMatch(built[0].team, built[1].team, mrng, undefined, { detail: true, detailRng: drng });
  for (const ti of [0, 1] as const) applySituationalSubs(sels[ti], sim.situationalSubs.filter((e) => e.team === ti));
  const att = attribute(sim, sels, [home.id, away.id], norm.pop, drng);
  const xp = xPointsFromXg(sim.xg[0], sim.xg[1]);
  const id = `S${c.season}R${round}${home.id}${away.id}`;
  const half: 1 | 2 = round <= JANUARY_AFTER_ROUND ? 1 : 2;
  accumulateStats(c, home.id, half, sim.stats[0], sim.stats[1]);
  accumulateStats(c, away.id, half, sim.stats[1], sim.stats[0]);

  // post-match: player stats, condition, injuries, morale, chemistry
  const injuries: MatchResult['injuries'] = [];
  const subsOut: SubEvent[] = [];
  [home, away].forEach((club, ti) => {
    const sel = sels[ti];
    const { minutes, intervals } = minutesPlayed(sel);
    const load = tacticalLoad(sliderArray(sel.tactic.sliders));
    const gf = sim.goals[ti], ga = sim.goals[1 - ti];
    const res = gf > ga ? 'W' : gf === ga ? 'D' : 'L';
    const lines = new Map(att.lines.filter((l) => l.clubId === club.id).map((l) => [l.playerId, l]));
    const ss = club.human && c.effects.sportsScience;
    for (const p of club.squad) {
      const mins = minutes.get(p.id) ?? 0;
      const line = lines.get(p.id);
      if (mins > 0 && line) {
        recordPlayerLine(p, line);
        const before = p.condition;
        p.condition = Math.max(0, p.condition - conditionDrop(p, mins, load, ss));
        if (irng.float() < matchInjuryChance(p, mins, before, restDays, ss)) {
          const inj = injure(p, irng);
          const minute = Math.max(1, Math.round(irng.range(1, 90)));
          injuries.push({ playerId: p.id, clubId: club.id, kind: inj.kind, days: inj.days, minute });
          if (club.human) c.injuryLog.push({ season: c.season, round, playerId: p.id, name: p.name, kind: inj.kind, days: inj.days, severity: inj.severity });
        }
      }
      afterMatch(p, mins > 0, res, line ? line.rating : null);
    }
    if (club.human) addSharedMinutes(club, intervals);
    for (const s of sel.subs) subsOut.push({ minute: s.minute, clubId: club.id, off: s.off.id, on: s.on.id, reason: s.reason });
  });

  const compact: CompactResult = { id, round, home: home.id, away: away.id, goals: sim.goals, xg: sim.xg, shots: sim.shots, xPoints: xp };
  if (opts.replays) {
    const rr = Rng.derive(c.seed, ...base, 'replays');
    let ph = 0, pa = 0;
    for (let k = 0; k < opts.replays; k++) {
      const g = simulateMatch(built[0].team, built[1].team, rr).goals;
      ph += g[0] > g[1] ? 3 : g[0] === g[1] ? 1 : 0;
      pa += g[1] > g[0] ? 3 : g[0] === g[1] ? 1 : 0;
    }
    compact.expectedPoints = [ph / opts.replays, pa / opts.replays];
  }
  c.matches.push(compact);
  if (!home.human && !away.human) return compact;
  const full: MatchResult = {
    ...compact,
    season: c.season,
    segments: sim.segments,
    stats: sim.stats,
    lineups: [built[0].lineup, built[1].lineup],
    subs: subsOut.sort((a, b) => a.minute - b.minute),
    shotList: att.shots,
    players: att.lines,
    injuries,
    names: Object.fromEntries([...sels[0].entries.map((e) => e.player), ...sels[0].bench, ...sels[0].subs.map((x) => x.on), ...sels[1].entries.map((e) => e.player), ...sels[1].bench, ...sels[1].subs.map((x) => x.on)].map((p) => [p.id, p.name])),
  };
  c.results[id] = full;
  return full;
}

/** Between rounds: rest days pass (recovery, injury countdown) and training injuries happen. */
function passRestDays(c: Career, round: number, days: number): void {
  for (const club of c.clubs) {
    const rng = Rng.derive(c.seed, 's', c.season, 'r', round, club.id, 'training');
    const ss = club.human && c.effects.sportsScience;
    for (const p of club.squad) {
      passDays(p, days);
      if (!p.injury && rng.float() < trainingInjuryChance(p, days, ss)) {
        const inj = injure(p, rng);
        if (club.human) c.injuryLog.push({ season: c.season, round, playerId: p.id, name: p.name, kind: `${inj.kind} (training)`, days: inj.days, severity: inj.severity });
      }
    }
    for (const p of club.academy) passDays(p, days);
  }
}

/** Development tick for every player in the league (and academies). */
export function developmentTick(c: Career, matchday: boolean, matchesSoFar: number, label: string): void {
  const norm = normOf(c);
  for (const club of c.clubs) {
    const rng = Rng.derive(c.seed, 's', c.season, 'dev', label, club.id);
    const coaching = club.human && c.effects.eliteCoaching ? 1.15 : 1;
    const t = activeTactic(club);
    const { oop } = tacticShapes(t);
    const slotOf = new Map(t.slots.map((s, i) => [s.playerId, i]));
    for (const p of club.squad) {
      const i = slotOf.get(p.id);
      const suited = i !== undefined && roleStars(p, t.slots[i].oopRole, oop.slots[i].pos, norm.pop) >= 4;
      devTick(p, { share: minutesShare(p, matchesSoFar), rating: rollingRating(p), suitedRole: suited, matchday, coaching }, rng);
      if (matchday) p.dev.overallHistory.push(Math.round(devOverall(p) * 10) / 10);
    }
    for (const p of club.academy) devTick(p, { share: 0.15, rating: 6.75, suitedRole: false, matchday, coaching: coaching * (c.effects.youthInvestmentSeasons > 0 && club.human ? 1.1 : 1) }, rng);
  }
  // your players out on loan play regular football elsewhere and age like everyone else (D21);
  // their own stream, so nobody else's development changes
  if (c.loansOut?.length) {
    const rng = Rng.derive(c.seed, 's', c.season, 'dev', label, 'loans');
    for (const l of c.loansOut) devTick(l.player, { share: 0.6, rating: 6.75, suitedRole: false, matchday, coaching: 1 }, rng);
  }
}


export function playRound(c: Career, round: number, opts: { onlyHuman?: boolean; replays?: number } = {}): void {
  const r = c.calendar[round - 1];
  passRestDays(c, round, r.restDays);
  for (const f of r.fixtures) {
    if (opts.onlyHuman && f.home !== c.humanId && f.away !== c.humanId) continue;
    const res = playFixture(c, round, clubById(c, f.home), clubById(c, f.away), r.restDays, { replays: opts.replays });
    f.resultId = res.id;
  }
  for (const club of c.clubs) trainingTick(club, boostOf(c, club));
  developmentTick(c, true, round, `md${round}`);
  if (round === JANUARY_AFTER_ROUND) for (const club of c.clubs) for (const p of club.squad) shareCheck(p);
  c.round = round;
  const hp = table(c).find((t) => t.clubId === c.humanId)!;
  const parSoFar = parPace(c, round);
  c.pace.push({ round, points: hp.points, par: parSoFar, xPoints: hp.xPoints });
}

/** Par pace: season par spread evenly over the rounds (first and second half separately). */
export function parPace(c: Career, round: number): number {
  const first = c.board.parFirstHalf;
  if (round <= JANUARY_AFTER_ROUND) return (first * round) / JANUARY_AFTER_ROUND;
  const second = c.board.parSecondHalf ?? c.board.par - first;
  return first + (second * (round - JANUARY_AFTER_ROUND)) / (38 - JANUARY_AFTER_ROUND);
}

export function table(c: Career, uptoRound = 38): TableRow[] {
  const rows = new Map<string, TableRow>(c.clubs.map((cl) => [cl.id, { clubId: cl.id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, xgf: 0, xga: 0, xPoints: 0 }]));
  for (const m of c.matches) {
    if (m.round > uptoRound) continue;
    const h = rows.get(m.home), a = rows.get(m.away);
    if (!h || !a) continue;
    const [gh, ga] = m.goals;
    h.played++; a.played++;
    h.gf += gh; h.ga += ga; a.gf += ga; a.ga += gh;
    h.xgf += m.xg[0]; h.xga += m.xg[1]; a.xgf += m.xg[1]; a.xga += m.xg[0];
    h.xPoints += m.xPoints[0]; a.xPoints += m.xPoints[1];
    if (gh > ga) { h.won++; a.lost++; h.points += 3; } else if (gh === ga) { h.drawn++; a.drawn++; h.points++; a.points++; } else { a.won++; h.lost++; a.points += 3; }
  }
  return [...rows.values()].sort((x, y) => y.points - x.points || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || x.clubId.localeCompare(y.clubId));
}

/** Start a season: calendar, fresh stats, drilled tactics, AI chemistry, development draws. */
export function startSeasonState(c: Career): void {
  c.calendar = buildCalendar(c.season, c.clubs.map((x) => x.id), Rng.derive(c.seed, 's', c.season, 'calendar'));
  c.round = 0;
  c.matches = [];
  c.results = {};
  c.pace = [];
  c.seasonStats = {};
  for (const club of c.clubs) {
    const rng = Rng.derive(c.seed, 's', c.season, 'preseason', club.id);
    club.aiChemistry = Math.min(1, Math.max(0.6, rng.normal(0.85, 0.06)));
    preseasonDrill(club);
    for (const p of [...club.squad, ...club.academy]) {
      p.season = emptySeasonStats();
      p.condition = p.injury ? Math.min(p.condition, 85) : 100;
      p.form = [];
      newDevSeason(p, rng);
    }
  }
}

/** Off-season development: 14 weekly ticks. */
export function offseasonTicks(c: Career): void {
  for (let w = 0; w < OFFSEASON_TICKS; w++) developmentTick(c, false, 38, `off${w}`);
}

export function playRounds(c: Career, from: number, to: number): void {
  for (let r = from; r <= to; r++) playRound(c, r);
}

export { playerFamiliarity };
