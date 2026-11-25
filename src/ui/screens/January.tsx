import { HALF_LUCK_SD } from '../../engine/board';
import type { Career, TransferMove } from '../../engine/model';
import { PLAYING_TIME_LABEL, PLAYING_TIME_ROLES, ROLE_START_BAND, averageRating, type Player, type PlayingTimeRole } from '../../engine/players';
import { overall } from '../../engine/ratings';
import { table } from '../../engine/season';
import { suggestRelease } from '../../engine/squadRules';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { Card, Kpi, Stars, Tag } from '../components/ui';
import { bestRole } from '../../engine/ratings';
import { getRole } from '../../engine/roles';
import { RoleSelect } from '../components/RoleSelect';
import { clubName, f1, f2, human, ordinal, pct, playerById, signed } from '../format';

/** Suggest a role whose band fits what the first half showed (only where the evidence is clear). */
export function suggestedRole(p: Player): PlayingTimeRole | null {
  if (p.season.availableMatches < 8) return null;
  const share = p.season.starts / p.season.availableMatches;
  const avg = averageRating(p) ?? 6.5;
  const [lo, hi] = ROLE_START_BAND[p.role];
  if (share > hi + 0.08 && avg >= 6.8) {
    const up = PLAYING_TIME_ROLES.find((r) => share >= ROLE_START_BAND[r][0] - 0.05 && r !== p.role && PLAYING_TIME_ROLES.indexOf(r) < PLAYING_TIME_ROLES.indexOf(p.role));
    return up ?? null;
  }
  if (share < lo - 0.15 && avg < 6.6 && p.role !== 'emergency') {
    const down = PLAYING_TIME_ROLES.find((r) => PLAYING_TIME_ROLES.indexOf(r) > PLAYING_TIME_ROLES.indexOf(p.role) && share <= ROLE_START_BAND[r][1] + 0.05);
    return down ?? null;
  }
  return null;
}

export function MoveCards({ career, moves }: { career: Career; moves: TransferMove[] }) {
  const openPlayer = useUi((s) => s.openPlayer);
  if (!moves.length) return <span className="muted small">No moves.</span>;
  return (
    <div className="grid cols-3">
      {moves.map((m) => {
        const p = playerById(career, m.playerId);
        return (
          <div key={`${m.kind}-${m.playerId}`} className="cardlet" role="button" tabIndex={0} onClick={() => p && openPlayer(m.playerId)} onKeyDown={(e) => { if (e.key === 'Enter' && p) openPlayer(m.playerId); }}>
            <div className="row"><b>{m.name}</b><span className="muted small">{m.position}, {m.age}</span><span style={{ flex: 1 }} />
              <Tag kind={m.kind === 'arrival' ? 'good' : m.kind === 'academy' ? 'you' : m.kind === 'departure' || m.kind === 'release' ? 'bad' : undefined}>{m.kind === 'academy' ? 'ACADEMY' : m.kind.toUpperCase()}</Tag></div>
            <div className="small ink2">{m.reason}{!m.otherClub ? '' : m.kind === 'arrival' ? `, from ${clubName(career, m.otherClub)}` : m.kind === 'departure' ? `, to ${clubName(career, m.otherClub)}` : ''}</div>
            <div className="small">Overall <b className="num">{m.overall}</b> · quality vs your starters <b className={`num ${m.quality >= 0 ? 'good' : 'bad'}`}>{signed(m.quality, 2)} SD</b></div>
            {m.kind === 'arrival' && p && (() => {
              const ipB = bestRole(p, p.primary, 'ip', career.normalisation.pop);
              const oopB = bestRole(p, p.primary, 'oop', career.normalisation.pop);
              return (
                <>
                  <div className="small">Role fit: {getRole(ipB.id).name} <Stars n={ipB.stars} />, {getRole(oopB.id).name} <Stars n={oopB.stars} /></div>
                  <div className="tiny muted">Starts at {pct(Object.values(p.tacticFamiliarity)[0] ?? 0.4)} familiarity, and his chemistry with new teammates starts low and builds over about 8 matches together.</div>
                </>
              );
            })()}
          </div>
        );
      })}
    </div>
  );
}

export function ReleasePanel({ career }: { career: Career }) {
  const { release } = useGame();
  const club = human(career);
  if (career.pendingRelease <= 0) return null;
  const suggestion = suggestRelease(club);
  return (
    <Card section="release" title={`25-man cap: release or loan ${career.pendingRelease} player${career.pendingRelease > 1 ? 's' : ''}`}>
      <div className="notice warn small" style={{ marginBottom: 8 }}>You have {club.squad.length} registered players. The game suggests the lowest-value player{suggestion ? `: ${suggestion.name}` : ''}. A player you loan out is back next summer, when you decide whether to keep him.</div>
      <table className="data">
        <thead><tr><th>Player</th><th>Age</th><th>Pos</th><th className="num">Overall</th><th>Role</th><th /></tr></thead>
        <tbody>
          {[...club.squad].sort((a, b) => overall(a) - overall(b)).map((p) => (
            <tr key={p.id} className={suggestion?.id === p.id ? 'diff-del' : ''}>
              <td>{p.name}{suggestion?.id === p.id && <> <Tag>Suggested</Tag></>}</td><td className="num">{Math.floor(p.age)}</td><td>{p.primary}</td><td className="num">{overall(p)}</td><td className="small">{PLAYING_TIME_LABEL[p.role]}</td>
              <td className="row">
                <button type="button" className="btn small" data-testid={`release-${p.id}`} onClick={() => void release([p.id], false)}>Release</button>
                <button type="button" className="btn small" onClick={() => void release([p.id], true)}>Loan out</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function January() {
  const { career, setRole, secondHalf, busy } = useGame();
  const go = useUi((s) => s.go);
  if (!career) return null;
  if (career.phase !== 'january') return <Card><span className="muted">The January checkpoint opens after matchday 19.</span></Card>;
  const club = human(career);
  const moves = career.transfers.filter((t) => t.season === career.season && t.window === 'january').flatMap((t) => t.moves);
  const tbl = table(career);
  const pos = tbl.findIndex((r) => r.clubId === career.humanId) + 1;
  const row = tbl[pos - 1];
  const b = career.board;
  const z = b.halfZ ?? 0;
  return (
    <>
      <h1>January checkpoint</h1>
      <Card title="What happened">
        <div className="small ink2" style={{ marginBottom: 8 }}>The January window happened instantly: fewer and smaller moves than summer.</div>
        <MoveCards career={career} moves={moves} />
      </Card>
      <ReleasePanel career={career} />
      <div className="grid cols-4">
        <Card><Kpi label="Board mood" value={<span style={{ fontSize: 14 }} data-testid="board-mood">{b.mood}</span>} /></Card>
        <Card><Kpi label="Half-season score" value={signed(z, 2)} tone={z >= 0 ? 'good' : 'bad'} sub={`(points ${row.points} - first-half par ${f1(b.parFirstHalf)}) / ${HALF_LUCK_SD.toFixed(1)}`} /></Card>
        <Card><Kpi label="Position" value={ordinal(pos)} sub={`${row.points} points, target ${ordinal(b.targetPosition)}`} /></Card>
        <Card><Kpi label="Par for the season" value={`${f1(b.par)}`} sub={`First half ${f1(b.parFirstHalf)} + second half ${f1(b.parSecondHalf ?? 0)} (recomputed with your squad now)`} /></Card>
      </div>
      <Card title="Performance review: change playing-time roles freely (no familiarity cost)">
        <table className="data" aria-label="Performance review">
          <thead><tr><th>Player</th><th>Role</th><th className="num">Starts</th><th className="num">Minutes</th><th className="num">Avg rating</th><th className="num">xG</th><th className="num">xA</th><th className="num">Start share</th><th className="num">Role target</th><th>Suggestion</th></tr></thead>
          <tbody>
            {[...club.squad].sort((a, c) => c.season.minutes - a.season.minutes).map((p) => {
              const share = p.season.availableMatches ? p.season.starts / p.season.availableMatches : 0;
              const [lo, hi] = ROLE_START_BAND[p.role];
              const sug = suggestedRole(p);
              const avg = averageRating(p);
              return (
                <tr key={p.id} className={sug ? 'diff-add' : ''}>
                  <td>{p.name}{p.tags.includes('NEW') && <> <Tag kind="you">NEW</Tag></>}</td>
                  <td><RoleSelect p={p} /></td>
                  <td className="num">{p.season.starts}</td><td className="num">{p.season.minutes}</td><td className="num">{avg ? f1(avg) : 'none'}</td>
                  <td className="num">{f2(p.season.xg)}</td><td className="num">{f2(p.season.xa)}</td>
                  <td className={`num ${share < lo || share > hi ? 'bad' : ''}`}>{pct(share)}</td><td className="num small muted">{pct(lo)} to {pct(hi)}</td>
                  <td>{sug && <button type="button" className="btn small" onClick={() => void setRole(p.id, sug)}>Make {PLAYING_TIME_LABEL[sug]}</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Card title="Your move">
        <div className="row">
          <button type="button" className="btn" onClick={() => void secondHalf().then((c) => c && go('season'))} disabled={!!busy || career.pendingRelease > 0} data-testid="keep-system">Keep the system and continue</button>
          <button type="button" className="btn" onClick={() => go('tactics')} data-testid="edit-tactic">Edit tactic (shows the change cost)</button>
          <span className="small muted">Situational sliders and playing-time roles are free to change. Changing the tactic itself costs familiarity, steeply with the size of the change.</span>
        </div>
        {career.januaryEdits && <div className="small" style={{ marginTop: 8 }} data-testid="january-applied">Applied: tactic distance {career.januaryEdits.tacticDistance.toFixed(2)}, starting eleven familiarity now {pct(career.januaryEdits.familiarityAfter)}.</div>}
      </Card>
    </>
  );
}
