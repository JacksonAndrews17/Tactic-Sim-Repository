/** Message protocol between the UI thread and the engine worker. */
import type { BoardPickChoice, LoanChoice } from '../engine/career';
import type { Career, OpponentBand, Tactic, Tier } from '../engine/model';
import type { PlayingTimeRole } from '../engine/players';
import type { Readout } from '../engine/readout';

export type Op =
  | { type: 'new'; seed: string; tier: Tier | 'random' }
  | { type: 'load'; career: Career }
  | { type: 'toJanuary' }
  | { type: 'secondHalf' }
  | { type: 'startSummer' }
  | { type: 'boardPick'; id: string; choice: BoardPickChoice }
  | { type: 'release'; ids: string[]; loan: boolean }
  | { type: 'loanDecision'; playerId: string; choice: LoanChoice }
  | { type: 'promote'; id: string }
  | { type: 'nextSeason' }
  | { type: 'updateTactic'; tactic: Tactic }
  | { type: 'confirmJanuaryTactic'; tactic: Tactic }
  | { type: 'setRole'; playerId: string; role: PlayingTimeRole }
  | { type: 'setActiveTactic'; id: string }
  | { type: 'addTactic'; copyOf: string; use: OpponentBand }
  | { type: 'deleteTactic'; id: string }
  | { type: 'readout'; tactic: Tactic; januarySavedId?: string };

export interface ReadoutResult {
  readout: Readout;
  leagueSliders: Record<string, number>;
  tradeoffs: Record<string, string>;
}

export type OpResult = Career | ReadoutResult;

export interface Request {
  id: number;
  op: Op;
}

export type Response =
  | { id: number; ok: true; result: OpResult; ms: number }
  | { id: number; ok: false; error: string }
  | { id: number; progress: string };
