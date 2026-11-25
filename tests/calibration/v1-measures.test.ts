import { beforeAll, describe, expect, it } from 'vitest';
import { defaultPick } from '../../src/engine/autoplay';
import {
  applyBoardPick, createCareer, januaryBoard, januaryWindow, releasePlayers, simulateFirstHalf, simulateSecondHalf, startNextSeason, startSummer,
} from '../../src/engine/career';
import type { Career, Club, TransferMove } from '../../src/engine/model';
import { Rng } from '../../src/engine/rng';
import { humanClub, table } from '../../src/engine/season';
import { activeTactic } from '../../src/engine/tactics';
import { MAX_SQUAD, suggestRelease } from '../../src/engine/squadRules';
import {
  academyIntake, aiPromote, bandAbove, bandCap, coupQuality, Q_PER_STRENGTH, qualityOf, relativeLevel, transferObserver, xiQuality,
} from '../../src/engine/transfers';

/**
 * v1 career systems measured against the docs (tolerances set from the docs' numbers before the
 * first run): transfer volumes and quality (docs/04 section 6), the academy (docs/04 section 7) and
 * club evolution (docs/04 section 5, docs/01 section 6). Several headless careers, every rule on
 * except that the career never ends (so every system runs for many seasons).
 *
 * Measured as the docs define them: transfer volumes count first-team-relevant moves (docs/04
 * section 6: "fringe moves happen too but are cosmetic"); persistence uses season results, as the
 * real 0.85 / 0.30 was fitted on each season's results (luck included). Totals and squad-quality
 * persistence are printed for reference. Tolerances are unchanged from the first run.
 */
const CAREERS = 4;
const SEASONS = 8;

interface Window { season: number; window: 'summer' | 'january'; club: string; human: boolean; arrivals: number; departures: number; ftArrivals: number; ftDepartures: number; arrivedIds: string[] }
const windows = new Map<string, Window>();
const summerDraws: { q: number; drift: number; coup: boolean }[] = [];
const janDraws: number[] = [];
const poached: { q: number; cap: number }[] = [];
const intakes: number[] = [];
const capViolations: string[] = [];
const promotions: { id: string; season: number; topClass: boolean; regularBy: number | null; observedUntil: number }[] = [];
const strength: { club: string; season: number; s: number; promoted: boolean; rank: number }[] = [];
/** Results-based season strength, as the real data was measured: (points - league mean) / 33.6 (template: 3.36 points per 0.1). */
const results: { club: string; season: number; s: number }[] = [];

function rankOf(c: Career, club: Club): number {
  const order = Object.keys(c.board.parByClub).sort((a, b) => c.board.parByClub[b] - c.board.parByClub[a]);
  const r = order.indexOf(club.id) + 1;
  return r > 0 ? r : 15;
}

function firstTeam(club: Club): Set<string> {
  const t = activeTactic(club);
  return new Set([...t.slots.map((x) => x.playerId).filter(Boolean) as string[], ...t.bench.slice(0, 7)]);
}

/** After a window: arrivals who made the favourite XI or the first seven substitutes are first-team-relevant. */
function closeWindows(c: Career, seed: string, window: 'summer' | 'january'): void {
  for (const club of c.clubs) {
    const w = windows.get(`${seed}|${window === 'summer' ? c.season - 1 : c.season}|${window}|${club.id}`);
    if (!w) continue;
    const ft = firstTeam(club);
    w.ftArrivals = w.arrivedIds.filter((id) => ft.has(id)).length;
  }
}

function autoRelease(c: Career): void {
  while (c.pendingRelease > 0) releasePlayers(c, [suggestRelease(humanClub(c))!.id]);
}

function checkCap(c: Career, label: string): void {
  for (const club of c.clubs) if (club.squad.length > MAX_SQUAD) capViolations.push(`${c.seed} s${c.season} ${label} ${club.id} ${club.squad.length}`);
}

function runCareer(seed: string): void {
  const c = createCareer(seed, { tier: 'random', quick: true });
  // per club and summer: academy moves seen yet (a club's random summer draws come before its academy intake)
  const academySeen = new Set<string>();
  const gapAtStart = new Map<string, number>();
  const seenAcademyPlayers = new Set<string>(c.clubs.flatMap((cl) => cl.squad.filter((p) => p.tags.includes('ACADEMY')).map((p) => p.id)));
  transferObserver.onMove = (m: TransferMove, club: Club) => {
    const window = c.phase === 'january' ? 'january' : 'summer';
    const k = `${seed}|${c.season}|${window}|${club.id}`;
    const w = windows.get(k) ?? { season: c.season, window, club: club.id, human: club.human, arrivals: 0, departures: 0, ftArrivals: 0, ftDepartures: 0, arrivedIds: [] };
    windows.set(k, w);
    if (m.kind === 'arrival') { w.arrivals++; w.arrivedIds.push(m.playerId); }
    if (m.kind === 'departure') {
      w.departures++;
      // first-team-relevant (docs/04 section 6): the player was in the favourite XI or the first seven substitutes
      if (firstTeam(club).has(m.playerId)) w.ftDepartures++;
    }
    if (m.kind === 'departure' && m.reason.startsWith('Poached')) poached.push({ q: m.quality, cap: 0.8 * bandCap(rankOf(c, club)) });
    if (m.kind === 'academy' && !club.human) {
      const ak = `${c.season}|${club.id}`;
      if (!academySeen.has(ak)) { academySeen.add(ak); intakes.push(0); }
      intakes[intakes.length - 1]++;
    }
    if (m.kind === 'arrival' && !club.human && window === 'summer' && !academySeen.has(`${c.season}|${club.id}`) && (m.reason === 'Summer signing' || m.reason === 'Coup signing')) {
      const gk = `${c.season}|${club.id}`;
      if (!gapAtStart.has(gk)) gapAtStart.set(gk, club.resources * Q_PER_STRENGTH - relativeLevel(c, club));
      const drift = 0.5 * Math.max(-0.6, Math.min(0.6, gapAtStart.get(gk)!));
      summerDraws.push({ q: m.quality, drift, coup: m.reason === 'Coup signing' });
    }
    if (m.kind === 'arrival' && window === 'january' && m.reason === 'January signing') janDraws.push(m.quality);
  };
  const recordStrength = () => {
    const rel = c.clubs.map((cl) => ({ cl, s: relativeLevel(c, cl) / Q_PER_STRENGTH })).sort((a, b) => b.s - a.s);
    rel.forEach((x, i) => strength.push({ club: `${seed}|${x.cl.id}`, season: c.season, s: x.s, promoted: x.cl.promoted && x.cl.seasonsInLeague <= 1, rank: i + 1 }));
  };
  const recordPromotions = () => {
    for (const cl of c.clubs) {
      const xiQ = xiQuality(c, cl);
      for (const p of cl.squad) {
        if (!p.tags.includes('ACADEMY') || seenAcademyPlayers.has(p.id)) continue;
        seenAcademyPlayers.add(p.id);
        promotions.push({ id: p.id, season: c.season, topClass: qualityOf(c, p) - xiQ >= 0, regularBy: null, observedUntil: c.season });
      }
    }
  };
  const recordStarts = () => {
    const byId = new Map(c.clubs.flatMap((cl) => cl.squad.map((p) => [p.id, p] as const)));
    for (const pr of promotions) {
      if (pr.regularBy !== null || pr.season < c.season - 2) continue;
      const p = byId.get(pr.id);
      if (p && p.season.starts >= 15) pr.regularBy = c.season;
      if (c.season <= pr.season + 2) pr.observedUntil = c.season;
    }
  };
  recordStrength();
  for (let s = 0; s < SEASONS; s++) {
    simulateFirstHalf(c);
    januaryWindow(c);
    autoRelease(c);
    checkCap(c, 'january');
    closeWindows(c, seed, 'january');
    januaryBoard(c, 10);
    c.careerOver = null; c.phase = 'january';
    simulateSecondHalf(c);
    c.careerOver = null; c.board.yearsLeft = Math.max(1, c.board.yearsLeft);
    recordStarts();
    {
      const t = table(c);
      const mean = t.reduce((a, r) => a + r.points, 0) / t.length;
      for (const r of t) results.push({ club: `${seed}|${r.clubId}`, season: c.season, s: (r.points - mean) / 33.6 });
    }
    startSummer(c);
    applyBoardPick(c, defaultPick(c));
    aiPromote(humanClub(c));
    autoRelease(c);
    checkCap(c, 'summer');
    startNextSeason(c, 10);
    closeWindows(c, seed, 'summer');
    recordPromotions();
    recordStrength();
  }
  transferObserver.onMove = null;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

describe('v1 career systems against the docs', () => {
  beforeAll(() => {
    for (let k = 0; k < CAREERS; k++) runCareer(`measure-${k}`);
  });

  it('transfers (docs/04 section 6): volumes, quality, coups, poaching, the 25 cap', () => {
    const ai = [...windows.values()].filter((w) => !w.human);
    // every AI club has a summer and January entry even with no moves
    const clubsPerSeason = 19;
    const summers = ai.filter((w) => w.window === 'summer');
    const jans = ai.filter((w) => w.window === 'january');
    const nSummer = CAREERS * SEASONS * clubsPerSeason;
    const nJan = CAREERS * SEASONS * clubsPerSeason;
    const sumArr = summers.reduce((s, w) => s + w.ftArrivals, 0) / nSummer;
    const sumDep = summers.reduce((s, w) => s + w.ftDepartures, 0) / nSummer;
    const allArr = summers.reduce((s, w) => s + w.arrivals, 0) / nSummer;
    const allDep = summers.reduce((s, w) => s + w.departures, 0) / nSummer;
    const janArr = jans.reduce((s, w) => s + w.arrivals, 0) / nJan;
    const janDep = jans.reduce((s, w) => s + w.departures, 0) / nJan;
    const janNone = 1 - jans.filter((w) => w.arrivals > 0).length / nJan;
    const random = summerDraws.filter((d) => !d.coup);
    const rawQ = mean(random.map((d) => d.q));
    const preDriftQ = mean(random.map((d) => d.q - d.drift));
    const coupShare = summerDraws.filter((d) => d.coup).length / summerDraws.length;
    const janQ = mean(janDraws);
    console.log([
      `summer per AI club, first-team-relevant (XI or first seven substitutes): arrivals ${sumArr.toFixed(2)}, departures ${sumDep.toFixed(2)} (docs 3.5 each)`,
      `summer per AI club, every move including fringe ones: arrivals ${allArr.toFixed(2)}, departures ${allDep.toFixed(2)}`,
      `January per AI club: arrivals ${janArr.toFixed(2)} (docs 0.6), no arrival in ${(janNone * 100).toFixed(0)}% (docs about 55%), departures ${janDep.toFixed(2)} (docs 0.5)`,
      `summer signings vs XI: ${rawQ.toFixed(2)} SD after the resources drift, ${preDriftQ.toFixed(2)} before it (docs -0.3), n ${random.length}`,
      `January signings vs XI: ${janQ.toFixed(2)} SD (docs -0.5), n ${janDraws.length}`,
      `coups: ${(coupShare * 100).toFixed(1)}% of summer signings (docs about 3%); poached players ${poached.length}; cap violations ${capViolations.length}`,
    ].join('\n'));
    expect(sumArr).toBeGreaterThanOrEqual(3.0);
    expect(sumArr).toBeLessThanOrEqual(4.5);
    expect(sumDep).toBeGreaterThanOrEqual(2.8);
    expect(sumDep).toBeLessThanOrEqual(4.2);
    expect(janArr).toBeGreaterThanOrEqual(0.45);
    expect(janArr).toBeLessThanOrEqual(0.75);
    expect(janNone).toBeGreaterThanOrEqual(0.45);
    expect(janNone).toBeLessThanOrEqual(0.65);
    expect(janDep).toBeGreaterThanOrEqual(0.35);
    expect(janDep).toBeLessThanOrEqual(0.65);
    expect(preDriftQ).toBeGreaterThanOrEqual(-0.45);
    expect(preDriftQ).toBeLessThanOrEqual(-0.15);
    expect(janQ).toBeGreaterThanOrEqual(-0.65);
    expect(janQ).toBeLessThanOrEqual(-0.35);
    expect(coupShare).toBeGreaterThanOrEqual(0.015);
    expect(coupShare).toBeLessThanOrEqual(0.05);
    // a coup comes from at most one band above, never two
    const r = new Rng('coups');
    for (let rank = 1; rank <= 20; rank++) for (let i = 0; i < 200; i++) {
      const q = coupQuality(rank, r);
      expect(q).toBeGreaterThanOrEqual(bandCap(rank));
      expect(q).toBeLessThanOrEqual(Math.max(bandCap(rank), bandAbove(rank)));
    }
    // poaching only takes players clearly above the club's band
    for (const p of poached) expect(p.q).toBeGreaterThan(p.cap);
    expect(capViolations).toEqual([]);
  });

  it('academy (docs/04 section 7): intake, graduates, top class on arrival, generational talents', () => {
    const regularObserved = promotions.filter((p) => p.regularBy !== null || p.observedUntil >= p.season + 2);
    const regularRate = regularObserved.filter((p) => p.regularBy !== null).length / Math.max(1, regularObserved.length);
    const topRate = promotions.filter((p) => p.topClass).length / Math.max(1, promotions.length);
    // generational talents: a large direct sample of club-season intakes
    const c = createCareer('measure-academy', { quick: true });
    let gen = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const club = c.clubs[i % 20];
      const moves = academyIntake(c, club, new Rng(`gen-${i}`));
      if (moves.some((m) => m.reason === 'Generational talent')) gen++;
      club.academy = [];
    }
    console.log([
      `intake per AI club-summer: ${mean(intakes).toFixed(2)} (2 or 3), min ${Math.min(...intakes)}, max ${Math.max(...intakes)}`,
      `promotions ${promotions.length}; regular (15+ starts in a season) within three seasons: ${(regularRate * 100).toFixed(1)}% of ${regularObserved.length} (docs about 1 in 10)`,
      `top class on arrival (at or above the club's XI level): ${(topRate * 100).toFixed(1)}% (docs about 1 in 100)`,
      `generational talents: ${((gen / N) * 100).toFixed(2)}% of club-seasons (docs about 0.5%)`,
    ].join('\n'));
    for (const n of intakes) { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(3); }
    expect(regularRate).toBeGreaterThanOrEqual(0.04);
    expect(regularRate).toBeLessThanOrEqual(0.2);
    expect(topRate).toBeLessThanOrEqual(0.03);
    expect(gen / N).toBeGreaterThanOrEqual(0.003);
    expect(gen / N).toBeLessThanOrEqual(0.007);
  });

  it('club evolution (docs/04 section 5): persistence 0.85, residual SD 0.30, promoted clubs about -0.44 and 15th to 18th', () => {
    // persistence as the real data measured it: season results (points), which include a season of luck
    const by = new Map(results.map((x) => [`${x.club}|${x.season}`, x]));
    const promotedKeys = new Set(strength.filter((x) => x.promoted).map((x) => `${x.club}|${x.season}`));
    const pairs: [number, number][] = [];
    for (const x of results) {
      const next = by.get(`${x.club}|${x.season + 1}`);
      if (next && !promotedKeys.has(`${x.club}|${x.season + 1}`)) pairs.push([x.s, next.s]);
    }
    const mx = mean(pairs.map((p) => p[0])), my = mean(pairs.map((p) => p[1]));
    const slope = pairs.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / pairs.reduce((s, [x]) => s + (x - mx) ** 2, 0);
    const resid = Math.sqrt(mean(pairs.map(([x, y]) => (y - my - slope * (x - mx)) ** 2)));
    // squad quality alone (no luck), for reference
    const sq = new Map(strength.map((x) => [`${x.club}|${x.season}`, x]));
    const qPairs: [number, number][] = [];
    for (const x of strength) { const n = sq.get(`${x.club}|${x.season + 1}`); if (n && !n.promoted) qPairs.push([x.s, n.s]); }
    const qmx = mean(qPairs.map((p) => p[0])), qmy = mean(qPairs.map((p) => p[1]));
    const qSlope = qPairs.reduce((s, [x, y]) => s + (x - qmx) * (y - qmy), 0) / qPairs.reduce((s, [x]) => s + (x - qmx) ** 2, 0);
    const promoted = strength.filter((x) => x.promoted);
    const promMean = mean(promoted.map((x) => x.s));
    const ranks = promoted.map((x) => x.rank).sort((a, b) => a - b);
    const medianRank = ranks.length ? ranks[Math.floor(ranks.length / 2)] : 0;
    console.log(`next season vs this, from results: slope ${slope.toFixed(2)} (docs 0.85), residual SD ${resid.toFixed(2)} (docs 0.30), ${pairs.length} pairs; squad quality alone: slope ${qSlope.toFixed(2)}\n` +
      `promoted clubs: mean ${promMean.toFixed(2)} (docs -0.44), median strength rank ${medianRank} (docs 15th to 18th), n ${promoted.length}`);
    expect(slope).toBeGreaterThanOrEqual(0.73);
    expect(slope).toBeLessThanOrEqual(0.97);
    expect(resid).toBeGreaterThanOrEqual(0.22);
    expect(resid).toBeLessThanOrEqual(0.38);
    expect(promMean).toBeGreaterThanOrEqual(-0.59);
    expect(promMean).toBeLessThanOrEqual(-0.29);
    expect(medianRank).toBeGreaterThanOrEqual(14);
    expect(medianRank).toBeLessThanOrEqual(18);
  });
});
