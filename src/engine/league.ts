/**
 * League construction and calibration: 20 clubs whose squads are generated and then nudged, through
 * the engine, until par by rank matches the strength template (docs/04 sections 3 and 4).
 * Also the team-building helpers every match uses: engine team from a club's XI, bench gap, par.
 */
import { instructionFit } from './instructions';
import { ARCHETYPE_NAMES, type ArchetypeName } from './archetypes';
import { pairKey } from './familiarity';
import { simulateMatch } from './match';
import type { Club, Normalisation, SquadProfile, Tactic } from './model';
import { clubName } from './names';
import { PARAMS, TEMPLATE } from './params';
import type { Player } from './players';
import { computePopStats, normalisationFrom, phaseRatings, slotScore, teamPhaseValues, type PopStats, type XiEntry } from './ratings';
import { Rng } from './rng';
import { getShape } from './shapes';
import { tacticGeometry } from './positions';
import { generateSquad, shiftQuality } from './squadgen';
import { ARCHETYPE_SETUP, buildPresetTactic, toEngineTactic, xiEntries } from './tactics';
import type { EngineTeam, PhaseRatings } from './types';
import { PHASE_KEYS } from './types';
import { teamFromStrength } from './labs';

export type Norm = Normalisation & { pop: PopStats };

/** Initial guess: XI mean quality per unit of template net strength. */
export const LEVEL_PER_STRENGTH = 1.05;
/** Points per unit of quality shift, used by the calibration loop (about 3.4 points per 0.1 net strength). */
const POINTS_PER_Q = 30;

const PROFILES: SquadProfile[] = ['balanced', 'balanced', 'pace-press', 'technical', 'physical', 'young'];

/** Styles a club with each profile tends to build its squad for (its identity). */
export const PROFILE_STYLES: Record<SquadProfile, ArchetypeName[]> = {
  'pace-press': ['Gegenpress', 'Fluid counter', 'Direct', 'Vertical possession'],
  technical: ['Control possession', 'Vertical possession', 'Balanced'],
  physical: ['Direct', 'Wing play', 'Low block counter'],
  balanced: ['Balanced', 'Wing play', 'Vertical possession', 'Fluid counter', 'Control possession', 'Low block counter'],
  young: ['Gegenpress', 'Vertical possession', 'Fluid counter'],
};

export function startersForStyle(style: ArchetypeName): Player['primary'][] {
  return getShape(ARCHETYPE_SETUP[style].oop, 'oop').slots.map((s) => s.pos);
}

export function meanRating(r: PhaseRatings): number {
  return PHASE_KEYS.reduce((s, k) => s + r[k], 0) / PHASE_KEYS.length;
}

/** Usual substitution targets (wide players, striker, attacking and central midfield). */
const SUB_SLOTS = [7, 8, 10, 9, 6];

/**
 * Bench gap (rating units per substitute): how much the team rating drops when the five most likely
 * substitutions replace starters like for like, scaled to one player (docs/03 section 2).
 */
export function benchGap(xi: XiEntry[], benchPlayers: Player[], t: Tactic, norm: Norm, slotsOff: number[] = SUB_SLOTS): number {
  if (!benchPlayers.length || xi.length < 11) return 0.35;
  const ip = tacticGeometry(t);
  const sp = t.setPieces;
  const before = meanRating(phaseRatings(xi, sp, ip, norm));
  const used = new Set<string>();
  const swapped = xi.map((e) => ({ ...e }));
  let n = 0;
  for (const slot of slotsOff.slice(0, 5)) {
    const e = swapped[slot];
    if (!e) continue;
    let best: Player | null = null;
    let bs = -Infinity;
    for (const b of benchPlayers) {
      if (used.has(b.id) || b.primary === 'GK') continue;
      const s = slotScore(b, e.ipPos, e.oopPos, norm.pop);
      if (s > bs) { bs = s; best = b; }
    }
    if (!best) continue;
    used.add(best.id);
    swapped[slot] = { ...e, player: best, condition: 100 };
    n++;
  }
  if (!n) return 0.35;
  const after = meanRating(phaseRatings(swapped, sp, ip, norm));
  return Math.min(0.8, Math.max(0, ((before - after) * 11) / 5));
}

/** Engine team for a club playing a tactic with a static, fully fit XI (par, AI style fitting). */
export function staticEngineTeam(club: Club, t: Tactic, norm: Norm, familiarity = 0.95, chemistry?: number): EngineTeam {
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const xi = xiEntries(t, byId).map((e) => ({ ...e, condition: 100 }));
  const ip = tacticGeometry(t);
  const bench = t.bench.map((id) => byId.get(id)).filter(Boolean) as Player[];
  return {
    ratings: phaseRatings(xi, t.setPieces, ip, norm),
    tactic: toEngineTactic(t),
    chemistry: chemistry ?? club.aiChemistry,
    familiarity,
    benchGap: benchGap(xi, bench, t, norm),
    fit: instructionFit(xi),
  };
}

/**
 * Engine team for par with expected availability: phase ratings averaged over sampled lineups in
 * which each outfield starter is missing about 12% of matches (injury or rotation; the keeper 5%) and
 * is replaced by his best backup, at typical match-day condition. So par sees squad depth, as the
 * real season does.
 */
export function availabilityEngineTeam(club: Club, t: Tactic, norm: Norm, familiarity: number, chemistry: number, seed: string, samples = 16): EngineTeam {
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const base = xiEntries(t, byId).map((e) => ({ ...e, condition: 93 }));
  const ip = tacticGeometry(t);
  const benchAll = t.bench.map((id) => byId.get(id)).filter(Boolean) as Player[];
  const others = club.squad.filter((p) => !t.slots.some((s) => s.playerId === p.id));
  const rng = new Rng(seed);
  const acc = {} as PhaseRatings;
  for (const k of PHASE_KEYS) acc[k] = 0;
  let gap = 0;
  for (let n = 0; n < samples; n++) {
    const used = new Set<string>();
    const xi = base.map((e, i) => {
      if (!rng.chance(i === 0 ? 0.05 : 0.12)) return e;
      let best: Player | null = null;
      let bs = -Infinity;
      for (const p of others) {
        if (used.has(p.id) || (i === 0) !== (p.primary === 'GK')) continue;
        const sc = slotScore(p, e.ipPos, e.oopPos, norm.pop);
        if (sc > bs) { bs = sc; best = p; }
      }
      if (!best) return e;
      used.add(best.id);
      return { ...e, player: best };
    });
    const r = phaseRatings(xi, t.setPieces, ip, norm);
    for (const k of PHASE_KEYS) acc[k] += r[k] / samples;
    gap += benchGap(xi, benchAll.filter((p) => !used.has(p.id)), t, norm) / samples;
  }
  return { ratings: acc, tactic: toEngineTactic(t), chemistry, familiarity, benchGap: gap, fit: instructionFit(base) };
}

/** Each club picks the preset with the best expected points vs an average side (common random numbers). */
export function fitStyle(club: Club, norm: Norm, seed: string, n = 500, available?: (p: Player) => boolean): { style: ArchetypeName; tactic: Tactic } {
  const avg = teamFromStrength(0);
  let best: { style: ArchetypeName; tactic: Tactic; score: number } | null = null;
  for (const style of ARCHETYPE_NAMES) {
    const t = buildPresetTactic(club.squad, style, norm.pop, `${club.id}-par`, available);
    const team = staticEngineTeam(club, t, norm, 0.95);
    const r1 = new Rng(`${seed}:h`);
    const r2 = new Rng(`${seed}:a`);
    let score = 0;
    for (let i = 0; i < n; i++) {
      const a = simulateMatch(team, avg, r1).goals;
      const b = simulateMatch(avg, team, r2).goals;
      score += (a[0] > a[1] ? 3 : a[0] === a[1] ? 1 : 0) + (b[1] > b[0] ? 3 : b[0] === b[1] ? 1 : 0) + 0.01 * (a[0] - a[1] + b[1] - b[0]);
    }
    if (!best || score > best.score) best = { style, tactic: t, score };
  }
  return { style: best!.style, tactic: best!.tactic };
}

/** Par for every club: expected points with its best-fit preset at full familiarity, vs the actual league. */
export function computePar(teams: Map<string, EngineTeam>, seasons: number, seed: string): Record<string, number> {
  const ids = [...teams.keys()];
  const list = ids.map((id) => teams.get(id)!);
  const rng = new Rng(seed);
  const pts = new Array<number>(ids.length).fill(0);
  for (let s = 0; s < seasons; s++) {
    for (let i = 0; i < list.length; i++) {
      for (let j = 0; j < list.length; j++) {
        if (i === j) continue;
        const g = simulateMatch(list[i], list[j], rng).goals;
        pts[i] += g[0] > g[1] ? 3 : g[0] === g[1] ? 1 : 0;
        pts[j] += g[1] > g[0] ? 3 : g[0] === g[1] ? 1 : 0;
      }
    }
  }
  const out: Record<string, number> = {};
  ids.forEach((id, i) => (out[id] = pts[i] / seasons));
  return out;
}

/** Expected points per club over a list of fixtures (static teams), n replays. */
export function computeFixturePar(teams: Map<string, EngineTeam>, fixtures: { home: string; away: string }[], n: number, seed: string): Record<string, number> {
  const rng = new Rng(seed);
  const pts: Record<string, number> = {};
  for (const id of teams.keys()) pts[id] = 0;
  for (let s = 0; s < n; s++) {
    for (const f of fixtures) {
      const h = teams.get(f.home), a = teams.get(f.away);
      if (!h || !a) continue;
      const g = simulateMatch(h, a, rng).goals;
      pts[f.home] += g[0] > g[1] ? 3 : g[0] === g[1] ? 1 : 0;
      pts[f.away] += g[1] > g[0] ? 3 : g[0] === g[1] ? 1 : 0;
    }
  }
  for (const id of Object.keys(pts)) pts[id] /= n;
  return pts;
}

/**
 * Chemistry history for a freshly generated squad: everyone has been at the club for a while, so
 * every pair has shared minutes (more for the regulars, who have played together most).
 */
export function seedPairMinutes(rng: Rng, club: Club, xiIds: (string | null)[]): void {
  const core = new Set(xiIds.filter(Boolean) as string[]);
  const ids = club.squad.map((p) => p.id);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const both = core.has(ids[i]) && core.has(ids[j]);
      club.pairMinutes[pairKey(ids[i], ids[j])] = both ? rng.range(1500, 6000) : rng.range(800, 4000);
    }
  }
}

export function newClub(rng: Rng, idx: number, level: number, profile: SquadProfile, depthGap: number, used: Set<string>, human = false): Club {
  const nm = clubName(rng, used);
  const id = `c${idx}`;
  const intended = rng.pick(PROFILE_STYLES[profile]);
  return {
    id,
    name: nm.name,
    short: nm.short,
    colours: nm.colours,
    human,
    squad: generateSquad(rng, { level, profile, depthGap, idPrefix: `${id}p`, starters: startersForStyle(intended) }),
    academy: [],
    tactics: [],
    activeTacticId: '',
    style: intended,
    profile,
    resources: level / LEVEL_PER_STRENGTH,
    pairMinutes: {},
    aiChemistry: Math.min(1, Math.max(0.6, rng.normal(0.85, 0.06))),
    seasonsInLeague: 1 + rng.int(20),
    promoted: false,
  };
}

export function depthGapForRank(rank: number): number {
  return 0.22 + 0.25 * ((rank - 1) / 19);
}

export interface LeagueBuildResult {
  clubs: Club[];
  norm: Norm;
  par: Record<string, number>;
  targetByClub: Record<string, number>;
  log: string[];
}

/**
 * Generate a 20-club league and calibrate it: squads by template rank, profile tilts, best-fit
 * styles, then nudge each club's quality until par lands on the template's expected points
 * (docs/04 section 3: "nudge until par is within about 1 point of the target").
 */
export function buildLeague(seed: string, opts: { iterations?: number; parSeasons?: number; fitN?: number; humanRank?: number } = {}): LeagueBuildResult {
  const rng = Rng.derive(seed, 'league');
  const used = new Set<string>();
  const strengths = TEMPLATE.true_net_strength_by_rank;
  const targets = TEMPLATE.expected_points_by_rank;
  const clubs: Club[] = strengths.map((s, i) => {
    const profile = rng.pick(PROFILES);
    return newClub(rng, i + 1, s * LEVEL_PER_STRENGTH, profile, depthGapForRank(i + 1), used, opts.humanRank === i + 1);
  });
  const targetByClub: Record<string, number> = {};
  clubs.forEach((c, i) => (targetByClub[c.id] = targets[i]));
  const log: string[] = [];

  // Population stats and league normalisation (frozen for the career; the mean is re-centred each summer).
  const pop = computePopStats(clubs.flatMap((c) => c.squad));
  const values: PhaseRatings[] = clubs.map((c) => {
    const t = buildPresetTactic(c.squad, 'Balanced', pop, `${c.id}-norm`);
    const xi = xiEntries(t, new Map(c.squad.map((p) => [p.id, p])));
    return teamPhaseValues(xi, t.setPieces, pop);
  });
  const norm = normalisationFrom(values, pop);

  const fit = () => {
    for (const c of clubs) {
      const r = fitStyle(c, norm, `${seed}:fit:${c.id}`, opts.fitN ?? 400);
      c.style = r.style;
      c.tactics = [{ ...r.tactic, id: `${c.id}-t1`, name: r.style }];
      c.activeTacticId = c.tactics[0].id;
    }
  };
  const parNow = (label: string, seasons: number) => {
    // AI clubs play at their drilled familiarity (0.90), as in the calibrated reference league
    const teams = new Map(clubs.map((c) => [c.id, staticEngineTeam(c, c.tactics[0], norm, 0.9)]));
    return computePar(teams, seasons, `${seed}:par:${label}`);
  };

  fit();
  const seasons = opts.parSeasons ?? 150;
  let par = parNow('0', seasons);
  const iterations = opts.iterations ?? 6;
  for (let it = 0; it < iterations; it++) {
    const err = clubs.map((c) => targetByClub[c.id] - par[c.id]);
    const maxErr = Math.max(...err.map(Math.abs));
    log.push(`iter ${it}: max |par - target| ${maxErr.toFixed(2)}`);
    if (maxErr < 0.8) break;
    // damping falls as the remaining error approaches the par estimate's own noise
    const damp = it < 2 ? 0.85 : 0.6;
    const dq = err.map((e) => (damp * e) / POINTS_PER_Q);
    const mean = dq.reduce((a, b) => a + b, 0) / dq.length;
    clubs.forEach((c, i) => {
      for (const p of c.squad) shiftQuality(p, dq[i] - mean);
      c.resources += (dq[i] - mean) / LEVEL_PER_STRENGTH;
    });
    if (it === 1) fit();
    else {
      for (const c of clubs) {
        const t = buildPresetTactic(c.squad, c.style, norm.pop, c.tactics[0].id);
        c.tactics = [{ ...t, name: c.style }];
      }
    }
    par = parNow(String(it + 1), seasons);
  }
  const finalErr = Math.max(...clubs.map((c) => Math.abs(targetByClub[c.id] - par[c.id])));
  log.push(`final: max |par - target| ${finalErr.toFixed(2)}`);
  for (const c of clubs) {
    seedPairMinutes(rng, c, c.tactics[0].slots.map((s) => s.playerId));
  }
  return { clubs, norm, par, targetByClub, log };
}

export { PARAMS };
