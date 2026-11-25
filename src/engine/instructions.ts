/**
 * The eight tactic instructions beyond the six prototyped sliders (docs/02 section 3), phase-specific
 * pressing on restarts (docs/02 section 2, point 3) and the squad-fit profile they read.
 *
 * Every instruction has a neutral default (0.5, or off). At the defaults the match engine takes
 * exactly the same random draws with exactly the same probabilities as v1, so every v1 result is
 * unchanged. Payoff coefficients live in calibration/instructions.json with how each was balanced.
 */
import coefJson from './calibration/instructions.json';
import type { XiEntry } from './ratings';
import type { Player } from './players';

export type TrapSide = 'wide' | 'inside';

export interface Instructions {
  /** 0 through the press ... 1 over the press (own third only). */
  buildUp: number;
  /** 0 shoot early ... 1 work it into the box. */
  patience: number;
  /** 0 disciplined ... 1 expressive. */
  freedom: number;
  /** 0 overload left ... 0.5 balanced ... 1 overload right. */
  overload: number;
  /** Pressing trap intensity, 0 off ... 1 full. */
  trap: number;
  trapSide: TrapSide;
  /** 0 ease off ... 1 aggressive. */
  tackling: number;
  /** 0 hold position ... 1 contest crosses. */
  crossEngage: number;
  offsideTrap: boolean;
}

export const INSTRUCTION_KEYS = ['buildUp', 'patience', 'freedom', 'overload', 'trap', 'tackling', 'crossEngage', 'offsideTrap'] as const;
export type InstructionKey = (typeof INSTRUCTION_KEYS)[number];

export const DEFAULT_INSTRUCTIONS: Readonly<Instructions> = Object.freeze({
  buildUp: 0.5, patience: 0.5, freedom: 0.5, overload: 0.5, trap: 0, trapSide: 'wide', tackling: 0.5, crossEngage: 0.5, offsideTrap: false,
});

/** Out-of-possession settings against the opponent's restarts from deep (goal kicks and other deep restarts). */
export interface RestartPress {
  engagement: number;
  line: number;
  trap: number;
}

/** Squad-fit profile for the instructions: rating-unit offsets relative to the XI's own average. */
export interface InstructionFit {
  buildUp: number; // keeper distribution and centre-back passing
  flair: number; // dribbling, vision, decisions of the attacking players
  shooting: number; // long shots minus finishing of the attackers (+ suits shooting early)
  leftAtt: number; rightAtt: number;
  leftDef: number; rightDef: number;
  tackling: number; // tackling and aggression
  wideWork: number; // work rate of the wide players
  concentration: number; // centre-backs' concentration and anticipation
}
export const ZERO_FIT: Readonly<InstructionFit> = Object.freeze({
  buildUp: 0, flair: 0, shooting: 0, leftAtt: 0, rightAtt: 0, leftDef: 0, rightDef: 0, tackling: 0, wideWork: 0, concentration: 0,
});

export interface InstructionCoefs {
  bu_ret: number; bu_skip: number;
  pat_q: number; pat_vol: number;
  cf_sd: number; cf_disc: number; cf_flair: number;
  ov_gain: number; ov_cost: number;
  trap_bite: number; trap_open: number;
  tk_regain: number; tk_sp: number; tk_fouls: number;
  ce_cross: number; ce_inside: number;
  ot_cut: number; ot_fail: number; ot_xg: number;
  restart_share: number;
  sub_shift: number;
}
export const COEFS: InstructionCoefs = (Object.fromEntries(
  Object.entries(coefJson.coefficients).map(([k, v]) => [k, (v as { value: number }).value]),
) as unknown as InstructionCoefs);

export function withDefaults(i?: Partial<Instructions> | null): Instructions {
  return { ...DEFAULT_INSTRUCTIONS, ...(i ?? {}) };
}

export function isDefaultInstructions(i?: Partial<Instructions> | null): boolean {
  if (!i) return true;
  const f = withDefaults(i);
  return f.buildUp === 0.5 && f.patience === 0.5 && f.freedom === 0.5 && f.overload === 0.5 && f.trap === 0 && f.tackling === 0.5 && f.crossEngage === 0.5 && !f.offsideTrap;
}

/** True when the restart settings differ from the settled ones (otherwise the engine skips the split). */
export function restartDiffers(r: RestartPress | null | undefined, engagement: number, line: number, trap: number): r is RestartPress {
  return !!r && (r.engagement !== engagement || r.line !== line || r.trap !== trap);
}

/** Change in instructions for the tactic distance: mean absolute change, a toggle or side change counts as 1. */
export function instructionChanges(a: Instructions, b: Instructions): number[] {
  return [
    Math.abs(a.buildUp - b.buildUp), Math.abs(a.patience - b.patience), Math.abs(a.freedom - b.freedom), Math.abs(a.overload - b.overload),
    Math.max(Math.abs(a.trap - b.trap), a.trap > 0 && b.trap > 0 && a.trapSide !== b.trapSide ? 1 : 0),
    Math.abs(a.tackling - b.tackling), Math.abs(a.crossEngage - b.crossEngage), a.offsideTrap !== b.offsideTrap ? 1 : 0,
  ];
}

const avg = (ps: Player[], keys: (keyof Player['attrs'])[]): number =>
  ps.length ? ps.reduce((s, p) => s + keys.reduce((t, k) => t + p.attrs[k], 0) / keys.length, 0) / ps.length : NaN;

/**
 * Fit profile from the selected XI (slot order is canonical, docs shapes.ts): each value is the
 * relevant players' attribute composite minus the XI's average outfield attribute, scaled so one
 * attribute point is 0.033 rating units (about the size of the engine's phase-profile tilts).
 */
export function instructionFit(xi: XiEntry[]): InstructionFit {
  if (xi.some((e) => e.geo)) return placedInstructionFit(xi);
  const out = xi.filter((e) => e.oopPos !== 'GK');
  const outfield = out.map((e) => e.player);
  const all = Object.keys(outfield[0]?.attrs ?? {}).filter((k) => !['handling', 'reflexes', 'oneOnOnes', 'aerialReach', 'distribution', 'sweeping'].includes(k)) as (keyof Player['attrs'])[];
  const base = avg(outfield, all);
  const z = (v: number) => (Number.isFinite(v) && Number.isFinite(base) ? Math.max(-0.3, Math.min(0.3, ((v - base) / 3) * 0.1)) : 0);
  const at = (slots: number[]) => slots.map((i) => xi[i]?.player).filter(Boolean) as Player[];
  const gk = xi.find((e) => e.oopPos === 'GK')?.player;
  const cbs = xi.filter((e) => e.oopPos === 'CB').map((e) => e.player);
  const buildUp = 0.4 * (gk ? gk.attrs.distribution : base) + 0.6 * avg(cbs, ['passing', 'composure', 'firstTouch']);
  const attackers = at([6, 7, 8, 9, 10]);
  const shoot = avg(attackers, ['longShots']) - avg(attackers, ['finishing']);
  return {
    buildUp: z(buildUp),
    flair: z(avg(attackers, ['dribbling', 'vision', 'decisions'])),
    shooting: Number.isFinite(shoot) ? Math.max(-0.3, Math.min(0.3, (shoot / 3) * 0.1)) : 0,
    leftAtt: z(avg(at([1, 7]), ['crossing', 'dribbling', 'pace', 'offTheBall'])),
    rightAtt: z(avg(at([4, 8]), ['crossing', 'dribbling', 'pace', 'offTheBall'])),
    leftDef: z(avg(at([1, 7]), ['tackling', 'marking', 'positioning', 'workRate', 'pace'])),
    rightDef: z(avg(at([4, 8]), ['tackling', 'marking', 'positioning', 'workRate', 'pace'])),
    tackling: z(avg(outfield, ['tackling', 'aggression'])),
    wideWork: z(avg(at([1, 4, 7, 8]), ['workRate', 'teamwork'])),
    concentration: z(avg(cbs, ['concentration', 'anticipation'])),
  };
}

/** Weighted mean of a composite over the entries with weight > 0 (NaN when none). */
function wavg(xi: XiEntry[], w: (e: XiEntry) => number, keys: (keyof Player['attrs'])[]): number {
  let s = 0, tw = 0;
  for (const e of xi) {
    const wi = w(e);
    if (wi === 0) continue;
    s += wi * (keys.reduce((t, k) => t + e.player.attrs[k], 0) / keys.length);
    tw += wi;
  }
  return tw > 0 ? s / tw : NaN;
}

/**
 * The fit profile with custom positions (positions.ts): the flank, attacker and centre-back sets
 * are memberships instead of slot indices and labels (flanks by x: attacking in possession,
 * defending out of possession). At preset coordinates every membership is 0 or 1 and this equals
 * instructionFit exactly.
 */
function placedInstructionFit(xi: XiEntry[]): InstructionFit {
  const out = xi.filter((e) => e.oopPos !== 'GK');
  const outfield = out.map((e) => e.player);
  const all = Object.keys(outfield[0]?.attrs ?? {}).filter((k) => !['handling', 'reflexes', 'oneOnOnes', 'aerialReach', 'distribution', 'sweeping'].includes(k)) as (keyof Player['attrs'])[];
  const base = avg(outfield, all);
  const z = (v: number) => (Number.isFinite(v) && Number.isFinite(base) ? Math.max(-0.3, Math.min(0.3, ((v - base) / 3) * 0.1)) : 0);
  const gk = xi.find((e) => e.oopPos === 'GK')?.player;
  const ind = (set: number[]) => (e: XiEntry) => (set.includes(xi.indexOf(e)) ? 1 : 0);
  const of = (g: (e: XiEntry) => number, fallback: (e: XiEntry) => number) => (e: XiEntry) => (e.geo ? g(e) : fallback(e));
  const cb = of((e) => e.geo!.oop.cb, (e) => (e.oopPos === 'CB' ? 1 : 0));
  const attW = of((e) => e.geo!.ip.att, ind([6, 7, 8, 9, 10]));
  const lA = of((e) => e.geo!.ip.left, ind([1, 7])), rA = of((e) => e.geo!.ip.right, ind([4, 8]));
  const lD = of((e) => e.geo!.oop.left, ind([1, 7])), rD = of((e) => e.geo!.oop.right, ind([4, 8]));
  const wide = of((e) => e.geo!.oop.left + e.geo!.oop.right, ind([1, 4, 7, 8]));
  const buildUp = 0.4 * (gk ? gk.attrs.distribution : base) + 0.6 * wavg(xi, cb, ['passing', 'composure', 'firstTouch']);
  const shoot = wavg(xi, attW, ['longShots']) - wavg(xi, attW, ['finishing']);
  return {
    buildUp: z(buildUp),
    flair: z(wavg(xi, attW, ['dribbling', 'vision', 'decisions'])),
    shooting: Number.isFinite(shoot) ? Math.max(-0.3, Math.min(0.3, (shoot / 3) * 0.1)) : 0,
    leftAtt: z(wavg(xi, lA, ['crossing', 'dribbling', 'pace', 'offTheBall'])),
    rightAtt: z(wavg(xi, rA, ['crossing', 'dribbling', 'pace', 'offTheBall'])),
    leftDef: z(wavg(xi, lD, ['tackling', 'marking', 'positioning', 'workRate', 'pace'])),
    rightDef: z(wavg(xi, rD, ['tackling', 'marking', 'positioning', 'workRate', 'pace'])),
    tackling: z(avg(outfield, ['tackling', 'aggression'])),
    wideWork: z(wavg(xi, wide, ['workRate', 'teamwork'])),
    concentration: z(wavg(xi, cb, ['concentration', 'anticipation'])),
  };
}
