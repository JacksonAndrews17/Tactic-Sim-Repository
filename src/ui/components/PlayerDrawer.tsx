import { useEffect } from 'react';
import { ageCurveStage, ATTR_LABEL, GOALKEEPING, MENTAL, PHYSICAL, PLAYING_TIME_LABEL, TECHNICAL, averageRating, isGoalkeeper, type AttrKey } from '../../engine/players';
import { bestRole, overall, roleStars } from '../../engine/ratings';
import { getRole, rolesForPosition } from '../../engine/roles';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { attrColour, f1, f2, playerById, positionsOf } from '../format';
import { Sparkline, Stars } from './ui';

export function PlayerDrawer() {
  const { drawerPlayerId, openPlayer } = useUi();
  const career = useGame((s) => s.career);
  useEffect(() => {
    if (!drawerPlayerId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') openPlayer(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerPlayerId, openPlayer]);
  if (!career || !drawerPlayerId) return null;
  const p = playerById(career, drawerPlayerId);
  if (!p) return null;
  const pop = career.normalisation.pop;
  const groups: [string, readonly AttrKey[]][] = isGoalkeeper(p)
    ? [['Goalkeeping', GOALKEEPING], ['Mental', MENTAL], ['Physical', PHYSICAL]]
    : [['Technical', TECHNICAL], ['Mental', MENTAL], ['Physical', PHYSICAL]];
  const s = p.season;
  const avg = averageRating(p);
  const roles = [...rolesForPosition(p.primary, 'ip'), ...rolesForPosition(p.primary, 'oop')].map((r) => ({ r, stars: roleStars(p, r.id, p.primary, pop) })).sort((a, b) => b.stars - a.stars);
  const stage = ageCurveStage(p);
  return (
    <>
      <div className="drawer-backdrop" onClick={() => openPlayer(null)} />
      <aside className="drawer" role="dialog" aria-label={`${p.name} details`} data-testid="player-drawer">
        <div className="row">
          <div style={{ flex: 1 }}>
            <h2>{p.name}</h2>
            <div className="ink2 small">{Math.floor(p.age)} years, {p.nationality}, {positionsOf(p)} · {PLAYING_TIME_LABEL[p.role]} · overall {overall(p)}</div>
          </div>
          <button type="button" className="btn small" onClick={() => openPlayer(null)} autoFocus>Close</button>
        </div>
        <div className="row small">
          <span>Age curve: <b>{stage === 'pre-peak' ? 'Pre-peak' : stage === 'peak' ? 'Peak' : 'Decline'}</b></span>
          <span>Condition <b className="num">{Math.round(p.condition)}</b></span>
          <span>Morale <b className="num">{p.morale.toFixed(2)}</b></span>
          <span>Contract <b className="num">{p.contractYears}</b> yr</span>
          {p.injury && <span className="bad">Injured: {p.injury.kind}, {p.injury.daysLeft} days</span>}
        </div>
        <div className="attr-grid">
          {groups.map(([name, keys]) => (
            <div key={name} className="stack" style={{ gap: 2 }}>
              <h3 className="small">{name}</h3>
              {keys.map((k) => (
                <div key={k} className="attr" style={{ background: attrColour(p.attrs[k]) }}>
                  <span>{ATTR_LABEL[k]}</span><b className="num">{Math.round(p.attrs[k])}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div>
          <h3>Role suitability at {positionsOf(p).split(',')[0]}</h3>
          <table className="data">
            <tbody>
              {roles.slice(0, 8).map(({ r, stars }) => (
                <tr key={r.id}><td>{r.name}</td><td className="small muted">{r.side === 'ip' ? 'In possession' : 'Out of possession'}</td><td><Stars n={stars} /></td></tr>
              ))}
            </tbody>
          </table>
          <div className="small muted">Best in possession: {getRole(bestRole(p, p.primary, 'ip', pop).id).name}. Best out of possession: {getRole(bestRole(p, p.primary, 'oop', pop).id).name}.</div>
        </div>
        <div className="grid cols-2">
          <div><h3>Development this season</h3><Sparkline values={p.dev.overallHistory} width={220} /></div>
          <div><h3>Form (last 10 ratings)</h3><Sparkline values={p.form} width={220} min={4} max={10} /></div>
        </div>
        <div>
          <h3>Season stats</h3>
          <table className="data">
            <thead><tr><th className="num">Starts</th><th className="num">Sub</th><th className="num">Min</th><th className="num">Avg rating</th><th className="num">Goals</th><th className="num">Assists</th><th className="num">xG</th><th className="num">xA</th></tr></thead>
            <tbody><tr>
              <td className="num">{s.starts}</td><td className="num">{s.subApps}</td><td className="num">{s.minutes}</td><td className="num">{avg ? f1(avg) : 'none'}</td>
              <td className="num">{s.goals}</td><td className="num">{s.assists}</td><td className="num">{f2(s.xg)}</td><td className="num">{f2(s.xa)}</td>
            </tr></tbody>
          </table>
        </div>
      </aside>
    </>
  );
}
