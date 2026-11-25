import paramsJson from './calibration/engine_params.json';
import templateJson from './calibration/strength_template.json';
import relevelJson from './calibration/league_relevel.json';
import type { EngineParams } from './types';

/** Prototype v0.5 constants exactly as copied from research/out/engine_params.json (used by the parity test). */
export const PROTOTYPE_PARAMS: Readonly<EngineParams> = Object.freeze({ ...(paramsJson as EngineParams) });

/**
 * Production constants: the prototype's, with the league-level re-levelling of n_seq, xg and sp_xg
 * (calibration/league_relevel.json, docs/DEVIATIONS.md D1). Never edit to make a test pass.
 */
export const PARAMS: Readonly<EngineParams> = Object.freeze({ ...(paramsJson as EngineParams), ...relevelJson.overrides });

export const TEMPLATE = templateJson as {
  true_net_strength_by_rank: number[];
  expected_points_by_rank: number[];
  luck_sd_points: number;
  strength_ar1: number;
  strength_ar1_resid_sd: number;
  promoted_net_strength_mean: number;
  promoted_net_strength_sd: number;
  split_half_reliability_ppg: number;
};

/** Luck: SD of season points with strength held fixed. Denominator of the board's Z. */
export const LUCK_SD = TEMPLATE.luck_sd_points;
