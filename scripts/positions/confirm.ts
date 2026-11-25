/**
 * Targeted simulations 2 and 3 (docs/DEVIATIONS.md D18).
 *
 * 2. Linearity: three custom shapes at increasing distance from the balanced squad's best preset;
 *    simulated points minus the preset's (600 replays, common random numbers) must match
 *    J . (ratings - preset ratings) within 0.5 points.
 * 3. Confirmation: for each of the five exploit squads, the optimiser's best shape and the best
 *    preset, 400 replays each with common random numbers, against the prediction.
 *
 * Both sides of every comparison play the best preset's sliders, situational settings and
 * instructions, so only the positions differ. Opponents: the exploit league at familiarity 0.90.
 * Writes the results to src/engine/calibration/positions.json.
 *
 * Run: npx vite-node scripts/positions/confirm.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { seasonPoints, type SeasonEval } from '../../src/engine/labs';
import { staticEngineTeam } from '../../src/engine/league';
import type { Club, Tactic } from '../../src/engine/model';
import { clampPoint, type Point } from '../../src/engine/positions';
import { Rng } from '../../src/engine/rng';
import { validateRoles } from '../../src/engine/tactics';
import { PHASE_KEYS } from '../../src/engine/types';
import { exploitLeague, J, presetCandidates, presetCoords, ratingsOf, value } from './squads';

const FILE = new URL('../../src/engine/calibration/positions.json', import.meta.url);
const json = JSON.parse(readFileSync(FILE, 'utf8'));
const { league, clubs } = exploitLeague();
const norm = league.norm;
const opps = league.clubs.map((c) => staticEngineTeam(c, c.tactics[0], norm, 0.9));
let matches = 0;

function sim(club: Club, t: Tactic, reps: number, seed: string): SeasonEval {
  matches += reps * 38;
  return seasonPoints(staticEngineTeam(club, t, norm, 0.95, 0.85), opps, { reps, seed, crn: true, perRep: true });
}
function paired(a: SeasonEval, b: SeasonEval): { diff: number; se: number } {
  const n = a.perRep!.length;
  const d = Array.from(a.perRep!, (v, i) => v - b.perRep![i]);
  const m = d.reduce((s, v) => s + v, 0) / n;
  return { diff: m, se: Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1)) / Math.sqrt(n) };
}
/** Same team settings as the preset; only shapes, positions, XI and roles differ. */
function withSettings(t: Tactic, preset: Tactic): Tactic {
  return { ...t, sliders: { ...preset.sliders }, situational: { ...preset.situational }, instructions: { ...preset.instructions }, restartPress: preset.restartPress ? { ...preset.restartPress } : null };
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- 2. linearity
const bal = clubs[0];
const balCands = presetCandidates(bal, norm);
const balPreset = balCands.reduce((a, b) => (value(ratingsOf(bal, b, norm)) > value(ratingsOf(bal, a, norm)) ? b : a));
const rng = new Rng('positions-linearity');
const shapes = [
  { label: 'small: three outfield players 8 units off their spots in possession', sd: 0, n: 3 },
  { label: 'medium: every outfield player moved, SD 10 units, both phases', sd: 10, n: 10 },
  { label: 'large: every outfield player moved, SD 22 units, both phases', sd: 22, n: 10 },
];
const presetRun = sim(bal, balPreset, 600, 'positions-linearity');
const presetRatings = ratingsOf(bal, balPreset, norm);
const linearity = shapes.map((s, si) => {
  const c = presetCoords(balPreset);
  const move = (pts: Point[]) => pts.map((p, i) => {
    if (i === 0 || i > s.n) return p;
    if (s.sd === 0) return clampPoint(i, { x: p.x + 8 * Math.cos(i), y: p.y + 8 * Math.sin(i) });
    return clampPoint(i, { x: p.x + rng.normal(0, s.sd), y: p.y + rng.normal(0, s.sd) });
  });
  const t: Tactic = { ...balPreset, slots: balPreset.slots.map((x) => ({ ...x })), positions: { ip: move(c.ip), oop: s.sd === 0 ? c.oop : move(c.oop) } };
  validateRoles(t, bal.squad, norm.pop);
  const r = ratingsOf(bal, t, norm);
  const dR = Object.fromEntries(PHASE_KEYS.map((k) => [k, r[k] - presetRatings[k]]));
  const predicted = value(r) - value(presetRatings);
  const run = sim(bal, t, 600, 'positions-linearity');
  const p = paired(run, presetRun);
  const meanMove = (['ip', 'oop'] as const).reduce((a, side) => a + t.positions![side]!.reduce((b, q, i) => b + Math.hypot(q.x - c[side][i].x, q.y - c[side][i].y), 0), 0) / 22;
  const worst = PHASE_KEYS.reduce((a, k) => (Math.abs(J[k] * dR[k]) > Math.abs(J[a] * dR[a]) ? k : a), PHASE_KEYS[0]);
  console.log(`linearity ${si + 1} (${s.label}, mean move ${meanMove.toFixed(1)}): predicted ${predicted.toFixed(2)}, simulated ${p.diff.toFixed(2)} (SE ${p.se.toFixed(2)}), gap ${(p.diff - predicted).toFixed(2)}; largest term ${worst} ${(J[worst] * dR[worst]).toFixed(2)}`);
  return { shape: s.label, meanMove: r3(meanMove), predicted: r3(predicted), simulated: r3(p.diff), se: r3(p.se), gap: r3(p.diff - predicted), within: Math.abs(p.diff - predicted) <= 0.5, dRatings: Object.fromEntries(PHASE_KEYS.map((k) => [k, r3(dR[k])])) };
});

// ---------------------------------------------------------------- 3. confirmation
const confirmation = clubs.map((club) => {
  const stored = json.exploitBound.squads.find((s: { profile: string }) => s.profile === club.profile);
  const cands = presetCandidates(club, norm);
  const preset = cands.find((t) => t.name === stored.preset.name)!;
  const anchor = cands.find((t) => t.name === stored.custom.anchor)!;
  const custom: Tactic = withSettings({ ...anchor, slots: anchor.slots.map((s) => ({ ...s })), positions: stored.custom.positions }, preset);
  validateRoles(custom, club.squad, norm.pop);
  const predicted = value(ratingsOf(club, custom, norm)) - value(ratingsOf(club, preset, norm));
  const a = sim(club, custom, 400, `positions-confirm-${club.profile}`);
  const b = sim(club, preset, 400, `positions-confirm-${club.profile}`);
  const p = paired(a, b);
  console.log(`confirm ${club.profile.padEnd(10)} preset ${b.points.toFixed(2)} custom ${a.points.toFixed(2)}: simulated ${p.diff.toFixed(2)} (SE ${p.se.toFixed(2)}) vs predicted ${predicted.toFixed(2)}`);
  return { profile: club.profile, presetPoints: r3(b.points), customPoints: r3(a.points), simulated: r3(p.diff), se: r3(p.se), predicted: r3(predicted) };
});

console.log(`${matches} matches simulated here (plus the exploit league build)`);
json.linearity = { method: 'targeted simulation 2: balanced exploit squad, its best preset vs three custom shapes, 600 replays each, common random numbers (seasonPoints crn), paired standard errors; requirement |simulated - J . dRatings| <= 0.5 points', shapes: linearity, matches: 4 * 600 * 38 };
json.confirmation = { method: 'targeted simulation 3: each exploit squad, the optimiser\'s best shape vs the best preset with the same sliders and instructions, 400 replays each, common random numbers, paired standard errors', squads: confirmation, matches: clubs.length * 2 * 400 * 38 };
writeFileSync(FILE, JSON.stringify(json, null, 2) + '\n');
