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
import { getShape, restDefenceCount } from './shapes';
import { modeInstability, PROTECT_TARGET, PUSH_TARGET, sliderArray, tacticalLoad } from './situational';
import { tacticDistance, xiEntries } from './tactics';
import type { PhaseKey, PhaseRatings, Sliders } from './types';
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

export interface Readout {
  ratings: PhaseRatings;
  restDefence: number;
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
  const rd = restDefenceCount(getShape(t.ipShape, 'ip'));
  if (rd <= 2 && pr.RD < 0) flags.push({ level: 'warn', text: `Only ${rd} behind the ball in possession and a thin rest defence: you will be countered.` });
  for (const e of xi) {
    const f = slotFactor(e.player, e.ipPos, e.oopPos);
    if (f < 0.88) flags.push({ level: 'info', text: `${e.player.name} is out of position at ${e.oopPos}${e.ipPos !== e.oopPos ? ` / ${e.ipPos}` : ''}.` });
  }
  if (xi.length < 11) flags.push({ level: 'warn', text: `Only ${xi.length} of 11 slots filled.` });
  return flags;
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

export function buildReadout(club: Club, t: Tactic, norm: Norm, saved?: Tactic): Readout {
  const byId = new Map(club.squad.map((p) => [p.id, p]));
  const xi = xiEntries(t, byId);
  const ip = getShape(t.ipShape, 'ip');
  const ratings = xi.length ? phaseRatings(xi.map((e) => ({ ...e, condition: 100 })), t.setPieces, ip, norm) : (Object.fromEntries(PHASE_KEYS.map((k) => [k, -1])) as PhaseRatings);
  const players = xi.map((e) => e.player);
  const stamina = avgAttr(players, 'stamina');
  const load = tacticalLoad(sliderArray(t.sliders));
  const out: Readout = {
    ratings,
    restDefence: restDefenceCount(ip),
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

/** League-average slider values (the AI clubs' tactics), for the marker on each slider. */
export function leagueAverageSliders(clubs: Club[]): Sliders {
  const ai = clubs.filter((c) => !c.human && c.tactics.length);
  const out = { directness: 0, tempo: 0, width: 0, engagement: 0, line: 0, counterpress: 0 } as Sliders;
  for (const c of ai) for (const k of Object.keys(out) as (keyof Sliders)[]) out[k] += c.tactics[0].sliders[k] / ai.length;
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
