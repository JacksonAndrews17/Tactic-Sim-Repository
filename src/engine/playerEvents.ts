/**
 * Player events and match ratings (docs/05 section 7). The engine is team-level, so shots, goals,
 * chances and turnovers are attributed to the players on the pitch in proportion to their
 * contribution to the phase that produced them; goals conceded are charged to the defenders and
 * keeper behind the phase that failed.
 */
import type { PlayerMatchLine, ShotLine } from './model';
import { POSITION_GROUP, isGoalkeeper, type Player } from './players';
import { composite, CORNER_WEIGHTS, type PopStats } from './ratings';
import { GENERIC, SHAPE_WEIGHT, getRole } from './roles';
import type { Rng } from './rng';
import type { MatchSim, PhaseKey } from './types';
import type { MatchSelection } from './selection';

interface OnPitch {
  player: Player;
  slot: number;
  from: number;
  to: number;
  ipPos: string;
  oopPos: string;
  ipRole: string;
}

function z(pop: PopStats, key: string, p: Player, w: Record<string, number>): number {
  const st = pop[key] ?? { mu: 10, sd: 2 };
  return (composite(p, w) - st.mu) / st.sd;
}

function involvement(ipRole: string, phase: PhaseKey): number {
  return getRole(ipRole).phases[phase]?.w ?? 0.5;
}

function onPitch(sel: MatchSelection): OnPitch[] {
  const out: OnPitch[] = [];
  sel.entries.forEach((e, slot) => {
    const sub = sel.subs.find((s) => s.slot === slot);
    out.push({ player: e.player, slot, from: 0, to: sub ? sub.minute : 90, ipPos: e.ipPos, oopPos: e.oopPos, ipRole: e.ipRole });
    if (sub) out.push({ player: sub.on, slot, from: sub.minute, to: 90, ipPos: e.ipPos, oopPos: e.oopPos, ipRole: e.ipRole });
  });
  return out;
}

function pickWeighted(rng: Rng, xs: OnPitch[], w: (o: OnPitch) => number, exclude?: string): OnPitch | null {
  const cand = xs.filter((o) => o.player.id !== exclude);
  if (!cand.length) return null;
  return cand[rng.weighted(cand.map(w))];
}

export interface AttributionResult {
  lines: PlayerMatchLine[];
  shots: ShotLine[];
}

/** Tuned so the league mean is about 6.7 and the SD about 0.7 (docs/05 section 7). */
const RATING_BASE = 6.64;
const CREDIT_SCALE = 0.8;

export function attribute(sim: MatchSim, sels: [MatchSelection, MatchSelection], clubIds: [string, string], pop: PopStats, rng: Rng): AttributionResult {
  const shots: ShotLine[] = [];
  const pitch = sels.map(onPitch) as [OnPitch[], OnPitch[]];
  const acc = new Map<string, { goals: number; assists: number; shots: number; xg: number; xa: number; hiTo: number }>();
  const a = (id: string) => {
    if (!acc.has(id)) acc.set(id, { goals: 0, assists: 0, shots: 0, xg: 0, xa: 0, hiTo: 0 });
    return acc.get(id)!;
  };
  const at = (team: 0 | 1, minute: number) => pitch[team].filter((o) => o.from < minute && o.to >= minute);

  for (const ev of sim.shotEvents) {
    const on = at(ev.team, ev.minute);
    if (!on.length) continue;
    let shooter: OnPitch | null;
    if (ev.type === 'setpiece') {
      shooter = pickWeighted(rng, on, (o) => (isGoalkeeper(o.player) ? 0 : (['CB', 'ST'].includes(o.oopPos) ? 1.6 : 1) * Math.exp(0.6 * z(pop, 'sp:far', o.player, CORNER_WEIGHTS.far as Record<string, number>))));
    } else if (ev.type === 'transition') {
      shooter = pickWeighted(rng, on, (o) => ((SHAPE_WEIGHT.TR[o.ipPos as never] ?? 0) + (SHAPE_WEIGHT.FN[o.ipPos as never] ?? 0)) * Math.exp(0.5 * z(pop, 'gen:TR', o.player, GENERIC.TR as Record<string, number>)));
    } else {
      shooter = pickWeighted(rng, on, (o) => (SHAPE_WEIGHT.FN[o.ipPos as never] ?? 0.02) * involvement(o.ipRole, 'FN') * Math.exp(0.5 * z(pop, 'gen:FN', o.player, GENERIC.FN as Record<string, number>)));
    }
    if (!shooter) continue;
    let assist: OnPitch | null = null;
    const assistChance = ev.type === 'setpiece' ? 0.85 : ev.type === 'transition' ? 0.6 : ev.type === 'secondball' ? 0.45 : 0.75;
    if (rng.chance(assistChance)) {
      if (ev.type === 'setpiece') {
        const takers = on.filter((o) => o.player.id !== shooter!.player.id).sort((x, y) => y.player.attrs.setPieces - x.player.attrs.setPieces);
        assist = takers[0] ?? null;
      } else {
        assist = pickWeighted(rng, on, (o) => (SHAPE_WEIGHT.CR[o.ipPos as never] ?? 0.05) * involvement(o.ipRole, 'CR') * Math.exp(0.5 * z(pop, 'gen:CR', o.player, GENERIC.CR as Record<string, number>)), shooter.player.id);
      }
    }
    const s = a(shooter.player.id);
    s.shots++;
    s.xg += ev.xg;
    if (ev.goal) s.goals++;
    if (assist) {
      const as = a(assist.player.id);
      as.xa += ev.xg;
      if (ev.goal) as.assists++;
    }
    shots.push({ minute: ev.minute, clubId: clubIds[ev.team], playerId: shooter.player.id, assistId: assist?.player.id ?? null, type: ev.type, xg: ev.xg, goal: ev.goal });
  }
  // high turnovers won go to the pressers
  for (const team of [0, 1] as const) {
    const n = sim.stats[team].highTurnoversWon;
    for (let i = 0; i < n; i++) {
      const o = pickWeighted(rng, pitch[team], (x) => (SHAPE_WEIGHT.PR[x.oopPos as never] ?? 0.05) * (x.to - x.from) * Math.exp(0.4 * z(pop, 'gen:PR', x.player, GENERIC.PR as Record<string, number>)));
      if (o) a(o.player.id).hiTo++;
    }
  }

  const lines: PlayerMatchLine[] = [];
  for (const team of [0, 1] as const) {
    const gf = sim.goals[team], ga = sim.goals[1 - team];
    const xf = sim.xg[team], xa = sim.xg[1 - team];
    const res = gf > ga ? 0.45 : gf === ga ? 0.08 : -0.3;
    const byPlayer = new Map<string, OnPitch[]>();
    for (const o of pitch[team]) {
      if (!byPlayer.has(o.player.id)) byPlayer.set(o.player.id, []);
      byPlayer.get(o.player.id)!.push(o);
    }
    for (const [id, segs] of byPlayer) {
      const p = segs[0].player;
      const mins = segs.reduce((s, o) => s + o.to - o.from, 0);
      if (mins <= 0) continue;
      const share = mins / 90;
      const st = acc.get(id) ?? { goals: 0, assists: 0, shots: 0, xg: 0, xa: 0, hiTo: 0 };
      const grp = POSITION_GROUP[segs[0].oopPos as never] as string | undefined;
      const defRole = isGoalkeeper(p) ? 1.0 : grp === 'DEF' ? 0.6 : segs[0].oopPos === 'DM' ? 0.35 : grp === 'MID' ? 0.15 : 0.05;
      const credits = 1.0 * st.goals + 0.6 * st.assists + 0.35 * st.xg + 0.5 * st.xa + 0.05 * st.hiTo
        + share * (res + 0.15 * (xf - xa))
        + (ga === 0 && mins >= 60 ? 0.7 * defRole : 0);
      const debits = share * defRole * (0.35 * ga + 0.15 * xa);
      let r = RATING_BASE + CREDIT_SCALE * (credits - debits);
      r += rng.normal(0, 0.4 * (1.1 - p.hidden.consistency / 40) * (1 - 0.2 * p.morale));
      if (mins < 25) r = 6.3 + 0.5 * (r - 6.3);
      r = Math.min(10, Math.max(4, r));
      lines.push({
        playerId: id, clubId: clubIds[team], minutes: mins, rating: Math.round(r * 10) / 10, goals: st.goals, assists: st.assists,
        shots: st.shots, xg: st.xg, xa: st.xa, started: segs.some((o) => o.from === 0), conditionBefore: p.condition, highTurnovers: st.hiTo,
      });
    }
  }
  return { lines, shots };
}
