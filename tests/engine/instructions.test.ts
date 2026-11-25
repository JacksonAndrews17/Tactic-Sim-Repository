import { describe, expect, it } from 'vitest';
import { NEUTRAL_TACTIC } from '../../src/engine/archetypes';
import { DEFAULT_INSTRUCTIONS, ZERO_FIT, type InstructionFit, type Instructions, type RestartPress } from '../../src/engine/instructions';
import { teamFromStrength } from '../../src/engine/labs';
import { emptyStats, simulateMatch } from '../../src/engine/match';
import { Rng } from '../../src/engine/rng';
import { applySituationalSubs } from '../../src/engine/season';
import type { MatchSelection } from '../../src/engine/selection';
import type { EngineTeam, TeamMatchStats } from '../../src/engine/types';
import type { Player } from '../../src/engine/players';

/** Direction of every instruction's effect, on equal teams, home and away, common random numbers. */
const N = 3000;
type Agg = TeamMatchStats & { xgPerShotSq: number; openShots: number; against: TeamMatchStats };

function team(ins: Partial<Instructions> = {}, fit: Partial<InstructionFit> = {}, restart: RestartPress | null = null, tactic: Partial<typeof NEUTRAL_TACTIC> = {}): EngineTeam {
  const t = teamFromStrength(0, { tactic: { ...NEUTRAL_TACTIC, ...tactic, ins: { ...DEFAULT_INSTRUCTIONS, ...ins }, restart } });
  t.fit = { ...ZERO_FIT, ...fit };
  return t;
}

function run(me: EngineTeam, opp: EngineTeam = team(), seed = 'dir'): Agg {
  const rng = new Rng(seed);
  const agg = { ...emptyStats(), xgPerShotSq: 0, openShots: 0, against: emptyStats() } as Agg;
  for (let i = 0; i < N; i++) {
    const home = i % 2 === 0;
    const m = home ? simulateMatch(me, opp, rng, undefined, { detail: true }) : simulateMatch(opp, me, rng, undefined, { detail: true });
    const k = home ? 0 : 1;
    for (const [key, v] of Object.entries(m.stats[k])) (agg as unknown as Record<string, number>)[key] += v as number;
    for (const [key, v] of Object.entries(m.stats[1 - k])) (agg.against as unknown as Record<string, number>)[key] += v as number;
    for (const e of m.shotEvents) if (e.team === k && e.type === 'open') { agg.xgPerShotSq += e.xg * e.xg; agg.openShots++; }
  }
  return agg;
}

describe('instruction directions', () => {
  it('build-up route: through the press keeps the ball better than over it with good passers at the back', () => {
    const fit = { buildUp: 0.2 };
    const through = run(team({ buildUp: 0.1 }, fit), team({}, {}, null, { engagement: 0.85, line: 0.85 }));
    const over = run(team({ buildUp: 0.9 }, fit), team({}, {}, null, { engagement: 0.85, line: 0.85 }));
    expect(through.pastBuildUp / through.sequences).toBeGreaterThan(over.pastBuildUp / over.sequences);
  });

  it('patience: working it into the box means fewer, better shots', () => {
    const early = run(team({ patience: 0.1 })), patient = run(team({ patience: 0.9 }));
    expect(patient.shots).toBeLessThan(early.shots);
    expect(patient.openPlayXg / patient.openShots).toBeGreaterThan(early.openPlayXg / early.openShots);
  });

  it('creative freedom: expressive widens the spread of chance quality', () => {
    const disc = run(team({ freedom: 0.5 })), expr = run(team({ freedom: 1 }));
    const sd = (a: Agg) => Math.sqrt(Math.max(0, a.xgPerShotSq / a.openShots - (a.openPlayXg / a.openShots) ** 2));
    expect(sd(expr)).toBeGreaterThan(sd(disc) * 1.2 + 0.005);
  });

  it('overload side: attacking the flank with the better wide players creates more', () => {
    const fit = { rightAtt: 0.15, leftAtt: -0.15 };
    const right = run(team({ overload: 1 }, fit)), left = run(team({ overload: 0 }, fit));
    expect(right.xg).toBeGreaterThan(left.xg);
  });

  it('pressing trap: more high turnovers won', () => {
    const off = run(team({ trap: 0 })), on = run(team({ trap: 0.9 }));
    expect(on.highTurnoversWon).toBeGreaterThan(off.highTurnoversWon);
  });

  it('tackling: aggressive wins more balls but commits more fouls and concedes more set pieces', () => {
    const soft = run(team({ tackling: 0.1 })), hard = run(team({ tackling: 0.9 }));
    expect(hard.fouls).toBeGreaterThan(soft.fouls);
    expect(hard.setPiecesConceded).toBeGreaterThan(soft.setPiecesConceded);
    // regains: the opponent gets through its build-up and progression less often
    expect(hard.against.pastProgression / hard.against.sequences).toBeLessThan(soft.against.pastProgression / soft.against.sequences);
  });

  it('cross engagement: contesting allows fewer crosses', () => {
    const hold = run(team({ crossEngage: 0.1 })), contest = run(team({ crossEngage: 0.9 }));
    expect(contest.crossesFaced).toBeLessThan(hold.crossesFaced);
  });

  it('offside trap: cuts open-play shots, but gets beaten for one-on-ones', () => {
    const off = run(team({ offsideTrap: false })), on = run(team({ offsideTrap: true }));
    expect(off.trapBeaten).toBe(0);
    expect(on.trapBeaten).toBeGreaterThan(0);
    expect(on.against.shots - on.trapBeaten).toBeLessThan(off.against.shots);
  });
});

describe('phase-specific pressing', () => {
  it('identical restart settings reproduce the single-setting results exactly', () => {
    const base = team({}, {}, null, { engagement: 0.7, line: 0.6 });
    const same = team({}, {}, { engagement: 0.7, line: 0.6, trap: 0 }, { engagement: 0.7, line: 0.6 });
    const opp = team({}, {}, null, { directness: 0.3 });
    const r1 = new Rng('same'), r2 = new Rng('same');
    for (let i = 0; i < 500; i++) {
      const a = simulateMatch(base, opp, r1, undefined, { detail: true });
      const b = simulateMatch(same, opp, r2, undefined, { detail: true });
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    }
  });

  it('pressing only on restarts raises high turnovers won from restarts', () => {
    const none = run(team({}, {}, null, { engagement: 0.3, line: 0.4 }));
    const restart = run(team({}, {}, { engagement: 0.95, line: 0.8, trap: 0 }, { engagement: 0.3, line: 0.4 }));
    expect(none.highTurnoversFromRestarts).toBe(0);
    expect(restart.highTurnoversFromRestarts).toBeGreaterThan(0.1 * N);
    expect(restart.highTurnoversWon).toBeGreaterThan(none.highTurnoversWon);
  });
});

describe('situational substitutions', () => {
  const p = (id: string, primary: Player['primary']) => ({ id, name: id, primary } as Player);
  const xi = [p('gk', 'GK'), p('lb', 'FBL'), p('cb1', 'CB'), p('cb2', 'CB'), p('rb', 'FBR'), p('dm', 'DM'), p('cm', 'CM'), p('lw', 'WL'), p('rw', 'WR'), p('am', 'AM'), p('st', 'ST')];
  // nine named substitutes: five planned changes leave four free (a defender, a midfielder, two attackers)
  const bench = [p('b-cb', 'CB'), p('b-dm', 'DM'), p('b-st', 'ST'), p('b-wl', 'WL'), p('b-cm', 'CM'), p('b-gk', 'GK'), p('b-fb', 'FBR'), p('b-st2', 'ST'), p('b-wr', 'WR')];
  const planned = () => ({
    xi, bench, entries: [], rested: [], tactic: null,
    subs: [
      { minute: 62, slot: 7, off: xi[7], on: bench[3], reason: 'tired' }, { minute: 64, slot: 6, off: xi[6], on: bench[4], reason: 'tired' },
      { minute: 72, slot: 1, off: xi[1], on: bench[0], reason: 'tired' }, { minute: 74, slot: 8, off: xi[8], on: bench[2], reason: 'tired' },
      { minute: 83, slot: 9, off: xi[9], on: bench[1], reason: 'tired' },
    ],
  }) as unknown as MatchSelection;

  it('a protecting side brings on a defensive player for an attacker, within the five changes', () => {
    const sel = planned();
    applySituationalSubs(sel, [{ minute: 61, kind: 'protect' }, { minute: 71, kind: 'protect' }]);
    expect(sel.subs.length).toBe(5);
    const sit = sel.subs.filter((s) => s.reason === 'protect');
    expect(sit.length).toBeGreaterThanOrEqual(1);
    for (const s of sit) {
      expect(['CB', 'FBL', 'FBR', 'WBL', 'WBR', 'DM']).toContain(s.on.primary);
      expect(['ST', 'AM', 'WL', 'WR', 'CM']).toContain(s.off.primary);
    }
    expect(new Set(sel.subs.map((s) => s.slot)).size).toBe(5);
    expect(new Set(sel.subs.map((s) => s.on.id)).size).toBe(5);
  });

  it('a chasing side brings on an attacker for a defender', () => {
    const sel = planned();
    applySituationalSubs(sel, [{ minute: 71, kind: 'push' }]);
    const sit = sel.subs.filter((s) => s.reason === 'push');
    expect(sit.length).toBe(1);
    expect(['ST', 'AM', 'WL', 'WR']).toContain(sit[0].on.primary);
    expect(['DM', 'CB', 'FBL', 'FBR']).toContain(sit[0].off.primary);
    expect(sel.subs.length).toBe(5);
  });

  it('the engine makes them only in the mode, at most one per window, never beyond the planned changes', () => {
    const me = team({}, {}, null, { leadMode: -1, leadFrom: 60, trailMode: 0 });
    me.situSubs = { protect: 0.04, push: 0.04, max: 2 };
    const rng = new Rng('subs');
    let seen = 0;
    for (let i = 0; i < 400; i++) {
      const m = simulateMatch(me, team(), rng);
      const mine = m.situationalSubs.filter((e) => e.team === 0);
      expect(mine.length).toBeLessThanOrEqual(2);
      for (const e of mine) expect(e.kind).toBe('protect');
      seen += mine.length;
    }
    expect(seen).toBeGreaterThan(0);
  });
});
