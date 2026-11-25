import { useState } from 'react';
import { POSITIONS, POSITION_LABEL, type Position } from '../../engine/players';
import { overall } from '../../engine/ratings';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { Card, Tag } from '../components/ui';
import { human, playerById, signed } from '../format';
import { MoveCards, ReleasePanel } from './January';

const PICK_POSITIONS = POSITIONS;

export function Summer() {
  const { career, boardPick, promote, loanDecision, busy } = useGame();
  const openPlayer = useUi((s) => s.openPlayer);
  const [choice, setChoice] = useState<string | null>(null);
  const [positions, setPositions] = useState<Position[]>(['ST', 'CB']);
  const [keepId, setKeepId] = useState<string>('');
  if (!career) return null;
  if (career.phase !== 'summer') return <Card><span className="muted">The summer window opens after the season review.</span></Card>;
  const club = human(career);
  const t = career.transfers.filter((x) => x.season === career.season && x.window === 'summer').flatMap((x) => x.moves);
  const departures = t.filter((m) => m.kind === 'departure');
  const arrivals = t.filter((m) => m.kind === 'arrival' || m.kind === 'release');
  const academy = t.filter((m) => m.kind === 'academy');
  const picking = career.summerStep === 'pick';
  const opt = career.boardOptions.find((o) => o.id === choice);
  const confirm = () => {
    if (!opt) return;
    void boardPick(opt.id, { positions: opt.needsPosition ? positions.slice(0, opt.needsPosition) : undefined, playerId: opt.id === 'keep-star' ? keepId || career.blockableDepartures[0] : undefined });
  };
  return (
    <>
      <h1>Summer</h1>
      <Card title="Departures">
        <MoveCards career={career} moves={departures} />
      </Card>
      {picking && (
        <Card section="board-pick" title={`Board pick: choose one of ${career.boardOptions.length}`}>
          {career.board.extraOption && <div className="notice small" style={{ marginBottom: 8 }}>You exceeded expectations, so the board added a sixth option.</div>}
          <div className="grid cols-3" role="radiogroup" aria-label="Board options">
            {career.boardOptions.map((o) => (
              <div key={o.id} className={`cardlet ${choice === o.id ? 'selected' : ''}`} role="radio" aria-checked={choice === o.id} tabIndex={0} data-testid={`board-${o.id}`}
                onClick={() => setChoice(o.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setChoice(o.id); }}>
                <b>{o.name}</b>
                <span className="small ink2">{o.effect}</span>
              </div>
            ))}
          </div>
          {opt && (
            <div className="stack" style={{ marginTop: 10 }}>
              {opt.needsPosition && (
                <div className="row">
                  {Array.from({ length: opt.needsPosition }, (_, i) => (
                    <label key={i} className="small ink2">Position {i + 1}{' '}
                      <select value={positions[i]} aria-label={`Position ${i + 1}`} onChange={(e) => setPositions((p) => { const n = [...p]; n[i] = e.target.value as Position; return n; })}>
                        {PICK_POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {opt.id === 'keep-star' && (
                career.blockableDepartures.length ? (
                  <label className="small ink2">Block the departure of{' '}
                    <select value={keepId || career.blockableDepartures[0]} onChange={(e) => setKeepId(e.target.value)} aria-label="Player to keep">
                      {career.blockableDepartures.map((id) => <option key={id} value={id}>{career.departedPlayers[id]?.name} ({departures.find((d) => d.playerId === id)?.reason})</option>)}
                    </select>
                  </label>
                ) : <span className="small warn">Nobody you could keep left this summer: this pick would have no effect.</span>
              )}
              <div className="row">
                <button type="button" className="btn primary" onClick={confirm} disabled={!!busy} data-testid="confirm-board-pick">Confirm: {opt.name}</button>
                <span className="small muted">Then the rest of the window (random signings, academy intake) happens.</span>
              </div>
            </div>
          )}
        </Card>
      )}
      {(career.loansOut ?? []).length > 0 && (
        <Card section="loans" title="Back from loan">
          {picking && (career.loansOut ?? []).some((l) => l.due) && <div className="notice small" style={{ marginBottom: 8 }}>Decide on these players after the board pick, once the summer signings are in.</div>}
          <div className="table-wrap"><table className="data" aria-label="Players back from loan">
            <thead><tr><th>Player</th><th className="num">Age</th><th>Pos</th><th className="num">Overall</th><th className="num">Contract</th><th /></tr></thead>
            <tbody>
              {(career.loansOut ?? []).map(({ player: p, due }) => (
                <tr key={p.id}>
                  <td>{p.name}</td><td className="num">{Math.floor(p.age)}</td><td>{p.primary}</td><td className="num">{overall(p)}</td>
                  <td className="num">{p.contractYears} yr{p.contractYears === 1 ? '' : 's'}</td>
                  <td>
                    {due ? (
                      <div className="row" style={{ gap: 6 }}>
                        <button type="button" className="btn small" disabled={picking || !!busy} data-testid={`loan-back-${p.id}`} onClick={() => void loanDecision(p.id, 'return')}>Bring back</button>
                        <button type="button" className="btn small" disabled={picking || !!busy} data-testid={`loan-again-${p.id}`} onClick={() => void loanDecision(p.id, 'loan')}>Loan again</button>
                        <button type="button" className="btn small ghost danger" disabled={picking || !!busy} data-testid={`loan-free-${p.id}`} onClick={() => void loanDecision(p.id, 'release')}>Release</button>
                      </div>
                    ) : <span className="small muted">On loan until next summer</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="small muted" style={{ marginTop: 6 }}>Bringing a player back can take you over 25; you then release or loan someone.</div>
        </Card>
      )}
      {!picking && <ReleasePanel career={career} />}
      {!picking && (
        <>
          <Card title="Arrivals"><MoveCards career={career} moves={arrivals} /></Card>
          <Card title="Academy intake (outside the 25)">
            <MoveCards career={career} moves={academy} />
            <div style={{ marginTop: 8 }}>
              <h3 className="small">Academy pool</h3>
              <table className="data">
                <thead><tr><th>Prospect</th><th className="num">Age</th><th>Pos</th><th className="num">Overall</th><th /></tr></thead>
                <tbody>
                  {club.academy.map((p) => (
                    <tr key={p.id}>
                      <td><button type="button" className="btn ghost small" onClick={() => openPlayer(p.id)}>{p.name}</button> <Tag kind="you">ACADEMY</Tag>{p.tags.includes('GENERATIONAL') && <> <Tag kind="good">GENERATIONAL</Tag></>}</td>
                      <td className="num">{Math.floor(p.age)}</td><td>{p.primary}</td><td className="num">{overall(p)}</td>
                      <td><button type="button" className="btn small" disabled={club.squad.length >= 25} onClick={() => void promote(p.id)}>Promote to the 25</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {career.pendingRelease === 0 && <div className="notice">Squad is within the 25-man cap ({club.squad.length} registered). Start the next season from the top bar.</div>}
        </>
      )}
      <Card title="Development over the season">
        <table className="data">
          <thead><tr><th>Player</th><th className="num">Change in overall</th></tr></thead>
          <tbody>
            {career.lastSeasonDev.filter((d) => playerById(career, d.playerId)).slice(0, 6).concat(career.lastSeasonDev.slice(-4)).map((d) => (
              <tr key={d.playerId}><td>{d.name}</td><td className={`num ${d.change >= 0 ? 'good' : 'bad'}`}>{signed(d.change, 1)}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
