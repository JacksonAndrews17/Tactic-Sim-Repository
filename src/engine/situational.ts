import type { EngineParams, EngineTactic, SegmentMode, Sliders } from './types';
import { SLIDER_KEYS } from './types';

/**
 * Situational sliders: target shapes and instability (docs/02 section 6, prototype v0.5).
 * Slider order: directness, tempo, width, engagement, line, counterpress.
 */
export const PROTECT_TARGET = [0.65, 0.2, 0.4, 0.1, 0.2, 0.1] as const;
export const PUSH_TARGET = [0.7, 0.85, 0.7, 0.85, 0.8, 0.8] as const;
export const MAX_SHIFT = 1.6;

export interface SituationState {
  /** Effective slider values this segment, in SLIDER_KEYS order. */
  eff: number[];
  /** Coordination penalty from being pulled away from the drilled style. */
  inst: number;
  /** Push minus protect intensity (positive = committing bodies forward). */
  commit: number;
  /** Protect intensity (slows the game). */
  prot: number;
  mode: SegmentMode;
}

export function sliderArray(t: Sliders): number[] {
  return SLIDER_KEYS.map((k) => t[k]);
}

/**
 * The situational pull for one team at a segment start.
 * @param scoreDiff this team's goals minus the opponent's at the segment start
 */
export function situationAt(tac: EngineTactic, base: number[], minute: number, scoreDiff: number, p: EngineParams): SituationState {
  let pi = 0;
  let pu = 0;
  const lead = scoreDiff > 0;
  const trail = scoreDiff < 0;
  const level = scoreDiff === 0;
  if (minute >= tac.leadFrom) {
    if (tac.leadMode < 0) pi += lead ? -tac.leadMode : 0;
    else pu += lead ? tac.leadMode : 0;
  }
  if (minute >= tac.trailFrom) pu += trail ? tac.trailMode : 0;
  if (minute >= tac.levelFrom) {
    if (tac.levelMode < 0) pi += level ? -0.7 * tac.levelMode : 0;
    else pu += level ? 0.7 * tac.levelMode : 0;
  }
  const piC = Math.min(pi, 1);
  const puC = Math.min(pu, 1);
  const eff = new Array<number>(6);
  let dist = 0;
  for (let i = 0; i < 6; i++) {
    const b = base[i];
    let v = b + piC * (PROTECT_TARGET[i] - b) + puC * (PUSH_TARGET[i] - b);
    v = v < 0 ? 0 : v > 1 ? 1 : v;
    eff[i] = v;
    dist += Math.abs(v - b);
  }
  return {
    eff,
    inst: (p.inst * dist) / MAX_SHIFT,
    commit: pu - pi,
    prot: pi,
    mode: pi > 0 ? 'protect' : pu > 0 ? 'push' : 'normal',
  };
}

/** Instability a full-intensity mode would cause for this tactic (used by the readout). */
export function modeInstability(base: number[], target: readonly number[], intensity: number, p: EngineParams): number {
  let dist = 0;
  const c = Math.min(1, Math.abs(intensity));
  for (let i = 0; i < 6; i++) {
    let v = base[i] + c * (target[i] - base[i]);
    v = Math.min(1, Math.max(0, v));
    dist += Math.abs(v - base[i]);
  }
  return (p.inst * dist) / MAX_SHIFT;
}

/** Tactical (physical) load of a slider set, as used by the engine's fatigue term. */
export function tacticalLoad(eff: readonly number[]): number {
  return Math.max(0, 0.6 * eff[3] + 0.3 * eff[1] + 0.3 * eff[5] - 0.6);
}
