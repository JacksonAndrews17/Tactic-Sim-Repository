/**
 * Engine operations behind the worker. Pure engine calls on a single career held in the worker.
 * Kept separate from the worker entry so it can be unit tested in Node.
 */
import {
  applyBoardPick, confirmJanuaryTactic, createCareer, decideLoanReturn, januaryBoard, januaryWindow, promoteAcademyPlayer, releasePlayers, simulateFirstHalf,
  simulateSecondHalf, startNextSeason, startSummer, SAVE_VERSION,
} from '../engine/career';
import { familiarityCap, preseasonDrill } from '../engine/familiarity';
import type { Norm } from '../engine/league';
import type { Career, Tactic } from '../engine/model';
import { roleChanged } from '../engine/morale';
import { buildReadout, instructionTradeoff, leagueAverageSliders, sliderTradeoff } from '../engine/readout';
import { INSTRUCTION_KEYS } from '../engine/instructions';
import { humanClub } from '../engine/season';
import { cloneTactic, newTacticId, normaliseTactic, tacticDistance, validateRoles } from '../engine/tactics';
import { SLIDER_KEYS } from '../engine/types';
import type { Op, OpResult, ReadoutResult } from './protocol';

export class EngineHost {
  career: Career | null = null;

  private need(): Career {
    if (!this.career) throw new Error('No career loaded');
    return this.career;
  }

  run(op: Op, progress: (msg: string) => void = () => {}): OpResult {
    switch (op.type) {
      case 'new':
        progress('Generating the league and calibrating squads');
        this.career = createCareer(op.seed, { tier: op.tier });
        return this.career;
      case 'load':
        if (op.career.version !== SAVE_VERSION) throw new Error(`Save version ${op.career.version} is not supported (expected ${SAVE_VERSION})`);
        // saves from before the instructions: default the missing fields
        for (const club of op.career.clubs) for (const t of club.tactics) { normaliseTactic(t); validateRoles(t, club.squad, op.career.normalisation.pop); }
        this.career = op.career;
        return this.career;
      case 'toJanuary': {
        const c = this.need();
        progress('Simulating August to December');
        simulateFirstHalf(c);
        progress('January window and board review');
        januaryWindow(c);
        januaryBoard(c);
        return c;
      }
      case 'secondHalf': {
        const c = this.need();
        if (c.pendingRelease > 0) throw new Error(`Release ${c.pendingRelease} player(s) to get back to 25 first`);
        progress('Simulating January to May');
        simulateSecondHalf(c);
        return c;
      }
      case 'startSummer':
        progress('Summer: departures');
        startSummer(this.need());
        return this.need();
      case 'boardPick':
        applyBoardPick(this.need(), op.id, op.choice);
        return this.need();
      case 'release':
        releasePlayers(this.need(), op.ids, op.loan);
        return this.need();
      case 'loanDecision':
        decideLoanReturn(this.need(), op.playerId, op.choice);
        return this.need();
      case 'promote':
        promoteAcademyPlayer(this.need(), op.id);
        return this.need();
      case 'nextSeason':
        progress('Calibrating par for the new season');
        startNextSeason(this.need());
        return this.need();
      case 'updateTactic': {
        const c = this.need();
        const club = humanClub(c);
        const i = club.tactics.findIndex((t) => t.id === op.tactic.id);
        if (i < 0) throw new Error('Unknown tactic');
        const before = club.tactics[i];
        const free = c.phase === 'preseason' || c.phase === 'summer';
        const next = normaliseTactic(cloneTactic(op.tactic));
        if (!free && tacticDistance(before, next) > 0) throw new Error('In-season tactic changes go through the January change cost');
        club.tactics[i] = next;
        if (free) preseasonDrill(club);
        return c;
      }
      case 'confirmJanuaryTactic': {
        const c = this.need();
        if (c.phase !== 'january') throw new Error('Tactic changes with a familiarity cost happen in January');
        confirmJanuaryTactic(c, normaliseTactic(cloneTactic(op.tactic)));
        return c;
      }
      case 'setRole': {
        const c = this.need();
        const p = humanClub(c).squad.find((x) => x.id === op.playerId);
        if (!p) throw new Error('Unknown player');
        roleChanged(p, p.role, op.role);
        p.role = op.role;
        return c;
      }
      case 'setActiveTactic': {
        const club = humanClub(this.need());
        if (!club.tactics.some((t) => t.id === op.id)) throw new Error('Unknown tactic');
        club.activeTacticId = op.id;
        return this.need();
      }
      case 'addTactic': {
        const c = this.need();
        const club = humanClub(c);
        if (club.tactics.length >= 3) throw new Error('Up to 3 tactics');
        const src = club.tactics.find((t) => t.id === op.copyOf) ?? club.tactics[0];
        const t = cloneTactic(src);
        t.id = newTacticId(club.id, club.tactics);
        t.name = `Tactic ${String.fromCharCode(65 + club.tactics.length)}`;
        t.use = op.use;
        if (src.use === 'all') src.use = op.use === 'stronger' ? 'similar' : 'stronger';
        club.tactics.push(t);
        const cap = familiarityCap(club.tactics.length, true);
        const free = c.phase === 'preseason' || c.phase === 'summer';
        for (const p of club.squad) {
          for (const tt of club.tactics) {
            if (free) p.tacticFamiliarity[tt.id] = cap;
            else if (tt.id === t.id) p.tacticFamiliarity[t.id] = Math.min(cap, p.tacticFamiliarity[src.id] ?? 0.4);
          }
        }
        return c;
      }
      case 'deleteTactic': {
        const c = this.need();
        const club = humanClub(c);
        if (club.tactics.length <= 1) throw new Error('Keep at least one tactic');
        club.tactics = club.tactics.filter((t) => t.id !== op.id);
        if (club.activeTacticId === op.id) club.activeTacticId = club.tactics[0].id;
        if (club.tactics.length === 1) club.tactics[0].use = 'all';
        if (c.phase === 'preseason' || c.phase === 'summer') preseasonDrill(club);
        return c;
      }
      case 'readout': {
        const c = this.need();
        const club = humanClub(c);
        const saved = op.januarySavedId ? club.tactics.find((t) => t.id === op.januarySavedId) : undefined;
        const res: ReadoutResult = {
          readout: buildReadout(club, op.tactic as Tactic, c.normalisation as Norm, saved),
          leagueSliders: leagueAverageSliders(c.clubs),
          tradeoffs: {
            ...Object.fromEntries(SLIDER_KEYS.map((k) => [k, sliderTradeoff(k, op.tactic.sliders[k], club)])),
            ...Object.fromEntries([...INSTRUCTION_KEYS, 'restart' as const].map((k) => [k, instructionTradeoff(k, normaliseTactic(cloneTactic(op.tactic as Tactic)))])),
          },
        };
        return res;
      }
    }
  }
}
