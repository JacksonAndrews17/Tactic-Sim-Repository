/**
 * Squad and player generation (docs/04 section 3). A player has a latent quality (league SD units);
 * attributes are a positional template + quality + squad profile tilt + age effects + noise.
 * League-level calibration to the strength template happens in league.ts, through the engine.
 */
import type { SquadProfile } from './model';
import { playerName, NATIONALITIES } from './names';
import {
  ATTR_GROUP, ATTR_KEYS, GOALKEEPING, emptySeasonStats, devOverall, type AttrKey, type Attributes, type FamiliarityLevel,
  type Player, type PlayingTimeRole, type Position, type PlayerTag,
} from './players';
import type { Rng } from './rng';

/** Attribute points per unit of latent quality. */
export const ATTR_PER_Q = 3.2;
const BASE = 9.5;

type Emphasis = { plus: AttrKey[]; sec: AttrKey[]; minus: AttrKey[]; p: number; s: number; m: number };
const E = (plus: AttrKey[], sec: AttrKey[], minus: AttrKey[], p = 2.8, s = 1.0, m = -2.5): Emphasis => ({ plus, sec, minus, p, s, m });

const TEMPLATE: Record<Position, Emphasis> = {
  GK: E(['handling', 'reflexes', 'oneOnOnes', 'aerialReach', 'distribution', 'sweeping'], ['concentration', 'positioning', 'anticipation', 'composure', 'decisions', 'agility', 'jumping'],
    ['dribbling', 'finishing', 'crossing', 'longShots', 'tackling', 'marking', 'offTheBall', 'heading', 'pace'], 3.2, 1.0, -3.5),
  CB: E(['tackling', 'marking', 'heading', 'positioning', 'strength', 'jumping', 'concentration'], ['anticipation', 'composure', 'aggression', 'passing', 'decisions'],
    ['dribbling', 'finishing', 'crossing', 'longShots', 'offTheBall', 'agility']),
  FBL: E(['tackling', 'marking', 'pace', 'stamina', 'crossing', 'positioning', 'workRate'], ['acceleration', 'teamwork', 'passing', 'dribbling', 'concentration'], ['heading', 'finishing', 'longShots', 'jumping'], 2.5),
  FBR: E(['tackling', 'marking', 'pace', 'stamina', 'crossing', 'positioning', 'workRate'], ['acceleration', 'teamwork', 'passing', 'dribbling', 'concentration'], ['heading', 'finishing', 'longShots', 'jumping'], 2.5),
  WBL: E(['crossing', 'stamina', 'pace', 'workRate', 'dribbling', 'acceleration'], ['tackling', 'marking', 'passing', 'offTheBall', 'teamwork'], ['finishing', 'heading', 'jumping', 'strength'], 2.5),
  WBR: E(['crossing', 'stamina', 'pace', 'workRate', 'dribbling', 'acceleration'], ['tackling', 'marking', 'passing', 'offTheBall', 'teamwork'], ['finishing', 'heading', 'jumping', 'strength'], 2.5),
  DM: E(['tackling', 'positioning', 'anticipation', 'passing', 'teamwork', 'concentration', 'workRate', 'decisions'], ['strength', 'stamina', 'composure', 'marking'],
    ['dribbling', 'finishing', 'offTheBall', 'crossing'], 2.5),
  CM: E(['passing', 'firstTouch', 'vision', 'decisions', 'teamwork', 'stamina', 'workRate'], ['composure', 'tackling', 'dribbling', 'longShots', 'offTheBall', 'anticipation'],
    ['heading', 'marking', 'jumping'], 2.5),
  AM: E(['passing', 'firstTouch', 'vision', 'dribbling', 'offTheBall', 'decisions', 'composure'], ['finishing', 'longShots', 'agility', 'acceleration'],
    ['tackling', 'marking', 'heading', 'strength', 'jumping']),
  WL: E(['dribbling', 'crossing', 'pace', 'acceleration', 'agility', 'offTheBall'], ['firstTouch', 'finishing', 'passing', 'vision'], ['tackling', 'marking', 'heading', 'strength', 'jumping', 'positioning']),
  WR: E(['dribbling', 'crossing', 'pace', 'acceleration', 'agility', 'offTheBall'], ['firstTouch', 'finishing', 'passing', 'vision'], ['tackling', 'marking', 'heading', 'strength', 'jumping', 'positioning']),
  ST: E(['finishing', 'offTheBall', 'composure', 'firstTouch', 'anticipation', 'heading'], ['pace', 'acceleration', 'strength', 'dribbling', 'longShots', 'jumping'], ['tackling', 'marking', 'positioning', 'crossing']),
};

const OUTFIELD_KEYS = ATTR_KEYS.filter((k) => ATTR_GROUP[k] !== 'goalkeeping');

const RAW_TILT: Record<SquadProfile, Partial<Record<AttrKey, number>>> = {
  'pace-press': { pace: 1.6, acceleration: 1.5, stamina: 1.2, workRate: 1.5, aggression: 1.0, agility: 0.5, passing: -1.2, firstTouch: -1.2, vision: -1.0, composure: -1.0, decisions: -0.6, heading: -0.5, strength: -0.4 },
  technical: { passing: 1.6, firstTouch: 1.6, vision: 1.3, composure: 1.2, dribbling: 1.0, decisions: 0.6, pace: -1.6, acceleration: -1.4, stamina: -0.8, strength: -0.8, workRate: -0.6, aggression: -0.6, jumping: -0.4 },
  physical: { strength: 1.8, heading: 1.8, jumping: 1.8, aggression: 0.8, stamina: 0.6, dribbling: -1.2, firstTouch: -1.2, agility: -1.2, vision: -0.8, passing: -0.8, acceleration: -0.6 },
  balanced: {},
  young: { pace: 0.6, acceleration: 0.6, stamina: 0.4, decisions: -0.8, composure: -0.8, positioning: -0.6, concentration: -0.6 },
};

/** Profile tilts recentred to zero mean over outfield attributes, so profile never changes level. */
export const PROFILE_TILT: Record<SquadProfile, Partial<Record<AttrKey, number>>> = Object.fromEntries(
  (Object.keys(RAW_TILT) as SquadProfile[]).map((prof) => {
    const t = RAW_TILT[prof];
    const mean = OUTFIELD_KEYS.reduce((s, k) => s + (t[k] ?? 0), 0) / OUTFIELD_KEYS.length;
    const out: Partial<Record<AttrKey, number>> = {};
    for (const k of OUTFIELD_KEYS) out[k] = (t[k] ?? 0) - mean;
    return [prof, out];
  }),
) as Record<SquadProfile, Partial<Record<AttrKey, number>>>;

/** Secondary positions per primary, with familiarity levels. */
const NEIGHBOURS: Record<Position, [Position, FamiliarityLevel, number][]> = {
  GK: [],
  CB: [['DM', 'unconvincing', 0.3], ['FBR', 'unconvincing', 0.2], ['FBL', 'unconvincing', 0.15]],
  FBL: [['WBL', 'accomplished', 0.8], ['CB', 'unconvincing', 0.25], ['FBR', 'unconvincing', 0.25], ['WL', 'unconvincing', 0.2]],
  FBR: [['WBR', 'accomplished', 0.8], ['CB', 'unconvincing', 0.25], ['FBL', 'unconvincing', 0.25], ['WR', 'unconvincing', 0.2]],
  WBL: [['FBL', 'accomplished', 0.8], ['WL', 'unconvincing', 0.4]],
  WBR: [['FBR', 'accomplished', 0.8], ['WR', 'unconvincing', 0.4]],
  DM: [['CM', 'accomplished', 0.7], ['CB', 'unconvincing', 0.3]],
  CM: [['DM', 'accomplished', 0.5], ['AM', 'accomplished', 0.45]],
  AM: [['CM', 'accomplished', 0.5], ['WL', 'unconvincing', 0.3], ['WR', 'unconvincing', 0.3], ['ST', 'unconvincing', 0.35]],
  WL: [['WR', 'accomplished', 0.5], ['AM', 'unconvincing', 0.45], ['ST', 'unconvincing', 0.3], ['WBL', 'unconvincing', 0.15]],
  WR: [['WL', 'accomplished', 0.5], ['AM', 'unconvincing', 0.45], ['ST', 'unconvincing', 0.3], ['WBR', 'unconvincing', 0.15]],
  ST: [['AM', 'unconvincing', 0.35], ['WL', 'unconvincing', 0.25], ['WR', 'unconvincing', 0.25]],
};

function ageEffect(k: AttrKey, age: number, gk: boolean): number {
  const g = ATTR_GROUP[k];
  if (g === 'physical') return age < 24 ? -(24 - age) * 0.3 : age > 28 ? -(age - 28) * 0.45 : 0;
  if (g === 'technical' || g === 'goalkeeping') {
    const a = gk ? age - 2 : age;
    return a < 24 ? -(24 - a) * 0.35 : a > 31 ? -(a - 31) * 0.3 : 0;
  }
  if (g === 'mental') return Math.max(-2.5, Math.min(2.0, (age - 26) * 0.3));
  return 0;
}

export interface GenOptions {
  position: Position;
  quality: number;
  age: number;
  profile: SquadProfile;
  tags?: PlayerTag[];
  idPrefix: string;
  /** Raise potential headroom (young squads, academy, loanees). */
  potentialBoost?: number;
}

/** Seeded player id (64 random bits), so ids are reproducible from the career seed. */
export function newPlayerId(rng: Rng, prefix: string): string {
  return `${prefix}${rng.nextU32().toString(36)}${rng.nextU32().toString(36)}`;
}

export function generatePlayer(rng: Rng, o: GenOptions): Player {
  const gk = o.position === 'GK';
  const em = TEMPLATE[o.position];
  const tilt = gk ? {} : PROFILE_TILT[o.profile];
  const attrs = {} as Attributes;
  const specialist = rng.chance(0.18) ? rng.range(2, 4) : 0;
  for (const k of ATTR_KEYS) {
    let v: number;
    if (!gk && ATTR_GROUP[k] === 'goalkeeping') {
      v = rng.normal(3, 1);
    } else {
      const emph = em.plus.includes(k) ? em.p : em.sec.includes(k) ? em.s : em.minus.includes(k) ? em.m : 0;
      v = BASE + emph + ATTR_PER_Q * o.quality + (tilt[k] ?? 0) + ageEffect(k, o.age, gk) + rng.normal(0, 1.3);
      if (k === 'setPieces') v += specialist - 1;
      // professional baseline fitness: the condition formulas (docs/05 section 4) and the rotation lab
      // assume stamina of roughly 11 to 18 for first-team players
      if (k === 'stamina') v += 5.5;
      if (k === 'leadership') v = BASE + rng.normal(0, 2.5) + ageEffect(k, o.age, gk) * 1.5;
    }
    attrs[k] = Math.min(20, Math.max(1, v));
  }
  if (gk) for (const k of GOALKEEPING) attrs[k] = Math.min(20, Math.max(1, attrs[k]));
  const positions: Partial<Record<Position, FamiliarityLevel>> = { [o.position]: 'natural' };
  for (const [pos, lvl, prob] of NEIGHBOURS[o.position]) {
    if (rng.chance(prob)) positions[pos] = lvl === 'accomplished' && rng.chance(0.25) ? 'natural' : lvl;
  }
  const consistency = Math.min(20, Math.max(1, rng.normal(12, 3)));
  const p: Player = {
    id: newPlayerId(rng, o.idPrefix),
    name: playerName(rng),
    nationality: rng.pick(NATIONALITIES),
    age: o.age,
    positions,
    primary: o.position,
    attrs,
    hidden: {
      potential: 0,
      consistency,
      injuryProne: Math.min(20, Math.max(1, rng.normal(8, 3))),
      adaptability: Math.min(20, Math.max(1, rng.normal(12, 3))),
      lateDeveloper: rng.chance(0.06),
    },
    role: 'squad' as PlayingTimeRole,
    condition: 100,
    morale: 0,
    form: [],
    tacticFamiliarity: {},
    contractYears: 1 + rng.int(5),
    tags: o.tags ? [...o.tags] : [],
    season: emptySeasonStats(),
    dev: { shock: [0, 0, 0], breakout: false, fitTime: 0, bonusUsed: [0, 0, 0], overallHistory: [], seasonStartOverall: 0 },
    quality: o.quality,
    demotionDent: 0,
  };
  const ov = devOverall(p);
  // Potential (0-100 overall scale): headroom shrinks with age; heavy tail for the young.
  const ageGap = Math.max(0, 25 - o.age);
  let headroom = ageGap * rng.range(0.9, 2.4) + rng.range(0, 3) + (o.potentialBoost ?? 0);
  if (o.age < 21 && rng.chance(0.03)) headroom += rng.range(8, 18);
  p.hidden.potential = Math.min(97, ov + headroom);
  p.dev.seasonStartOverall = ov;
  return p;
}

/**
 * Position quotas for a 23-25 man squad: 3 GK, 8 DEF, 7-8 MID, 5-6 FWD (docs/04 section 3). The
 * starting positions follow the club's out-of-possession shape (its intended style).
 */
export function squadPlan(rng: Rng, starters: Position[] = ['GK', 'FBL', 'CB', 'CB', 'FBR', 'DM', 'CM', 'WL', 'WR', 'CM', 'ST']): { starters: Position[]; subs: Position[]; reserves: Position[] } {
  const backThree = starters.filter((p) => p === 'CB').length >= 3;
  const flank = (l: Position, r: Position) => (rng.chance(0.5) ? l : r);
  const subs: Position[] = backThree
    ? ['GK', 'CB', 'CB', 'WBL', 'WBR', 'CM', 'DM', 'ST', flank('WL', 'WR'), 'AM']
    : ['GK', 'CB', 'CB', 'FBL', 'FBR', 'CM', starters.includes('AM') || starters.filter((p) => p === 'ST').length > 1 ? 'AM' : 'DM', 'ST', flank('WL', 'WR'), rng.chance(0.5) ? 'DM' : 'AM'];
  const reserves: Position[] = ['GK', rng.chance(0.5) ? 'WBL' : 'WBR', rng.pick(['CM', 'DM', 'AM'] as Position[]), rng.pick(['ST', 'WL', 'WR'] as Position[])];
  const size = 23 + rng.int(3);
  return { starters, subs, reserves: reserves.slice(0, size - 21) };
}

export interface ClubGenOptions {
  level: number; // XI mean quality, league SD units
  profile: SquadProfile;
  depthGap: number; // first substitutes below starters
  idPrefix: string;
  /** Starting positions (the intended style's out-of-possession shape). */
  starters?: Position[];
}

export function generateSquad(rng: Rng, o: ClubGenOptions): Player[] {
  const plan = squadPlan(rng, o.starters);
  const young = o.profile === 'young';
  const players: Player[] = [];
  const standouts = new Set<number>([rng.int(11)]);
  if (rng.chance(0.6)) standouts.add(rng.int(11));
  plan.starters.forEach((pos, i) => {
    const age = Math.round(Math.min(34, Math.max(19, rng.normal(young ? 23.5 : 27, young ? 2.8 : 3.3))));
    const q = o.level + rng.normal(0, 0.22) + (standouts.has(i) ? rng.range(0.4, 0.8) : 0);
    players.push(generatePlayer(rng, { position: pos, quality: q, age: age + rng.float(), profile: o.profile, idPrefix: o.idPrefix, potentialBoost: young ? 4 : 0 }));
  });
  plan.subs.forEach((pos, i) => {
    const age = Math.round(Math.min(34, Math.max(18, rng.normal(young ? 22.5 : 25.5, 4))));
    const gap = i < 6 ? o.depthGap : o.depthGap + 0.35;
    players.push(generatePlayer(rng, { position: pos, quality: o.level - gap + rng.normal(0, 0.2), age: age + rng.float(), profile: o.profile, idPrefix: o.idPrefix, potentialBoost: young ? 4 : 0 }));
  });
  plan.reserves.forEach((pos) => {
    const old = !young && rng.chance(0.35);
    const age = old ? 31 + rng.int(4) : 17 + rng.int(4);
    players.push(generatePlayer(rng, { position: pos, quality: o.level - o.depthGap - 0.65 + rng.normal(0, 0.2), age: age + rng.float(), profile: o.profile, idPrefix: o.idPrefix, potentialBoost: young ? 5 : 0 }));
  });
  return players;
}

/** Academy prospect aged 16 to 18 (docs/04 section 7): low current quality, heavy-tailed potential. */
export function generateProspect(rng: Rng, level: number, idPrefix: string, investment = false, generational = false): Player {
  const pos = rng.pick(['GK', 'CB', 'CB', 'FBL', 'FBR', 'DM', 'CM', 'CM', 'AM', 'WL', 'WR', 'ST', 'ST'] as Position[]);
  const age = 16 + rng.int(3) + rng.float();
  const top = generational || rng.chance(0.01);
  const q = top ? level + rng.range(0.1, 0.5) : level - 1.2 + rng.normal(0, 0.35) + (investment ? 0.15 : 0);
  const boost = generational ? 30 : (investment ? 5 : 0) + (rng.chance(0.1) ? rng.range(5, 15) : 0);
  const p = generatePlayer(rng, { position: pos, quality: q, age, profile: 'balanced', tags: generational ? ['ACADEMY', 'GENERATIONAL'] : ['ACADEMY'], idPrefix, potentialBoost: boost });
  p.contractYears = 3;
  return p;
}

/** Shift every attribute (and latent quality) by dq quality units. Used by league calibration. */
export function shiftQuality(p: Player, dq: number): void {
  const gk = p.primary === 'GK';
  for (const k of ATTR_KEYS) {
    if (!gk && ATTR_GROUP[k] === 'goalkeeping') continue;
    p.attrs[k] = Math.min(20, Math.max(1, p.attrs[k] + ATTR_PER_Q * dq));
  }
  p.quality += dq;
  p.hidden.potential = Math.min(97, Math.max(p.hidden.potential + 5 * ATTR_PER_Q * dq, devOverall(p)));
}
