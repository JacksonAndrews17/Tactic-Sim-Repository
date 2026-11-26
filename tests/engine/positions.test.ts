import { describe, expect, it } from 'vitest';
import posJson from '../../src/engine/calibration/positions.json';
import { instructionFit } from '../../src/engine/instructions';
import { buildLeague, staticEngineTeam } from '../../src/engine/league';
import type { Club, Tactic } from '../../src/engine/model';
import { POSITIONS, positionFactor, type Player, type Position } from '../../src/engine/players';
import {
  anchorCoverage, ANCHORS, COVERAGE_TERMS, coveragePenalty, fieldAt, GK_BOX, geoSlotFactor, LAMBDA, PRESET_SPOTS, R0, R1, phaseSide,
  snapPoint, tacticGeometry, type Point, type Side,
} from '../../src/engine/positions';
import { composite, MARKING_WEIGHTS, phaseRatings, slotFactor, teamPhaseValues, type XiEntry } from '../../src/engine/ratings';
import { GENERIC, getRole, SHAPE_WEIGHT } from '../../src/engine/roles';
import { getShape, ipShapesFor, IP_SHAPES, OOP_SHAPES, restDefenceCount, type Shape } from '../../src/engine/shapes';
import { bestRolesFor, benchOrder, bestSetPieces, cloneTactic, normaliseTactic, pickXi, tacticDistance, xiEntries } from '../../src/engine/tactics';
import { DEFAULT_SITUATIONAL } from '../../src/engine/tactics';
import { PHASE_KEYS, type PhaseKey } from '../../src/engine/types';

const league = buildLeague('positions-test', { iterations: 1, parSeasons: 10, fitN: 50 });
const norm = league.norm;
const PAIRS: [Shape, Shape][] = OOP_SHAPES.flatMap((oop) => ipShapesFor(oop.id).map((ip) => [ip, oop] as [Shape, Shape]));
const coords = (sh: Shape): Point[] => sh.slots.map((s) => ({ x: s.x, y: s.y }));
/** Today's rest defence, as it was before the continuous version. */
const oldRestDefence = (ip: Shape) => ip.slots.slice(1).filter((sl) => sl.y <= 32).length;

function tacticFor(club: Club, ip: Shape, oop: Shape): Tactic {
  const pop = norm.pop;
  const xi = pickXi(club.squad, ip, oop, pop);
  return {
    id: `${club.id}-pos`, name: 'pos', ipShape: ip.id, oopShape: oop.id,
    slots: xi.map((p, i) => ({ playerId: p!.id, ...bestRolesFor(p!, ip, oop, i, pop) })),
    bench: benchOrder(club.squad, xi, ip, oop, pop),
    sliders: { directness: 0.5, tempo: 0.5, width: 0.5, engagement: 0.5, line: 0.5, counterpress: 0.5 },
    situational: { ...DEFAULT_SITUATIONAL },
    instructions: { buildUp: 0.5, patience: 0.5, freedom: 0.5, overload: 0.5, trap: 0, trapSide: 'wide', tackling: 0.5, crossEngage: 0.5, offsideTrap: false },
    restartPress: null,
    setPieces: bestSetPieces(xi.filter(Boolean) as Player[]),
    use: 'all',
  };
}
const atPreset = (t: Tactic): Tactic => ({ ...cloneTactic(t), positions: { ip: coords(getShape(t.ipShape, 'ip')), oop: coords(getShape(t.oopShape, 'oop')) } });

describe('preset shapes', () => {
  it('both phases offer the same presets, each with its same-named partner in the same back-line family', () => {
    const key = (l: typeof IP_SHAPES) => l.map((s) => `${s.id}|${s.name}|${s.family}`).sort();
    expect(key(OOP_SHAPES)).toEqual(key(IP_SHAPES));
    for (const oop of OOP_SHAPES) expect(ipShapesFor(oop.id).map((s) => s.id)).toContain(oop.id);
  });
  it('every preset has 11 slots, the keeper in slot 0, and players on the pitch', () => {
    for (const sh of [...IP_SHAPES, ...OOP_SHAPES]) {
      expect(sh.slots).toHaveLength(11);
      expect(sh.slots[0].pos).toBe('GK');
      for (const s of sh.slots.slice(1)) { expect(s.pos).not.toBe('GK'); expect(s.x > 0 && s.x < 100 && s.y > 0 && s.y < 100).toBe(true); }
    }
  });
});

describe('sandbox positions: exactness at every preset', () => {
  it('rest defence, continuous, equals today\'s count at every preset', () => {
    for (const ip of IP_SHAPES) expect(restDefenceCount(ip) === oldRestDefence(ip)).toBe(true);
    // no preset depth falls between 32 and 35, where the continuous count differs
    for (const ip of IP_SHAPES) for (const s of ip.slots.slice(1)) expect(s.y <= 32 || s.y >= 35).toBe(true);
    expect(restDefenceCount({ ...IP_SHAPES[0], slots: IP_SHAPES[0].slots.map((s, i) => (i === 1 ? { ...s, y: 33.5 } : s)) })).toBe(oldRestDefence(IP_SHAPES[0]) - 0.5);
    // within the docs' range of 2 to 4, however many are placed behind the ball
    expect(restDefenceCount({ ...IP_SHAPES[0], slots: IP_SHAPES[0].slots.map((s) => ({ ...s, y: 10 })) })).toBe(4);
    expect(restDefenceCount({ ...IP_SHAPES[0], slots: IP_SHAPES[0].slots.map((s) => ({ ...s, y: 80 })) })).toBe(2);
  });

  it('every preset pair, slot and phase: shape weights, labels, familiarity, rest defence and coverage', () => {
    const players = league.clubs.flatMap((c) => c.squad).slice(0, 200);
    for (const [ip, oop] of PAIRS) {
      const g = tacticGeometry({ ipShape: ip.id, oopShape: oop.id, positions: { ip: coords(ip), oop: coords(oop) } });
      expect(g.custom).toBe(true);
      expect(g.restDefence === oldRestDefence(ip)).toBe(true);
      for (const k of PHASE_KEYS) expect(g.penalty![k] === 0).toBe(true);
      g.slots!.forEach((sg, i) => {
        expect(g.ip.slots[i].pos).toBe(ip.slots[i].pos);
        expect(g.oop.slots[i].pos).toBe(oop.slots[i].pos);
        expect(sg.ip.alpha === 1 && sg.oop.alpha === 1).toBe(true);
        for (const k of PHASE_KEYS) {
          const label = phaseSide(k) === 'ip' ? ip.slots[i].pos : oop.slots[i].pos;
          expect(sg.w[k] === (SHAPE_WEIGHT[k][label] ?? 0)).toBe(true);
        }
        for (const p of players) expect(geoSlotFactor(p, sg) === slotFactor(p, ip.slots[i].pos, oop.slots[i].pos)).toBe(true);
      });
    }
  });

  it('every club and preset pair: ratings, bench gap and instruction fit equal today\'s exactly (with and without form noise)', () => {
    let checked = 0;
    for (const club of league.clubs.slice(0, 8)) {
      for (const [ip, oop] of PAIRS) {
        const t = tacticFor(club, ip, oop);
        const placed = atPreset(t);
        const a = staticEngineTeam(club, t, norm);
        const b = staticEngineTeam(club, placed, norm);
        for (const k of PHASE_KEYS) expect(a.ratings[k] === b.ratings[k], `${club.id} ${ip.id}/${oop.id} ${k}`).toBe(true);
        expect(a.benchGap === b.benchGap).toBe(true);
        for (const key of Object.keys(a.fit!) as (keyof typeof a.fit)[]) expect(a.fit![key] === b.fit![key], `fit ${key}`).toBe(true);
        const byId = new Map(club.squad.map((p) => [p.id, p]));
        const xa = xiEntries(t, byId), xb = xiEntries(placed, byId);
        expect(xb.every((e) => e.geo)).toBe(true);
        const noise = xa.map((_, i) => 0.07 * Math.sin(i + 1));
        const ra = phaseRatings(xa, t.setPieces, ip, norm, noise);
        const rb = phaseRatings(xb, t.setPieces, tacticGeometry(placed), norm, noise);
        for (const k of PHASE_KEYS) expect(ra[k] === rb[k]).toBe(true);
        expect(tacticDistance(t, placed)).toBe(0);
        checked++;
      }
    }
    expect(checked).toBe(8 * PAIRS.length);
  });

  it('the instruction fit reads memberships: preset coordinates give the slot-index sets, a winger moved inside leaves the flank', () => {
    const club = league.clubs[2];
    const ip = getShape('4-3-3', 'ip'), oop = getShape('4-3-3', 'oop');
    const t = tacticFor(club, ip, oop);
    const byId = new Map(club.squad.map((p) => [p.id, p]));
    const base = instructionFit(xiEntries(t, byId));
    const moved = { ...cloneTactic(t), positions: { ip: coords(ip).map((p, i) => (i === 7 ? { x: 50, y: 60 } : p)), oop: coords(oop) } };
    const xi = xiEntries(moved, byId);
    expect(xi[7].geo!.ip.left).toBeLessThan(0.2);
    expect(xi[1].geo!.ip.left).toBe(1);
    // on the centre line he belongs to both flanks equally, and only a little
    expect(xi[7].geo!.ip.right).toBeCloseTo(xi[7].geo!.ip.left, 12);
    const f = instructionFit(xi);
    expect(f.leftAtt).not.toBe(base.leftAtt);
    expect(xi[7].geo!.oop.left).toBe(1); // out of possession he has not moved
  });

  it('coverage terms: presets pay nothing, stored values match, an emptied zone pays', () => {
    const j = posJson.coverage as { minPresetT: Record<string, number>; wbar: Record<string, number> };
    for (const k of PHASE_KEYS.filter((x) => x !== 'SP')) {
      expect(COVERAGE_TERMS.T[k]).toBeCloseTo(j.minPresetT[k], 4);
      expect(COVERAGE_TERMS.wbar[k]).toBeCloseTo(j.wbar[k], 4);
    }
    // the threshold is the anchor preset's own coverage, so a preset pays nothing against itself;
    // the smallest preset coverage (kept for the record) is below every preset's
    for (const [ip, oop] of PAIRS) {
      const T = anchorCoverage(ip, oop);
      const g = tacticGeometry({ ipShape: ip.id, oopShape: oop.id, positions: { ip: coords(ip), oop: coords(oop) } });
      for (const k of PHASE_KEYS) {
        expect(g.threshold![k] === T[k] && g.coverage![k] === T[k]).toBe(true);
        expect(coveragePenalty(T, T)[k]).toBe(0);
        expect(COVERAGE_TERMS.T[k]).toBeLessThanOrEqual(T[k] + 1e-12);
      }
    }
    // both strikers of a 4-4-2 dropped into midfield: finishing coverage falls below the 4-4-2's
    const ip = getShape('4-4-2', 'ip');
    const g = tacticGeometry({ ipShape: '4-4-2', oopShape: '4-4-2', positions: { ip: coords(ip).map((p, i) => (i >= 9 ? { x: p.x, y: 44 } : p)) } });
    expect(g.penalty!.FN).toBeGreaterThan(0);
    expect(g.penalty!.FN).toBeCloseTo((LAMBDA * (g.threshold!.FN - g.coverage!.FN)) / COVERAGE_TERMS.wbar.FN, 12);
    expect(g.penalty!.BX).toBe(0); // out of possession nothing moved
  });

  it('within r0 a slot is exactly its preset slot; the field is left-right symmetric', () => {
    expect(R0).toBeGreaterThanOrEqual(6);
    expect(R1).toBeGreaterThan(R0);
    const club = league.clubs[5];
    const ip = getShape('4-2-3-1', 'ip'), oop = getShape('4-2-3-1', 'oop');
    const t = tacticFor(club, ip, oop);
    const nudged: Tactic = { ...cloneTactic(t), positions: {
      ip: coords(ip).map((p, i) => (i ? { x: p.x + 0.6 * R0 * Math.cos(i), y: p.y + 0.6 * R0 * Math.sin(i) } : p)),
      oop: coords(oop).map((p, i) => (i ? { x: p.x - 0.99 * R0, y: p.y } : p)),
    } };
    const a = staticEngineTeam(club, t, norm), b = staticEngineTeam(club, nudged, norm);
    for (const k of PHASE_KEYS) {
      if (k === 'RD' || k === 'CR' || k === 'PG') continue; // rest defence reads depth itself
      expect(a.ratings[k] === b.ratings[k], k).toBe(true);
    }
    for (const side of ['ip', 'oop'] as Side[]) {
      for (const [x, y] of [[12, 30], [30, 55], [44, 80]]) {
        const l = fieldAt(side, x, y), r = fieldAt(side, 100 - x, y);
        for (let j = 0; j < PHASE_KEYS.length; j++) expect(l.F[j]).toBeCloseTo(r.F[j], 12);
        expect(l.left).toBeCloseTo(r.right, 12);
        const mirror = (p: Position) => ({ FBL: 'FBR', FBR: 'FBL', WBL: 'WBR', WBR: 'WBL', WL: 'WR', WR: 'WL' } as Record<string, Position>)[p] ?? p;
        POSITIONS.forEach((p, j) => expect(l.m[j]).toBeCloseTo(r.m[POSITIONS.indexOf(mirror(p))], 12));
      }
    }
  });

  it('saves: no positions means the presets; malformed positions are dropped; the keeper stays in his box; AI tactics carry none', () => {
    const t = league.clubs[0].tactics[0];
    expect(t.positions).toBeUndefined();
    const g = tacticGeometry(t);
    expect(g.custom).toBe(false);
    expect(g.ip).toBe(getShape(t.ipShape, 'ip'));
    const bad = normaliseTactic({ ...cloneTactic(t), positions: { ip: [{ x: 1, y: 2 }] as Point[] } });
    expect(bad.positions).toBeUndefined();
    const pts = coords(getShape(t.ipShape, 'ip')).map((p, i) => (i === 0 ? { x: 50, y: 60 } : { x: p.x, y: p.y + 200 }));
    const ok = normaliseTactic({ ...cloneTactic(t), positions: { ip: pts } });
    expect(ok.positions!.ip![0].y).toBe(GK_BOX.y1);
    expect(ok.positions!.ip![3].y).toBe(100);
    expect(snapPoint('ip', { x: 39, y: 21 })).toEqual({ x: 38, y: 22 });
    expect(PRESET_SPOTS.ip.length).toBeGreaterThan(30);
    expect(ANCHORS.ip.length).toBe(2 * IP_SHAPES.length * 11);
  });
});

// ---------------------------------------------------------------- continuity

const LIP = posJson.lipschitz as { field: Record<string, number>; membership: Record<Side, number> };
const RING = (posJson.ringGap as { value: Record<string, number> }).value;
const MODS: Partial<Record<PhaseKey, number>> = { RD: 0.05, CR: 0.03, PG: 0.02 };

/** A slot's mean z per phase over its roles, and the z slope per unit of familiarity factor. */
function slotTerms(e: XiEntry, k: PhaseKey, f: number, marking: Tactic['setPieces']['marking']): { A: number; Z: number; slope: number } {
  let A = 0, num = 0, slope = 0;
  const add = (w: number, key: string, attrs: Record<string, number>) => {
    const st = norm.pop[key] ?? { mu: 10, sd: 2 };
    const c = composite(e.player, attrs);
    A += w; num += w * ((f * c - st.mu) / st.sd);
    slope = Math.max(slope, c / st.sd);
  };
  for (const r of [getRole(e.ipRole), getRole(e.oopRole)]) {
    const d = r.phases[k];
    if (!d) continue;
    const own = Object.keys(d.attrs).length > 0;
    add(d.w, own ? `${r.id}:${k}` : k === 'SD' ? `sd:${marking}` : `gen:${k}`, (own ? d.attrs : k === 'SD' ? MARKING_WEIGHTS[marking] : GENERIC[k]) as Record<string, number>);
  }
  if (A === 0) add(0.5, k === 'SD' ? `sd:${marking}` : `gen:${k}`, (k === 'SD' ? MARKING_WEIGHTS[marking] : GENERIC[k]) as Record<string, number>);
  return { A, Z: num / A, slope };
}

/**
 * Derived bound on |change in rating k| when slot i moves delta on one side. With c_j = w_j A_j the
 * weighted mean M = sum c_j Z_j / sum c_j moves by (dc (Z_i - M) + c_i' dZ_i) / D' exactly, where
 * |dw| <= L_w delta, L_w = 1.5 G_ring / (r1 - r0) + L_F (fading the label gap plus the field's own
 * slope), and |dZ_i| <= slope x |df|, |df| <= share x (1.5 / (r1 - r0) + L_m) x (factor range) x delta.
 * Rest defence moves at most delta / 3 players; coverage moves lambda / wbar per unit of weight.
 */
function bound(xi: XiEntry[], t: Tactic, slot: number, side: Side, delta: number, k: PhaseKey): number {
  if (k === 'SP') return 0;
  const tv = teamPhaseValues(xi, t.setPieces, norm.pop);
  const e = xi[slot];
  let D = 0;
  for (const x of xi) D += x.geo!.w[k] * slotTerms(x, k, geoSlotFactor(x.player, x.geo!), t.setPieces.marking).A;
  const { A, Z, slope } = slotTerms(e, k, geoSlotFactor(e.player, e.geo!), t.setPieces.marking);
  const Lw = phaseSide(k) === side ? 1.5 * RING[k] / (R1 - R0) + LIP.field[k] : 0;
  const dc = A * Lw * delta;
  const pf = [...POSITIONS.filter((p) => p !== 'GK'), e.geo![side].anchor.pos].map((p) => positionFactor(e.player, p));
  const range = slot === 0 ? 0 : Math.max(...pf) - Math.min(...pf);
  const share = side === 'oop' ? 0.75 : 0.25;
  const dZ = slope * share * (1.5 / (R1 - R0) + LIP.membership[side]) * range * delta;
  const ci = e.geo!.w[k] * A;
  const dM = (dc * Math.abs(Z - tv[k]) + (ci + dc) * dZ) / Math.max(1e-9, D - dc);
  const sdK = norm.sd[k];
  let b = (norm.sigmaT / sdK) * dM;
  if (side === 'ip' && MODS[k]) b += (MODS[k]! * delta) / 3;
  if (phaseSide(k) === side) b += (LAMBDA * Lw * delta) / COVERAGE_TERMS.wbar[k];
  return b;
}

describe('sandbox positions: continuity', () => {
  it('a 0.1-unit drag anywhere moves every phase rating by less than the derived bound', () => {
    const club = league.clubs[7];
    const ip = getShape('4-3-3', 'ip'), oop = getShape('4-2-3-1', 'oop');
    const base = tacticFor(club, ip, oop);
    const byId = new Map(club.squad.map((p) => [p.id, p]));
    const delta = 0.1;
    let worstRatio = 0, worstBound = 0, worstPhase = '', n = 0;
    for (const side of ['ip', 'oop'] as Side[]) {
      for (let slot = 0; slot < 11; slot++) {
        const xs = slot === 0 ? [25, 40, 50, 60, 75] : [3, 15, 27, 39, 51, 63, 75, 87, 97];
        const ys = slot === 0 ? [1, 4, 8, 12, 15] : [3, 15, 27, 39, 51, 63, 75, 87, 97];
        for (const x of xs) for (const y of ys) {
          const at = (px: number, py: number): Tactic => {
            const pts = coords(side === 'ip' ? ip : oop);
            pts[slot] = { x: px, y: py };
            return { ...cloneTactic(base), positions: side === 'ip' ? { ip: pts } : { oop: pts } };
          };
          const t0 = at(x, y);
          const xi0 = xiEntries(t0, byId);
          const r0 = phaseRatings(xi0, t0.setPieces, tacticGeometry(t0), norm);
          for (const [dx, dy] of [[delta, 0], [0, delta]]) {
            const t1 = at(x + dx, y + dy);
            const r1 = phaseRatings(xiEntries(t1, byId), t1.setPieces, tacticGeometry(t1), norm);
            for (const k of PHASE_KEYS) {
              const b = bound(xi0, t0, slot, side, delta, k);
              const d = Math.abs(r1[k] - r0[k]);
              if (k === 'SP' || b === 0) expect(d).toBe(0);
              else {
                expect(d, `${side} slot ${slot} at (${x}, ${y}) ${k}: ${d} vs bound ${b}`).toBeLessThan(b);
                worstRatio = Math.max(worstRatio, d / b);
                if (b > worstBound) { worstBound = b; worstPhase = `${k} (${side} slot ${slot} at ${x}, ${y})`; }
              }
              n++;
            }
          }
        }
      }
    }
    console.log(`continuity: ${n} checks, largest change / bound ${worstRatio.toFixed(3)}, largest bound ${worstBound.toFixed(4)} rating units per 0.1 units, ${worstPhase}`);
    expect(worstRatio).toBeLessThan(1);
  });
});
