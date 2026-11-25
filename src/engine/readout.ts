/**
 * The tactic readout (docs/02 section 7): phase ratings vs league average for your eleven in this
 * tactic, risk flags in plain language from the engine's own terms, physical load, familiarity, the
 * January change cost, and one line per situational slider from the same fit and instability terms.
 * Deliberately qualitative where a number would allow brute-force testing (no friendlies).
 */
import januaryLab from './calibration/january_lab.json';
import { familiarityAfter, playerFamiliarity, teamFamiliarity } from './familiarity';
import type { Norm } from './league';
import type { Club, Tactic } from './model';
import { ATTR_LABEL, type Player } from './players';
import { PARAMS } from './params';
import { phaseRatings, slotFactor } from './ratings';
import { COVERAGE_TERMS, tacticGeometry } from './positions';
import { modeInstability, PROTECT_TARGET, PUSH_TARGET, sliderArray, tacticalLoad } from './situational';
import { tacticDistance, xiEntries } from './tactics';
import type { PhaseKey, PhaseRatings, Sliders } from './types';
import { instructionFit, withDefaults, type InstructionKey } from './instructions';
import { ATT_KEYS, DEF_KEYS, PHASE_KEYS } from './types';

export const PHASE_LABEL: Record<PhaseKey, string> = {
  BU: 'Build-up', PG: 'Progression', CR: 'Chance creation', FN: 'Finishing', TR: 'Transitions', SP: 'Set pieces',
  PR: 'Pressing', MB: 'Mid-block', BX: 'Box defence', GK: 'Goalkeeping', RD: 'Rest defence', SD: 'Set-piece defence',
};

export interface RiskFlag {
  level: 'warn' | 'info';
  text: string;
}

export interface SituationLine {
  key: 'lead' | 'trail' | 'level';
  text: string;
  verdict: 'helps' | 'hurts' | 'neutral';
}

/** A phase whose custom positions leave its zone thinner than any preset does (the coverage penalty's term). */
export interface CoverageGap {
  phase: PhaseKey;
  /** Shortfall in average slots against the anchor preset: (T_k - D_k) / wbar_k. */
  short: number;
}

export interface Readout {
  ratings: PhaseRatings;
  restDefence: number;
  /** Coverage shortfalls of custom positions (empty at the presets). */
  coverage: CoverageGap[];
  flags: RiskFlag[];
  load: number;
  loadCost: number; // approximate points a season through fatigue
  familiarity: number;
  situations: SituationLine[];
  january?: { distance: number; familiarityAfter: number; pointsCost: number };
}

/** January lab: points lost over the run-in by tactic distance (pure familiarity cost). */
export function januaryPointsCost(distance: number): number {
  const pts: [number, number][] = [[0, 0], [0.1, -januaryLab['pure cost, distance 0.1'].points], [0.25, -januaryLab['pure cost, distance 0.25'].points],
    [0.5, -januaryLab['pure cost, distance 0.5'].points], [0.75, -januaryLab['pure cost, distance 0.75'].points], [1.0, -januaryLab['pure cost, distance 1.0'].points]];
  const d = Math.max(0, Math.min(1, distance));
  for (let i = 1; i < pts.length; i++) {
    if (d <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return Math.max(0, y0 + ((d - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return pts[pts.length - 1][1];
}

function profile(r: PhaseRatings): PhaseRatings {
  const out = {} as PhaseRatings;
  const ma = ATT_KEYS.reduce((s, k) => s + r[k], 0) / 6;
  const md = DEF_KEYS.reduce((s, k) => s + r[k], 0) / 6;
  for (const k of ATT_KEYS) out[k] = r[k] - ma;
  for (const k of DEF_KEYS) out[k] = r[k] - md;
  return out;
}

function avgAttr(ps: Player[], k: keyof Player['attrs']): number {
  return ps.length ? ps.reduce((s, p) => s + p.attrs[k], 0) / ps.length : 10;
}

export function riskFlags(t: Tactic, xi: ReturnType<typeof xiEntries>, r: PhaseRatings, squadStamina: number): RiskFlag[] {
  const s = t.sliders;
  const flags: RiskFlag[] = [];
  const pr = profile(r);
  const pct = (x: number) => Math.round(x * 100);
  const cbs = xi.filter((e) => e.oopPos === 'CB').map((e) => e.player);
  if (s.engagement - s.line > 0.15) flags.push({ level: 'warn', text: `Disconnected block: press ${pct(s.engagement)} with line ${pct(s.line)}. The press loses its bite and the space between the lines opens.` });
  if (s.line > 0.6 && (pr.RD < -0.03 || avgAttr(cbs, 'pace') < 12)) flags.push({ level: 'warn', text: `Slow centre-backs for this line height (average pace ${avgAttr(cbs, 'pace').toFixed(0)}): balls in behind will hurt.` });
  const load = tacticalLoad(sliderArray(s));
  if (load > 0.15 && squadStamina < 14.5) flags.push({ level: 'warn', text: `Press load high for this squad's stamina (average ${squadStamina.toFixed(1)}): expect tired legs late on and more rotation.` });
  if (s.directness < 0.35 && pr.BU < -0.03) flags.push({ level: 'warn', text: 'Patient build-up without the passers for it: short play will be pressed into turnovers.' });
  if (s.directness > 0.65 && pr.TR < -0.03) flags.push({ level: 'warn', text: 'Direct play without pace up front: long balls will come straight back.' });
  if (s.width > 0.65 && pr.CR < -0.03) flags.push({ level: 'info', text: 'Wide play leans on crossing and aerial threat, which this eleven lacks: more chances, but poor ones.' });
  if (s.width < 0.35) flags.push({ level: 'info', text: 'Narrow attacks struggle against a deep block; they help progression through the middle.' });
  if (s.counterpress > 0.65 && pr.PR < -0.03) flags.push({ level: 'warn', text: 'Counter-pressing without the pressers: when it is bypassed, counters get more dangerous.' });
  if (s.line < 0.35 && pr.BX + pr.MB < -0.04) flags.push({ level: 'warn', text: 'A deep block only works if the box defenders and midfield screen are good. This eleven is weaker there than elsewhere.' });
  const rd = tacticGeometry(t).restDefence;
  if (rd <= 2 && pr.RD < 0) flags.push({ level: 'warn', text: `Only ${fmtCount(rd)} behind the ball in possession and a thin rest defence: you will be countered.` });
  for (const g of coverageGaps(t)) {
    flags.push({ level: g.short >= 0.5 ? 'warn' : 'info', text: `${PHASE_LABEL[g.phase]} is thinly covered: your positions leave about ${fmtCount(g.short)} players' worth of that zone empty compared with your preset shape.` });
  }
  for (const e of xi) {
    const f = slotFactor(e.player, e.ipPos, e.oopPos);
    if (f < 0.88) flags.push({ level: 'info', text: `${e.player.name} is out of position at ${e.oopPos}${e.ipPos !== e.oopPos ? ` / ${e.ipPos}` : ''}.` });
  }
  if (xi.length < 11) flags.push({ level: 'warn', text: `Only ${xi.length} of 11 slots filled.` });
  flags.push(...instructionFlags(t, xi, r));
  return flags;
}

/** Risk flags for the eight instructions and restart pressing, from the engine's own fit terms. */
export function instructionFlags(t: Tactic, xi: ReturnType<typeof xiEntries>, r: PhaseRatings): RiskFlag[] {
  const ins = withDefaults(t.instructions);
  const f = xi.length >= 11 ? instructionFit(xi) : null;
  const pr = profile(r);
  const flags: RiskFlag[] = [];
  const pct = (x: number) => Math.round(x * 100);
  const cbs = xi.filter((e) => e.oopPos === 'CB').map((e) => e.player);
  if (ins.offsideTrap) {
    const pace = avgAttr(cbs, 'pace'), conc = avgAttr(cbs, 'concentration');
    if (pace < 12 || conc < 12 || (f && f.concentration < -0.02)) flags.push({ level: 'warn', text: `Offside trap with centre-backs averaging pace ${pace.toFixed(0)} and concentration ${conc.toFixed(0)}: when it fails, it fails badly.` });
    else flags.push({ level: 'info', text: 'Offside trap: fewer balls in behind, but every mistimed step leaves a one-on-one. Chemistry in the back line matters.' });
  }
  if (f && ins.buildUp < 0.35 && f.buildUp < -0.02) flags.push({ level: 'warn', text: 'Playing through the press without a ball-playing keeper and centre-backs: expect turnovers in your own third.' });
  if (f && ins.patience > 0.65 && pr.FN < -0.03) flags.push({ level: 'info', text: 'Working it into the box suits good finishers; this eleven finishes worse than it creates.' });
  if (f && ins.patience < 0.35 && f.shooting < -0.02) flags.push({ level: 'info', text: 'Shooting early without long-range shooters: lots of shots, few good ones.' });
  if (f && ins.freedom > 0.65 && f.flair < -0.02) flags.push({ level: 'warn', text: 'Expressive play without flair: more variance, but no better chances on average.' });
  if (f && Math.abs(ins.overload - 0.5) > 0.15) {
    const right = ins.overload > 0.5;
    if ((right ? f.rightAtt - f.leftAtt : f.leftAtt - f.rightAtt) < -0.02) flags.push({ level: 'warn', text: `Overloading the ${right ? 'right' : 'left'} flank, but your ${right ? 'left' : 'right'} side has the better wide players.` });
  }
  if (ins.trap > 0.3 && pr.PR < -0.03) flags.push({ level: 'warn', text: `Pressing trap ${pct(ins.trap)} without strong pressers: the trap opens space ${ins.trapSide === 'wide' ? 'out wide' : 'inside'} without winning the ball.` });
  if (f && ins.tackling > 0.65 && f.tackling < -0.02) flags.push({ level: 'warn', text: 'Aggressive tackling with poor tacklers: more fouls and set pieces conceded than balls won.' });
  if (f && ins.crossEngage > 0.65 && f.wideWork < -0.02) flags.push({ level: 'info', text: 'Contesting crosses needs hard-working wide players; yours leave space inside without stopping the cross.' });
  if (t.restartPress && t.restartPress.engagement - t.restartPress.line > 0.15) flags.push({ level: 'warn', text: `Disconnected restart press: engagement ${pct(t.restartPress.engagement)} with line ${pct(t.restartPress.line)} on goal kicks.` });
  return flags;
}

/** One-line trade-off per instruction (shown under each control). */
export function instructionTradeoff(key: InstructionKey | 'restart', t: Tactic): string {
  const ins = withDefaults(t.instructions);
  const v = (x: number) => Math.round(x * 100);
  switch (key) {
    case 'buildUp': return ins.buildUp < 0.5 ? `Build-up route ${v(ins.buildUp)}: keeps the ball from goal kicks if your keeper and centre-backs can pass (+), invites the press (-)` : `Build-up route ${v(ins.buildUp)}: goes over the press (+), gives the ball away more in your own third (-)`;
    case 'patience': return ins.patience < 0.5 ? `Patience ${v(ins.patience)}: more shots, rewards long-range shooters (+), lower-quality chances (-)` : `Patience ${v(ins.patience)}: better chances that suit good finishers (+), fewer shots (-)`;
    case 'freedom': return ins.freedom < 0.5 ? `Creative freedom ${v(ins.freedom)}: more organised build-up and progression (+), no moments of magic (-)` : `Creative freedom ${v(ins.freedom)}: flair players create better chances and the spread widens (+), less predictable for you too (-)`;
    case 'overload': return Math.abs(ins.overload - 0.5) < 0.03 ? 'Overload side balanced: no flank bias.' : `Overload ${ins.overload > 0.5 ? 'right' : 'left'} ${v(Math.abs(ins.overload - 0.5) * 2)}: pays when your wide players on that side beat the opponent's weaker side (+), predictable otherwise (-)`;
    case 'trap': return ins.trap <= 0.02 ? 'Pressing trap off: the press has no preferred zone.' : `Pressing trap ${v(ins.trap)}, forcing ${ins.trapSide}: more bite in the press (+), opens space ${ins.trapSide === 'wide' ? 'out wide' : 'through the middle'} (-)`;
    case 'tackling': return ins.tackling < 0.5 ? `Tackling ${v(ins.tackling)}: fewer fouls and set pieces conceded (+), fewer balls won (-)` : `Tackling ${v(ins.tackling)}: more regains (+), more fouls, cards and set pieces conceded (-)`;
    case 'crossEngage': return ins.crossEngage < 0.5 ? `Cross engagement ${v(ins.crossEngage)}: holds the shape inside (+), allows more crosses (-)` : `Cross engagement ${v(ins.crossEngage)}: fewer crosses allowed if your wide players work (+), more space inside (-)`;
    case 'offsideTrap': return ins.offsideTrap ? 'Offside trap on: cuts some through balls (+), a mistimed step gives up a one-on-one (-)' : 'Offside trap off: the line drops with runners.';
    case 'restart': return t.restartPress ? `Restarts from deep: engagement ${v(t.restartPress.engagement)}, line ${v(t.restartPress.line)}. About a quarter of the opponent's build-ups start from goal kicks and other deep restarts.` : 'Restarts from deep use your normal out-of-possession settings.';
  }
  return '';
}

/** One line per situational slider, from the deep-block fit, pressing profile and instability terms. */
export function situationLines(t: Tactic, r: PhaseRatings): SituationLine[] {
  const base = sliderArray(t.sliders);
  const pr = profile(r);
  const st = t.situational;
  const fit = PARAMS.fit;
  const blockFit = PARAMS.low_block_fit * fit * 0.5 * (pr.BX + pr.MB);
  const lines: SituationLine[] = [];
  const from = (m: number) => `from ${m} minutes`;
  // leading
  if (st.leadMode < -0.05) {
    const inst = modeInstability(base, PROTECT_TARGET, -st.leadMode, PARAMS);
    const net = blockFit - inst * 1.2 + (0.5 - t.sliders.engagement) * 0.1;
    const box = pr.BX + pr.MB >= 0 ? 'Your box defending and screen are a strength of this eleven' : 'Your box defending is below your squad\'s level';
    const style = t.sliders.engagement > 0.6 ? 'your normal style is a high press' : t.sliders.engagement < 0.4 ? 'you already defend deep' : 'you normally defend in a mid block';
    lines.push(net > 0.02
      ? { key: 'lead', verdict: 'helps', text: `${box} and ${style}. Sitting deep ${from(st.leadFrom)} should help you hold leads.` }
      : net < -0.02
        ? { key: 'lead', verdict: 'hurts', text: `${box} and ${style}. Sitting deep ${from(st.leadFrom)} will likely concede more than continuing to play your way.` }
        : { key: 'lead', verdict: 'neutral', text: `${box} and ${style}. Protecting ${from(st.leadFrom)} is roughly neutral for this squad.` });
  } else if (st.leadMode > 0.05) {
    const inst = modeInstability(base, PUSH_TARGET, st.leadMode, PARAMS);
    lines.push({ key: 'lead', verdict: pr.RD < 0 || inst > 0.1 ? 'hurts' : 'neutral', text: `Pushing for more when ahead ${from(st.leadFrom)} adds chances, but counters against you get more dangerous${pr.RD < 0 ? ' and your rest defence is thin' : ''}.` });
  } else {
    lines.push({ key: 'lead', verdict: 'neutral', text: `When leading you keep playing your way: no change in risk.` });
  }
  // trailing
  if (st.trailMode > 0.05) {
    const inst = modeInstability(base, PUSH_TARGET, st.trailMode, PARAMS);
    const attack = pr.CR + pr.FN + pr.PR;
    lines.push(attack > 0.02 && inst < 0.12
      ? { key: 'trail', verdict: 'helps', text: `Your attack and press suit chasing a game: going for it ${from(st.trailFrom)} should claw back points.` }
      : inst >= 0.12
        ? { key: 'trail', verdict: 'neutral', text: `All-out attack ${from(st.trailFrom)} is a long way from how you normally play, so the side gets disorganised as it chases.` }
        : { key: 'trail', verdict: 'neutral', text: `Chasing ${from(st.trailFrom)} adds chances at both ends; this squad's attack is not its strength, so expect little net gain.` });
  } else {
    lines.push({ key: 'trail', verdict: 'neutral', text: 'When trailing you stay patient: fewer late chances, fewer counters conceded.' });
  }
  // level
  if (Math.abs(st.levelMode) <= 0.05) lines.push({ key: 'level', verdict: 'neutral', text: 'When level you keep playing your way.' });
  else if (st.levelMode < 0) lines.push({ key: 'level', verdict: blockFit > 0 ? 'neutral' : 'hurts', text: `Settling for the point ${from(st.levelFrom)} ${blockFit > 0 ? 'suits a side that defends its box well' : 'asks a shaky box defence to hold out'}.` });
  else lines.push({ key: 'level', verdict: pr.RD < 0 ? 'hurts' : 'neutral', text: `Going for the win ${from(st.levelFrom)} trades counter risk for late chances${pr.RD < 0 ? ', and your rest defence is thin' : ''}.` });
  return lines;
}

/** Whole numbers as they are, anything else to one decimal. */
export function fmtCount(x: number): string {
  return Math.abs(x - Math.round(x)) < 1e-9 ? String(Math.round(x)) : x.toFixed(1);
}

/** Coverage shortfalls of a tactic's custom positions, largest first (none at the presets). */
export function coverageGaps(t: Tactic): CoverageGap[] {
  const g = tacticGeometry(t);
  if (!g.coverage || !g.penalty || !g.threshold) return [];
  const { wbar } = COVERAGE_TERMS;
  return PHASE_KEYS.filter((k) => g.penalty![k] > 0).map((k) => ({ phase: k, short: (g.threshold![k] - g.coverage![k]) / wbar[k] })).sort((a, b) => b.short - a.short);
}

export function buildReadout(club: Club, t: Tactic, norm: Norm, saved?: Tactic): Readout {
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const xi = xiEntries(t, byId);
  const ip = tacticGeometry(t);
  const ratings = xi.length ? phaseRatings(xi.map((e) => ({ ...e, condition: 100 })), t.setPieces, ip, norm) : (Object.fromEntries(PHASE_KEYS.map((k) => [k, -1])) as PhaseRatings);
  const players = xi.map((e) => e.player);
  const stamina = avgAttr(players, 'stamina');
  const load = tacticalLoad(sliderArray(t.sliders));
  const out: Readout = {
    ratings,
    restDefence: ip.restDefence,
    coverage: coverageGaps(t),
    flags: riskFlags(t, xi, ratings, stamina),
    load,
    loadCost: 5.5 * load,
    familiarity: teamFamiliarity(players, t.id),
    situations: situationLines(t, ratings),
  };
  if (saved) {
    const d = tacticDistance(saved, t);
    const fam = players.length ? players.reduce((s, p) => s + familiarityAfter(playerFamiliarity(p, saved.id), d), 0) / players.length : 0;
    out.january = { distance: d, familiarityAfter: fam, pointsCost: januaryPointsCost(d) };
  }
  return out;
}

/** League-average slider and instruction values (the AI clubs' tactics), for the marker on each control. */
export function leagueAverageSliders(clubs: Club[]): Record<string, number> {
  const ai = clubs.filter((c) => !c.human && c.tactics.length);
  const out: Record<string, number> = { directness: 0, tempo: 0, width: 0, engagement: 0, line: 0, counterpress: 0, buildUp: 0, patience: 0, freedom: 0, overload: 0, trap: 0, tackling: 0, crossEngage: 0 };
  for (const c of ai) {
    const t = c.tactics[0];
    const ins = withDefaults(t.instructions) as unknown as Record<string, number>;
    for (const k of Object.keys(out)) out[k] += ((k in t.sliders ? t.sliders[k as keyof Sliders] : ins[k]) ?? 0) / ai.length;
  }
  return out;
}

/** One-line trade-off per slider (shown on hover and focus). */
export function sliderTradeoff(key: keyof Sliders, value: number, club: Club): string {
  const v = Math.round(value * 100);
  const t = club.tactics[0];
  const xi = t ? t.slots.map((s) => club.squad.find((p) => p.id === s.playerId)).filter(Boolean) as Player[] : [];
  const pace = avgAttr(xi.filter((p) => ['CB'].includes(p.primary)), 'pace');
  switch (key) {
    case 'directness': return value < 0.5 ? `Directness ${v}: keeps the ball under pressure (+), slower attacks and needs good passers (-)` : `Directness ${v}: bypasses the press and runs in behind high lines (+), gives the ball away more (-)`;
    case 'tempo': return value < 0.5 ? `Tempo ${v}: fewer sequences for both sides, more control (+), lets a block settle (-)` : `Tempo ${v}: unsettles a block if your players can execute (+), less retention and more fatigue (-)`;
    case 'width': return value < 0.5 ? `Width ${v}: better chances through the middle, helps progression (+), struggles against a deep block (-)` : `Width ${v}: more final-third entries and corners (+), lower-quality crossing chances (-)`;
    case 'engagement': return value < 0.5 ? `Line of engagement ${v}: saves legs and protects the box (+), concedes territory and build-up (-)` : `Line of engagement ${v}: more high turnovers won (+), costs stamina and leaves space behind a beaten press (-)`;
    case 'line': return value < 0.5 ? `Line height ${v}: crowds the box (+), concedes territory and invites pressure (-)` : `Line height ${v}: compresses midfield (+), exposed to balls in behind given your centre-backs' pace ${pace.toFixed(0)} (-)`;
    case 'counterpress': return value < 0.5 ? `Defensive transition ${v}: regroup into shape, fewer counters from a bypassed press (+), fewer instant regains (-)` : `Defensive transition ${v}: wins balls back instantly (+), a bypassed counter-press leaves a dangerous counter (-)`;
  }
  return '';
}

export { ATTR_LABEL };
