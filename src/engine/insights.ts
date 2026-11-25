/**
 * Rule-based insight lines (docs/01 section 7, docs/07): plain-language explanations generated from
 * the engine's stats, each linked to the stat that triggered it.
 */
import type { Career, MatchResult } from './model';
import { phaseStatsForHalf, table } from './season';

export interface Insight {
  id: string;
  text: string;
  stat: string; // stat key in the Analysis view
  tone: 'good' | 'bad' | 'neutral';
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);

/** Insights for a half-season (or the whole season when half is omitted) of the human club. */
export function seasonInsights(c: Career, half?: 1 | 2): Insight[] {
  const halves = half ? [half] : ([1, 2] as const);
  const stats = halves.map((h) => phaseStatsForHalf(c, c.humanId, h)).filter(Boolean) as NonNullable<ReturnType<typeof phaseStatsForHalf>>[];
  if (!stats.length) return [];
  const avg = (k: string, side: 'mine' | 'league') => stats.reduce((s, x) => s + (x[side][k] ?? 0), 0) / stats.length;
  const m = (k: string) => avg(k, 'mine');
  const L = (k: string) => avg(k, 'league');
  const out: Insight[] = [];

  const buRate = m('pastBuildUp') / Math.max(1, m('sequences'));
  const buL = L('pastBuildUp') / Math.max(1, L('sequences'));
  if (Math.abs(buRate - buL) > 0.02) {
    out.push({ id: 'buildup', stat: 'buildUpRate', tone: buRate > buL ? 'good' : 'bad',
      text: buRate > buL ? `Your build-up got through the first line ${pct(buRate)} of the time against a league average of ${pct(buL)}.`
        : `Your build-up was stopped at source too often: ${pct(buRate)} of sequences got past the press against a league average of ${pct(buL)}.` });
  }
  const transShare = m('transitionXgConceded') / Math.max(0.01, m('xgAgainst'));
  const transL = L('transitionXgConceded') / Math.max(0.01, L('xgAgainst'));
  if (transShare > transL + 0.04) {
    out.push({ id: 'counters', stat: 'transitionXgConceded', tone: 'bad',
      text: `You conceded ${pct(transShare)} of your xG from counter-attacks after losing the ball (league ${pct(transL)}). Your rest defence is thin for how you attack.` });
  } else if (transShare < transL - 0.04) {
    out.push({ id: 'counters', stat: 'transitionXgConceded', tone: 'good', text: `Only ${pct(transShare)} of the xG you conceded came from counters (league ${pct(transL)}): your rest defence held.` });
  }
  const hiWon = m('highTurnoversWon'), hiL = L('highTurnoversWon');
  if (hiWon > hiL * 1.15) out.push({ id: 'press', stat: 'highTurnoversWon', tone: 'good', text: `Your press won ${f1(hiWon)} high turnovers a match against a league average of ${f1(hiL)}.` });
  if (hiWon < hiL * 0.85) out.push({ id: 'press', stat: 'highTurnoversWon', tone: 'neutral', text: `You won ${f1(hiWon)} high turnovers a match (league ${f1(hiL)}): little of your threat came from pressing.` });
  const hiConc = m('highTurnoversConceded'), hiConcL = L('highTurnoversConceded');
  if (hiConc > hiConcL * 1.15) out.push({ id: 'pressed', stat: 'highTurnoversConceded', tone: 'bad', text: `Opponents won the ball high against you ${f1(hiConc)} times a match (league ${f1(hiConcL)}). Consider a more direct build-up against pressing sides.` });
  const sp = m('setPieceXg'), spL = L('setPieceXg');
  if (sp > spL * 1.2) out.push({ id: 'setpieces', stat: 'setPieceXg', tone: 'good', text: `Set pieces were a weapon: ${f2(sp)} xG a match against a league average of ${f2(spL)}.` });
  if (sp < spL * 0.8) out.push({ id: 'setpieces', stat: 'setPieceXg', tone: 'bad', text: `Set pieces gave you only ${f2(sp)} xG a match (league ${f2(spL)}). A different corner routine might suit your targets.` });
  const spc = m('setPiecesConceded'), spcL = L('setPiecesConceded');
  if (spcL > 0 && spc > spcL * 1.15) out.push({ id: 'fouls', stat: 'setPiecesConceded', tone: 'bad', text: `You conceded ${f1(spc)} set pieces a match (league ${f1(spcL)}) and committed about ${f1(m('fouls'))} fouls. Aggressive tackling has a price.` });
  const beaten = m('trapBeaten');
  if (beaten >= 0.25) out.push({ id: 'offside', stat: 'trapBeaten', tone: 'bad', text: `Your offside trap was beaten ${f2(beaten)} times a match, each one a one-on-one. It caught about ${f1(m('offsideCatches'))} offsides a match.` });
  const crosses = m('crossesFaced'), crossesL = L('crossesFaced');
  if (crossesL > 0 && crosses < crossesL * 0.85) out.push({ id: 'crosses', stat: 'crossesFaced', tone: 'good', text: `You allowed ${f1(crosses)} crosses a match against a league average of ${f1(crossesL)}.` });
  if (crossesL > 0 && crosses > crossesL * 1.15) out.push({ id: 'crosses', stat: 'crossesFaced', tone: 'neutral', text: `You allowed ${f1(crosses)} crosses a match (league ${f1(crossesL)}): your wide players held their position.` });
  const late = m('lateXgAgainst'), lateL = L('lateXgAgainst');
  if (late > lateL * 1.15) out.push({ id: 'late', stat: 'lateXgAgainst', tone: 'bad', text: `You conceded ${f2(late)} xG a match after 70 minutes (league ${f2(lateL)}). Late fatigue or your in-game situations cost you.` });
  const fat = m('lateFatigue'), fatL = L('lateFatigue');
  if (fat > fatL + 0.03) out.push({ id: 'fatigue', stat: 'lateFatigue', tone: 'bad', text: `Your system's physical load showed late in games (fatigue index ${f2(fat)} against ${f2(fatL)}).` });
  const xgf = m('xg'), xgfL = L('xg');
  const xga = m('xgAgainst');
  out.push({ id: 'xg', stat: 'xg', tone: xgf - xga >= 0 ? 'good' : 'bad', text: `You created ${f2(xgf)} xG a match and conceded ${f2(xga)} (league average ${f2(xgfL)} each way).` });
  const row = table(c).find((r) => r.clubId === c.humanId);
  if (row && row.played >= 10) {
    const luck = row.points - row.xPoints;
    if (Math.abs(luck) >= 3) out.push({ id: 'luck', stat: 'xPoints', tone: luck > 0 ? 'neutral' : 'neutral',
      text: luck > 0 ? `You have ${row.points} points from chances worth ${f1(row.xPoints)}: finishing and goalkeeping luck gave you about ${f1(luck)} points.`
        : `Your chances were worth ${f1(row.xPoints)} points but you have ${row.points}: about ${f1(-luck)} points of bad luck in front of goal or behind it.` });
  }
  return out;
}

/** Insight lines for one match. */
export function matchInsights(r: MatchResult, humanId: string): string[] {
  const i = r.home === humanId ? 0 : 1;
  const me = r.stats[i], them = r.stats[1 - i];
  const lines: string[] = [];
  const buMe = me.pastBuildUp / Math.max(1, me.sequences);
  if (buMe < 0.68) lines.push(`Their press stopped ${Math.round((1 - buMe) * 100)}% of your build-up at source.`);
  if (me.transitionXgConceded > 0.4 * Math.max(0.1, them.xg)) lines.push(`${Math.round((me.transitionXgConceded / Math.max(0.01, them.xg)) * 100)}% of their xG came from counters after you lost the ball.`);
  if (me.setPieceXg > 0.4) lines.push(`Set pieces produced ${me.setPieceXg.toFixed(2)} xG for you.`);
  if (me.highTurnoversWon >= 8) lines.push(`You won the ball high ${me.highTurnoversWon} times.`);
  if ((me.highTurnoversFromRestarts ?? 0) >= 2) lines.push(`Your restart press won the ball high ${me.highTurnoversFromRestarts} times from their goal kicks and deep restarts.`);
  if ((me.trapBeaten ?? 0) >= 1) lines.push(`Your offside trap was beaten ${me.trapBeaten} time${me.trapBeaten > 1 ? 's' : ''}, each one a clear run on goal.`);
  if ((me.setPiecesConceded ?? 0) >= (them.setPiecesConceded ?? 0) + 4) lines.push(`You gave away ${me.setPiecesConceded} set pieces to their ${them.setPiecesConceded}.`);
  if (me.protectMinutes > 0) lines.push(`You protected a lead for ${me.protectMinutes} minutes and conceded ${me.lateXgAgainst.toFixed(2)} xG after 70 minutes.`);
  if (me.pushMinutes > 0 && r.goals[i] <= r.goals[1 - i]) lines.push(`You chased the game for ${me.pushMinutes} minutes.`);
  const xpDiff = r.xg[i] - r.xg[1 - i];
  const res = r.goals[i] - r.goals[1 - i];
  if (xpDiff > 0.8 && res <= 0) lines.push(`You won the xG battle by ${xpDiff.toFixed(2)} and did not win: finishing luck went against you.`);
  if (xpDiff < -0.8 && res >= 0) lines.push(`They had the better chances (xG ${r.xg[1 - i].toFixed(2)} to ${r.xg[i].toFixed(2)}); the result flattered you.`);
  if (!lines.length) lines.push(`An even game on the chances: xG ${r.xg[i].toFixed(2)} to ${r.xg[1 - i].toFixed(2)}.`);
  return lines;
}

/** What worked and what didn't, for the season review. */
export function reviewLines(c: Career): { worked: Insight[]; didnt: Insight[] } {
  const all = seasonInsights(c);
  return { worked: all.filter((x) => x.tone === 'good'), didnt: all.filter((x) => x.tone === 'bad') };
}
