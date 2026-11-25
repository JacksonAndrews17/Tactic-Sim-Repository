/**
 * Continuous player development (docs/05 section 5): a port of research/progression_model.py.
 * Every matchday and every off-season week (52 ticks a year) each attribute group moves a little,
 * driven by age, potential, minutes, performance and system fit, with noise, breakouts, stagnation
 * and late developers.
 */
import { ATTR_GROUP, ATTR_KEYS, devOverall, isGoalkeeper, type AttrKey, type Player } from './players';
import type { Rng } from './rng';

export const TICKS_PER_YEAR = 52;
export const MATCHDAY_TICKS = 38;
export const OFFSEASON_TICKS = 14;

type Group = 'physical' | 'technical' | 'mental';
const GROUPS: Group[] = ['physical', 'technical', 'mental'];

/** Base yearly drift by age (knots), per group, attribute points per year on the 1-20 scale. */
export const CURVES: Record<Group, [number[], number[]]> = {
  physical: [[16, 19, 22, 24, 26, 28, 30, 32, 34, 36], [1.2, 1.0, 0.5, 0.15, -0.05, -0.3, -0.55, -0.85, -1.1, -1.4]],
  technical: [[16, 19, 22, 25, 27, 29, 31, 33, 35, 37], [1.4, 1.1, 0.6, 0.2, 0.0, -0.15, -0.35, -0.6, -0.9, -1.1]],
  mental: [[16, 19, 22, 25, 28, 30, 32, 34, 36, 38], [0.9, 0.8, 0.6, 0.4, 0.2, 0.05, -0.05, -0.25, -0.45, -0.6]],
};

export function interp(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + t * (ys[i] - ys[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

/** Which development group an attribute belongs to; goalkeeping attributes use the technical curve, two years later. */
function devGroup(k: AttrKey): Group {
  const g = ATTR_GROUP[k];
  return g === 'goalkeeping' ? 'technical' : g;
}

export function drift(age: number, group: Group, lateDev: boolean, gk: boolean): number {
  const shift = (lateDev && group !== 'physical' ? 2 : 0) + (gk && group === 'technical' ? 2 : 0);
  const [xs, ys] = CURVES[group];
  return interp(age - shift, xs, ys);
}

export interface DevContext {
  /** Share of available league minutes this season (0 to 1). */
  share: number;
  /** Rolling average match rating. */
  rating: number;
  /** Plays in a role that suits him (4 stars or better). */
  suitedRole: boolean;
  matchday: boolean;
  coaching: number; // 1.15 with elite coaching staff
}

/** Season-level draws, once per summer (and at generation). */
export function newDevSeason(p: Player, rng: Rng): void {
  p.dev.shock = [rng.normal(0, 0.35), rng.normal(0, 0.35), rng.normal(0, 0.35)];
  p.dev.breakout = p.age <= 23 && rng.chance(0.05);
  if (p.age <= 22 && rng.chance(0.08)) p.hidden.potential = Math.max(devOverall(p), p.hidden.potential - rng.range(4, 12));
  p.dev.seasonStartOverall = devOverall(p);
  p.dev.overallHistory = [Math.round(devOverall(p) * 10) / 10];
}

export function fitOk(p: Player, ctx: DevContext): boolean {
  return p.age >= 27 && ctx.share >= 0.6 && ctx.rating >= 7.0 && ctx.suitedRole;
}

/** One development tick (1/52 of a year). */
export function devTick(p: Player, ctx: DevContext, rng: Rng): void {
  const age = p.age;
  const gk = isGoalkeeper(p);
  const ov = devOverall(p);
  const gap = Math.pow(Math.min(1, Math.max(0, (p.hidden.potential - ov) / 15)), 0.7);
  const mYoung = 0.35 + 0.65 * Math.min(1, ctx.share / 0.5);
  const mOld = 0.7 + 0.3 * Math.min(1, ctx.share / 0.5);
  const m = age < 24 ? mYoung : mOld;
  const ok = fitOk(p, ctx);
  const deltas: Record<Group, number> = { physical: 0, technical: 0, mental: 0 };
  GROUPS.forEach((g, gi) => {
    const d = drift(age, g, p.hidden.lateDeveloper, gk);
    const pos = Math.max(d, 0) * gap * m * ctx.coaching;
    const neg = Math.min(d, 0) * (1.1 - 0.25 * Math.min(1, ctx.share / 0.6));
    const perf = ctx.matchday && ctx.share >= 0.25 && g !== 'physical' ? Math.min(0.5, Math.max(-0.4, 0.6 * (ctx.rating - 6.75))) * (52 / 38) : 0;
    let fitB = 0;
    if (ok && p.dev.fitTime >= 0.5 && p.dev.fitTime <= 3.0 && g !== 'physical' && p.dev.bonusUsed[gi] < 1.0) fitB = 0.35;
    p.dev.bonusUsed[gi] += fitB / TICKS_PER_YEAR;
    const extra = p.dev.breakout && g !== 'mental' ? 1.0 : 0;
    deltas[g] = (pos + neg + perf + fitB + extra + p.dev.shock[gi]) / TICKS_PER_YEAR + rng.normal(0, 0.03);
  });
  for (const k of ATTR_KEYS) {
    if (!gk && ATTR_GROUP[k] === 'goalkeeping') continue;
    if (k === 'leadership') continue;
    p.attrs[k] = Math.min(20, Math.max(1, p.attrs[k] + deltas[devGroup(k)]));
  }
  p.dev.fitTime = ok ? p.dev.fitTime + 1 / TICKS_PER_YEAR : Math.max(0, p.dev.fitTime - 2 / TICKS_PER_YEAR);
  p.age += 1 / TICKS_PER_YEAR;
}

/** Share of minutes for development: season minutes over available minutes, with a prior early on. */
export function minutesShare(p: Player, matchesSoFar: number): number {
  const prior = 5;
  const priorShare = p.role === 'star' || p.role === 'important' ? 0.8 : p.role === 'regular' ? 0.6 : p.role === 'squad' ? 0.3 : 0.15;
  return Math.min(1, (p.season.minutes + priorShare * 90 * prior) / ((matchesSoFar + prior) * 90));
}

export function rollingRating(p: Player): number {
  if (!p.form.length) return 6.75;
  return p.form.reduce((a, b) => a + b, 0) / p.form.length;
}
