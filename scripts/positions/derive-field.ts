/**
 * Derives the sandbox-position constants by exact computation on the preset anchors (no simulation)
 * and writes them, with how each was derived, to src/engine/calibration/positions.json.
 *
 *   h        bandwidth minimising the leave-one-location-out error of the weight field
 *   gap      the largest |F_k - SW_k| at any anchor (how inconsistent the hand-made labels are)
 *   L_F      the field's Lipschitz constant per phase (largest gradient on a 0.5-unit grid, +10%)
 *   r0       6: tacticDistance's own "has not moved" radius
 *   r1       r0 + 1.5 x max_k gap_k / L_F,k: the fade from the label to the field is never steeper
 *            than the field itself (smoothstep's steepest slope is 1.5 / (r1 - r0))
 *   G_ring   the largest |SW_k(label) - F_k| between r0 and r1 of any anchor (continuity bound)
 *   T, wbar  coverage threshold and mean preset slot weight per phase
 *
 * Run: npx vite-node scripts/positions/derive-field.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { ANCHORS, COVERAGE_TERMS, fieldAt, GK_BOX, looErrors, SIDE_PHASES, sw, type Side } from '../../src/engine/positions';
import { POSITIONS } from '../../src/engine/players';
import { PHASE_KEYS, type PhaseKey } from '../../src/engine/types';

const FILE = new URL('../../src/engine/calibration/positions.json', import.meta.url);
const SIDES: Side[] = ['ip', 'oop'];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

// 1. bandwidth by leave-one-location-out error. The curve is flat, so the one-standard-error rule
//    picks the smoothest h whose error is within one SE of the minimum (SE over anchors).
function loo(h: number): { mse: number; se: number; byPhase: Record<string, number> } {
  let s = 0, n = 0;
  const acc: Record<string, { s: number; n: number }> = {};
  const per = new Map<string, number>();
  for (const side of SIDES) {
    for (const e of looErrors(side, h)) {
      if (e.phase === 'SP') continue;
      s += e.err * e.err; n++;
      acc[e.phase] ??= { s: 0, n: 0 };
      acc[e.phase].s += e.err * e.err; acc[e.phase].n++;
      const key = `${side}:${e.anchor.shape}:${e.anchor.slot}`;
      per.set(key, (per.get(key) ?? 0) + e.err * e.err);
    }
  }
  const vals = [...per.values()];
  const perPhase = n / vals.length;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1));
  return { mse: s / n, se: sd / Math.sqrt(vals.length) / perPhase, byPhase: Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, Math.sqrt(v.s / v.n)])) };
}
const grid: { h: number; mse: number; se: number }[] = [];
for (let h = 0.5; h <= 16.001; h += 0.05) grid.push({ h: Math.round(h * 100) / 100, ...loo(h) });
const argmin = grid.reduce((a, b) => (b.mse < a.mse ? b : a));
const threshold = argmin.mse + argmin.se;
const chosen = grid.filter((g) => g.mse <= threshold).reduce((a, b) => (b.h > a.h ? b : a));
const H = chosen.h;
const looAtH = loo(H);
console.log('LOO RMSE by h:', grid.filter((_, i) => i % 20 === 0).map((g) => `${g.h.toFixed(2)}:${Math.sqrt(g.mse).toFixed(4)}`).join(' '));
console.log('argmin h', argmin.h, 'rmse', Math.sqrt(argmin.mse).toFixed(4), 'mse', argmin.mse.toFixed(5), 'se', argmin.se.toFixed(5));
console.log('chosen h (1-SE rule)', H, 'rmse', Math.sqrt(looAtH.mse).toFixed(4), looAtH.byPhase);

// 2. worst gap at an anchor (at the chosen h, and at the LOO argmin for the label-consistency report)
function gaps(h: number) {
  const out: Record<string, { gap: number; where: string }> = {};
  for (const side of SIDES) {
    for (const a of ANCHORS[side]) {
      if (a.mirrored) continue;
      const fv = fieldAt(side, a.x, a.y, h);
      const F = a.pos === 'GK' ? fv.Fk : fv.F; // each anchor against the field its slot reads
      for (const k of SIDE_PHASES[side]) {
        if (k === 'SP') continue;
        const g = Math.abs(F[PHASE_KEYS.indexOf(k)] - sw(k, a.pos));
        if (!out[k] || g > out[k].gap) out[k] = { gap: g, where: `${side} ${a.shape} slot ${a.slot} ${a.pos} (${a.x}, ${a.y}): label ${sw(k, a.pos)}, field ${F[PHASE_KEYS.indexOf(k)].toFixed(3)}` };
      }
    }
  }
  return out;
}
const gapsArgmin = gaps(argmin.h);
const worstArgmin = Object.entries(gapsArgmin).reduce((a, b) => (b[1].gap > a[1].gap ? b : a));
console.log('worst gap at the LOO argmin:', worstArgmin);
const gapByPhase = gaps(H);
const worst = Object.entries(gapByPhase).reduce((a, b) => (b[1].gap > a[1].gap ? b : a));
console.log('worst anchor gap per phase:', Object.fromEntries(Object.entries(gapByPhase).map(([k, v]) => [k, r4(v.gap)])));
console.log('worst:', worst[0], worst[1]);

// 3. Lipschitz constants on a 0.5-unit grid (central differences, step 0.01), +10% for between-grid
//    maxima: the outfield field over the pitch, the keeper's field over his box; L_F is the larger
const E = 0.01, STEP = 0.5, MARGIN = 1.1;
const LF: Record<string, number> = {};
const Lm: Record<Side, number> = { ip: 0, oop: 0 };
const Lflank: Record<Side, number> = { ip: 0, oop: 0 };
const Latt: Record<Side, number> = { ip: 0, oop: 0 };
for (const side of SIDES) {
  for (let x = 0; x <= 100; x += STEP) {
    for (let y = 0; y <= 100; y += STEP) {
      const fx1 = fieldAt(side, x + E, y, H), fx0 = fieldAt(side, x - E, y, H);
      const fy1 = fieldAt(side, x, y + E, H), fy0 = fieldAt(side, x, y - E, H);
      const inBox = x >= GK_BOX.x0 && x <= GK_BOX.x1 && y >= GK_BOX.y0 && y <= GK_BOX.y1;
      for (const k of SIDE_PHASES[side]) {
        const j = PHASE_KEYS.indexOf(k);
        const g = Math.hypot((fx1.F[j] - fx0.F[j]) / (2 * E), (fy1.F[j] - fy0.F[j]) / (2 * E));
        LF[k] = Math.max(LF[k] ?? 0, g);
        if (inBox) LF[k] = Math.max(LF[k], Math.hypot((fx1.Fk[j] - fx0.Fk[j]) / (2 * E), (fy1.Fk[j] - fy0.Fk[j]) / (2 * E)));
      }
      let gm = 0;
      for (let j = 0; j < POSITIONS.length; j++) gm += Math.hypot((fx1.m[j] - fx0.m[j]) / (2 * E), (fy1.m[j] - fy0.m[j]) / (2 * E));
      Lm[side] = Math.max(Lm[side], gm / 2);
      Lflank[side] = Math.max(Lflank[side], Math.abs(fx1.left - fx0.left) / (2 * E), Math.abs(fx1.right - fx0.right) / (2 * E));
      Latt[side] = Math.max(Latt[side], Math.hypot((fx1.att - fx0.att) / (2 * E), (fy1.att - fy0.att) / (2 * E)));
    }
  }
}
for (const k of Object.keys(LF)) LF[k] = r4(LF[k] * MARGIN);
for (const s of SIDES) { Lm[s] = r4(Lm[s] * MARGIN); Lflank[s] = r4(Lflank[s] * MARGIN); Latt[s] = r4(Latt[s] * MARGIN); }
console.log('L_F per phase:', LF, 'L_m', Lm, 'L_flank', Lflank, 'L_att', Latt);

// 4. r0 and r1
const R0 = 6;
const ratio = Object.entries(gapByPhase).map(([k, v]) => ({ k, r: v.gap / LF[k] }));
const worstRatio = ratio.reduce((a, b) => (b.r > a.r ? b : a));
const R1 = Math.round((R0 + 1.5 * worstRatio.r) * 10) / 10;
console.log(`r1 = ${R0} + 1.5 x ${worstRatio.r.toFixed(3)} (phase ${worstRatio.k}) = ${R1}`);

// 5. largest label-to-field gap in the blend ring
const Gring: Record<string, number> = {};
for (const side of SIDES) {
  for (const a of ANCHORS[side]) {
    if (a.mirrored) continue;
    for (let r = R0; r <= R1 + 1e-9; r += (R1 - R0) / 8) {
      for (let t = 0; t < 32; t++) {
        const x = a.x + r * Math.cos((t * Math.PI) / 16), y = a.y + r * Math.sin((t * Math.PI) / 16);
        if (x < 0 || x > 100 || y < 0 || y > 100) continue;
        const keeper = a.pos === 'GK';
        if (keeper && (x < GK_BOX.x0 || x > GK_BOX.x1 || y > GK_BOX.y1)) continue;
        const fv = fieldAt(side, x, y, H);
        const F = keeper ? fv.Fk : fv.F;
        for (const k of SIDE_PHASES[side]) {
          if (k === 'SP') continue;
          Gring[k] = Math.max(Gring[k] ?? 0, Math.abs(sw(k, a.pos) - F[PHASE_KEYS.indexOf(k)]));
        }
      }
    }
  }
}
for (const k of Object.keys(Gring)) Gring[k] = r4(Gring[k] * MARGIN);
console.log('G_ring per phase:', Gring);

// 6. write
const prev = JSON.parse(readFileSync(FILE, 'utf8'));
const perPhase = (f: (k: PhaseKey) => number) => Object.fromEntries(PHASE_KEYS.filter((k) => k !== 'SP').map((k) => [k, f(k)]));
const out = {
  ...prev,
  note: 'Sandbox positions (docs/DEVIATIONS.md D18). Field constants derived by scripts/positions/derive-field.ts from the preset anchors alone (no simulation); J by scripts/positions/measure-j.ts; lambda by scripts/positions/exploit-bound.ts.',
  h: {
    value: H,
    method: 'Gaussian kernel bandwidth from the leave-one-location-out error of the outfield field (the one 10 of 11 slots read) against SW_k over every outfield anchor and phase (SP has no weights; a location, its mirror image and presets sharing the spot leave together), on a 0.05 grid from 0.5 to 16. The keeper\'s field uses the same h. The curve is flat: its minimum is nearest-neighbour noise and every h up to the chosen one is within one standard error of it. One-standard-error rule: the smoothest h whose error is within one SE (over anchors) of the minimum.',
    looArgmin: { h: argmin.h, rmse: r4(Math.sqrt(argmin.mse)), mse: r4(argmin.mse), se: r4(argmin.se) },
    looRmse: r4(Math.sqrt(looAtH.mse)),
    looMse: r4(looAtH.mse),
    looRmseByPhase: Object.fromEntries(Object.entries(looAtH.byPhase).map(([k, v]) => [k, r4(v)])),
    looCurve: grid.filter((_, i) => i % 10 === 0).map((g) => [g.h, r4(Math.sqrt(g.mse))]),
  },
  worstAnchorGap: {
    value: r4(worst[1].gap), phase: worst[0], where: worst[1].where,
    byPhase: Object.fromEntries(Object.entries(gapByPhase).map(([k, v]) => [k, r4(v.gap)])),
    atLooArgmin: { h: argmin.h, value: r4(worstArgmin[1].gap), phase: worstArgmin[0], where: worstArgmin[1].where },
    method: 'largest |F_k(anchor) - SW_k(label)| over every anchor at the chosen h (smoothing plus label disagreement), and at the LOO argmin, where it is almost pure disagreement: presets that give the same spot different labels',
  },
  lipschitz: { field: LF, membership: Lm, flank: Lflank, attackers: Latt, method: 'largest gradient norm on a 0.5-unit grid (central differences, step 0.01), times 1.1 for maxima between grid points: the outfield field over the pitch and the keeper\'s field over his box, whichever is larger. membership: half the summed gradient norms of the position memberships (bounds the slope of any membership-weighted average of values in [0, 1] per unit of their range)' },
  r0: { value: R0, method: "tacticDistance's own threshold: a slot within 6 units of where it was has not moved, so it is exactly its preset slot" },
  r1: { value: R1, method: `r0 + 1.5 x max over phases of (worst anchor gap / L_F): smoothstep's steepest slope is 1.5 / (r1 - r0), so fading the largest label gap is never steeper than the field's own steepest slope. Binding phase ${worstRatio.k} (gap ${r4(gapByPhase[worstRatio.k].gap)}, L_F ${LF[worstRatio.k]}).` },
  ringGap: { value: Gring, method: 'largest |SW_k(label) - F_k| on rings between r0 and r1 around every anchor (9 radii x 32 angles; the keeper\'s field inside his box), times 1.1 for maxima between samples; for the continuity bound L_w = 1.5 G_ring / (r1 - r0) + L_F' },
  coverage: { minPresetT: perPhase((k) => r4(COVERAGE_TERMS.T[k])), wbar: perPhase((k) => r4(COVERAGE_TERMS.wbar[k])), method: 'wbar_k = mean preset slot weight (the penalty\'s unit: one average slot). The threshold T_k is the tactic\'s own anchor presets\' coverage (positions.ts anchorCoverage), so every preset pays zero; minPresetT is the smallest preset coverage, the first rule, kept for the record (scripts/positions/exploit-bound.ts found it leaves slack that buys up to +2.95 points at any lambda, D18). Recomputed exactly at load; these are rounded values for reference.' },
  lambda: prev.lambda?.method ? prev.lambda : { value: 0.05, method: 'losing one average slot of coverage costs what one extra player behind the ball is worth on rest defence today (shapeModifiers: +0.05 RD per player)' },
  lambdaMultiplier: prev.lambdaMultiplier ?? { value: 1 },
};
writeFileSync(FILE, JSON.stringify(out, null, 2) + '\n');
console.log('wrote', FILE.pathname);
