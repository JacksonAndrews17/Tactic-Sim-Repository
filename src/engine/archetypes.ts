import type { EngineTactic, StartMinute } from './types';

/** AI tactical archetypes (loosely mirroring FM27's preset styles) with situational defaults. Prototype v0.5. */
export const ARCHETYPE_NAMES = [
  'Gegenpress', 'Control possession', 'Vertical possession', 'Wing play', 'Direct', 'Fluid counter', 'Low block counter', 'Balanced',
] as const;
export type ArchetypeName = (typeof ARCHETYPE_NAMES)[number];

export function engineTactic(
  d: number, t: number, w: number, e: number, l: number, c: number,
  lead = 0, trail = 0.5, level = 0, leadFrom: StartMinute = 70, trailFrom: StartMinute = 70, levelFrom: StartMinute = 80,
): EngineTactic {
  return {
    directness: d, tempo: t, width: w, engagement: e, line: l, counterpress: c,
    leadMode: lead, leadFrom, trailMode: trail, trailFrom, levelMode: level, levelFrom,
  };
}

export const NEUTRAL_TACTIC: EngineTactic = engineTactic(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);

export const ARCHETYPES: Record<ArchetypeName, EngineTactic> = {
  Gegenpress: engineTactic(0.55, 0.8, 0.5, 0.9, 0.8, 0.9, -0.2, 0.8, 0.3),
  'Control possession': engineTactic(0.15, 0.4, 0.55, 0.65, 0.65, 0.65, -0.4, 0.6, 0.2),
  'Vertical possession': engineTactic(0.35, 0.65, 0.5, 0.7, 0.7, 0.7, -0.3, 0.7, 0.2),
  'Wing play': engineTactic(0.5, 0.55, 0.9, 0.5, 0.5, 0.45, -0.5, 0.7, 0.1),
  Direct: engineTactic(0.9, 0.6, 0.65, 0.45, 0.4, 0.35, -0.6, 0.7, 0.0),
  'Fluid counter': engineTactic(0.65, 0.7, 0.45, 0.3, 0.35, 0.3, -0.6, 0.6, 0.0),
  'Low block counter': engineTactic(0.75, 0.55, 0.4, 0.1, 0.15, 0.15, -0.8, 0.5, -0.3),
  Balanced: engineTactic(0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.6, 0.0),
};
