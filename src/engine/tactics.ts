/**
 * Tactics: building XIs and roles for a shape, the AI's preset styles, conversion to the engine's
 * tactic, and the tactic distance used by familiarity (docs/02 section 5).
 */
import { ARCHETYPES, type ArchetypeName } from './archetypes';
import type { Club, CornerRoutine, MarkingScheme, Tactic, TacticSlot } from './model';
import type { Player } from './players';
import { composite, CORNER_WEIGHTS, MARKING_WEIGHTS, roleSuitabilityZ, slotScore, type PopStats, type XiEntry } from './ratings';
import { rolesForSlot } from './roles';
import { getShape, type Shape } from './shapes';
import { clampPoint, tacticGeometry, tacticShapes, type Point, type Side } from './positions';
import type { EngineTactic, Situational, Sliders } from './types';
import { DEFAULT_INSTRUCTIONS, instructionChanges, withDefaults, type Instructions, type RestartPress } from './instructions';
import { SLIDER_KEYS } from './types';

export const DEFAULT_SITUATIONAL: Situational = { leadMode: 0, leadFrom: 70, trailMode: 0.5, trailFrom: 70, levelMode: 0, levelFrom: 80 };

export interface ArchetypeSetup {
  oop: string;
  ip: string;
  prefer: string[];
}
export const ARCHETYPE_SETUP: Record<ArchetypeName, ArchetypeSetup> = {
  Gegenpress: { oop: '4-3-3', ip: '3-2-5', prefer: ['press-leader', 'pressing-mid', 'b2b', 'if'] },
  'Control possession': { oop: '4-1-4-1', ip: '2-3-5', prefer: ['bpd', 'dlp', 'ap', 'ifb', 'bpk'] },
  'Vertical possession': { oop: '4-2-3-1', ip: '3-2-4-1', prefer: ['dlp', 'ap', 'if', 'press-leader'] },
  'Wing play': { oop: '4-4-2', ip: '4-3-3', prefer: ['winger', 'ofb', 'wb', 'tf'] },
  Direct: { oop: '4-4-2', ip: '4-2-3-1', prefer: ['tf', 'cf-channel', 'stopper', 'lhk'] },
  'Fluid counter': { oop: '4-2-3-1', ip: '4-3-3', prefer: ['cf-channel', 'if', 'wide-outlet', 'stays-high', 'cover'] },
  'Low block counter': { oop: '5-4-1', ip: '3-4-3', prefer: ['cover', 'screen', 'fb-tuck', 'gk', 'wide-outlet', 'stays-high'] },
  Balanced: { oop: '4-3-3', ip: '4-3-3', prefer: [] },
};

export function slidersOf(t: EngineTactic): Sliders {
  return { directness: t.directness, tempo: t.tempo, width: t.width, engagement: t.engagement, line: t.line, counterpress: t.counterpress };
}
export function situationalOf(t: EngineTactic): Situational {
  return { leadMode: t.leadMode, leadFrom: t.leadFrom, trailMode: t.trailMode, trailFrom: t.trailFrom, levelMode: t.levelMode, levelFrom: t.levelFrom };
}

export function toEngineTactic(t: Tactic): EngineTactic {
  return { ...t.sliders, ...t.situational, ins: withDefaults(t.instructions), restart: t.restartPress ?? null };
}

/**
 * AI style defaults for the instructions (career clubs only; the calibration labs' template league
 * keeps every instruction neutral, docs/DEVIATIONS.md D10).
 */
export const ARCHETYPE_INSTRUCTIONS: Record<ArchetypeName, { ins: Partial<Instructions>; restart: RestartPress | null }> = {
  Gegenpress: { ins: { tackling: 0.7, trap: 0.5, trapSide: 'wide', freedom: 0.55 }, restart: { engagement: 0.95, line: 0.8, trap: 0.6 } },
  'Control possession': { ins: { buildUp: 0.2, patience: 0.75, freedom: 0.4, tackling: 0.45 }, restart: { engagement: 0.8, line: 0.65, trap: 0 } },
  'Vertical possession': { ins: { buildUp: 0.35, patience: 0.45, freedom: 0.6 }, restart: null },
  'Wing play': { ins: { patience: 0.35, crossEngage: 0.55 }, restart: null },
  Direct: { ins: { buildUp: 0.85, patience: 0.3, tackling: 0.6 }, restart: null },
  'Fluid counter': { ins: { freedom: 0.65, patience: 0.4 }, restart: null },
  'Low block counter': { ins: { crossEngage: 0.25, tackling: 0.55 }, restart: null },
  Balanced: { ins: {}, restart: null },
};

/** Fill instructions and restart press missing from older saves; keep only well-formed custom positions. */
export function normaliseTactic(t: Tactic): Tactic {
  if (!t.instructions) t.instructions = { ...DEFAULT_INSTRUCTIONS };
  else t.instructions = withDefaults(t.instructions);
  if (t.restartPress === undefined) t.restartPress = null;
  if (t.positions) {
    const ok = (v: unknown): v is Point[] => Array.isArray(v) && v.length === 11 && v.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
    const ip = ok(t.positions.ip) ? t.positions.ip.map((p, i) => clampPoint(i, p)) : undefined;
    const oop = ok(t.positions.oop) ? t.positions.oop.map((p, i) => clampPoint(i, p)) : undefined;
    t.positions = ip || oop ? { ...(ip ? { ip } : {}), ...(oop ? { oop } : {}) } : undefined;
    if (!t.positions) delete t.positions;
  }
  return t;
}

/** Slot order for greedy XI picking: scarcest positions first. */
const PICK_ORDER = [0, 2, 3, 9, 1, 4, 5, 6, 10, 7, 8];

/** Greedy best XI for a shape pair from the available players. */
export function pickXi(players: Player[], ip: Shape, oop: Shape, pop: PopStats, available: (p: Player) => boolean = () => true): (Player | null)[] {
  const pool = players.filter(available);
  const used = new Set<string>();
  const out: (Player | null)[] = new Array(11).fill(null);
  for (const i of PICK_ORDER) {
    let best: Player | null = null;
    let bestS = -Infinity;
    for (const p of pool) {
      if (used.has(p.id)) continue;
      const s = slotScore(p, ip.slots[i].pos, oop.slots[i].pos, pop);
      if (s > bestS) { bestS = s; best = p; }
    }
    if (best) { used.add(best.id); out[i] = best; }
  }
  return out;
}

/** Best roles for a player in one slot of a shape pair, among the roles that slot allows (preferred roles get a bonus). */
export function bestRolesFor(p: Player, ip: Shape, oop: Shape, slot: number, pop: PopStats, prefer: string[] = []): { ipRole: string; oopRole: string } {
  const pick = (side: 'ip' | 'oop') => {
    const pos = (side === 'ip' ? ip : oop).slots[slot].pos;
    let best = { id: '', z: -Infinity };
    for (const r of rolesForSlot(ip, oop, slot, side)) {
      const z = roleSuitabilityZ(p, r.id, pos, pop) + (prefer.includes(r.id) ? 0.5 : 0);
      if (z > best.z) best = { id: r.id, z };
    }
    return best.id;
  };
  return { ipRole: pick('ip'), oopRole: pick('oop') };
}

/** Replace any role a slot no longer allows (shape changes, older saves) with the best allowed one. */
export function validateRoles(t: Tactic, players: Player[], pop: PopStats): void {
  const { ip, oop } = tacticShapes(t);
  const byId = new Map(players.map((p) => [p.id, p]));
  t.slots.forEach((s, i) => {
    const okIp = rolesForSlot(ip, oop, i, 'ip').some((r) => r.id === s.ipRole);
    const okOop = rolesForSlot(ip, oop, i, 'oop').some((r) => r.id === s.oopRole);
    if (okIp && okOop) return;
    const p = s.playerId ? byId.get(s.playerId) : undefined;
    const best = p ? bestRolesFor(p, ip, oop, i, pop) : { ipRole: rolesForSlot(ip, oop, i, 'ip')[0].id, oopRole: rolesForSlot(ip, oop, i, 'oop')[0].id };
    if (!okIp) s.ipRole = best.ipRole;
    if (!okOop) s.oopRole = best.oopRole;
  });
}

/** Bench order: the best remaining players by their best slot score in this shape. */
export function benchOrder(players: Player[], xi: (Player | null)[], ip: Shape, oop: Shape, pop: PopStats): string[] {
  const inXi = new Set(xi.filter(Boolean).map((p) => p!.id));
  return players
    .filter((p) => !inXi.has(p.id))
    .map((p) => ({ p, s: Math.max(...ip.slots.map((sl, i) => slotScore(p, sl.pos, oop.slots[i].pos, pop))) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 10)
    .map((x) => x.p.id);
}

export function bestSetPieces(players: Player[]): { corners: CornerRoutine; marking: MarkingScheme } {
  const top4 = (w: Record<string, number>) => players.map((p) => composite(p, w)).sort((a, b) => b - a).slice(0, 4).reduce((a, b) => a + b, 0);
  const corners = (Object.keys(CORNER_WEIGHTS) as CornerRoutine[]).reduce((b, k) => (top4(CORNER_WEIGHTS[k] as Record<string, number>) > top4(CORNER_WEIGHTS[b] as Record<string, number>) ? k : b), 'far' as CornerRoutine);
  const avg = (w: Record<string, number>) => players.reduce((a, p) => a + composite(p, w), 0);
  const marking = (Object.keys(MARKING_WEIGHTS) as MarkingScheme[]).reduce((b, k) => (avg(MARKING_WEIGHTS[k] as Record<string, number>) > avg(MARKING_WEIGHTS[b] as Record<string, number>) ? k : b), 'zonal' as MarkingScheme);
  return { corners, marking };
}

/** Deterministic tactic id for a club. */
export function newTacticId(clubId: string, existing: { id: string }[]): string {
  let n = existing.length + 1;
  while (existing.some((t) => t.id === `${clubId}-t${n}`)) n++;
  return `${clubId}-t${n}`;
}

/** The AI's (and par's) tactic for a preset style: its shapes, the best XI, best-fit roles, set pieces. */
export function buildPresetTactic(players: Player[], style: ArchetypeName, pop: PopStats, id: string, available?: (p: Player) => boolean): Tactic {
  const setup = ARCHETYPE_SETUP[style];
  const ip = getShape(setup.ip, 'ip');
  const oop = getShape(setup.oop, 'oop');
  const xi = pickXi(players, ip, oop, pop, available);
  const slots: TacticSlot[] = xi.map((p, i) => {
    if (!p) return { playerId: null, ipRole: rolesForSlot(ip, oop, i, 'ip')[0].id, oopRole: rolesForSlot(ip, oop, i, 'oop')[0].id };
    return { playerId: p.id, ...bestRolesFor(p, ip, oop, i, pop, setup.prefer) };
  });
  const eng = ARCHETYPES[style];
  return {
    id,
    name: style,
    ipShape: ip.id,
    oopShape: oop.id,
    slots,
    bench: benchOrder(players, xi, ip, oop, pop),
    sliders: slidersOf(eng),
    situational: situationalOf(eng),
    instructions: withDefaults(ARCHETYPE_INSTRUCTIONS[style].ins),
    restartPress: ARCHETYPE_INSTRUCTIONS[style].restart ? { ...ARCHETYPE_INSTRUCTIONS[style].restart! } : null,
    setPieces: bestSetPieces(xi.filter(Boolean) as Player[]),
    use: 'all',
  };
}

export function xiEntries(t: Tactic, byId: Map<string, Player>, overrides?: Map<number, Player>): XiEntry[] {
  const g = tacticGeometry(t);
  const out: XiEntry[] = [];
  t.slots.forEach((s, i) => {
    const p = overrides?.get(i) ?? (s.playerId ? byId.get(s.playerId) : undefined);
    if (!p) return;
    const e: XiEntry = { player: p, ipPos: g.ip.slots[i].pos, oopPos: g.oop.slots[i].pos, ipRole: s.ipRole, oopRole: s.oopRole };
    if (g.slots) e.geo = g.slots[i];
    out.push(e);
  });
  return out;
}

export function activeTactic(c: Club): Tactic {
  return c.tactics.find((t) => t.id === c.activeTacticId) ?? c.tactics[0];
}

/**
 * Tactic distance (0 to 1), docs/02 section 5:
 * 0.25 x share of IP slots moved + 0.25 x share of OOP slots moved + 0.20 x share of roles changed
 * + 0.30 x min(1, 2 x mean absolute slider change). Situational sliders, playing-time roles and the
 * bench order are not part of it. Player swaps are not tactic changes (new players carry their own
 * familiarity).
 */
export function tacticDistance(a: Tactic, b: Tactic): number {
  // custom positions compare by their coordinates and effective labels
  const { ip: ipA, oop: oopA } = tacticShapes(a);
  const { ip: ipB, oop: oopB } = tacticShapes(b);
  const moved = (x: Shape, y: Shape) => x.slots.filter((sl, i) => Math.hypot(sl.x - y.slots[i].x, sl.y - y.slots[i].y) > 6 || sl.pos !== y.slots[i].pos).length / 11;
  let roleChanges = 0;
  for (let i = 0; i < 11; i++) {
    if (a.slots[i].ipRole !== b.slots[i].ipRole) roleChanges++;
    if (a.slots[i].oopRole !== b.slots[i].oopRole) roleChanges++;
  }
  // the instructions and restart press join the slider-change term: a toggle or a side change counts as a full change
  const ia = withDefaults(a.instructions), ib = withDefaults(b.instructions);
  const ra = a.restartPress ?? { engagement: a.sliders.engagement, line: a.sliders.line, trap: ia.trap };
  const rb = b.restartPress ?? { engagement: b.sliders.engagement, line: b.sliders.line, trap: ib.trap };
  const changes = [
    ...SLIDER_KEYS.map((k) => Math.abs(a.sliders[k] - b.sliders[k])),
    ...instructionChanges(ia, ib),
    Math.max(Math.abs(ra.engagement - rb.engagement), Math.abs(ra.line - rb.line), Math.abs(ra.trap - rb.trap)),
  ];
  // divided by the six sliders' count, so a pure slider change costs exactly what it did in v1
  const slider = changes.reduce((s, v) => s + v, 0) / SLIDER_KEYS.length;
  const d = 0.25 * moved(ipA, ipB) + 0.25 * moved(oopA, oopB) + 0.2 * (roleChanges / 22) + 0.3 * Math.min(1, 2 * slider);
  return Math.min(1, d);
}

export function familiarityAfter(current: number, distance: number): number {
  return Math.max(0.2, current - (0.3 * distance + 0.55 * distance * distance));
}

export function cloneTactic(t: Tactic): Tactic {
  return JSON.parse(JSON.stringify(t)) as Tactic;
}

/**
 * Place one slot on one phase's pitch (sandbox positions, positions.ts). A phase whose eleven end
 * up exactly on its preset is dropped, so a tactic dragged back onto its preset is the preset again.
 */
export function placeSlot(t: Tactic, side: Side, slot: number, p: Point): void {
  const preset = getShape(side === 'ip' ? t.ipShape : t.oopShape, side);
  const pts = (t.positions?.[side] ?? preset.slots.map((s) => ({ x: s.x, y: s.y }))).map((q) => ({ ...q }));
  pts[slot] = clampPoint(slot, p);
  const next = { ...(t.positions ?? {}) };
  if (pts.every((q, i) => q.x === preset.slots[i].x && q.y === preset.slots[i].y)) delete next[side];
  else next[side] = pts;
  if (next.ip || next.oop) t.positions = next;
  else delete t.positions;
}

/** Back to the preset coordinates on the given phases. */
export function resetPositions(t: Tactic, sides: Side[]): void {
  if (!t.positions) return;
  const next = { ...t.positions };
  for (const s of sides) delete next[s];
  if (next.ip || next.oop) t.positions = next;
  else delete t.positions;
}

/** Slots placed away from the preset on one phase (more than 0.5 units). */
export function movedSlots(t: Tactic, side: Side): number[] {
  const pts = t.positions?.[side];
  if (!pts) return [];
  const preset = getShape(side === 'ip' ? t.ipShape : t.oopShape, side);
  return pts.map((q, i) => (Math.hypot(q.x - preset.slots[i].x, q.y - preset.slots[i].y) > 0.5 ? i : -1)).filter((i) => i >= 0);
}
