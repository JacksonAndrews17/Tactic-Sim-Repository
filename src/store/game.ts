/** Career store: the latest career snapshot from the engine worker, plus the actions that change it. */
import { create } from 'zustand';
import type { BoardPickChoice, LoanChoice } from '../engine/career';
import type { Career, OpponentBand, Tactic, Tier } from '../engine/model';
import type { PlayingTimeRole } from '../engine/players';
import { engine } from '../worker/client';
import type { Op, ReadoutResult } from '../worker/protocol';
import { autosave } from './saves';

interface GameState {
  career: Career | null;
  busy: string | null;
  error: string | null;
  /** Rounds just simulated, for the results ticker. */
  ticker: { from: number; to: number; key: number } | null;
  run: (op: Op, label: string) => Promise<Career | null>;
  newCareer: (seed: string, tier: Tier | 'random') => Promise<Career | null>;
  loadCareer: (c: Career) => Promise<Career | null>;
  toJanuary: () => Promise<Career | null>;
  secondHalf: () => Promise<Career | null>;
  startSummer: () => Promise<Career | null>;
  boardPick: (id: string, choice: BoardPickChoice) => Promise<Career | null>;
  release: (ids: string[], loan: boolean) => Promise<Career | null>;
  loanDecision: (playerId: string, choice: LoanChoice) => Promise<Career | null>;
  promote: (id: string) => Promise<Career | null>;
  nextSeason: () => Promise<Career | null>;
  updateTactic: (t: Tactic) => Promise<Career | null>;
  confirmJanuaryTactic: (t: Tactic) => Promise<Career | null>;
  setRole: (playerId: string, role: PlayingTimeRole) => Promise<Career | null>;
  setActiveTactic: (id: string) => Promise<Career | null>;
  addTactic: (copyOf: string, use: OpponentBand) => Promise<Career | null>;
  deleteTactic: (id: string) => Promise<Career | null>;
  readout: (t: Tactic, januarySavedId?: string) => Promise<ReadoutResult>;
  clearError: () => void;
  clearTicker: () => void;
  quit: () => void;
}

export const useGame = create<GameState>((set, get) => ({
  career: null,
  busy: null,
  error: null,
  ticker: null,
  async run(op, label) {
    set({ busy: label, error: null });
    try {
      const before = get().career?.round ?? 0;
      const c = await engine().call<Career>(op, (m) => set({ busy: m }));
      const after = c.round;
      const ticker = (op.type === 'toJanuary' || op.type === 'secondHalf') && after > before ? { from: before + 1, to: after, key: Date.now() } : get().ticker;
      set({ career: c, busy: null, ticker });
      void autosave(c);
      return c;
    } catch (e) {
      set({ busy: null, error: e instanceof Error ? e.message : String(e) });
      return null;
    }
  },
  newCareer: (seed, tier) => get().run({ type: 'new', seed, tier }, 'Generating the league'),
  loadCareer: (career) => get().run({ type: 'load', career }, 'Loading career'),
  toJanuary: () => get().run({ type: 'toJanuary' }, 'Simulating to January'),
  secondHalf: () => get().run({ type: 'secondHalf' }, 'Simulating the second half'),
  startSummer: () => get().run({ type: 'startSummer' }, 'Summer'),
  boardPick: (id, choice) => get().run({ type: 'boardPick', id, choice }, 'Board pick'),
  release: (ids, loan) => get().run({ type: 'release', ids, loan }, 'Releasing'),
  loanDecision: (playerId, choice) => get().run({ type: 'loanDecision', playerId, choice }, choice === 'return' ? 'Bringing him back' : choice === 'loan' ? 'Loaning him out' : 'Releasing'),
  promote: (id) => get().run({ type: 'promote', id }, 'Promoting'),
  nextSeason: () => get().run({ type: 'nextSeason' }, 'Starting the next season'),
  updateTactic: (tactic) => get().run({ type: 'updateTactic', tactic }, 'Saving tactic'),
  confirmJanuaryTactic: (tactic) => get().run({ type: 'confirmJanuaryTactic', tactic }, 'Applying the change'),
  setRole: (playerId, role) => get().run({ type: 'setRole', playerId, role }, 'Saving role'),
  setActiveTactic: (id) => get().run({ type: 'setActiveTactic', id }, 'Switching tactic'),
  addTactic: (copyOf, use) => get().run({ type: 'addTactic', copyOf, use }, 'Adding tactic'),
  deleteTactic: (id) => get().run({ type: 'deleteTactic', id }, 'Removing tactic'),
  readout: (tactic, januarySavedId) => engine().call<ReadoutResult>({ type: 'readout', tactic, januarySavedId }),
  clearError: () => set({ error: null }),
  clearTicker: () => set({ ticker: null }),
  quit: () => set({ career: null, ticker: null }),
}));
