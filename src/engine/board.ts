/**
 * The board (docs/01 sections 3 and 4): tiers from squad strength rank, par from the engine, the
 * performance score Z = (points - par) / 7.3, grades, years left, and the January mood and sacking rule.
 */
import { JANUARY_AFTER_ROUND } from './calendar';
import { availabilityEngineTeam, computeFixturePar, fitStyle, type Norm } from './league';
import type { Career, Club, Grade, Tier } from './model';
import { LUCK_SD } from './params';
import { isAvailable } from './fitness';
import { AI_FAMILIARITY, expectedChemistry } from './familiarity';
import type { EngineTeam } from './types';

export const TIERS: { tier: Tier; from: number; to: number; target: number; label: string }[] = [
  { tier: 'Title contenders', from: 1, to: 2, target: 2, label: 'Finish top 2' },
  { tier: 'Top 6', from: 3, to: 6, target: 6, label: 'Finish top 6' },
  { tier: 'Upper midtable', from: 7, to: 9, target: 9, label: 'Finish top 9' },
  { tier: 'Midtable', from: 10, to: 14, target: 14, label: 'Finish top 14' },
  { tier: 'Struggle to survive', from: 15, to: 20, target: 17, label: 'Stay up (17th or better)' },
];

export function tierForRank(rank: number) {
  return TIERS.find((t) => rank >= t.from && rank <= t.to)!;
}

export function zScore(points: number, par: number, sd = LUCK_SD): number {
  return (points - par) / sd;
}

/** Half-season luck SD: the season's 7.3 over root 2. */
export const HALF_LUCK_SD = LUCK_SD / Math.SQRT2;

export function gradeFor(z: number, champion: boolean): Grade {
  let g: Grade = z >= 1.5 ? 'Outstanding' : z >= 0.5 ? 'Exceeded' : z >= -0.25 ? 'Met' : z >= -1.0 ? 'Below' : 'Failed';
  if (champion && (g === 'Met' || g === 'Below' || g === 'Failed')) g = 'Exceeded';
  return g;
}

export const AWARD: Record<Grade, number> = { Outstanding: 2, Exceeded: 1, Met: 1, Below: 0, Failed: -1 };

export function yearsAfter(yearsLeft: number, grade: Grade): number {
  return Math.min(5, yearsLeft - 1 + AWARD[grade]);
}

export function januaryMood(halfZ: number, position: number): { mood: string; sacked: boolean } {
  if (halfZ < -2.0 && position >= 18) return { mood: 'The board has run out of patience. You are relieved of your duties.', sacked: true };
  if (halfZ >= 0.75) return { mood: 'Pleased: the board likes what it sees and expects you to keep it up.', sacked: false };
  if (halfZ >= -0.5) return { mood: 'Content: results are roughly where the board expected.', sacked: false };
  if (halfZ >= -1.25) return { mood: 'Concerned: results are below expectations and the board wants a reaction.', sacked: false };
  return { mood: 'Ultimatum: the second half has to be much better.', sacked: false };
}

/**
 * Par teams: every club with its best-fitting preset at full familiarity (the AI's own method), so
 * your own tactic never moves par. AI clubs adopt that preset as their tactic.
 */
export function parTeams(c: Career, refitAi: boolean, available = false, matches = 38): Map<string, EngineTeam> {
  const norm = c.normalisation as Norm;
  const teams = new Map<string, EngineTeam>();
  for (const club of c.clubs) {
    const fit = fitStyle(club, norm, `${c.seed}:s${c.season}:${available ? 'jan' : 'pre'}:${club.id}`, 450, available ? isAvailable : undefined);
    if (!club.human && refitAi) {
      const keep = club.tactics[0];
      club.style = fit.style;
      club.tactics = [{ ...fit.tactic, id: keep?.id ?? `${club.id}-t1`, name: fit.style }];
      club.activeTacticId = club.tactics[0].id;
    }
    if (club.human) club.style = fit.style;
    const xi = fit.tactic.slots.map((sl) => club.squad.find((p) => p.id === sl.playerId) ?? null);
    const chem = club.human ? expectedChemistry(club, xi, matches, c.effects.eliteCoaching ? 1.25 : 1) : club.aiChemistry;
    teams.set(club.id, availabilityEngineTeam(club, fit.tactic, norm, club.human ? 0.95 : AI_FAMILIARITY, chem, `${c.seed}:s${c.season}:avail:${available ? 'jan' : 'pre'}:${club.id}`));
  }
  return teams;
}

export function rankByPar(par: Record<string, number>): string[] {
  return Object.keys(par).sort((a, b) => par[b] - par[a] || a.localeCompare(b));
}

/** Pre-season: refit AI styles, compute par over the actual fixture list, set the tier and target. */
export function preseasonBoard(c: Career, seasons = 120): void {
  const teams = parTeams(c, true);
  const all = c.calendar.flatMap((r) => r.fixtures);
  const first = c.calendar.filter((r) => r.round <= JANUARY_AFTER_ROUND).flatMap((r) => r.fixtures);
  const par = computeFixturePar(teams, all, seasons, `${c.seed}:s${c.season}:par`);
  const parFirst = computeFixturePar(teams, first, seasons, `${c.seed}:s${c.season}:par1`);
  const order = rankByPar(par);
  const rank = order.indexOf(c.humanId) + 1;
  const tier = tierForRank(rank);
  c.board = {
    ...c.board,
    tier: tier.tier,
    strengthRank: rank,
    targetPosition: tier.target,
    par: par[c.humanId],
    parFirstHalf: parFirst[c.humanId],
    parSecondHalf: null,
    parByClub: par,
    mood: null,
    halfZ: null,
  };
}

/** After January: par for the second half with the squads as they now are. */
export function januaryPar(c: Career, seasons = 120): number {
  const teams = parTeams(c, false, true, 38 - JANUARY_AFTER_ROUND);
  const second = c.calendar.filter((r) => r.round > JANUARY_AFTER_ROUND).flatMap((r) => r.fixtures);
  const par2 = computeFixturePar(teams, second, seasons, `${c.seed}:s${c.season}:par2`);
  c.board.parSecondHalf = par2[c.humanId];
  c.board.par = c.board.parFirstHalf + par2[c.humanId];
  return par2[c.humanId];
}

export function squadStrengthLabel(c: Career, club: Club): number {
  return rankByPar(c.board.parByClub).indexOf(club.id) + 1;
}
