/**
 * Players -> phase ratings (docs/03 section 3). Recomputed every matchday from the selected XI.
 *
 * 1. For each slot, each role defines attribute weights per phase. A slot's composite is
 *    position familiarity x weighted attributes, expressed as a z-score against the league's
 *    player population for that composite.
 * 2. Shape weights (by pitch position) times role involvement decide how much each slot counts.
 * 3. Per phase, the team value is the weighted mean of slot z-scores; that is converted to a
 *    z-score against the league's clubs and multiplied by the template spread (rating units).
 * 4. Condition, rest-defence count and match-to-match form adjust the result.
 */
import type { CornerRoutine, MarkingScheme, Normalisation } from './model';
import type { AttrKey, Player, Position } from './players';
import { ATTR_KEYS, isGoalkeeper, positionFactor } from './players';
import { PARAMS, TEMPLATE } from './params';
import type { Rng } from './rng';
import { ALL_ROLES, GENERIC, IP_PHASES, SHAPE_WEIGHT, getRole, rolesForPosition, type AttrWeights, type RoleDef } from './roles';
import { geoSlotFactor, type SlotGeo, type TacticGeometry } from './positions';
import { restDefenceCount, type Shape } from './shapes';
import type { PhaseKey, PhaseRatings } from './types';
import { PHASE_KEYS } from './types';

export interface XiEntry {
  player: Player;
  ipPos: Position;
  oopPos: Position;
  ipRole: string;
  oopRole: string;
  /** Override condition (defaults to the player's current condition). */
  condition?: number;
  /** Slot geometry of a tactic with custom positions (positions.ts); absent at the presets. */
  geo?: SlotGeo;
}

export interface SetPieceSetup {
  corners: CornerRoutine;
  marking: MarkingScheme;
}

export type PopStats = Record<string, { mu: number; sd: number }>;

export const CORNER_WEIGHTS: Record<CornerRoutine, AttrWeights> = {
  near: { heading: 0.35, anticipation: 0.35, acceleration: 0.3 },
  far: { heading: 0.4, jumping: 0.35, strength: 0.25 },
  short: { passing: 0.3, firstTouch: 0.3, crossing: 0.2, decisions: 0.2 },
};
export const MARKING_WEIGHTS: Record<MarkingScheme, AttrWeights> = {
  zonal: { positioning: 0.35, heading: 0.35, jumping: 0.3 },
  man: { marking: 0.4, strength: 0.3, concentration: 0.3 },
  hybrid: { positioning: 0.2, heading: 0.2, jumping: 0.15, marking: 0.2, strength: 0.15, concentration: 0.1 },
};
const TAKER: AttrWeights = { setPieces: 1 };

/** Template spread in rating units: SD of the per-phase rating across template clubs. */
export function templateSigma(): number {
  const xs = TEMPLATE.true_net_strength_by_rank.map((s) => (s * PARAMS.rating_scale) / 2);
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
}

export function composite(p: Player, w: AttrWeights, factor = 1): number {
  let s = 0;
  let tw = 0;
  for (const k in w) {
    const wk = w[k as AttrKey]!;
    s += wk * p.attrs[k as AttrKey];
    tw += wk;
  }
  return (factor * s) / (tw || 1);
}

function weightsFor(def: { attrs: AttrWeights } | undefined, phase: PhaseKey): { key: string; attrs: AttrWeights } {
  return { key: `gen:${phase}`, attrs: def && Object.keys(def.attrs).length ? def.attrs : GENERIC[phase] };
}

/** Every composite the ratings use, with whether its population is goalkeepers. */
function allComposites(): { key: string; attrs: AttrWeights; gk: boolean }[] {
  const out: { key: string; attrs: AttrWeights; gk: boolean }[] = [];
  for (const ph of PHASE_KEYS) out.push({ key: `gen:${ph}`, attrs: GENERIC[ph], gk: ph === 'GK' });
  for (const r of ALL_ROLES) {
    const gk = r.positions.includes('GK');
    for (const ph of Object.keys(r.phases) as PhaseKey[]) {
      const d = r.phases[ph]!;
      if (Object.keys(d.attrs).length) out.push({ key: `${r.id}:${ph}`, attrs: d.attrs, gk });
    }
    out.push({ key: `star:${r.id}`, attrs: roleBlend(r), gk });
  }
  for (const [k, w] of Object.entries(CORNER_WEIGHTS)) out.push({ key: `sp:${k}`, attrs: w, gk: false });
  for (const [k, w] of Object.entries(MARKING_WEIGHTS)) out.push({ key: `sd:${k}`, attrs: w, gk: false });
  out.push({ key: 'sp:taker', attrs: TAKER, gk: false });
  return out;
}

/** A role's overall attribute blend (involvement-weighted mix of its phase weights). */
export function roleBlend(r: RoleDef): AttrWeights {
  const out: AttrWeights = {};
  for (const ph of Object.keys(r.phases) as PhaseKey[]) {
    const d = r.phases[ph]!;
    const attrs = Object.keys(d.attrs).length ? d.attrs : GENERIC[ph];
    let tw = 0;
    for (const k in attrs) tw += attrs[k as AttrKey]!;
    for (const k in attrs) out[k as AttrKey] = (out[k as AttrKey] ?? 0) + (d.w * attrs[k as AttrKey]!) / tw;
  }
  return out;
}

const COMPOSITES = allComposites();

function meanSd(xs: number[]): { mu: number; sd: number } {
  if (!xs.length) return { mu: 10, sd: 2 };
  const mu = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length);
  return { mu, sd: Math.max(0.5, sd) };
}

/**
 * Population statistics of every composite over the league's players. Phase composites use all
 * outfield players (or all goalkeepers); suitability stars use the players natural or
 * accomplished in the role's positions, so stars compare a player with his peers.
 */
export function computePopStats(players: Player[]): PopStats {
  const out: PopStats = {};
  const outfield = players.filter((p) => !isGoalkeeper(p));
  const gks = players.filter(isGoalkeeper);
  for (const c of COMPOSITES) {
    let pop = c.gk ? gks : outfield;
    if (c.key.startsWith('star:')) {
      const role = getRole(c.key.slice(5));
      const peers = pop.filter((p) => role.positions.some((pos) => positionFactor(p, pos) >= 0.95));
      if (peers.length >= 8) pop = peers;
    }
    out[c.key] = meanSd(pop.map((p) => composite(p, c.attrs)));
  }
  return out;
}

function zOf(pop: PopStats, key: string, p: Player, attrs: AttrWeights, f: number): number {
  const st = pop[key] ?? { mu: 10, sd: 2 };
  return (composite(p, attrs, f) - st.mu) / st.sd;
}

/**
 * Position familiarity for a slot. The out-of-possession position is the player's position on the
 * team sheet; the in-possession position is where the role takes him (an inverted full-back in
 * midfield), so it counts for a quarter.
 */
export function slotFactor(p: Player, ipPos: Position, oopPos: Position): number {
  return 0.75 * positionFactor(p, oopPos) + 0.25 * positionFactor(p, ipPos);
}

/** Team value per phase before league normalisation: weighted mean of slot z-scores. */
export function teamPhaseValues(xi: XiEntry[], sp: SetPieceSetup, pop: PopStats, noise?: number[]): PhaseRatings {
  const num = {} as PhaseRatings;
  const den = {} as PhaseRatings;
  for (const k of PHASE_KEYS) { num[k] = 0; den[k] = 0; }
  xi.forEach((e, idx) => {
    const p = e.player;
    const f = e.geo ? geoSlotFactor(p, e.geo) : slotFactor(p, e.ipPos, e.oopPos);
    const roles = [getRole(e.ipRole), getRole(e.oopRole)];
    const nz = noise ? noise[idx] : 0;
    for (const ph of PHASE_KEYS) {
      if (ph === 'SP') continue;
      const pos = IP_PHASES.includes(ph) ? e.ipPos : e.oopPos;
      const sw = e.geo ? e.geo.w[ph] : SHAPE_WEIGHT[ph][pos] ?? 0;
      if (sw <= 0) continue;
      let any = false;
      for (const r of roles) {
        const d = r.phases[ph];
        if (!d) continue;
        any = true;
        const hasOwn = Object.keys(d.attrs).length > 0;
        const key = hasOwn ? `${r.id}:${ph}` : ph === 'SD' ? `sd:${sp.marking}` : `gen:${ph}`;
        const attrs = hasOwn ? d.attrs : ph === 'SD' ? MARKING_WEIGHTS[sp.marking] : weightsFor(d, ph).attrs;
        const w = sw * d.w;
        num[ph] += w * (zOf(pop, key, p, attrs, f) + nz);
        den[ph] += w;
      }
      if (!any) {
        const key = ph === 'SD' ? `sd:${sp.marking}` : `gen:${ph}`;
        const attrs = ph === 'SD' ? MARKING_WEIGHTS[sp.marking] : GENERIC[ph];
        const w = sw * 0.5;
        num[ph] += w * (zOf(pop, key, p, attrs, f) + nz);
        den[ph] += w;
      }
    }
  });
  const out = {} as PhaseRatings;
  for (const k of PHASE_KEYS) out[k] = den[k] > 0 ? num[k] / den[k] : -2;
  // Set-piece attack: best taker plus the four best targets for the corner routine.
  const takers = xi.map((e, i) => zOf(pop, 'sp:taker', e.player, TAKER, 1) + (noise ? noise[i] : 0));
  const targets = xi
    .map((e, i) => zOf(pop, `sp:${sp.corners}`, e.player, CORNER_WEIGHTS[sp.corners], isGoalkeeper(e.player) ? 0.3 : 1) + (noise ? noise[i] : 0))
    .sort((a, b) => b - a)
    .slice(0, 4);
  out.SP = 0.35 * Math.max(...takers) + 0.65 * (targets.reduce((a, b) => a + b, 0) / Math.max(1, targets.length));
  return out;
}

/** Condition penalty per player in team rating units (docs/05 section 4): -0.35 x max(0, 95 - c)/100, over 11. */
export function conditionPenalty(xi: XiEntry[]): number {
  let s = 0;
  for (const e of xi) s += 0.35 * Math.max(0, 95 - (e.condition ?? e.player.condition)) / 100;
  return s / 11;
}

/**
 * Rest-defence count from the IP shape: more bodies back trades rest defence for attacking presence.
 * A tactic's geometry (positions.ts) also carries the coverage penalty of custom positions.
 */
export function shapeModifiers(shape: Shape | TacticGeometry): Partial<PhaseRatings> {
  const geo = 'custom' in shape ? shape : null;
  const r = (geo ? geo.restDefence : restDefenceCount(shape as Shape)) - 3;
  const out: Partial<PhaseRatings> = { RD: 0.05 * r, CR: -0.03 * r, PG: -0.02 * r };
  if (geo?.penalty) for (const k of PHASE_KEYS) if (geo.penalty[k] > 0) out[k] = (out[k] ?? 0) - geo.penalty[k];
  return out;
}

/** Per-player match form noise (consistency and morale only change variance, never the mean). */
export function formNoise(xi: XiEntry[], rng: Rng): number[] {
  return xi.map((e) => {
    const sd = 0.3 * (1.25 - e.player.hidden.consistency / 20) * (1 - 0.25 * e.player.morale);
    return rng.normal(0, Math.max(0.02, sd));
  });
}

/** Phase ratings of an XI. `ip` is the in-possession shape, or the tactic's geometry (tacticGeometry) for custom positions. */
export function phaseRatings(xi: XiEntry[], sp: SetPieceSetup, ip: Shape | TacticGeometry, norm: Normalisation & { pop: PopStats }, noise?: number[]): PhaseRatings {
  const t = teamPhaseValues(xi, sp, norm.pop, noise);
  const mods = shapeModifiers(ip);
  const pen = conditionPenalty(xi);
  const out = {} as PhaseRatings;
  for (const k of PHASE_KEYS) out[k] = ((t[k] - norm.mu[k]) / norm.sd[k]) * norm.sigmaT + (mods[k] ?? 0) - pen;
  return out;
}

/** Normalisation from a set of club phase values (one per club). */
export function normalisationFrom(values: PhaseRatings[], pop: PopStats): Normalisation & { pop: PopStats } {
  const mu = {} as PhaseRatings;
  const sd = {} as PhaseRatings;
  for (const k of PHASE_KEYS) {
    const st = meanSd(values.map((v) => v[k]));
    mu[k] = st.mu;
    sd[k] = Math.max(0.05, Math.sqrt(values.reduce((a, v) => a + (v[k] - st.mu) ** 2, 0) / values.length));
  }
  return { mu, sd, sigmaT: templateSigma(), pop };
}

// ---------------------------------------------------------------- suitability and overall

/** Suitability z of a player for a role in a position, against his peers (stars). */
export function roleSuitabilityZ(p: Player, roleId: string, pos: Position, pop: PopStats): number {
  const r = getRole(roleId);
  return zOf(pop, `star:${r.id}`, p, roleBlend(r), positionFactor(p, pos));
}

export function starsFromZ(z: number): number {
  return z >= 1.3 ? 5 : z >= 0.6 ? 4 : z >= -0.1 ? 3 : z >= -0.8 ? 2 : 1;
}

export function roleStars(p: Player, roleId: string, pos: Position, pop: PopStats): number {
  return starsFromZ(roleSuitabilityZ(p, roleId, pos, pop));
}

/** Overall (1 to 100): best role rating at a natural position, for the squad list only. */
export function overall(p: Player): number {
  let best = 0;
  const naturals = (Object.keys(p.positions) as Position[]).filter((pos) => (p.positions[pos] ?? 'awkward') !== 'awkward');
  for (const pos of naturals.length ? naturals : [p.primary]) {
    for (const r of [...rolesForPosition(pos, 'ip'), ...rolesForPosition(pos, 'oop')]) {
      best = Math.max(best, composite(p, roleBlend(r), positionFactor(p, pos)));
    }
  }
  return Math.round(Math.min(100, Math.max(1, best * 5)));
}

/**
 * Best role for a player at a position, ignoring roles that depend on the shape (second striker,
 * overlapping centre-back) and slot-limited roles away from their home positions (an inverted
 * full-back counts for a full-back, not for a midfielder). Used for suitability and picking the XI.
 */
export function bestRole(p: Player, pos: Position, side: 'ip' | 'oop', pop: PopStats): { id: string; stars: number; z: number } {
  const list = rolesForPosition(pos, side).filter((r) => !r.needs && !(r.slots && (pos === 'DM' || pos === 'CM')));
  let best = { id: list[0].id, stars: 1, z: -9 };
  for (const r of list) {
    const z = roleSuitabilityZ(p, r.id, pos, pop);
    if (z > best.z) best = { id: r.id, stars: starsFromZ(z), z };
  }
  return best;
}

/** A player's best slot score for an IP/OOP position pair (used for selection and depth charts). */
export function slotScore(p: Player, ipPos: Position, oopPos: Position, pop: PopStats): number {
  const a = bestRole(p, ipPos, 'ip', pop).z;
  const b = bestRole(p, oopPos, 'oop', pop).z;
  return 0.5 * (a + b) + 4 * (slotFactor(p, ipPos, oopPos) - 1);
}

export const ATTR_COUNT = ATTR_KEYS.length;
