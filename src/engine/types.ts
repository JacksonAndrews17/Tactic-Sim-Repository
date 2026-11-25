/** Shared engine types. Pure data, no behaviour. */
import type { InstructionFit, Instructions, RestartPress } from './instructions';

export const ATT_KEYS = ['BU', 'PG', 'CR', 'FN', 'TR', 'SP'] as const;
export const DEF_KEYS = ['PR', 'MB', 'BX', 'GK', 'RD', 'SD'] as const;
export const PHASE_KEYS = [...ATT_KEYS, ...DEF_KEYS] as const;
export type AttKey = (typeof ATT_KEYS)[number];
export type DefKey = (typeof DEF_KEYS)[number];
export type PhaseKey = (typeof PHASE_KEYS)[number];
export type PhaseRatings = Record<PhaseKey, number>;

export const SLIDER_KEYS = ['directness', 'tempo', 'width', 'engagement', 'line', 'counterpress'] as const;
export type SliderKey = (typeof SLIDER_KEYS)[number];
export type Sliders = Record<SliderKey, number>;

export type StartMinute = 60 | 70 | 80;
export interface Situational {
  leadMode: number; // -1 protect ... 0 keep playing ... +1 push
  leadFrom: StartMinute;
  trailMode: number; // 0 patient ... 1 all-out attack
  trailFrom: StartMinute;
  levelMode: number; // -1 settle ... +1 go for the win
  levelFrom: StartMinute;
}

/** What the match engine needs from a tactic. Instructions and restart press default to neutral when absent. */
export interface EngineTactic extends Sliders, Situational {
  ins?: Instructions;
  restart?: RestartPress | null;
}

/** Situational substitutions: rating shift per change that a protecting or chasing side makes at a window. */
export interface SituationalSubs {
  /** Rating units moved from attack to defence by a defensive change (protect mode). */
  protect: number;
  /** Rating units moved from defence to attack by an attacking change (push mode). */
  push: number;
  /** Planned changes available (the five-change budget already includes these). */
  max: number;
}

/** What the match engine needs from a team. */
export interface EngineTeam {
  ratings: PhaseRatings;
  tactic: EngineTactic;
  chemistry: number;
  familiarity: number;
  benchGap: number;
  fit?: InstructionFit;
  situSubs?: SituationalSubs;
}

export type EngineParams = {
  n_seq: number; b1: number; b2: number; b3: number; bT: number; k: number; xg: number; q: number; xg_trans: number;
  sp_n: number; sp_p: number; sp_xg: number; home: number; hi_to: number; hi_to_press: number; mid_counter: number;
  press_eff: number; beat_press: number; gap: number; compact: number; behind: number; low_block: number; width_vol: number;
  width_q: number; narrow_prog: number; dir_gain: number; tempo_gain: number; narrow_vs_low: number; dir_ret: number;
  dir_skip: number; tempo_n: number; tempo_ret: number; cp_regain: number; cp_risk: number; fatigue: number; chem: number;
  fam: number; fit: number; rating_scale: number; line_counter: number; inst: number; commit_n: number; commit_x3: number;
  commit_risk: number; sub_relief: number; state_shift: number; kill_game: number; low_block_fit: number;
};

export type ShotType = 'open' | 'transition' | 'setpiece' | 'secondball';
export type SegmentMode = 'normal' | 'protect' | 'push';

export interface ShotEvent {
  minute: number;
  team: 0 | 1;
  type: ShotType;
  xg: number;
  goal: boolean;
}

export interface TeamMatchStats {
  sequences: number;
  pastBuildUp: number;
  pastProgression: number;
  finalThirdEntries: number;
  shots: number;
  bigChances: number;
  xg: number;
  goals: number;
  highTurnoversWon: number;
  highTurnoversConceded: number;
  transitionShots: number;
  transitionXg: number;
  transitionXgConceded: number;
  transitionShotsConceded: number;
  setPieceXg: number;
  openPlayXg: number;
  counterpressRegains: number;
  lateFatigue: number;
  possession: number;
  lateXgAgainst: number;
  protectMinutes: number;
  pushMinutes: number;
  /** Expected fouls and yellow cards committed (stats only). */
  fouls: number;
  yellows: number;
  /** Set pieces conceded (the opponent's set-piece sequences). */
  setPiecesConceded: number;
  offsideCatches: number;
  trapBeaten: number;
  /** Expected crosses faced. */
  crossesFaced: number;
  highTurnoversFromRestarts: number;
}

export interface SituationalSubEvent {
  minute: number;
  team: 0 | 1;
  kind: 'protect' | 'push';
}

export interface SegmentRecord {
  minute: number; // segment start
  xg: [number, number];
  goals: [number, number];
  mode: [SegmentMode, SegmentMode];
}

export interface MatchSim {
  goals: [number, number];
  shots: [number, number];
  xg: [number, number];
  diffAt70: number; // home minus away at 70'
  stats: [TeamMatchStats, TeamMatchStats];
  segments: SegmentRecord[];
  shotEvents: ShotEvent[];
  situationalSubs: SituationalSubEvent[];
}
