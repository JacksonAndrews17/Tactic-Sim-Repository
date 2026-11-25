/**
 * The phase engine: a TypeScript port of research/engine_prototype.py v0.5.
 *
 * A match is 9 segments of 10 minutes. In each segment each team gets a Poisson number of
 * attacking sequences, which must pass three gates (build-up vs press, progression vs
 * mid-block, chance creation vs box defence) to become a shot. Failed build-up against a
 * press gives high turnovers and transitions. Set pieces are a small independent stream.
 * Situational sliders, natural game-state behaviour, fatigue and substitutions all act per
 * segment. One engine for every match, AI vs AI included.
 *
 * `rng` drives every outcome. `detailRng` (optional) only decides cosmetic details (shot
 * minutes inside a segment, which shots were the goals), so outcomes are identical whether
 * or not detail is recorded.
 */
import type { Rng } from './rng';
import type { EngineParams, EngineTeam, MatchSim, SegmentRecord, ShotEvent, ShotType, SituationalSubEvent, TeamMatchStats } from './types';
import { COEFS, restartDiffers, withDefaults, ZERO_FIT } from './instructions';
import { ATT_KEYS, DEF_KEYS } from './types';
import { sliderArray, situationAt, tacticalLoad } from './situational';
import { PARAMS } from './params';

function sig(x: number): number {
  return 1 / (1 + Math.exp(-x));
}
function clip(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
function pos(x: number): number {
  return x > 0 ? x : 0;
}

/** Substitutes on the pitch by the start of a segment (5 changes from 60 minutes). */
export function subsOn(m0: number): number {
  return m0 < 60 ? 0 : m0 < 70 ? 2 : m0 < 80 ? 4 : 5;
}

export function emptyStats(): TeamMatchStats {
  return {
    sequences: 0, pastBuildUp: 0, pastProgression: 0, finalThirdEntries: 0, shots: 0, bigChances: 0, xg: 0, goals: 0,
    highTurnoversWon: 0, highTurnoversConceded: 0, transitionShots: 0, transitionXg: 0, transitionXgConceded: 0,
    transitionShotsConceded: 0, setPieceXg: 0, openPlayXg: 0, counterpressRegains: 0, lateFatigue: 0, possession: 0.5,
    lateXgAgainst: 0, protectMinutes: 0, pushMinutes: 0, fouls: 0, yellows: 0, setPiecesConceded: 0, offsideCatches: 0, trapBeaten: 0,
    crossesFaced: 0, highTurnoversFromRestarts: 0,
  };
}

const BIG_CHANCE = 0.3;

export interface SimOptions {
  detail?: boolean;
  detailRng?: Rng;
}

export function simulateMatch(home: EngineTeam, away: EngineTeam, rng: Rng, p: EngineParams = PARAMS, opts: SimOptions = {}): MatchSim {
  const teams = [home, away] as const;
  const A0 = teams.map((t) => ATT_KEYS.map((k) => t.ratings[k]));
  const D0 = teams.map((t) => DEF_KEYS.map((k) => t.ratings[k]));
  const At = A0.map((x) => { const m = x.reduce((s, v) => s + v, 0) / 6; return x.map((v) => v - m); });
  const Dt = D0.map((x) => { const m = x.reduce((s, v) => s + v, 0) / 6; return x.map((v) => v - m); });
  const T = teams.map((t) => sliderArray(t.tactic));
  const coord0 = teams.map((t) => p.chem * (1 - t.chemistry) * 0.5 + p.fam * (1 - t.familiarity) * 0.5);
  const fit = p.fit;
  const spLogit = Math.log(p.sp_p / (1 - p.sp_p));
  const C = COEFS;
  const INS = teams.map((t) => withDefaults(t.tactic.ins));
  const FIT = teams.map((t) => t.fit ?? ZERO_FIT);
  // phase-specific pressing: only split sequences when the restart settings differ from the settled ones
  const SPLIT = teams.map((t, i) => restartDiffers(t.tactic.restart, t.tactic.engagement, t.tactic.line, INS[i].trap));
  const situSubs: SituationalSubEvent[] = [];
  const subsUsed = [0, 0];

  const goals: [number, number] = [0, 0];
  const shots: [number, number] = [0, 0];
  const xgs: [number, number] = [0, 0];
  let diffAt70 = 0;
  const detail = !!opts.detail;
  const drng = opts.detailRng;
  const stats: [TeamMatchStats, TeamMatchStats] = [emptyStats(), emptyStats()];
  const segments: SegmentRecord[] = [];
  const shotEvents: ShotEvent[] = [];
  let possW: [number, number] = [0, 0];

  const addShots = (team: 0 | 1, m0: number, type: ShotType, n: number, nGoals: number, xg: number) => {
    if (!detail || n <= 0) return;
    const flags = new Array<boolean>(n).fill(false);
    for (let g = 0; g < nGoals; g++) flags[g] = true;
    if (drng) drng.shuffle(flags);
    for (let i = 0; i < n; i++) {
      const minute = m0 + 1 + (drng ? drng.int(10) : i % 10);
      shotEvents.push({ minute, team, type, xg, goal: flags[i] });
    }
  };

  for (let seg = 0; seg < 9; seg++) {
    const m0 = seg * 10;
    const late = clip((m0 - 60) / 20, 0, 1);
    const diff = goals[0] - goals[1];
    if (m0 === 70) diffAt70 = diff;
    const sit = [situationAt(teams[0].tactic, T[0], m0, diff, p), situationAt(teams[1].tactic, T[1], m0, -diff, p)];
    const eff = [sit[0].eff, sit[1].eff];
    const inst = [sit[0].inst, sit[1].inst];
    const commit = [sit[0].commit, sit[1].commit];
    const prot = [sit[0].prot, sit[1].prot];
    if (detail) {
      for (const t of [0, 1] as const) {
        if (sit[t].mode === 'protect') stats[t].protectMinutes += 10;
        if (sit[t].mode === 'push') stats[t].pushMinutes += 10;
      }
    }
    // situational substitutions: at each window (60, 70, 80) a protecting side brings on a defensive
    // player for an attacker and a chasing side an attacker for a defender, within the planned changes
    if (m0 === 60 || m0 === 70 || m0 === 80) {
      for (const t of [0, 1] as const) {
        const ss = teams[t].situSubs;
        const mode = sit[t].mode;
        if (!ss || mode === 'normal' || subsUsed[t] >= ss.max) continue;
        const shift = mode === 'protect' ? ss.protect : -ss.push;
        if (shift === 0) continue;
        for (let i = 0; i < 6; i++) { A0[t][i] -= shift; D0[t][i] += shift; }
        subsUsed[t]++;
        situSubs.push({ minute: m0 + 1, team: t, kind: mode });
      }
    }
    const loadEff = (t: number) => {
      if (!SPLIT[t]) return eff[t];
      const e = [...eff[t]];
      e[3] = (1 - COEFS.restart_share) * e[3] + COEFS.restart_share * teams[t].tactic.restart!.engagement;
      return e;
    };
    const load = [tacticalLoad(loadEff(0)), tacticalLoad(loadEff(1))];
    const relief = 1 - p.sub_relief * (m0 >= 60 ? 1 : 0);
    const bench = [teams[0].benchGap * subsOn(m0) / 11, teams[1].benchGap * subsOn(m0) / 11];
    const segXg: [number, number] = [0, 0];
    const segGoals: [number, number] = [goals[0], goals[1]];

    for (let a = 0; a < 2; a++) {
      const d = 1 - a;
      const dirn = eff[a][0], tempo = eff[a][1], width = eff[a][2], lineA = eff[a][4], cpA = eff[a][5];
      const tempoD = eff[d][1], engD = eff[d][3], lineD = eff[d][4];
      const BU = A0[a][0] - bench[a], PG = A0[a][1] - bench[a], CR = A0[a][2] - bench[a], FN = A0[a][3] - bench[a];
      const SP = A0[a][5] - bench[a];
      const PR = D0[d][0] - bench[d], MB = D0[d][1] - bench[d], BX = D0[d][2] - bench[d], GK = D0[d][3] - bench[d];
      const SD = D0[d][5] - bench[d];
      const h = a === 0 ? p.home : -p.home;
      const sdiff = a === 0 ? diff : -diff;
      const sc = p.state_shift * Math.sign(sdiff) * (m0 >= 45 ? 1 : 0);
      const fatD = p.fatigue * load[d] * late * relief;
      const fatA = p.fatigue * load[a] * late * relief;
      const PReff = PR - fatD;
      const ca = coord0[a] + inst[a];
      const cd = coord0[d] + inst[d];

      const nSeq = p.n_seq * (1 + p.tempo_n * (tempo + tempoD - 1))
        * (1 + p.commit_n * commit[a]) * (1 + 0.5 * p.commit_n * prot[d]) * (1 - 0.5 * sc)
        * (1 - p.kill_game * Math.max(prot[a], prot[d]));
      const seq = rng.poisson(Math.max(nSeq, 0.1));
      const insA = INS[a], insD = INS[d], fitA = FIT[a], fitD = FIT[d];
      const bu = insA.buildUp - 0.5, pa = insA.patience - 0.5, cf = insA.freedom - 0.5, ov = insA.overload - 0.5;
      const tkD = insD.tackling - 0.5, ceD = insD.crossEngage - 0.5;
      const tkTerm = tkD !== 0 ? C.tk_regain * tkD * pos(1 + fit * fitD.tackling) : 0;
      const disc = cf < 0 ? C.cf_disc * -2 * cf : 0;
      const buSkip = C.bu_skip * bu;
      // diminishing returns with directness: playing through the press adds less to a side that already
      // plays short, going over it costs less to a side that already plays long (neutral at directness 0.5)
      const buRet = bu < 0 ? C.bu_ret * -bu * pos(1 + fit * (At[a][0] + fitA.buildUp)) * (0.5 + dirn)
        : bu > 0 ? -C.bu_ret * bu * pos(1 - fit * (At[a][4] + fitA.buildUp)) * (1.5 - dirn) : 0;
      // restarts from deep: the defending side's restart settings, when they differ from its settled ones
      const restartD = SPLIT[d] ? teams[d].tactic.restart! : null;
      let seqR = 0;
      if (restartD) seqR = rng.binomial(seq, C.restart_share);
      const parts: { n: number; eng: number; line: number; trap: number; restart: boolean }[] = restartD
        ? [{ n: seq - seqR, eng: engD, line: lineD, trap: insD.trap, restart: false }, { n: seqR, eng: restartD.engagement, line: restartD.line, trap: restartD.trap, restart: true }]
        : [{ n: seq, eng: engD, line: lineD, trap: insD.trap, restart: false }];

      const attack = (n: number, engP: number, lineP: number, trapP: number) => {
        const disconnect = pos(engP - lineP - 0.15);
        // Gate 1: build-up vs press
        const pressBite = pos(1 + fit * (Dt[d][0] - fatD)) * pos(1 - 1.5 * disconnect) * pos(1 - 2 * cd);
        const pressTerm = p.press_eff * (engP - 0.5) * (1 - p.dir_skip * dirn - buSkip) * pressBite;
        const ret = dirn < 0.5
          ? p.dir_ret * (0.5 - dirn) * pos(1 + fit * At[a][0])
          : -p.dir_ret * (dirn - 0.5) * pos(1 - fit * At[a][4]);
        // a pressing trap adds bite in its zone at any height of press, scaled by your pressers and organisation
        const trapTerm = trapP > 0 ? C.trap_bite * trapP * (0.5 + engP) * pos(1 + fit * (Dt[d][0] - fatD)) * pos(1 - 2 * cd) : 0;
        const x1 = p.b1 + p.k * (BU - PReff + h) - pressTerm + ret - p.tempo_ret * (tempo - 0.5) - ca + buRet - tkTerm + disc - trapTerm;
        const g1 = rng.binomial(n, sig(x1));
        const fail1 = n - g1;
        // Gate 2: progression
        const gaps = p.gap * disconnect;
        let x2 = p.b2 + p.k * (PG - MB + h) - p.compact * (lineP - 0.5) * pos(1 - 2 * cd)
          + p.beat_press * pos(engP - 0.5) + gaps + 0.5 * cd
          + 0.5 * ret - p.tempo_ret * (tempo - 0.5) - ca
          + p.tempo_gain * (tempo - 0.5) * pos(1 + fit * At[a][1])
          + p.narrow_prog * (0.5 - width) * pos(1 + fit * At[a][1]) - 0.5 * sc - tkTerm + disc;
        if (trapP > 0) x2 += C.trap_open * trapP * (insD.trapSide === 'wide' ? width : 1 - width);
        const g2 = rng.binomial(g1, sig(x2));
        const fail2 = g1 - g2;
        // Gate 3: chance creation
        const exposure = p.behind * pos(lineP - 0.45) * pos(1 + 1.5 * fit * (At[a][4] - Dt[d][4] + fatD))
          * (1 + pos(lineP - engP));
        const widthGain = p.width_vol * (width - 0.5) * pos(1 + fit * (At[a][2] - Dt[d][2]));
        const directGain = 0.5 * (dirn - 0.5) * (lineP - 0.5) * 2 * pos(1 + fit * (At[a][4] - Dt[d][4] + fatD));
        const blockQ = p.low_block + p.low_block_fit * fit * 0.5 * (Dt[d][2] + Dt[d][1]);
        const low = blockQ * pos(0.5 - lineP) * (1 + p.narrow_vs_low * 2 * (0.5 - width));
        const dirTerm = p.dir_gain * (dirn - 0.5) * pos(1 + fit * At[a][4]);
        let x3 = p.b3 + p.k * (CR - BX + h) + exposure + 0.5 * gaps - low + widthGain + directGain
          - 0.5 * ca + 0.5 * inst[d] + p.commit_x3 * commit[a] - sc
          + dirTerm + 0.5 * p.tempo_gain * (tempo - 0.5) * pos(1 + fit * At[a][1]);
        let qual = p.q * (0.5 * (CR - BX + h) + 0.5 * (FN - GK + h)) - p.width_q * (width - 0.5)
          + 0.18 * exposure - 0.15 * sc + 0.4 * dirTerm;
        if (pa !== 0) {
          x3 -= C.pat_vol * pa * (pa < 0 ? pos(1 + fit * fitA.shooting) : 1);
          qual += C.pat_q * pa * (pa > 0 ? pos(1 + fit * (At[a][3] - fitA.shooting)) : 1);
        }
        if (ov !== 0) {
          const right = ov > 0;
          const edge = right ? fitA.rightAtt - fitA.leftAtt + fitD.rightDef - fitD.leftDef : fitA.leftAtt - fitA.rightAtt + fitD.leftDef - fitD.rightDef;
          // attacking your right flank means attacking their left, so their weaker side matters
          x3 += 2 * Math.abs(ov) * (C.ov_gain * fit * 0.5 * edge - C.ov_cost);
        }
        if (ceD !== 0) x3 += -C.ce_cross * ceD * width * pos(1 + fit * fitD.wideWork) + C.ce_inside * ceD * (1 - width);
        if (insD.offsideTrap) x3 -= C.ot_cut;
        if (cf > 0) {
          const s = C.cf_sd * 2 * cf;
          qual += s * rng.normal() - (s * s) / 2 + C.cf_flair * 2 * cf * fitA.flair;
        }
        const shotsOpen = rng.binomial(g2, sig(x3));
        const pg = clip(p.xg * Math.exp(qual), 0.01, 0.6);
        const gOpen = rng.binomial(shotsOpen, pg);
        let beat = 0, gBeat = 0, pgBeat = 0;
        if (insD.offsideTrap) {
          const pfail = clip(C.ot_fail * pos(1 - fit * fitD.concentration) * (1 + 2 * cd) * (0.5 + lineP) * pos(1 + fit * (At[a][4] - Dt[d][4])), 0, 0.5);
          beat = rng.binomial(g2, pfail);
          pgBeat = clip(C.ot_xg * Math.exp(0.5 * p.q * (FN - GK + h)), 0.05, 0.7);
          gBeat = rng.binomial(beat, pgBeat);
        }
        return { g1, fail1, g2, fail2, shotsOpen, pg, gOpen, beat, gBeat, pgBeat, x2, x3 };
      };

      const res = parts.map((pt) => ({ pt, r: attack(pt.n, pt.eng, pt.line, pt.trap) }));
      const spN = rng.poisson(p.sp_n * (1 + 0.25 * (width - 0.5)) * (1 + C.tk_sp * tkD));
      const spShots = rng.binomial(spN, sig(spLogit + p.k * (SP - SD + h)));
      const gSp = rng.binomial(spShots, clip(p.sp_xg * Math.exp(p.q * (SP - SD)), 0.01, 0.4));
      for (let i = 0; i < res.length; i++) {
        const r = res[i].r;
        const last = i === res.length - 1;
        const nG = r.gOpen + r.gBeat + (last ? gSp : 0);
        const nS = r.shotsOpen + r.beat + (last ? spShots : 0);
        const xgO = r.shotsOpen * r.pg + r.beat * r.pgBeat;
        const xgA = xgO + (last ? spShots * p.sp_xg : 0);
        goals[a] += nG;
        shots[a] += nS;
        xgs[a] += xgA;
        segXg[a] += xgA;
        if (detail) {
          const s = stats[a];
          s.pastBuildUp += r.g1; s.pastProgression += r.g2; s.finalThirdEntries += r.g2;
          s.openPlayXg += xgO;
          if (r.pg > BIG_CHANCE) s.bigChances += r.shotsOpen;
          s.bigChances += r.beat;
          stats[d].trapBeaten += r.beat;
          stats[d].offsideCatches += r.g2 * (insD.offsideTrap ? 0.2 : 0.06);
          stats[d].crossesFaced += r.g2 * (0.25 + 0.7 * width) * (1 - 0.8 * ceD);
          if (m0 >= 70) stats[d].lateXgAgainst += xgA;
          possW[a] += r.g1 + r.g2;
          addShots(a as 0 | 1, m0, 'open', r.shotsOpen, r.gOpen, r.pg);
          addShots(a as 0 | 1, m0, 'open', r.beat, r.gBeat, r.pgBeat);
        }
      }
      if (detail) {
        const s = stats[a];
        s.sequences += seq;
        s.setPieceXg += spShots * p.sp_xg;
        stats[d].setPiecesConceded += spN;
        stats[d].fouls += (11 / 9) * (1 + C.tk_fouls * tkD);
        stats[d].yellows += (1.7 / 9) * (1 + 1.6 * C.tk_fouls * tkD);
        possW[a] += seq;
        addShots(a as 0 | 1, m0, 'setpiece', spShots, gSp, p.sp_xg);
      }

      for (const { pt, r } of res) {
        // turnovers team a gave away -> transitions for team d
        const hiShare = clip(p.hi_to + p.hi_to_press * (pt.eng - 0.5), 0.05, 0.95);
        const hiTo = rng.binomial(r.fail1, hiShare);
        const midTo = rng.binomial(r.fail2 + (r.g2 - r.shotsOpen), clip(p.mid_counter * (1 + 2 * (A0[d][4] - D0[a][4])), 0.01, 0.6));
        const regain = clip(p.cp_regain * cpA * pos(1 + fit * Dt[a][0]) * pos(1 - 2 * ca)
          - p.fatigue * load[a] * late * relief * 0.5, 0, 0.9);
        const killedHi = rng.binomial(hiTo, regain);
        const killedMid = rng.binomial(midTo, regain * 0.7);
        const trans = (hiTo - killedHi) + (midTo - killedMid);
        const TRd = A0[d][4] - bench[d], CRd = A0[d][2] - bench[d], FNd = A0[d][3] - bench[d];
        const RDa = D0[a][4] - bench[a] - fatA;
        const xt = p.bT + p.k * (TRd - RDa - h) + p.cp_risk * (cpA - 0.5)
          + p.line_counter * pos(lineA - 0.5) + p.commit_risk * pos(commit[a]) + 0.5 * inst[a];
        const tShots = rng.binomial(trans, sig(xt));
        const qd = p.q * (0.5 * (CRd - D0[a][2] - h) + 0.5 * (FNd - D0[a][3] - h));
        const pgt = clip(p.xg * p.xg_trans * Math.exp(qd), 0.01, 0.6);
        const gT = rng.binomial(tShots, pgt);
        goals[d] += gT;
        shots[d] += tShots;
        xgs[d] += tShots * pgt;
        segXg[d] += tShots * pgt;
        if (detail) {
          const sd = stats[d];
          sd.transitionShots += tShots; sd.transitionXg += tShots * pgt; sd.highTurnoversWon += hiTo;
          if (pt.restart) sd.highTurnoversFromRestarts += hiTo;
          if (pgt > BIG_CHANCE) sd.bigChances += tShots;
          stats[a].highTurnoversConceded += hiTo;
          stats[a].transitionShotsConceded += tShots;
          stats[a].transitionXgConceded += tShots * pgt;
          stats[a].counterpressRegains += killedHi + killedMid;
          if (m0 >= 70) stats[a].lateXgAgainst += tShots * pgt;
          addShots(d as 0 | 1, m0, 'transition', tShots, gT, pgt);
        }
        const regained = killedHi + killedMid;
        const s2b = rng.binomial(rng.binomial(regained, sig(r.x2 + 0.3)), sig(r.x3));
        const g2b = rng.binomial(s2b, r.pg);
        goals[a] += g2b;
        shots[a] += s2b;
        xgs[a] += s2b * r.pg;
        segXg[a] += s2b * r.pg;
        if (detail) {
          stats[a].openPlayXg += s2b * r.pg;
          if (r.pg > BIG_CHANCE) stats[a].bigChances += s2b;
          addShots(a as 0 | 1, m0, 'secondball', s2b, g2b, r.pg);
          if (m0 >= 70) stats[d].lateXgAgainst += s2b * r.pg;
        }
      }
    }
    if (detail) {
      for (const t of [0, 1] as const) stats[t].lateFatigue = Math.max(stats[t].lateFatigue, p.fatigue * load[t] * late * relief);
      segments.push({
        minute: m0,
        xg: segXg,
        goals: [goals[0] - segGoals[0], goals[1] - segGoals[1]],
        mode: [sit[0].mode, sit[1].mode],
      });
    }
  }

  if (detail) {
    for (const t of [0, 1] as const) {
      stats[t].shots = shots[t];
      stats[t].xg = xgs[t];
      stats[t].goals = goals[t];
    }
    const tot = possW[0] + possW[1];
    stats[0].possession = tot > 0 ? possW[0] / tot : 0.5;
    stats[1].possession = 1 - stats[0].possession;
    shotEvents.sort((x, y) => x.minute - y.minute);
    possW = [0, 0];
  }
  return { goals, shots, xg: xgs, diffAt70, stats, segments, shotEvents, situationalSubs: situSubs };
}

/** Points for (home, away) from a score. */
export function matchPoints(gh: number, ga: number): [number, number] {
  return gh > ga ? [3, 0] : gh === ga ? [1, 1] : [0, 3];
}
