/** Game-level data model: tactics, clubs, the career. Plain serialisable data. */
import type { ArchetypeName } from './archetypes';
import type { Instructions, RestartPress } from './instructions';
import type { Player, PlayingTimeRole, Position } from './players';
import type { CustomPositions } from './positions';
import type { EngineTactic, MatchSim, PhaseRatings, Situational, Sliders, TeamMatchStats } from './types';

export type CornerRoutine = 'near' | 'far' | 'short';
export type MarkingScheme = 'zonal' | 'man' | 'hybrid';
export type OpponentBand = 'stronger' | 'similar' | 'weaker' | 'all';

export interface TacticSlot {
  playerId: string | null;
  ipRole: string;
  oopRole: string;
}

export interface Tactic {
  id: string;
  name: string;
  ipShape: string;
  oopShape: string;
  slots: TacticSlot[]; // 11 canonical slots: the favourite XI
  bench: string[]; // bench order preference (up to 10)
  sliders: Sliders;
  situational: Situational;
  /** The eight instructions beyond the six sliders (docs/02 section 3). */
  instructions: Instructions;
  /** Out-of-possession settings against restarts from deep; null = same as settled possession. */
  restartPress: RestartPress | null;
  setPieces: { corners: CornerRoutine; marking: MarkingScheme };
  /** Which opponents this tactic is used against (opponent variants). */
  use: OpponentBand;
  /**
   * Sandbox positions: custom coordinates per phase, anchored on the two preset shapes above.
   * Absent (old saves, every AI club) means the presets.
   */
  positions?: CustomPositions | null;
}

export type Phase = 'preseason' | 'first-half' | 'january' | 'second-half' | 'review' | 'summer' | 'over';

export interface ClubColours {
  primary: string;
  secondary: string;
}

export interface Club {
  id: string;
  name: string;
  short: string;
  colours: ClubColours;
  human: boolean;
  squad: Player[];
  academy: Player[];
  tactics: Tactic[];
  activeTacticId: string;
  style: ArchetypeName;
  profile: SquadProfile;
  /** Slow-moving resources (a stand-in for budget), in net-strength units relative to the league average. */
  resources: number;
  /** Chemistry: shared minutes per player pair, keyed "a|b" with a < b. */
  pairMinutes: Record<string, number>;
  /** AI clubs draw chemistry around 0.85 each season. */
  aiChemistry: number;
  seasonsInLeague: number;
  promoted: boolean;
}

export type SquadProfile = 'pace-press' | 'technical' | 'physical' | 'balanced' | 'young';
export const PROFILE_LABEL: Record<SquadProfile, string> = {
  'pace-press': 'Pace and press',
  technical: 'Technical, slow at the back',
  physical: 'Physical and aerial',
  balanced: 'Balanced',
  young: 'Young and raw',
};

export interface Lineup {
  clubId: string;
  starters: { slot: number; playerId: string; pos: Position; ipRole: string; oopRole: string; condition: number }[];
  bench: string[];
  ratings: PhaseRatings;
  tactic: EngineTactic;
  tacticId: string;
  familiarity: number;
  chemistry: number;
  benchGap: number;
}

export interface SubEvent {
  minute: number;
  clubId: string;
  off: string;
  on: string;
  reason: 'tired' | 'injury' | 'tactical' | 'protect' | 'push';
}

export interface PlayerMatchLine {
  playerId: string;
  clubId: string;
  minutes: number;
  rating: number;
  goals: number;
  assists: number;
  shots: number;
  xg: number;
  xa: number;
  started: boolean;
  conditionBefore: number;
  highTurnovers: number;
}

export interface ShotLine {
  minute: number;
  clubId: string;
  playerId: string;
  assistId: string | null;
  type: string;
  xg: number;
  goal: boolean;
}

export interface CompactResult {
  id: string;
  round: number;
  home: string;
  away: string;
  goals: [number, number];
  xg: [number, number];
  shots: [number, number];
  xPoints: [number, number];
  /** Lab mode only: expected points from extra replays of the same selections. */
  expectedPoints?: [number, number];
}

export interface MatchResult {
  id: string;
  season: number;
  round: number;
  home: string;
  away: string;
  goals: [number, number];
  xg: [number, number];
  shots: [number, number];
  segments: MatchSim['segments'];
  stats: [TeamMatchStats, TeamMatchStats];
  lineups: [Lineup, Lineup];
  subs: SubEvent[];
  shotList: ShotLine[];
  players: PlayerMatchLine[];
  injuries: { playerId: string; clubId: string; kind: string; days: number; minute: number }[];
  xPoints: [number, number];
  /** Names of everyone in both squads on the day, so the match view works after players leave. */
  names: Record<string, string>;
}

export interface Fixture {
  round: number;
  home: string;
  away: string;
  resultId?: string;
}

export interface Round {
  round: number;
  date: string; // ISO date
  restDays: number; // days since the previous round
  fixtures: Fixture[];
}

export interface TableRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
  xgf: number;
  xga: number;
  xPoints: number;
}

export type Grade = 'Outstanding' | 'Exceeded' | 'Met' | 'Below' | 'Failed';
export type Tier = 'Title contenders' | 'Top 6' | 'Upper midtable' | 'Midtable' | 'Struggle to survive';

export interface BoardState {
  tier: Tier;
  strengthRank: number;
  targetPosition: number;
  par: number; // season par (pre-season)
  parSecondHalf: number | null; // par for matchdays 20-38 after January
  parFirstHalf: number; // par for matchdays 1-19
  yearsLeft: number;
  mood: string | null;
  halfZ: number | null;
  extraOption: boolean; // 6th board option this summer (after Exceeded)
  parByClub: Record<string, number>;
}

export interface BoardOption {
  id: string;
  name: string;
  effect: string;
  needsPosition?: number; // positions to choose
}

export interface Effects {
  youthInvestmentSeasons: number;
  eliteCoaching: boolean;
  sportsScience: boolean;
  targetedScouting: boolean;
  keepStarId: string | null;
}

/** One of your players out on loan: away until the summer of season `backSeason`, then your call (docs/DEVIATIONS.md D21). */
export interface LoanSpell {
  player: Player;
  backSeason: number;
  /** Back this summer and waiting for your decision: bring him back, loan him again or release him. */
  due: boolean;
}

export interface TransferMove {
  kind: 'arrival' | 'departure' | 'academy' | 'promotion' | 'release';
  playerId: string;
  name: string;
  clubId: string;
  otherClub: string;
  reason: string;
  position: Position;
  age: number;
  quality: number; // vs your starting eleven, league SD units
  overall: number;
}

export interface SeasonRecord {
  season: number;
  clubId: string;
  clubName: string;
  tier: Tier;
  strengthRank: number;
  targetPosition: number;
  position: number;
  points: number;
  par: number;
  xPoints: number;
  z: number;
  grade: Grade;
  yearsBefore: number;
  yearsAfter: number;
  champion: string;
  relegated: string[];
  trophies: string[];
  phaseStats: PhaseSeasonStats[];
}

/** Phase stats per half-season vs league average (for Analysis). */
export interface PhaseSeasonStats {
  half: 1 | 2;
  mine: Record<string, number>;
  league: Record<string, number>;
}

export interface InjuryLogEntry {
  season: number;
  round: number;
  playerId: string;
  name: string;
  kind: string;
  days: number;
  severity: string;
}

export interface Notification {
  id: string;
  season: number;
  round: number;
  text: string;
  kind: 'info' | 'transfer' | 'board' | 'academy' | 'injury' | 'special';
}

export interface Career {
  version: number;
  seed: string;
  season: number; // 1-based
  phase: Phase;
  round: number; // last completed round (0..38)
  humanId: string;
  clubs: Club[];
  calendar: Round[];
  /** Full detail for the human club's matches this season. */
  results: Record<string, MatchResult>;
  /** Compact results of every match this season, so the table can be rebuilt. */
  matches: CompactResult[];
  /** Per-club team stat sums per half (index 0 = first half), for Analysis. */
  seasonStats: Record<string, [Record<string, number>, Record<string, number>]>;
  board: BoardState;
  effects: Effects;
  history: SeasonRecord[];
  transfers: { season: number; window: 'summer' | 'january'; moves: TransferMove[] }[];
  injuryLog: InjuryLogEntry[];
  notifications: Notification[];
  boardOptions: BoardOption[];
  pendingRelease: number; // players over the 25 cap to release
  januaryEdits: { tacticDistance: number; familiarityAfter: number } | null;
  /** Points and par pace per round for the human club this season. */
  pace: { round: number; points: number; par: number; xPoints: number }[];
  nameCounter: number;
  careerOver: { reason: string } | null;
  normalisation: Normalisation;
  /** Overall at zero latent quality (league anchor for quality estimates in transfers). */
  ovAnchor: number;
  /** Summer flow: departures happen first, then the board pick, then arrivals. */
  summerStep: 'departures' | 'pick' | 'arrivals' | 'done' | null;
  /** Departures this summer that "Keep your star" can block. */
  blockableDepartures: string[];
  departedPlayers: Record<string, Player>;
  /** Your players out on loan (absent in saves from before loans returned). */
  loansOut?: LoanSpell[];
  playerHistory: Record<string, { season: number; overallStart: number; overallEnd: number }[]>;
  lastSeasonDev: { playerId: string; name: string; change: number }[];
}

export interface Normalisation {
  mu: PhaseRatings;
  sd: PhaseRatings;
  sigmaT: number;
  /** Population statistics of every rating composite (frozen for the career). */
  pop: Record<string, { mu: number; sd: number }>;
}

export type RoleAssignment = Record<string, PlayingTimeRole>;
