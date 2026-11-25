import { useEffect, useState } from 'react';
import { TIERS } from '../../engine/board';
import { PROFILE_LABEL } from '../../engine/model';
import { PHASE_LABEL, type Readout } from '../../engine/readout';
import { overall } from '../../engine/ratings';
import { activeTactic } from '../../engine/tactics';
import { PHASE_KEYS } from '../../engine/types';
import { useGame } from '../../store/game';
import { saveSlot } from '../../store/saves';
import { useUi } from '../../store/ui';
import { Card, Kpi, Tag } from '../components/ui';
import { f0, human, ordinal, positionsOf } from '../format';

export function ClubBrief() {
  const { career, readout } = useGame();
  const { go, openPlayer } = useUi();
  const [ro, setRo] = useState<Readout | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const club = career ? human(career) : null;
  const tactic = club ? activeTactic(club) : null;
  useEffect(() => {
    if (tactic) void readout(tactic).then((r) => setRo(r.readout));
  }, [tactic, readout]);
  if (!career || !club || !tactic) return null;
  const b = career.board;
  const tier = TIERS.find((t) => t.tier === b.tier)!;
  const key = [...club.squad].sort((a, c) => overall(c) - overall(a)).slice(0, 3);
  // weaknesses relative to the squad's own level, so a strong squad still sees where it is thinnest
  const meanR = ro ? PHASE_KEYS.reduce((s, k) => s + ro.ratings[k], 0) / PHASE_KEYS.length : 0;
  const weak = ro ? [...PHASE_KEYS].sort((a, c) => ro.ratings[a] - ro.ratings[c]).slice(0, 2) : [];
  return (
    <>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <span className="swatch" style={{ width: 28, height: 28, background: `linear-gradient(90deg, ${club.colours.primary} 50%, ${club.colours.secondary} 50%)` }} aria-hidden />
        <div>
          <h1 data-testid="club-name">{club.name}</h1>
          <div className="ink2">Club brief for {career.season === 1 ? 'your first season' : `season ${career.season}`}</div>
        </div>
        <span className="badge" data-testid="tier">{b.tier}</span>
      </div>
      <div className="grid cols-4">
        <Card><Kpi label="Board's headline target" value={tier.label} sub={`Finish ${ordinal(b.targetPosition)} or better`} /></Card>
        <Card><Kpi label="Par points (the luck range)" value={<span data-testid="par">{f0(b.par - 7)} to {f0(b.par + 7)}</span>} sub={`Expected about ${f0(b.par)} with a sensible tactic`} /></Card>
        <Card><Kpi label="Squad strength rank" value={`${b.strengthRank} of 20`} sub="Ranked by the engine's par" /></Card>
        <Card><Kpi label="Squad profile" value={<span style={{ fontSize: 16 }}>{PROFILE_LABEL[club.profile]}</span>} sub={`Likely style: ${club.style}`} /></Card>
      </div>
      <div className="grid cols-2">
        <Card title="Key players">
          <table className="data">
            <thead><tr><th>Name</th><th>Age</th><th>Positions</th><th className="num">Overall</th></tr></thead>
            <tbody>
              {key.map((p) => (
                <tr key={p.id} className="click" onClick={() => openPlayer(p.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') openPlayer(p.id); }}>
                  <td>{p.name}</td><td className="num">{Math.floor(p.age)}</td><td>{positionsOf(p)}</td><td className="num">{overall(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title={`Biggest weaknesses for ${tactic.name === club.style ? club.style : 'your current tactic'}`}>
          {!ro && <span className="muted">Reading the squad</span>}
          {ro && (
            <ul className="list-plain">
              {weak.map((k) => (
                <li key={k}><b>{PHASE_LABEL[k]}</b> <span className="num">{ro.ratings[k] >= 0 ? '+' : ''}{ro.ratings[k].toFixed(2)}</span> <span className="muted">vs league average</span>, <span className="bad num">{(ro.ratings[k] - meanR).toFixed(2)}</span> <span className="muted">below your squad's own level</span></li>
              ))}
              {ro.flags.slice(0, 2).map((f) => <li key={f.text} className="small ink2">{f.text}</li>)}
            </ul>
          )}
        </Card>
      </div>
      <div className="row">
        <button type="button" className="btn primary" onClick={() => go('squad')} data-testid="setup-squad">Set up your squad</button>
        <button type="button" className="btn" onClick={() => go('tactics')}>Go to tactics</button>
        <span className="grow" />
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" className="btn small" onClick={() => void saveSlot(n, career).then(() => setSaved(`Saved to slot ${n}`))}>Save to slot {n}</button>
        ))}
        {saved && <Tag kind="good">{saved}</Tag>}
      </div>
    </>
  );
}
