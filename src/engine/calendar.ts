/**
 * 38-round calendar, mid-August to late May (docs/05 section 4): mostly weekly, three autumn
 * international breaks and one in March (14-day gaps), a December midweek, the festive run
 * (Boxing Day, then about 3 days, then about 3 days) and two later midweeks.
 */
import type { Round } from './model';
import type { Rng } from './rng';

/** Days of rest before each round (round 1 follows pre-season). Same calendar as research/rotation_lab.py. */
export const GAPS = [7, 7, 7, 14, 7, 7, 7, 14, 7, 7, 7, 14, 7, 3, 4, 7, 7, 6, 3, 3, 7, 7, 3, 4, 7, 7, 7, 7, 7, 14, 7, 7, 7, 7, 7, 3, 4, 7];
export const JANUARY_AFTER_ROUND = 19;

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Round 18 is Boxing Day; the rest of the calendar hangs off it (mid-August start). */
const BOXING_DAY_ROUND = 18;
function seasonStart(season: number): string {
  const year = 2026 + season - 1;
  const offset = GAPS.slice(1, BOXING_DAY_ROUND).reduce((a, b) => a + b, 0);
  return addDays(`${year}-12-26`, -offset);
}

/** Double round robin (circle method). Second half mirrors the first with venues swapped, in a new order. */
export function roundRobin(ids: string[], rng: Rng): [string, string][][] {
  const teams = rng.shuffle([...ids]);
  const n = teams.length;
  const rounds: [string, string][][] = [];
  const arr = [...teams];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      pairs.push(r % 2 === 0 === (i % 2 === 0) ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!);
  }
  const second = rng.shuffle(rounds.map((rd) => rd.map(([h, a]) => [a, h] as [string, string])));
  return [...rounds, ...second];
}

export function buildCalendar(season: number, ids: string[], rng: Rng): Round[] {
  const rr = roundRobin(ids, rng);
  let date = seasonStart(season);
  return rr.map((pairs, i) => {
    if (i > 0) date = addDays(date, GAPS[i]);
    return { round: i + 1, date, restDays: GAPS[i], fixtures: pairs.map(([home, away]) => ({ round: i + 1, home, away })) };
  });
}

/** Congested rounds: four or fewer days of rest. */
export function isCongested(r: Round): boolean {
  return r.restDays <= 4;
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
