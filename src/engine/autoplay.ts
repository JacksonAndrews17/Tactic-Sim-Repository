/**
 * Headless autopilot: plays whole seasons with no UI. "Par play" means your club is managed exactly
 * the way par assumes: the best-fitting preset at full familiarity, default playing-time roles,
 * AI-style January and summer refreshes. Used by the career tests and the end-to-end checks.
 */
import { applyRoles, defaultRoles, refreshAiTactic } from './ai';
import {
  applyBoardPick, createCareer, januaryBoard, januaryWindow, releasePlayers, simulateFirstHalf, simulateSecondHalf, startNextSeason, startSummer,
  type NewCareerOptions,
} from './career';
import { fitStyle, type Norm } from './league';
import type { Career } from './model';
import { humanClub } from './season';
import { suggestRelease } from './squadRules';
import { aiPromote } from './transfers';

export interface AutoOptions {
  parSeasons?: number;
  /** Board pick policy: the first offered option that is not Board patience (so careers measure the rule, not the perk). */
  pick?: (c: Career) => string;
  /**
   * Measure the board's years-left rule on its own (docs/01 section 4 simulated the rule): a
   * relegation does not end the career; the club simply stays up. Tests only.
   */
  boardRuleOnly?: boolean;
  /** Stress test: the career never ends (sacking and relegation are ignored), so every system runs for many seasons. Tests only. */
  endless?: boolean;
}

function setParTactic(c: Career): void {
  const club = humanClub(c);
  const norm = c.normalisation as Norm;
  const fit = fitStyle(club, norm, `${c.seed}:s${c.season}:pre:${club.id}`, 450);
  const id = club.tactics[0]?.id ?? `${club.id}-t1`;
  club.tactics = [{ ...fit.tactic, id, name: 'Tactic A' }];
  club.activeTacticId = id;
  club.style = fit.style;
  applyRoles(club, defaultRoles(club, norm.pop));
}

function autoRelease(c: Career): void {
  while (c.pendingRelease > 0) {
    const p = suggestRelease(humanClub(c));
    if (!p) break;
    releasePlayers(c, [p.id]);
  }
}

export function defaultPick(c: Career): string {
  return (c.boardOptions.find((o) => o.id !== 'patience') ?? c.boardOptions[0]).id;
}

/** Play one season from pre-season to the start of the next pre-season (or the end of the career). */
export function autoSeason(c: Career, o: AutoOptions = {}): void {
  const parSeasons = o.parSeasons ?? 60;
  if (c.phase !== 'preseason') throw new Error(`autoSeason expects pre-season, got ${c.phase}`);
  setParTactic(c);
  simulateFirstHalf(c);
  januaryWindow(c);
  autoRelease(c);
  januaryBoard(c, parSeasons);
  if (c.careerOver && o.endless) { c.careerOver = null; c.phase = 'january'; c.history = c.history.filter((h) => h.season !== c.season); }
  if (c.careerOver) return;
  refreshAiTactic(humanClub(c), (c.normalisation as Norm).pop);
  simulateSecondHalf(c);
  const over = c.careerOver as Career['careerOver'];
  if (over && o.boardRuleOnly && over.reason.startsWith('Relegated')) {
    c.careerOver = c.board.yearsLeft <= 0 ? { reason: 'Sacked after the season: the board\'s patience ran out.' } : null;
  }
  if (o.endless) { c.careerOver = null; c.board.yearsLeft = Math.max(1, c.board.yearsLeft); }
  if (c.careerOver) { c.phase = 'over'; return; }
  startSummer(c);
  applyBoardPick(c, (o.pick ?? defaultPick)(c));
  aiPromote(humanClub(c));
  autoRelease(c);
  startNextSeason(c, parSeasons);
}

export function autoCareer(seed: string, maxSeasons: number, opts: NewCareerOptions & AutoOptions = {}): Career {
  const c = createCareer(seed, opts);
  for (let s = 0; s < maxSeasons && !c.careerOver; s++) autoSeason(c, opts);
  return c;
}
