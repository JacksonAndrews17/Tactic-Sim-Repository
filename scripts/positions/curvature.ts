/**
 * Part of targeted simulation 2 (docs/DEVIATIONS.md D18): the linearity check missed its 0.5-point
 * tolerance on the two large shapes, so, as the task asks, the second-order term for the worst phase
 * (transitions, the largest |J_k dR_k| in both) is measured: the same rank-10 template team and
 * league as J, TR at -0.25, 0 and +0.25, common random numbers, 600 replays each (3 seasonPoints
 * calls). H = (P+ - 2 P0 + P-) / 0.25^2; each shape's prediction gains 0.5 H dTR^2.
 *
 * Run: npx vite-node scripts/positions/curvature.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { seasonPoints, strengthByRank, teamFromStrength, templateLeague } from '../../src/engine/labs';

const FILE = new URL('../../src/engine/calibration/positions.json', import.meta.url);
const json = JSON.parse(readFileSync(FILE, 'utf8'));
const shapes: { shape: string; predicted: number; simulated: number; se: number; dRatings: Record<string, number> }[] = json.linearity.shapes;
const worst = 'TR';
const REPS = 600, D = 0.25, FIT_N = 1500;
const league = templateLeague('positions-j-league', { tiltSd: 0.08, chemSd: 0, fitN: FIT_N }).teams;
for (const t of league) t.chemistry = 0.85;
const s10 = strengthByRank()[9];
const run = (d: number) => {
  const me = teamFromStrength(s10);
  me.ratings[worst] += d;
  return seasonPoints(me, league, { reps: REPS, seed: 'positions-curvature', crn: true, perRep: true });
};
const [lo, mid, hi] = [run(-D), run(0), run(D)];
const second = Array.from(mid.perRep!, (v, i) => hi.perRep![i] - 2 * v + lo.perRep![i]);
const m = second.reduce((a, b) => a + b, 0) / REPS;
const sd = Math.sqrt(second.reduce((a, b) => a + (b - m) ** 2, 0) / (REPS - 1));
const H = m / (D * D), seH = sd / Math.sqrt(REPS) / (D * D);
const slope = (hi.points - lo.points) / (2 * D);
console.log(`${worst}: P- ${lo.points.toFixed(2)} P0 ${mid.points.toFixed(2)} P+ ${hi.points.toFixed(2)}; slope over +-${D} ${slope.toFixed(2)}; H ${H.toFixed(1)} (SE ${seH.toFixed(1)})`);
const adjusted = shapes.map((s) => {
  const extra = 0.5 * H * s.dRatings[worst] ** 2;
  const p = s.predicted + extra;
  console.log(`  ${s.shape.split(':')[0]}: linear ${s.predicted.toFixed(2)} + second-order ${extra.toFixed(2)} = ${p.toFixed(2)} vs simulated ${s.simulated.toFixed(2)} (gap ${(s.simulated - p).toFixed(2)})`);
  return { shape: s.shape.split(':')[0], linear: s.predicted, secondOrder: Math.round(extra * 1000) / 1000, predicted: Math.round(p * 1000) / 1000, simulated: s.simulated, gap: Math.round((s.simulated - p) * 1000) / 1000 };
});
json.linearity.secondOrder = {
  phase: worst,
  H: Math.round(H * 10) / 10, se: Math.round(seH * 10) / 10, slopeOver025: Math.round(slope * 100) / 100,
  method: `0.5 H dTR^2 with H the second difference of season points at TR -${D}, 0, +${D} (rank-10 template team, 600 replays, common random numbers, 3 seasonPoints calls)`,
  shapes: adjusted,
  matches: 3 * REPS * 38 + league.length * 8 * FIT_N * 2,
};
writeFileSync(FILE, JSON.stringify(json, null, 2) + '\n');
