/** Player model: attributes, positions, playing-time roles (docs/04 section 1, docs/05 section 2). */

export const TECHNICAL = ['passing', 'firstTouch', 'dribbling', 'crossing', 'finishing', 'longShots', 'heading', 'tackling', 'marking', 'setPieces'] as const;
export const MENTAL = ['vision', 'decisions', 'composure', 'anticipation', 'positioning', 'offTheBall', 'workRate', 'teamwork', 'aggression', 'concentration', 'leadership'] as const;
export const PHYSICAL = ['pace', 'acceleration', 'stamina', 'strength', 'agility', 'jumping'] as const;
export const GOALKEEPING = ['handling', 'reflexes', 'oneOnOnes', 'aerialReach', 'distribution', 'sweeping'] as const;
export const ATTR_KEYS = [...TECHNICAL, ...MENTAL, ...PHYSICAL, ...GOALKEEPING] as const;
export type AttrKey = (typeof ATTR_KEYS)[number];
export type Attributes = Record<AttrKey, number>;
export type AttrGroup = 'technical' | 'mental' | 'physical' | 'goalkeeping';

export const ATTR_GROUP: Record<AttrKey, AttrGroup> = Object.fromEntries([
  ...TECHNICAL.map((k) => [k, 'technical']),
  ...MENTAL.map((k) => [k, 'mental']),
  ...PHYSICAL.map((k) => [k, 'physical']),
  ...GOALKEEPING.map((k) => [k, 'goalkeeping']),
]) as Record<AttrKey, AttrGroup>;

export const ATTR_LABEL: Record<AttrKey, string> = {
  passing: 'Passing', firstTouch: 'First touch', dribbling: 'Dribbling', crossing: 'Crossing', finishing: 'Finishing',
  longShots: 'Long shots', heading: 'Heading', tackling: 'Tackling', marking: 'Marking', setPieces: 'Set pieces',
  vision: 'Vision', decisions: 'Decisions', composure: 'Composure', anticipation: 'Anticipation', positioning: 'Positioning',
  offTheBall: 'Off the ball', workRate: 'Work rate', teamwork: 'Teamwork', aggression: 'Aggression', concentration: 'Concentration',
  leadership: 'Leadership', pace: 'Pace', acceleration: 'Acceleration', stamina: 'Stamina', strength: 'Strength', agility: 'Agility',
  jumping: 'Jumping', handling: 'Handling', reflexes: 'Reflexes', oneOnOnes: 'One-on-ones', aerialReach: 'Aerial reach',
  distribution: 'Distribution', sweeping: 'Sweeping',
};

export const POSITIONS = ['GK', 'CB', 'FBL', 'FBR', 'WBL', 'WBR', 'DM', 'CM', 'AM', 'WL', 'WR', 'ST'] as const;
export type Position = (typeof POSITIONS)[number];
export const POSITION_LABEL: Record<Position, string> = {
  GK: 'GK', CB: 'CB', FBL: 'LB', FBR: 'RB', WBL: 'LWB', WBR: 'RWB', DM: 'DM', CM: 'CM', AM: 'AM', WL: 'LW', WR: 'RW', ST: 'ST',
};
export type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';
export const POSITION_GROUP: Record<Position, PositionGroup> = {
  GK: 'GK', CB: 'DEF', FBL: 'DEF', FBR: 'DEF', WBL: 'DEF', WBR: 'DEF', DM: 'MID', CM: 'MID', AM: 'MID', WL: 'FWD', WR: 'FWD', ST: 'FWD',
};

/** Familiarity levels and their contribution multipliers (docs/04 section 1). */
export const FAMILIARITY_LEVELS = { natural: 1.0, accomplished: 0.95, unconvincing: 0.85, awkward: 0.7 } as const;
export type FamiliarityLevel = keyof typeof FAMILIARITY_LEVELS;
/** Goalkeeper in an outfield slot or an outfielder in goal. */
export const OUT_OF_ROLE_FACTOR = 0.35;

export const PLAYING_TIME_ROLES = ['star', 'important', 'regular', 'squad', 'prospect', 'fringe', 'emergency'] as const;
export type PlayingTimeRole = (typeof PLAYING_TIME_ROLES)[number];
export const PLAYING_TIME_LABEL: Record<PlayingTimeRole, string> = {
  star: 'Star player', important: 'Important player', regular: 'Regular starter', squad: 'Squad player',
  prospect: 'Breakthrough prospect', fringe: 'Fringe player', emergency: 'Emergency backup',
};
/** Typical share of league starts when fit (docs/05 section 2). */
export const ROLE_START_BAND: Record<PlayingTimeRole, [number, number]> = {
  star: [0.9, 1.0], important: [0.8, 0.9], regular: [0.6, 0.75], squad: [0.25, 0.4], prospect: [0.15, 0.3], fringe: [0.05, 0.15], emergency: [0, 0.05],
};
/** Rotation constants per role: base rest chance, congestion add, forced-rest condition threshold (docs/05 section 3). */
export const ROTATION: Record<PlayingTimeRole, { base: number; congestion: number; threshold: number }> = {
  star: { base: 0.0, congestion: 0.05, threshold: 60 },
  important: { base: 0.03, congestion: 0.15, threshold: 68 },
  regular: { base: 0.12, congestion: 0.3, threshold: 74 },
  squad: { base: 0.45, congestion: 0.35, threshold: 78 },
  prospect: { base: 0.5, congestion: 0.35, threshold: 78 },
  fringe: { base: 0.6, congestion: 0.35, threshold: 80 },
  emergency: { base: 0.8, congestion: 0.1, threshold: 82 },
};
export const ROLE_RANK: Record<PlayingTimeRole, number> = { star: 0, important: 1, regular: 2, squad: 3, prospect: 4, fringe: 5, emergency: 6 };

export type SquadTier = 'starter' | 'substitute' | 'reserve';
export type PlayerTag = 'NEW' | 'ACADEMY' | 'LOAN' | 'GENERATIONAL';

export interface Hidden {
  potential: number; // ceiling on the 0-100 overall scale
  consistency: number; // 1-20
  injuryProne: number; // 1-20
  adaptability: number; // 1-20
  lateDeveloper: boolean;
}

export interface SeasonStats {
  starts: number;
  subApps: number;
  minutes: number;
  goals: number;
  assists: number;
  xg: number;
  xa: number;
  ratings: number[];
  injuries: number;
  daysInjured: number;
  availableMatches: number;
  shots: number;
  highTurnovers: number;
}

export interface Injury {
  daysLeft: number;
  kind: string;
  severity: 'minor' | 'moderate' | 'serious' | 'long-term';
}

export interface DevState {
  /** Season-level development shock per group (physical, technical, mental), points per year. */
  shock: [number, number, number];
  breakout: boolean;
  /** Time (seasons) spent in a well-fitting system as a regular, for the late-bloom bonus. */
  fitTime: number;
  bonusUsed: [number, number, number];
  /** Overall at each development tick this season (sparkline). */
  overallHistory: number[];
  seasonStartOverall: number;
}

export interface Player {
  id: string;
  name: string;
  nationality: string;
  age: number; // fractional years
  positions: Partial<Record<Position, FamiliarityLevel>>;
  primary: Position;
  attrs: Attributes;
  hidden: Hidden;
  role: PlayingTimeRole;
  condition: number;
  injury?: Injury;
  morale: number;
  form: number[]; // last 10 match ratings
  tacticFamiliarity: Record<string, number>;
  contractYears: number;
  tags: PlayerTag[];
  season: SeasonStats;
  dev: DevState;
  /** Latent quality in league SD units at generation (used by transfers and generation only). */
  quality: number;
  /** Matchdays of reduced morale left after a big role demotion. */
  demotionDent: number;
  loanReturns?: boolean;
}

export function emptySeasonStats(): SeasonStats {
  return { starts: 0, subApps: 0, minutes: 0, goals: 0, assists: 0, xg: 0, xa: 0, ratings: [], injuries: 0, daysInjured: 0, availableMatches: 0, shots: 0, highTurnovers: 0 };
}

export function positionFactor(p: Player, pos: Position): number {
  const lvl = p.positions[pos];
  if (lvl) return FAMILIARITY_LEVELS[lvl];
  const isGk = p.primary === 'GK';
  if (isGk !== (pos === 'GK')) return OUT_OF_ROLE_FACTOR;
  return FAMILIARITY_LEVELS.awkward;
}

export function isGoalkeeper(p: Player): boolean {
  return p.primary === 'GK';
}

export function groupMean(p: Player, keys: readonly AttrKey[]): number {
  let s = 0;
  for (const k of keys) s += p.attrs[k];
  return s / keys.length;
}

/** Progression-model overall (0 to 100): 5 x weighted mean of physical, technical, mental (goalkeepers use GK attributes as technical). */
export function devOverall(p: Player): number {
  const phys = groupMean(p, PHYSICAL);
  const tech = isGoalkeeper(p) ? groupMean(p, GOALKEEPING) : groupMean(p, TECHNICAL);
  const ment = groupMean(p, MENTAL);
  return 5 * (0.3 * phys + 0.4 * tech + 0.3 * ment);
}

export function averageRating(p: Player): number | null {
  const r = p.season.ratings;
  if (!r.length) return null;
  return r.reduce((a, b) => a + b, 0) / r.length;
}

export function ageCurveStage(p: Player): 'pre-peak' | 'peak' | 'decline' {
  const peakLo = isGoalkeeper(p) ? 27 : 25;
  const peakHi = isGoalkeeper(p) ? 32 : 29;
  if (p.age < peakLo) return 'pre-peak';
  if (p.age <= peakHi) return 'peak';
  return 'decline';
}
