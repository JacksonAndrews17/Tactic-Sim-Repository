/**
 * Sandbox positions (docs/DEVIATIONS.md D18): every outfield player can be placed anywhere, per
 * phase (in possession and out of possession), on a smooth positional map. Every preset keeps
 * exactly today's ratings.
 *
 * 1. Field. For each phase k a smooth weight field F_k(x, y): Gaussian kernel regression (bandwidth
 *    h) of the shape weight SW_k(label) over the preset anchors (each slot of each preset shape of
 *    that phase's side, plus its mirror image across x = 50, so the field is left-right symmetric).
 *    Outfield slots read the field of the outfield anchors (an outfield player near goal is a
 *    defender, not a keeper); the keeper reads the field of every anchor, keepers included.
 * 2. Anchored blend. A slot keeps its anchor (its coordinates and label in the preset the tactic
 *    started from). With d the distance from the anchor, alpha(d) = 1 up to r0, smoothstep down to
 *    0 at r1, and every slot quantity is alpha x (the preset's value) + (1 - alpha) x (the field's):
 *    shape weights, position familiarity, the flank and attacker sets of the instruction fit and
 *    the centre-back set. The effective label (roles, selection) is the preset label while alpha is
 *    1, else the label with the largest kernel membership at the point.
 * 3. Rest defence is continuous: sum over outfield slots of clamp((35 - y) / 3, 0, 1) in possession.
 * 4. Coverage penalty: D_k = sum of slot weights; below the tactic's own anchor preset's D_k (T_k)
 *    phase k loses lambda_k x (T_k - D_k) / wbar_k rating units, wbar_k the mean preset slot weight.
 *    (The smallest D_k over every preset left slack that bought free gains: D18.)
 * Chemistry pairs stay slot-index based. Constants and their derivations: calibration/positions.json.
 */
import posJson from './calibration/positions.json';
import type { Player, Position } from './players';
import { POSITIONS, positionFactor } from './players';
import { IP_PHASES, SHAPE_WEIGHT } from './roles';
import { getShape, IP_SHAPES, OOP_SHAPES, restDefenceCount, type Shape, type ShapeSlot } from './shapes';
import type { PhaseKey, PhaseRatings } from './types';
import { PHASE_KEYS } from './types';

export type Side = 'ip' | 'oop';
export interface Point { x: number; y: number }
/** Custom coordinates per phase (11 entries, canonical slot order). Absent: the preset's. */
export interface CustomPositions { ip?: Point[]; oop?: Point[] }

interface Num { value: number }
const CONST = posJson as unknown as { h: Num; r0: Num; r1: Num; lambda: Num; lambdaMultiplier: Num };
/** Kernel bandwidth (pitch units). */
export const H = CONST.h.value;
/** Inside r0 of its anchor a slot is exactly its preset slot. */
export const R0 = CONST.r0.value;
/** From r1 on, a slot is read from the field alone. */
export const R1 = CONST.r1.value;
/** Rating units per average slot of lost coverage. */
export const LAMBDA = CONST.lambda.value * CONST.lambdaMultiplier.value;

/** The keeper stays inside the penalty area (x 21 to 79, y 0 to 15.7 on a 105 x 68 pitch). */
export const GK_BOX = { x0: 21, x1: 79, y0: 0, y1: 15.7 } as const;
const FLANK_LEFT = [1, 7];
const FLANK_RIGHT = [4, 8];
const ATTACKERS = [6, 7, 8, 9, 10];

export const SIDE_PHASES: Record<Side, PhaseKey[]> = {
  ip: PHASE_KEYS.filter((k) => IP_PHASES.includes(k)),
  oop: PHASE_KEYS.filter((k) => !IP_PHASES.includes(k)),
};
export const phaseSide = (k: PhaseKey): Side => (IP_PHASES.includes(k) ? 'ip' : 'oop');

const MIRROR_POS: Partial<Record<Position, Position>> = { FBL: 'FBR', FBR: 'FBL', WBL: 'WBR', WBR: 'WBL', WL: 'WR', WR: 'WL' };
export const mirrorPos = (p: Position): Position => MIRROR_POS[p] ?? p;
const NPOS = POSITIONS.length;
const NPH = PHASE_KEYS.length;
const POS_INDEX = new Map(POSITIONS.map((p, i) => [p, i]));
const CB_INDEX = POS_INDEX.get('CB')!;

export const sw = (k: PhaseKey, pos: Position): number => SHAPE_WEIGHT[k][pos] ?? 0;

// ---------------------------------------------------------------- anchors

export interface Anchor { x: number; y: number; pos: Position; slot: number; shape: string; mirrored: boolean }

function anchorsOf(side: Side): Anchor[] {
  const out: Anchor[] = [];
  for (const sh of side === 'ip' ? IP_SHAPES : OOP_SHAPES) {
    sh.slots.forEach((s, i) => {
      out.push({ x: s.x, y: s.y, pos: s.pos, slot: i, shape: sh.id, mirrored: false });
      out.push({ x: 100 - s.x, y: s.y, pos: mirrorPos(s.pos), slot: i, shape: sh.id, mirrored: true });
    });
  }
  return out;
}
export const ANCHORS: Record<Side, Anchor[]> = { ip: anchorsOf('ip'), oop: anchorsOf('oop') };

/** Anchors packed for the kernel sums. */
interface Packed {
  n: number;
  x: Float64Array; y: Float64Array;
  sw: Float64Array; // n x NPH shape weights of the anchor's label
  label: Int8Array; // index into POSITIONS
  gk: Uint8Array;
  left: Float64Array; right: Float64Array; att: Float64Array; // slot-set indicators (mirror-aware)
}
function pack(list: Anchor[]): Packed {
  const n = list.length;
  const p: Packed = {
    n, x: new Float64Array(n), y: new Float64Array(n), sw: new Float64Array(n * NPH), label: new Int8Array(n), gk: new Uint8Array(n),
    left: new Float64Array(n), right: new Float64Array(n), att: new Float64Array(n),
  };
  list.forEach((a, i) => {
    p.x[i] = a.x; p.y[i] = a.y; p.label[i] = POS_INDEX.get(a.pos)!; p.gk[i] = a.pos === 'GK' ? 1 : 0;
    PHASE_KEYS.forEach((k, j) => (p.sw[i * NPH + j] = sw(k, a.pos)));
    const l = FLANK_LEFT.includes(a.slot) ? 1 : 0, r = FLANK_RIGHT.includes(a.slot) ? 1 : 0;
    p.left[i] = a.mirrored ? r : l;
    p.right[i] = a.mirrored ? l : r;
    p.att[i] = ATTACKERS.includes(a.slot) ? 1 : 0;
  });
  return p;
}
const PACKED: Record<Side, Packed> = { ip: pack(ANCHORS.ip), oop: pack(ANCHORS.oop) };

// ---------------------------------------------------------------- the field

export interface FieldValue {
  /** F_k per phase from the outfield anchors (PHASE_KEYS order; only the side's phases are meaningful). */
  F: Float64Array;
  /** F_k per phase from every anchor, keepers included: the keeper's field. */
  Fk: Float64Array;
  /** Kernel membership of each outfield position (POSITIONS order, GK is 0). */
  m: Float64Array;
  /** Left and right flank membership by x (1-D kernel over outfield anchors). */
  left: number; right: number;
  /** Membership of the attacking slots (6 to 10). */
  att: number;
}

/**
 * The field at a point. F and the memberships use the outfield anchors only, so an outfield slot
 * always reads outfield weights and an outfield label; Fk (the keeper's) uses every anchor.
 */
export function fieldAt(side: Side, x: number, y: number, h = H): FieldValue {
  const P = PACKED[side];
  const inv = 1 / (2 * h * h);
  const d2 = new Float64Array(P.n);
  let min = Infinity, minOut = Infinity, minX = Infinity;
  for (let i = 0; i < P.n; i++) {
    const dx = x - P.x[i], dy = y - P.y[i];
    d2[i] = dx * dx + dy * dy;
    if (d2[i] < min) min = d2[i];
    if (!P.gk[i]) {
      if (d2[i] < minOut) minOut = d2[i];
      if (dx * dx < minX) minX = dx * dx;
    }
  }
  const F = new Float64Array(NPH), Fk = new Float64Array(NPH), m = new Float64Array(NPOS);
  let sk = 0, so = 0, sx = 0, att = 0, left = 0, right = 0;
  for (let i = 0; i < P.n; i++) {
    const k = Math.exp(-(d2[i] - min) * inv);
    sk += k;
    for (let j = 0; j < NPH; j++) Fk[j] += k * P.sw[i * NPH + j];
    if (P.gk[i]) continue;
    const ko = Math.exp(-(d2[i] - minOut) * inv);
    so += ko;
    for (let j = 0; j < NPH; j++) F[j] += ko * P.sw[i * NPH + j];
    m[P.label[i]] += ko;
    att += ko * P.att[i];
    const dx = x - P.x[i];
    const kx = Math.exp(-(dx * dx - minX) * inv);
    sx += kx;
    left += kx * P.left[i];
    right += kx * P.right[i];
  }
  for (let j = 0; j < NPH; j++) { F[j] /= so; Fk[j] /= sk; }
  for (let j = 0; j < NPOS; j++) m[j] /= so;
  return { F, Fk, m, left: left / sx, right: right / sx, att: att / so };
}

/**
 * Leave-one-location-out prediction at each anchor (closed form): used to pick h. `outfield` (the
 * field 10 of 11 slots read): outfield anchors only; otherwise every anchor.
 */
export function looErrors(side: Side, h: number, outfield = true): { anchor: Anchor; phase: PhaseKey; err: number }[] {
  const list = ANCHORS[side];
  const P = PACKED[side];
  const inv = 1 / (2 * h * h);
  const keyOf = (a: Anchor) => `${Math.abs(a.x - 50)},${a.y}`; // a location and its mirror image leave together
  const out: { anchor: Anchor; phase: PhaseKey; err: number }[] = [];
  list.forEach((a, ai) => {
    if (a.mirrored || (outfield && P.gk[ai])) return;
    const key = keyOf(a);
    const num = new Float64Array(NPH);
    let den = 0;
    for (let i = 0; i < P.n; i++) {
      if (keyOf(list[i]) === key || (outfield && P.gk[i])) continue;
      const dx = a.x - P.x[i], dy = a.y - P.y[i];
      const k = Math.exp(-(dx * dx + dy * dy) * inv);
      den += k;
      for (let j = 0; j < NPH; j++) num[j] += k * P.sw[i * NPH + j];
    }
    for (const ph of SIDE_PHASES[side]) {
      const j = PHASE_KEYS.indexOf(ph);
      out.push({ anchor: list[ai], phase: ph, err: (den > 0 ? num[j] / den : 0) - P.sw[ai * NPH + j] });
    }
  });
  return out;
}

// ---------------------------------------------------------------- the anchored blend

export function blendAlpha(d: number, r0 = R0, r1 = R1): number {
  if (d <= r0) return 1;
  if (d >= r1) return 0;
  const t = (d - r0) / (r1 - r0);
  return 1 - t * t * (3 - 2 * t);
}

export interface SideGeo {
  x: number;
  y: number;
  /** The preset slot this slot started from (its label is the anchor label). */
  anchor: ShapeSlot;
  alpha: number;
  /** Effective label: the anchor label while alpha is 1, else the largest kernel membership. */
  label: Position;
  /** Kernel membership per position (null while alpha is 1, and for the keeper). */
  m: Float64Array | null;
  /** Blended slot-set memberships for the instruction fit and the centre-back set. */
  left: number;
  right: number;
  att: number;
  cb: number;
}
export interface SlotGeo {
  slot: number;
  ip: SideGeo;
  oop: SideGeo;
  /** Blended shape weight per phase (attacking phases and RD read ip, the rest oop). */
  w: PhaseRatings;
}

function sideGeo(slot: number, anchor: ShapeSlot, pt: Point): SideGeo {
  const ind = (set: number[]) => (set.includes(slot) ? 1 : 0);
  const exact: SideGeo = {
    x: pt.x, y: pt.y, anchor, alpha: 1, label: anchor.pos, m: null,
    left: ind(FLANK_LEFT), right: ind(FLANK_RIGHT), att: ind(ATTACKERS), cb: anchor.pos === 'CB' ? 1 : 0,
  };
  const alpha = blendAlpha(Math.hypot(pt.x - anchor.x, pt.y - anchor.y));
  // alpha < 1: blendSide fills the label and memberships from the field (the keeper keeps his)
  return alpha === 1 ? exact : { ...exact, alpha };
}

function blendSide(g: SideGeo, f: FieldValue, slot: number): SideGeo {
  if (g.alpha === 1 || slot === 0) return g;
  const a = g.alpha, b = 1 - a;
  let best = 1, bestM = -1;
  for (let j = 0; j < NPOS; j++) if (f.m[j] > bestM) { bestM = f.m[j]; best = j; }
  return {
    ...g, label: POSITIONS[best], m: f.m,
    left: a * g.left + b * f.left, right: a * g.right + b * f.right, att: a * g.att + b * f.att, cb: a * g.cb + b * f.m[CB_INDEX],
  };
}

/** Geometry of one slot from its two anchors and its two points. */
export function slotGeo(slot: number, ipAnchor: ShapeSlot, oopAnchor: ShapeSlot, ipPt: Point, oopPt: Point): SlotGeo {
  let ip = sideGeo(slot, ipAnchor, ipPt);
  let oop = sideGeo(slot, oopAnchor, oopPt);
  const fIp = ip.alpha === 1 ? null : fieldAt('ip', ipPt.x, ipPt.y);
  const fOop = oop.alpha === 1 ? null : fieldAt('oop', oopPt.x, oopPt.y);
  if (fIp) ip = blendSide(ip, fIp, slot);
  if (fOop) oop = blendSide(oop, fOop, slot);
  const w = {} as PhaseRatings;
  PHASE_KEYS.forEach((k, j) => {
    const g = phaseSide(k) === 'ip' ? ip : oop;
    const f = phaseSide(k) === 'ip' ? fIp : fOop;
    const base = sw(k, g.anchor.pos);
    w[k] = g.alpha === 1 || !f ? base : g.alpha * base + (1 - g.alpha) * (slot === 0 ? f.Fk[j] : f.F[j]);
  });
  return { slot, ip, oop, w };
}

/** Position familiarity on one side: the anchor label's factor blended with the kernel-weighted factor. */
export function sideFactor(p: Player, g: SideGeo): number {
  const base = positionFactor(p, g.anchor.pos);
  if (g.alpha === 1 || !g.m) return base;
  let s = 0;
  for (let j = 0; j < NPOS; j++) if (g.m[j] > 0) s += g.m[j] * positionFactor(p, POSITIONS[j]);
  return g.alpha * base + (1 - g.alpha) * s;
}

/** Slot familiarity (ratings.ts slotFactor) with blended positions: 0.75 out of possession + 0.25 in possession. */
export function geoSlotFactor(p: Player, g: SlotGeo): number {
  return 0.75 * sideFactor(p, g.oop) + 0.25 * sideFactor(p, g.ip);
}

// ---------------------------------------------------------------- team terms

/** D_k: summed slot weight per phase, in slot order. */
export function coverageOf(w: PhaseRatings[]): PhaseRatings {
  const out = {} as PhaseRatings;
  for (const k of PHASE_KEYS) {
    let s = 0;
    for (const x of w) s += x[k];
    out[k] = s;
  }
  return out;
}

function presetWeights(sh: Shape): PhaseRatings[] {
  return sh.slots.map((s) => {
    const w = {} as PhaseRatings;
    for (const k of PHASE_KEYS) w[k] = sw(k, s.pos);
    return w;
  });
}

/**
 * wbar_k (mean preset slot weight) and, for the record, the smallest preset coverage per phase (the
 * first threshold rule, which left exploitable slack; the penalty uses the anchor's coverage).
 */
export const COVERAGE_TERMS: { T: PhaseRatings; wbar: PhaseRatings } = (() => {
  const T = {} as PhaseRatings, wbar = {} as PhaseRatings;
  for (const k of PHASE_KEYS) {
    const shapes = phaseSide(k) === 'ip' ? IP_SHAPES : OOP_SHAPES;
    T[k] = Math.min(...shapes.map((s) => coverageOf(presetWeights(s))[k]));
    let s = 0, n = 0;
    for (const sh of shapes) for (const sl of sh.slots) { s += sw(k, sl.pos); n++; }
    wbar[k] = s / n;
  }
  return { T, wbar };
})();

/** Coverage of a tactic's anchor presets: the threshold T_k of its coverage penalty (presets pay zero). */
export function anchorCoverage(ipA: Shape, oopA: Shape): PhaseRatings {
  const di = coverageOf(presetWeights(ipA)), dO = coverageOf(presetWeights(oopA));
  const T = {} as PhaseRatings;
  for (const k of PHASE_KEYS) T[k] = phaseSide(k) === 'ip' ? di[k] : dO[k];
  return T;
}

/** Coverage penalty per phase (rating units, subtracted): lambda x max(0, T_k - D_k) / wbar_k. */
export function coveragePenalty(D: PhaseRatings, T: PhaseRatings, lambda = LAMBDA): PhaseRatings {
  const out = {} as PhaseRatings;
  for (const k of PHASE_KEYS) {
    const { wbar } = COVERAGE_TERMS;
    out[k] = wbar[k] > 0 && D[k] < T[k] ? (lambda * (T[k] - D[k])) / wbar[k] : 0;
  }
  return out;
}

// ---------------------------------------------------------------- a tactic's geometry

export interface TacticGeometry {
  /** Effective shapes: custom coordinates and effective labels (the preset objects when not custom). */
  ip: Shape;
  oop: Shape;
  custom: boolean;
  /** Per-slot geometry (custom tactics only). */
  slots: SlotGeo[] | null;
  restDefence: number;
  /** Coverage per phase (D_k), its threshold (the anchor presets' coverage) and the penalty (custom tactics only). */
  coverage: PhaseRatings | null;
  threshold: PhaseRatings | null;
  penalty: PhaseRatings | null;
}

export interface Placeable { ipShape: string; oopShape: string; positions?: CustomPositions | null }

const isPoints = (v: unknown): v is Point[] =>
  Array.isArray(v) && v.length === 11 && v.every((p) => p && Number.isFinite((p as Point).x) && Number.isFinite((p as Point).y));

/** Clamp a point to the pitch (and the keeper to his box). */
export function clampPoint(slot: number, p: Point): Point {
  const r = (v: number) => Math.round(v * 10) / 10;
  if (slot === 0) return { x: r(Math.min(GK_BOX.x1, Math.max(GK_BOX.x0, p.x))), y: r(Math.min(GK_BOX.y1, Math.max(GK_BOX.y0, p.y))) };
  return { x: r(Math.min(100, Math.max(0, p.x))), y: r(Math.min(100, Math.max(0, p.y))) };
}

export function hasCustomPositions(t: Placeable): boolean {
  return !!t.positions && (isPoints(t.positions.ip) || isPoints(t.positions.oop));
}

const CACHE = new Map<string, TacticGeometry>();

/**
 * The geometry a tactic plays with. Without custom positions it is exactly the presets (the same
 * shape objects), so every AI club, old save and calibration test is untouched.
 */
export function tacticGeometry(t: Placeable, lambda = LAMBDA): TacticGeometry {
  const ipA = getShape(t.ipShape, 'ip'), oopA = getShape(t.oopShape, 'oop');
  if (!hasCustomPositions(t)) {
    return { ip: ipA, oop: oopA, custom: false, slots: null, restDefence: restDefenceCount(ipA), coverage: null, threshold: null, penalty: null };
  }
  const ipPts = isPoints(t.positions!.ip) ? t.positions!.ip : ipA.slots.map((s) => ({ x: s.x, y: s.y }));
  const oopPts = isPoints(t.positions!.oop) ? t.positions!.oop : oopA.slots.map((s) => ({ x: s.x, y: s.y }));
  const key = `${t.ipShape}|${t.oopShape}|${lambda}|${ipPts.map((p) => `${p.x},${p.y}`).join(';')}|${oopPts.map((p) => `${p.x},${p.y}`).join(';')}`;
  const hit = CACHE.get(key);
  if (hit) return hit;
  const slots = ipA.slots.map((_, i) => slotGeo(i, ipA.slots[i], oopA.slots[i], ipPts[i], oopPts[i]));
  const placed = (a: Shape, side: Side): Shape => ({
    ...a,
    slots: slots.map((g) => ({ pos: g[side].label, x: g[side].x, y: g[side].y })),
  });
  const coverage = coverageOf(slots.map((g) => g.w));
  const ip = placed(ipA, 'ip');
  const threshold = anchorCoverage(ipA, oopA);
  const geo: TacticGeometry = {
    ip, oop: placed(oopA, 'oop'), custom: true, slots,
    restDefence: restDefenceCount(ip), coverage, threshold, penalty: coveragePenalty(coverage, threshold, lambda),
  };
  if (CACHE.size > 500) CACHE.clear();
  CACHE.set(key, geo);
  return geo;
}

/** Effective shapes of a tactic (custom coordinates and labels, or the presets). */
export function tacticShapes(t: Placeable): { ip: Shape; oop: Shape } {
  const g = tacticGeometry(t);
  return { ip: g.ip, oop: g.oop };
}

/** Distinct preset spots per side, for snapping a dragged player. */
export const PRESET_SPOTS: Record<Side, Point[]> = (() => {
  const of = (list: Shape[]) => {
    const seen = new Set<string>();
    const out: Point[] = [];
    for (const sh of list) for (const s of sh.slots) {
      const key = `${s.x},${s.y}`;
      if (!seen.has(key)) { seen.add(key); out.push({ x: s.x, y: s.y }); }
    }
    return out;
  };
  return { ip: of(IP_SHAPES), oop: of(OOP_SHAPES) };
})();

export function snapPoint(side: Side, p: Point, radius = 5): Point {
  let best: Point | null = null, bd = radius;
  for (const s of PRESET_SPOTS[side]) {
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d <= bd) { bd = d; best = s; }
  }
  return best ? { ...best } : p;
}
