/**
 * Lab helpers shared by the calibration tests and the board's par calculation:
 * the template league, squad profiles, best-fit archetype and season evaluation.
 * Mirrors research/lab_common.py and research/tune_engine_lib.py.
 */
import { ARCHETYPES, ARCHETYPE_NAMES, NEUTRAL_TACTIC, type ArchetypeName } from './archetypes';
import { simulateMatch } from './match';
import { PARAMS, TEMPLATE } from './params';
import { Rng } from './rng';
import type { EngineParams, EngineTactic, EngineTeam, PhaseKey, PhaseRatings } from './types';
import { ATT_KEYS, DEF_KEYS, PHASE_KEYS } from './types';

export function flatRatings(s: number, tilt: Partial<PhaseRatings> = {}): PhaseRatings {
  const r = {} as PhaseRatings;
  for (const k of PHASE_KEYS) r[k] = s / 2 + (tilt[k] ?? 0);
  return r;
}

export function teamFromStrength(s: number, opts: { tilt?: Partial<PhaseRatings>; tactic?: EngineTactic; chemistry?: number; familiarity?: number; benchGap?: number } = {}): EngineTeam {
  return {
    ratings: flatRatings(s, opts.tilt),
    tactic: { ...(opts.tactic ?? NEUTRAL_TACTIC) },
    chemistry: opts.chemistry ?? 0.85,
    familiarity: opts.familiarity ?? 0.9,
    benchGap: opts.benchGap ?? 0.15,
  };
}

/** Recentre a tilt within each side, then add an attack-vs-defence level split (lab_common.profile_team). */
export function recentredTilt(tilt: Partial<Record<PhaseKey, number>>, levelSplit = 0): Partial<PhaseRatings> {
  const t = {} as PhaseRatings;
  for (const k of PHASE_KEYS) t[k] = tilt[k] ?? 0;
  const ma = ATT_KEYS.reduce((s, k) => s + t[k], 0) / 6;
  const md = DEF_KEYS.reduce((s, k) => s + t[k], 0) / 6;
  for (const k of ATT_KEYS) t[k] += -ma + levelSplit;
  for (const k of DEF_KEYS) t[k] += -md - levelSplit;
  return t;
}

export function profileTeam(s: number, tilt: Partial<Record<PhaseKey, number>> = {}, levelSplit = 0, tactic?: EngineTactic, familiarity = 0.95): EngineTeam {
  return teamFromStrength(s, { tilt: recentredTilt(tilt, levelSplit), tactic, chemistry: 0.85, familiarity });
}

/**
 * Archetype with the best expected points (goal difference as a tie-break) vs an average opponent,
 * home and away, with common random numbers. Points, not goal difference, because par is points
 * (docs/01 section 3); the prototype used goal difference (see docs/DEVIATIONS.md).
 */
export function bestFitArchetype(team: EngineTeam, opts: { n?: number; seed?: string; p?: EngineParams; candidates?: (t: ArchetypeName) => EngineTeam; criterion?: 'points' | 'gd' } = {}): ArchetypeName {
  const n = opts.n ?? 1500;
  const usePoints = (opts.criterion ?? 'points') === 'points';
  const p = opts.p ?? PARAMS;
  const avg = teamFromStrength(0);
  let best: ArchetypeName = 'Balanced';
  let bestGd = -Infinity;
  for (const name of ARCHETYPE_NAMES) {
    const t = opts.candidates ? opts.candidates(name) : { ...team, tactic: { ...ARCHETYPES[name] } };
    const r1 = new Rng(`${opts.seed ?? 'fit'}:home`);
    const r2 = new Rng(`${opts.seed ?? 'fit'}:away`);
    let gd = 0;
    for (let i = 0; i < n; i++) {
      const g1 = simulateMatch(t, avg, r1, p).goals;
      const g2 = simulateMatch(avg, t, r2, p).goals;
      gd += usePoints
        ? (g1[0] > g1[1] ? 3 : g1[0] === g1[1] ? 1 : 0) + (g2[1] > g2[0] ? 3 : g2[0] === g2[1] ? 1 : 0) + 0.01 * (g1[0] - g1[1] + g2[1] - g2[0])
        : g1[0] - g1[1] + g2[1] - g2[0];
    }
    if (gd > bestGd) { bestGd = gd; best = name; }
  }
  return best;
}

export function strengthByRank(scale = PARAMS.rating_scale): number[] {
  return TEMPLATE.true_net_strength_by_rank.map((s) => s * scale);
}

/** 20 template-strength teams with random recentred tilts and chemistry, each on its best-fit archetype. */
export function templateLeague(seed: string, opts: { tiltSd?: number; chemSd?: number; fitN?: number; p?: EngineParams; criterion?: 'points' | 'gd' } = {}): { teams: EngineTeam[]; styles: ArchetypeName[] } {
  const rng = new Rng(seed);
  const teams: EngineTeam[] = [];
  const styles: ArchetypeName[] = [];
  for (const s of strengthByRank(opts.p?.rating_scale ?? PARAMS.rating_scale)) {
    const raw: Partial<PhaseRatings> = {};
    for (const k of PHASE_KEYS) raw[k] = rng.normal(0, opts.tiltSd ?? 0.08);
    const chem = Math.min(1, Math.max(0.6, rng.normal(0.85, opts.chemSd ?? 0.06)));
    const t = teamFromStrength(s, { tilt: recentredTilt(raw), chemistry: chem, familiarity: 0.9 });
    const style = bestFitArchetype(t, { n: opts.fitN ?? 1500, seed: `${seed}:${teams.length}`, p: opts.p, criterion: opts.criterion });
    t.tactic = { ...ARCHETYPES[style] };
    teams.push(t);
    styles.push(style);
  }
  return { teams, styles };
}

export interface SeasonEval {
  points: number;
  se: number;
  xgFor: number;
  xgAgainst: number;
  lead70HoldRate: number;
  lateXgaPerMatch: number;
  /** Season points of each replay (only with `perRep`), for paired standard errors under common random numbers. */
  perRep?: Float64Array;
}

/**
 * Expected points of `me` over 38 games, replacing league[replaceIdx]. Per-game paths override
 * familiarity, chemistry or tactic (January lab). `crn`: every (fixture, replay) match gets its own
 * stream derived from the seed, so two calls that differ only slightly stay paired match by match
 * (common random numbers); without it one stream runs through the whole season, as every
 * calibration test uses it.
 */
export function seasonPoints(me: EngineTeam, league: EngineTeam[], opts: {
  reps?: number; seed?: string; replaceIdx?: number; famPath?: number[]; chemPath?: number[]; tacticPath?: EngineTactic[]; p?: EngineParams; detail?: boolean; perRep?: boolean; crn?: boolean;
} = {}): SeasonEval {
  const reps = opts.reps ?? 600;
  const replace = opts.replaceIdx ?? 9;
  const p = opts.p ?? PARAMS;
  const rng = new Rng(opts.seed ?? 'season');
  const opps = league.filter((_, i) => i !== replace);
  const fixtures: [EngineTeam, boolean][] = [...opps.map((o) => [o, true] as [EngineTeam, boolean]), ...opps.map((o) => [o, false] as [EngineTeam, boolean])];
  const pts = new Float64Array(reps);
  let xgF = 0, xgA = 0, led = 0, ledWon = 0, lateXga = 0;
  fixtures.forEach(([o, home], gi) => {
    const t: EngineTeam = {
      ...me,
      familiarity: opts.famPath ? opts.famPath[gi] : me.familiarity,
      chemistry: opts.chemPath ? opts.chemPath[gi] : me.chemistry,
      tactic: opts.tacticPath ? opts.tacticPath[gi] : me.tactic,
    };
    for (let r = 0; r < reps; r++) {
      const mr = opts.crn ? Rng.derive(opts.seed ?? 'season', gi, r) : rng;
      const m = home ? simulateMatch(t, o, mr, p, { detail: opts.detail }) : simulateMatch(o, t, mr, p, { detail: opts.detail });
      const i = home ? 0 : 1;
      const mine = m.goals[i], theirs = m.goals[1 - i];
      const res = mine > theirs ? 3 : mine === theirs ? 1 : 0;
      pts[r] += res;
      xgF += m.xg[i]; xgA += m.xg[1 - i];
      const d70 = home ? m.diffAt70 : -m.diffAt70;
      if (d70 > 0) { led++; if (res === 3) ledWon++; }
      if (opts.detail) lateXga += m.stats[i].lateXgAgainst;
    }
  });
  let mean = 0;
  for (const v of pts) mean += v;
  mean /= reps;
  let v2 = 0;
  for (const v of pts) v2 += (v - mean) ** 2;
  return {
    points: mean,
    se: Math.sqrt(v2 / reps) / Math.sqrt(reps),
    xgFor: xgF / (reps * 38),
    xgAgainst: xgA / (reps * 38),
    lead70HoldRate: led > 0 ? ledWon / led : 0,
    lateXgaPerMatch: lateXga / (reps * 38),
    ...(opts.perRep ? { perRep: pts } : {}),
  };
}

/** n parallel seasons of a 20-team double round robin. Returns points[season][team] plus totals. */
export function simulateLeagueSeasons(teams: EngineTeam[], n: number, seed: string, p: EngineParams = PARAMS) {
  const rng = new Rng(seed);
  const m = teams.length;
  const points: number[][] = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  let goalsHome = 0, goalsAway = 0, shotsTot = 0, draws = 0, matches = 0;
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        if (i === j) continue;
        const r = simulateMatch(teams[i], teams[j], rng, p);
        const [gh, ga] = r.goals;
        points[s][i] += gh > ga ? 3 : gh === ga ? 1 : 0;
        points[s][j] += ga > gh ? 3 : gh === ga ? 1 : 0;
        goalsHome += gh; goalsAway += ga; shotsTot += r.shots[0] + r.shots[1];
        if (gh === ga) draws++;
        matches++;
      }
    }
  }
  return { points, goalsHome, goalsAway, shots: shotsTot, draws, matches };
}

export function familiarityAfterChange(distance: number, current = 0.95, a = 0.3, b = 0.55, floor = 0.2): number {
  return Math.max(floor, current - (a * distance + b * distance * distance));
}

export function famPath(f0: number, fFull = 0.95, tau = 10, start = 19): number[] {
  return Array.from({ length: 38 }, (_, g) => (g < start ? fFull : fFull - (fFull - f0) * Math.exp(-(g - start) / tau)));
}

export function chemPath(drop: number, base = 0.85, tau = 8, start = 19): number[] {
  return Array.from({ length: 38 }, (_, g) => (g < start ? base : base - drop * Math.exp(-(g - start) / tau)));
}
