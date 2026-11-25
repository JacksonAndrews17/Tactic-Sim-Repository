/**
 * Targeted simulation 1 (docs/DEVIATIONS.md D18): the points gradient J. A rank-10 template team in
 * the template league, +0.05 and -0.05 on each phase in turn, common random numbers (one stream per
 * fixture and replay, seasonPoints crn, so both ends stay paired match by match), 600 replays per
 * point: 24 seasonPoints calls. J_k = (P+ - P-) / 0.1 season points per rating unit; its standard
 * error comes from the paired per-replay differences.
 * Writes J to src/engine/calibration/positions.json.
 *
 * Run: npx vite-node scripts/positions/measure-j.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { seasonPoints, strengthByRank, teamFromStrength, templateLeague } from '../../src/engine/labs';
import { PHASE_KEYS } from '../../src/engine/types';

const FILE = new URL('../../src/engine/calibration/positions.json', import.meta.url);
const REPS = 600, STEP = 0.05, LEAGUE_FIT_N = 1500;
const t0 = Date.now();
const league = templateLeague('positions-j-league', { tiltSd: 0.08, chemSd: 0, fitN: LEAGUE_FIT_N }).teams;
for (const t of league) t.chemistry = 0.85;
const leagueMatches = league.length * 8 * LEAGUE_FIT_N * 2;
const s10 = strengthByRank()[9];
const J: Record<string, { value: number; se: number }> = {};
let matches = leagueMatches;
for (const k of PHASE_KEYS) {
  const run = (d: number) => {
    const me = teamFromStrength(s10);
    me.ratings[k] += d;
    matches += REPS * 38;
    return seasonPoints(me, league, { reps: REPS, seed: 'positions-j', perRep: true, crn: true });
  };
  const hi = run(STEP), lo = run(-STEP);
  const diff = Array.from(hi.perRep!, (v, i) => v - lo.perRep![i]);
  const m = diff.reduce((a, b) => a + b, 0) / REPS;
  const sd = Math.sqrt(diff.reduce((a, b) => a + (b - m) ** 2, 0) / (REPS - 1));
  J[k] = { value: Math.round((m / (2 * STEP)) * 1000) / 1000, se: Math.round((sd / Math.sqrt(REPS) / (2 * STEP)) * 1000) / 1000 };
  console.log(`${k}: P+ ${hi.points.toFixed(2)} P- ${lo.points.toFixed(2)} J ${J[k].value} (SE ${J[k].se})`);
}
const sum = PHASE_KEYS.reduce((s, k) => s + J[k].value, 0);
const sumSe = Math.sqrt(PHASE_KEYS.reduce((s, k) => s + J[k].se ** 2, 0));
console.log(`sum J ${sum.toFixed(1)} (SE ${sumSe.toFixed(1)}; template sanity scale about 67), ${matches} matches, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const json = JSON.parse(readFileSync(FILE, 'utf8'));
json.J = {
  value: Object.fromEntries(PHASE_KEYS.map((k) => [k, J[k].value])),
  se: Object.fromEntries(PHASE_KEYS.map((k) => [k, J[k].se])),
  sum: Math.round(sum * 10) / 10,
  sumSe: Math.round(sumSe * 10) / 10,
  method: `season points per rating unit per phase: rank-10 template team (strength ${s10.toFixed(3)}, neutral tactic) in templateLeague('positions-j-league', tilt SD 0.08, chemistry 0.85), +${STEP} and -${STEP} on one phase, common random numbers (one stream per fixture and replay, seasonPoints crn; a single season-long stream desynchronises after the first match and gave SEs of about 4.4 per phase), ${REPS} replays per point (24 seasonPoints calls). SE from the paired per-replay differences. Sanity: 1 rating unit on all 12 phases is about 67 points (3.36 points per 0.1 net strength, net strength = 2 x mean phase rating).`,
  matches,
};
writeFileSync(FILE, JSON.stringify(json, null, 2) + '\n');
