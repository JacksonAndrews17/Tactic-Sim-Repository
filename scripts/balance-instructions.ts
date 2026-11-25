/**
 * Balance pass for the eight instructions and restart pressing, the research/balance_sliders.py way:
 * for a neutral squad (no profile tilt) in the template league, points(high end) - points(low end)
 * should be about 0 over a season. One coefficient per instruction is tuned by bisection with common
 * random numbers; the result and the final measured gap are written to
 * src/engine/calibration/instructions.json.
 *
 * Run: BALANCE_RUN=1 npx vite-node scripts/balance-instructions.ts [lever ...]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { NEUTRAL_TACTIC } from '../src/engine/archetypes';
import { COEFS, DEFAULT_INSTRUCTIONS, type InstructionCoefs, type Instructions, type RestartPress } from '../src/engine/instructions';
import { seasonPoints, strengthByRank, teamFromStrength, templateLeague } from '../src/engine/labs';
import type { EngineTactic } from '../src/engine/types';

const FILE = new URL('../src/engine/calibration/instructions.json', import.meta.url);

interface Lever {
  name: string;
  coef?: keyof InstructionCoefs;
  /** +1: raising the coefficient favours the high end. */
  sign?: 1 | -1;
  hi: Partial<Instructions>;
  lo: Partial<Instructions>;
  restartHi?: RestartPress;
  restartLo?: RestartPress;
  range?: [number, number];
  stepReps?: number;
}

export const LEVERS: Lever[] = [
  { name: 'buildUp', coef: 'bu_ret', sign: -1, hi: { buildUp: 0.85 }, lo: { buildUp: 0.15 }, range: [0, 1.5] },
  { name: 'patience', coef: 'pat_q', sign: 1, hi: { patience: 0.85 }, lo: { patience: 0.15 }, range: [0, 2] },
  { name: 'freedom', coef: 'cf_disc', sign: -1, hi: { freedom: 0.85 }, lo: { freedom: 0.15 }, range: [0, 0.6] },
  { name: 'overload', hi: { overload: 0.85 }, lo: { overload: 0.15 } },
  { name: 'trap', coef: 'trap_bite', sign: 1, hi: { trap: 0.85, trapSide: 'wide' }, lo: { trap: 0.15, trapSide: 'wide' }, range: [0, 1.5], stepReps: 1200 },
  { name: 'tackling', coef: 'tk_sp', sign: -1, hi: { tackling: 0.85 }, lo: { tackling: 0.15 }, range: [0, 3] },
  { name: 'crossEngage', coef: 'ce_cross', sign: 1, hi: { crossEngage: 0.85 }, lo: { crossEngage: 0.15 }, range: [0, 2] },
  { name: 'offsideTrap', coef: 'ot_fail', sign: -1, hi: { offsideTrap: true }, lo: { offsideTrap: false }, range: [0, 0.04], stepReps: 1200 },
  { name: 'restartPress', hi: {}, lo: {}, restartHi: { engagement: 0.85, line: 0.5, trap: 0 }, restartLo: { engagement: 0.15, line: 0.5, trap: 0 } },
];

export function leverTactic(ins: Partial<Instructions>, restart?: RestartPress): EngineTactic {
  return { ...NEUTRAL_TACTIC, ins: { ...DEFAULT_INSTRUCTIONS, ...ins }, restart: restart ?? null };
}

export function leverGap(l: Lever, reps: number, teams = league()): { hi: number; lo: number } {
  const s = strengthByRank()[9];
  const val = (ins: Partial<Instructions>, r?: RestartPress) =>
    seasonPoints(teamFromStrength(s, { tactic: leverTactic(ins, r) }), teams, { reps, seed: 'balance' }).points;
  return { hi: val(l.hi, l.restartHi), lo: val(l.lo, l.restartLo) };
}

let cached: ReturnType<typeof templateLeague>['teams'] | null = null;
export function league() {
  if (!cached) {
    cached = templateLeague('balance-league', { tiltSd: 0.08, chemSd: 0 }).teams;
    for (const t of cached) t.chemistry = 0.85;
  }
  return cached;
}

function main() {
  const only = process.argv.slice(2);
  const json = JSON.parse(readFileSync(FILE, 'utf8'));
  for (const l of LEVERS) {
    if (only.length && !only.includes(l.name)) continue;
    const t0 = Date.now();
    if (l.coef) {
      let [lo, hi] = l.range!;
      for (let it = 0; it < 9; it++) {
        const mid = (lo + hi) / 2;
        COEFS[l.coef] = mid;
        const g = leverGap(l, l.stepReps ?? 300);
        if ((g.hi - g.lo) * l.sign! > 0) hi = mid; else lo = mid;
      }
      COEFS[l.coef] = Math.round(((lo + hi) / 2) * 10000) / 10000;
    }
    const g = leverGap(l, 1200);
    const gap = Math.round((g.hi - g.lo) * 100) / 100;
    const entry = l.coef ? json.coefficients[l.coef] : null;
    if (entry) {
      entry.value = COEFS[l.coef!];
      entry.method = `balanced: bisection so a neutral squad scores the same at ${JSON.stringify(l.hi)} and ${JSON.stringify(l.lo)} (template league, rank-10 strength, 300 reps per step)`;
      entry.measured = `high ${g.hi.toFixed(2)} low ${g.lo.toFixed(2)} high minus low ${gap} points a season (1200 reps)`;
    }
    json.balance = json.balance ?? {};
    json.balance[l.name] = { coefficient: l.coef ?? null, value: l.coef ? COEFS[l.coef] : null, high: Number(g.hi.toFixed(2)), low: Number(g.lo.toFixed(2)), high_minus_low: gap };
    console.log(`${l.name.padEnd(13)} ${l.coef ? `${l.coef}=${COEFS[l.coef]}` : '(no coefficient)'} high ${g.hi.toFixed(2)} low ${g.lo.toFixed(2)} gap ${gap} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    writeFileSync(FILE, `${JSON.stringify(json, null, 2)}\n`);
  }
}

if (process.env.BALANCE_RUN) main();
