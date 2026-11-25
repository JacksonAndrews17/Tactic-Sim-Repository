/**
 * Roles (docs/02 section 4). Each slot has an in-possession role and an out-of-possession role.
 * A role decides which attributes feed which phase (an attribute weight vector per phase, weights
 * sum to 1) and how much the slot counts for that phase (involvement). Attribute sets per phase stay
 * phase-relevant, so no role is a free upgrade: it only changes who counts, and for what.
 */
import type { AttrKey, Position } from './players';
import type { Shape } from './shapes';
import type { PhaseKey } from './types';

export type AttrWeights = Partial<Record<AttrKey, number>>;
export interface RolePhase {
  w: number; // involvement multiplier for this phase
  attrs: AttrWeights;
}
export interface RoleDef {
  id: string;
  name: string;
  side: 'ip' | 'oop';
  positions: Position[];
  phases: Partial<Record<PhaseKey, RolePhase>>;
  blurb: string;
  /** Only in these canonical slots (for example the two full-back lanes). */
  slots?: number[];
  /** Only in shapes that have a second striker, or for the outside centre-backs of a back three. */
  needs?: 'two-strikers' | 'back-three-outside';
}

/** Generic phase composites, used when a role does not define its own weights for a phase. */
export const GENERIC: Record<PhaseKey, AttrWeights> = {
  BU: { passing: 0.35, firstTouch: 0.2, composure: 0.2, decisions: 0.15, vision: 0.1 },
  PG: { passing: 0.3, vision: 0.2, dribbling: 0.2, firstTouch: 0.15, decisions: 0.15 },
  CR: { vision: 0.2, passing: 0.15, dribbling: 0.2, offTheBall: 0.2, crossing: 0.1, decisions: 0.15 },
  FN: { finishing: 0.45, composure: 0.2, offTheBall: 0.15, longShots: 0.1, heading: 0.1 },
  TR: { pace: 0.3, acceleration: 0.25, offTheBall: 0.2, dribbling: 0.15, decisions: 0.1 },
  SP: { setPieces: 0.3, heading: 0.3, jumping: 0.2, strength: 0.1, anticipation: 0.1 },
  PR: { workRate: 0.3, stamina: 0.2, acceleration: 0.2, aggression: 0.15, anticipation: 0.15 },
  MB: { positioning: 0.3, tackling: 0.2, anticipation: 0.2, teamwork: 0.15, concentration: 0.15 },
  BX: { marking: 0.25, positioning: 0.2, tackling: 0.15, heading: 0.2, strength: 0.1, concentration: 0.1 },
  GK: { reflexes: 0.3, handling: 0.25, oneOnOnes: 0.2, aerialReach: 0.15, concentration: 0.1 },
  RD: { pace: 0.3, positioning: 0.25, anticipation: 0.2, acceleration: 0.15, concentration: 0.1 },
  SD: { heading: 0.3, jumping: 0.25, marking: 0.2, strength: 0.15, positioning: 0.1 },
};

const ph = (w: number, attrs: AttrWeights): RolePhase => ({ w, attrs });

export const IP_ROLES: RoleDef[] = [
  { id: 'sk-ip', name: 'Sweeper keeper', side: 'ip', positions: ['GK'], blurb: 'Starts moves short and plays high off his line',
    phases: { BU: ph(0.9, { distribution: 0.35, passing: 0.25, composure: 0.25, decisions: 0.15 }) } },
  { id: 'bpk', name: 'Ball-playing keeper', side: 'ip', positions: ['GK'], blurb: 'Extra passer in build-up',
    phases: { BU: ph(1.1, { distribution: 0.3, passing: 0.3, vision: 0.15, composure: 0.25 }) } },
  { id: 'lhk', name: 'Line-holding keeper', side: 'ip', positions: ['GK'], blurb: 'Safe distribution, stays home',
    phases: { BU: ph(0.6, { distribution: 0.5, composure: 0.25, decisions: 0.25 }) } },
  { id: 'bpd', name: 'Ball-playing CB', side: 'ip', positions: ['CB'], blurb: 'Breaks lines from the back',
    phases: { BU: ph(1.3, { passing: 0.3, composure: 0.25, vision: 0.15, firstTouch: 0.15, decisions: 0.15 }), PG: ph(0.6, { passing: 0.45, vision: 0.3, decisions: 0.25 }) } },
  { id: 'stopper-ip', name: 'Stopper CB', side: 'ip', positions: ['CB'], blurb: 'Simple passes, wins the ball back early',
    phases: { BU: ph(0.7, { passing: 0.4, composure: 0.3, decisions: 0.3 }), RD: ph(1.0, { strength: 0.25, positioning: 0.25, anticipation: 0.25, concentration: 0.25 }) } },
  { id: 'cover-ip', name: 'Covering CB', side: 'ip', positions: ['CB'], blurb: 'Stays deep to cover the counter',
    phases: { BU: ph(0.8, { passing: 0.4, composure: 0.3, decisions: 0.3 }), RD: ph(1.3, { pace: 0.35, positioning: 0.25, anticipation: 0.25, acceleration: 0.15 }) } },
  { id: 'ocb', name: 'Overlapping CB', side: 'ip', positions: ['CB'], needs: 'back-three-outside', blurb: 'Back-three outside CB who carries forward',
    phases: { BU: ph(0.9, {}), PG: ph(0.9, { dribbling: 0.3, passing: 0.3, firstTouch: 0.2, decisions: 0.2 }), RD: ph(0.6, {}) } },
  { id: 'ifb', name: 'Inverted full-back', side: 'ip', positions: ['FBL', 'FBR', 'WBL', 'WBR', 'DM'], slots: [1, 4], blurb: 'Steps into midfield in possession',
    phases: { BU: ph(1.1, { passing: 0.35, firstTouch: 0.25, decisions: 0.2, composure: 0.2 }), PG: ph(0.7, {}), RD: ph(0.9, { positioning: 0.35, pace: 0.3, anticipation: 0.2, concentration: 0.15 }) } },
  { id: 'ofb', name: 'Overlapping full-back', side: 'ip', positions: ['FBL', 'FBR', 'WBL', 'WBR'], blurb: 'Overlaps the winger and crosses',
    phases: { BU: ph(0.6, {}), CR: ph(0.8, { crossing: 0.4, offTheBall: 0.2, dribbling: 0.2, decisions: 0.2 }), TR: ph(0.6, { pace: 0.35, stamina: 0.25, acceleration: 0.2, offTheBall: 0.2 }) } },
  { id: 'wb', name: 'Wing-back', side: 'ip', positions: ['WBL', 'WBR', 'FBL', 'FBR'], blurb: 'Provides all the width on his side',
    phases: { PG: ph(0.7, { dribbling: 0.3, passing: 0.25, firstTouch: 0.2, decisions: 0.25 }), CR: ph(0.9, { crossing: 0.4, dribbling: 0.25, offTheBall: 0.2, vision: 0.15 }), TR: ph(0.7, { pace: 0.3, stamina: 0.3, acceleration: 0.2, dribbling: 0.2 }) } },
  { id: 'anchor', name: 'Anchor', side: 'ip', positions: ['DM'], blurb: 'Sits in front of the defence',
    phases: { BU: ph(1.0, { passing: 0.35, positioning: 0.25, decisions: 0.2, composure: 0.2 }), RD: ph(1.1, { positioning: 0.35, anticipation: 0.3, concentration: 0.2, strength: 0.15 }) } },
  { id: 'dlp', name: 'Deep-lying playmaker', side: 'ip', positions: ['DM', 'CM'], blurb: 'Dictates tempo from deep',
    phases: { BU: ph(1.3, { passing: 0.35, vision: 0.2, composure: 0.2, firstTouch: 0.25 }), PG: ph(1.1, { passing: 0.35, vision: 0.35, decisions: 0.15, firstTouch: 0.15 }) } },
  { id: 'bwm-ip', name: 'Ball-winning midfielder', side: 'ip', positions: ['DM', 'CM'], blurb: 'Simple distribution, energy on transitions',
    phases: { PG: ph(0.6, { passing: 0.4, decisions: 0.3, teamwork: 0.3 }), RD: ph(0.8, { workRate: 0.3, anticipation: 0.3, positioning: 0.2, stamina: 0.2 }) } },
  { id: 'b2b', name: 'Box-to-box', side: 'ip', positions: ['CM'], blurb: 'Arrives in the box late, covers the ground',
    phases: { PG: ph(1.0, { passing: 0.25, dribbling: 0.2, stamina: 0.25, decisions: 0.3 }), CR: ph(0.5, { offTheBall: 0.4, passing: 0.3, vision: 0.3 }), FN: ph(0.4, { finishing: 0.4, longShots: 0.35, composure: 0.25 }), TR: ph(0.5, { stamina: 0.4, pace: 0.3, offTheBall: 0.3 }) } },
  { id: 'ap', name: 'Advanced playmaker', side: 'ip', positions: ['AM', 'CM'], blurb: 'Finds the final pass between the lines',
    phases: { PG: ph(0.9, { vision: 0.3, passing: 0.3, firstTouch: 0.2, decisions: 0.2 }), CR: ph(1.3, { vision: 0.3, passing: 0.25, decisions: 0.2, dribbling: 0.15, firstTouch: 0.1 }) } },
  { id: 'ss', name: 'Shadow striker', side: 'ip', positions: ['AM'], blurb: 'Plays off the striker and arrives in the box',
    phases: { CR: ph(0.9, { offTheBall: 0.4, anticipation: 0.3, dribbling: 0.3 }), FN: ph(0.9, { finishing: 0.45, composure: 0.3, offTheBall: 0.25 }) } },
  { id: 'second-st', name: 'Second striker', side: 'ip', positions: ['ST'], needs: 'two-strikers', blurb: 'Plays around the other striker, links and arrives late',
    phases: { CR: ph(1.0, { offTheBall: 0.3, firstTouch: 0.25, vision: 0.2, dribbling: 0.25 }), FN: ph(0.9, { finishing: 0.45, composure: 0.3, offTheBall: 0.25 }) } },
  { id: 'winger', name: 'Winger', side: 'ip', positions: ['WL', 'WR'], blurb: 'Hugs the line, beats his man and crosses',
    phases: { CR: ph(1.1, { crossing: 0.35, dribbling: 0.3, acceleration: 0.15, decisions: 0.2 }), TR: ph(1.0, { pace: 0.35, acceleration: 0.3, dribbling: 0.2, offTheBall: 0.15 }) } },
  { id: 'if', name: 'Inside forward', side: 'ip', positions: ['WL', 'WR'], blurb: 'Cuts inside to shoot',
    phases: { CR: ph(0.9, { dribbling: 0.35, offTheBall: 0.3, acceleration: 0.2, decisions: 0.15 }), FN: ph(0.9, { finishing: 0.45, longShots: 0.2, composure: 0.2, offTheBall: 0.15 }), TR: ph(0.7, {}) } },
  { id: 'wp', name: 'Wide playmaker', side: 'ip', positions: ['WL', 'WR'], blurb: 'Drifts inside to create',
    phases: { PG: ph(0.9, { passing: 0.3, vision: 0.3, firstTouch: 0.2, dribbling: 0.2 }), CR: ph(1.0, { vision: 0.3, passing: 0.3, dribbling: 0.2, decisions: 0.2 }) } },
  { id: 'tf', name: 'Target forward', side: 'ip', positions: ['ST'], blurb: 'Holds it up and attacks crosses',
    phases: { CR: ph(0.8, { heading: 0.3, strength: 0.3, jumping: 0.2, firstTouch: 0.2 }), FN: ph(1.0, { heading: 0.35, finishing: 0.35, strength: 0.15, composure: 0.15 }), SP: ph(1.0, {}) } },
  { id: 'poacher', name: 'Poacher', side: 'ip', positions: ['ST'], blurb: 'Lives on the last defender, finishes chances',
    phases: { FN: ph(1.4, { finishing: 0.4, composure: 0.2, offTheBall: 0.25, anticipation: 0.15 }), CR: ph(0.4, {}) } },
  { id: 'cf-channel', name: 'Channel forward', side: 'ip', positions: ['ST'], blurb: 'Runs into the channels behind full-backs',
    phases: { TR: ph(1.2, { pace: 0.35, acceleration: 0.25, offTheBall: 0.25, stamina: 0.15 }), FN: ph(0.8, {}), CR: ph(0.6, {}) } },
  { id: 'f9', name: 'False nine', side: 'ip', positions: ['ST'], blurb: 'Drops deep to link play',
    phases: { PG: ph(0.9, { firstTouch: 0.3, passing: 0.3, vision: 0.2, decisions: 0.2 }), CR: ph(1.1, { vision: 0.3, dribbling: 0.25, passing: 0.25, offTheBall: 0.2 }), FN: ph(0.6, {}) } },
  { id: 'pf', name: 'Pressing forward', side: 'ip', positions: ['ST'], blurb: 'Works the channels, scores scraps',
    phases: { FN: ph(0.9, { finishing: 0.4, composure: 0.2, anticipation: 0.2, offTheBall: 0.2 }), TR: ph(0.8, { workRate: 0.3, pace: 0.3, acceleration: 0.2, stamina: 0.2 }) } },
  { id: 'cf', name: 'Complete forward', side: 'ip', positions: ['ST'], blurb: 'Does everything a striker can',
    phases: { FN: ph(1.1, { finishing: 0.35, heading: 0.15, composure: 0.2, offTheBall: 0.15, longShots: 0.15 }), CR: ph(0.8, { firstTouch: 0.25, vision: 0.25, dribbling: 0.25, strength: 0.25 }), TR: ph(0.5, {}) } },
];

export const OOP_ROLES: RoleDef[] = [
  { id: 'press-leader', name: 'Press leader', side: 'oop', positions: ['ST', 'AM'], blurb: 'Triggers the press',
    phases: { PR: ph(1.4, { workRate: 0.3, stamina: 0.25, acceleration: 0.2, aggression: 0.1, anticipation: 0.15 }) } },
  { id: 'cover-shadow', name: 'Cover shadow forward', side: 'oop', positions: ['ST', 'AM'], blurb: 'Blocks passes into the pivot',
    phases: { PR: ph(0.8, { positioning: 0.3, anticipation: 0.3, teamwork: 0.2, workRate: 0.2 }), MB: ph(0.6, { positioning: 0.4, teamwork: 0.3, anticipation: 0.3 }) } },
  { id: 'pressing-mid', name: 'Pressing midfielder', side: 'oop', positions: ['CM', 'DM', 'AM'], blurb: 'Jumps onto the ball carrier',
    phases: { PR: ph(1.1, { workRate: 0.3, stamina: 0.25, aggression: 0.2, tackling: 0.25 }), MB: ph(0.6, {}) } },
  { id: 'screen', name: 'Screening midfielder', side: 'oop', positions: ['DM', 'CM'], blurb: 'Protects the space in front of the defence',
    phases: { MB: ph(1.3, { positioning: 0.3, anticipation: 0.25, tackling: 0.25, concentration: 0.2 }), BX: ph(0.4, { positioning: 0.4, tackling: 0.3, concentration: 0.3 }) } },
  { id: 'covering-mid', name: 'Covering midfielder', side: 'oop', positions: ['DM', 'CM'], blurb: 'Drops to cover the back line',
    phases: { MB: ph(0.9, { positioning: 0.35, teamwork: 0.35, concentration: 0.3 }), RD: ph(0.6, { pace: 0.35, positioning: 0.35, anticipation: 0.3 }) } },
  { id: 'tracking-wide', name: 'Tracking wide player', side: 'oop', positions: ['WL', 'WR', 'WBL', 'WBR'], blurb: 'Tracks the opposing full-back',
    phases: { MB: ph(0.8, { workRate: 0.3, stamina: 0.25, tackling: 0.2, positioning: 0.25 }), PR: ph(0.5, {}) } },
  { id: 'wide-outlet', name: 'Wide outlet (stays high)', side: 'oop', positions: ['WL', 'WR'], blurb: 'Stays up as a counter option',
    phases: { PR: ph(0.6, {}), MB: ph(0.2, {}), TR: ph(0.5, { pace: 0.4, acceleration: 0.3, offTheBall: 0.3 }) } },
  { id: 'stays-high', name: 'Stays high (counter outlet)', side: 'oop', positions: ['ST'], blurb: 'Stays up as the first pass on the counter',
    phases: { PR: ph(0.6, {}), MB: ph(0.2, {}), TR: ph(0.5, { pace: 0.4, acceleration: 0.3, offTheBall: 0.3 }) } },
  { id: 'stopper', name: 'Stopper (steps out)', side: 'oop', positions: ['CB'], blurb: 'Steps out to win it in front',
    phases: { BX: ph(1.1, { tackling: 0.3, aggression: 0.2, strength: 0.25, heading: 0.25 }), MB: ph(0.4, { tackling: 0.4, aggression: 0.3, anticipation: 0.3 }) } },
  { id: 'cover', name: 'Cover (drops)', side: 'oop', positions: ['CB'], blurb: 'Drops off to sweep behind',
    phases: { BX: ph(0.9, { positioning: 0.35, marking: 0.25, heading: 0.2, concentration: 0.2 }), RD: ph(1.0, { pace: 0.35, positioning: 0.3, anticipation: 0.2, concentration: 0.15 }) } },
  { id: 'fb-width', name: 'Full-back holding width', side: 'oop', positions: ['FBL', 'FBR', 'WBL', 'WBR'], blurb: 'Stays wide to stop crosses',
    phases: { BX: ph(0.8, { marking: 0.3, positioning: 0.25, tackling: 0.25, heading: 0.2 }), MB: ph(0.4, {}) } },
  { id: 'fb-tuck', name: 'Full-back tucking in', side: 'oop', positions: ['FBL', 'FBR', 'WBL', 'WBR'], blurb: 'Narrows to protect the box',
    phases: { BX: ph(1.0, { positioning: 0.35, concentration: 0.25, marking: 0.25, heading: 0.15 }), RD: ph(0.5, {}) } },
  { id: 'sk', name: 'Sweeper keeper', side: 'oop', positions: ['GK'], blurb: 'Sweeps behind a high line',
    phases: { GK: ph(1.0, { reflexes: 0.3, handling: 0.25, oneOnOnes: 0.3, aerialReach: 0.15 }), RD: ph(0.6, { sweeping: 0.5, acceleration: 0.25, anticipation: 0.25 }) } },
  { id: 'gk', name: 'Goalkeeper', side: 'oop', positions: ['GK'], blurb: 'Stays on his line, commands the box',
    phases: { GK: ph(1.0, { reflexes: 0.3, handling: 0.3, aerialReach: 0.25, oneOnOnes: 0.15 }), SD: ph(0.8, { aerialReach: 0.6, handling: 0.4 }) } },
];

export const ALL_ROLES: RoleDef[] = [...IP_ROLES, ...OOP_ROLES];
const BY_ID = new Map(ALL_ROLES.map((r) => [r.id, r]));
export function getRole(id: string): RoleDef {
  const r = BY_ID.get(id);
  if (!r) throw new Error(`unknown role ${id}`);
  return r;
}

export function rolesForPosition(pos: Position, side: 'ip' | 'oop'): RoleDef[] {
  const list = side === 'ip' ? IP_ROLES : OOP_ROLES;
  const exact = list.filter((r) => r.positions.includes(pos));
  return exact.length ? exact : list.filter((r) => (pos === 'GK') === r.positions.includes('GK'));
}

/**
 * Roles available in one slot of a shape pair: the position's roles, minus those whose slot or
 * shape conditions fail (an inverted full-back only in a full-back lane, a second striker only with
 * two strikers, an overlapping centre-back only on the outside of a back three).
 */
export function rolesForSlot(ip: Shape, oop: Shape, slot: number, side: 'ip' | 'oop'): RoleDef[] {
  const shape = side === 'ip' ? ip : oop;
  const pos = shape.slots[slot].pos;
  const ok = (r: RoleDef) => {
    if (r.slots && !r.slots.includes(slot)) return false;
    if (r.needs === 'two-strikers') return shape.slots.filter((x) => x.pos === 'ST').length >= 2;
    if (r.needs === 'back-three-outside') {
      const cbs = shape.slots.map((x, i) => ({ x: x.x, i, pos: x.pos })).filter((x) => x.pos === 'CB').sort((a, b) => a.x - b.x);
      return cbs.length >= 3 && (cbs[0].i === slot || cbs[cbs.length - 1].i === slot);
    }
    return true;
  };
  const list = rolesForPosition(pos, side).filter(ok);
  return list.length ? list : rolesForPosition(pos, side).filter((r) => !r.slots && !r.needs);
}

/**
 * How much a slot counts for each phase by its pitch position (shape weights, docs/03 section 3).
 * Attacking phases and rest defence use the in-possession position, defending phases the
 * out-of-possession position.
 */
export const SHAPE_WEIGHT: Record<PhaseKey, Partial<Record<Position, number>>> = {
  BU: { GK: 0.5, CB: 1.0, FBL: 0.7, FBR: 0.7, WBL: 0.4, WBR: 0.4, DM: 1.0, CM: 0.6, AM: 0.25, WL: 0.15, WR: 0.15, ST: 0.1 },
  PG: { CB: 0.35, FBL: 0.5, FBR: 0.5, WBL: 0.6, WBR: 0.6, DM: 0.7, CM: 1.0, AM: 0.9, WL: 0.6, WR: 0.6, ST: 0.35 },
  CR: { FBL: 0.3, FBR: 0.3, WBL: 0.5, WBR: 0.5, DM: 0.2, CM: 0.5, AM: 1.0, WL: 1.0, WR: 1.0, ST: 0.8 },
  FN: { CB: 0.05, DM: 0.1, CM: 0.25, AM: 0.6, WL: 0.6, WR: 0.6, WBL: 0.1, WBR: 0.1, ST: 1.0 },
  TR: { FBL: 0.3, FBR: 0.3, WBL: 0.5, WBR: 0.5, CM: 0.4, AM: 0.6, WL: 1.0, WR: 1.0, ST: 0.9 },
  SP: {},
  PR: { CB: 0.1, FBL: 0.3, FBR: 0.3, WBL: 0.3, WBR: 0.3, DM: 0.4, CM: 0.7, AM: 0.8, WL: 0.8, WR: 0.8, ST: 1.0 },
  MB: { CB: 0.3, FBL: 0.3, FBR: 0.3, WBL: 0.4, WBR: 0.4, DM: 1.0, CM: 1.0, AM: 0.5, WL: 0.5, WR: 0.5, ST: 0.2 },
  BX: { GK: 0.2, CB: 1.0, FBL: 0.6, FBR: 0.6, WBL: 0.6, WBR: 0.6, DM: 0.45, CM: 0.2, WL: 0.15, WR: 0.15 },
  GK: { GK: 1.0 },
  RD: { GK: 0.2, CB: 1.0, FBL: 0.8, FBR: 0.8, WBL: 0.4, WBR: 0.4, DM: 0.8, CM: 0.3, AM: 0.1 },
  SD: { GK: 0.6, CB: 1.0, FBL: 0.4, FBR: 0.4, WBL: 0.4, WBR: 0.4, DM: 0.6, CM: 0.4, AM: 0.2, WL: 0.2, WR: 0.2, ST: 0.5 },
};

/** Phases that read the in-possession position of a slot. */
export const IP_PHASES: PhaseKey[] = ['BU', 'PG', 'CR', 'FN', 'TR', 'SP', 'RD'];
