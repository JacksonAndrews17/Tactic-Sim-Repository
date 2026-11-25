import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, isCongested, JANUARY_AFTER_ROUND } from '../../engine/calendar';
import type { Career, CompactResult } from '../../engine/model';
import { table } from '../../engine/season';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { Card, Seg, Tag } from '../components/ui';
import { clubName, clubOf, f1, f2, human, verdict } from '../format';

export function Season() {
  const { career, ticker, clearTicker } = useGame();
  const go = useUi((s) => s.go);
  const [tab, setTab] = useState<'fixtures' | 'results' | 'table'>('fixtures');
  useEffect(() => { if (career && career.round > 0) setTab('results'); }, [career]);
  if (!career) return null;
  const done = () => {
    clearTicker();
    if (career.phase === 'january') go('january');
    else if (career.phase === 'review') go('review');
    else if (career.phase === 'over') go('over');
  };
  return (
    <>
      <div className="row"><h1>Season</h1><span style={{ flex: 1 }} /><Seg label="Season view" value={tab} onChange={setTab} options={[{ v: 'fixtures', label: 'Fixtures' }, { v: 'results', label: 'Results' }, { v: 'table', label: 'Table' }]} /></div>
      {ticker && <Ticker career={career} from={ticker.from} to={ticker.to} tickKey={ticker.key} onDone={done} />}
      {!ticker && tab === 'fixtures' && <Fixtures career={career} />}
      {!ticker && tab === 'results' && <Results career={career} />}
      {!ticker && tab === 'table' && <LeagueTable career={career} />}
    </>
  );
}

function myMatches(c: Career): { round: number; date: string; rest: number; opp: string; home: boolean; res?: CompactResult }[] {
  const byId = new Map(c.matches.map((m) => [m.id, m]));
  return c.calendar.map((r) => {
    const f = r.fixtures.find((x) => x.home === c.humanId || x.away === c.humanId)!;
    return { round: r.round, date: r.date, rest: r.restDays, opp: f.home === c.humanId ? f.away : f.home, home: f.home === c.humanId, res: f.resultId ? byId.get(f.resultId) : undefined };
  });
}

function strengthRank(c: Career, id: string): number {
  return Object.keys(c.board.parByClub).sort((a, b) => c.board.parByClub[b] - c.board.parByClub[a]).indexOf(id) + 1;
}

function Fixtures({ career }: { career: Career }) {
  const rows = myMatches(career);
  return (
    <Card title="Fixtures">
      <table className="data" aria-label="Fixtures">
        <thead><tr><th className="num">MD</th><th>Date</th><th className="num">Rest days</th><th>Opponent</th><th>Venue</th><th className="num">Strength rank</th><th>Style</th><th>Result</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const opp = clubOf(career, r.opp);
            const cong = isCongested(career.calendar[r.round - 1]);
            return (
              <tr key={r.round} className={cong ? 'diff-del' : ''}>
                <td className="num">{r.round}</td><td>{formatDate(r.date)}</td><td className="num">{r.rest}{cong && <> <Tag kind="bad">Congested</Tag></>}</td>
                <td>{opp?.name}</td><td>{r.home ? 'Home' : 'Away'}</td><td className="num">{strengthRank(career, r.opp)}</td><td className="small">{opp?.style}</td>
                <td className="num">{r.res ? `${r.res.goals[r.home ? 0 : 1]}-${r.res.goals[r.home ? 1 : 0]}` : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function Results({ career }: { career: Career }) {
  const go = useUi((s) => s.go);
  const rows = myMatches(career).filter((r) => r.res);
  const pace = career.pace.map((p) => ({ round: p.round, Points: p.points, Par: Number(p.par.toFixed(1)), 'Expected points from chances': Number(p.xPoints.toFixed(1)) }));
  if (!rows.length) return <Card><span className="muted">No results yet. Simulate to January from the top bar.</span></Card>;
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)' }}>
      <Card title="Results">
        <table className="data" aria-label="Results">
          <thead><tr><th className="num">MD</th><th>Opponent</th><th /><th className="num">Score</th><th className="num">xG</th><th>Verdict</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const i = r.home ? 0 : 1;
              const m = r.res!;
              const gf = m.goals[i], ga = m.goals[1 - i];
              return (
                <tr key={r.round} className="click" tabIndex={0} onClick={() => go('match', m.id)} onKeyDown={(e) => { if (e.key === 'Enter') go('match', m.id); }} data-testid={`result-${r.round}`}>
                  <td className="num">{r.round}</td><td>{clubName(career, r.opp)}</td><td className="small muted">{r.home ? 'H' : 'A'}</td>
                  <td className={`num ${gf > ga ? 'good' : gf < ga ? 'bad' : ''}`}><b>{gf}-{ga}</b></td>
                  <td className="num">{f2(m.xg[i])} - {f2(m.xg[1 - i])}</td><td className="small">{verdict(gf, ga, m.xg[i], m.xg[1 - i])}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <div className="stack">
        <Card title="Points vs par pace">
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={pace}>
                <CartesianGrid stroke="var(--line)" />
                <XAxis dataKey="round" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line dataKey="Points" stroke="var(--accent)" dot={false} isAnimationActive={false} strokeWidth={2} />
                <Line dataKey="Par" stroke="var(--ink-3)" dot={false} isAnimationActive={false} strokeDasharray="4 3" />
                <Line dataKey="Expected points from chances" stroke="var(--ink-2)" dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <LeagueTable career={career} compact />
      </div>
    </div>
  );
}

export function LeagueTable({ career, compact }: { career: Career; compact?: boolean }) {
  const rows = useMemo(() => table(career), [career]);
  return (
    <Card title="League table">
      <div className="table-wrap">
      <table className="data" aria-label="League table" data-testid="league-table">
        <thead><tr><th className="num">Pos</th><th>Club</th><th className="num">P</th>{!compact && <><th className="num">W</th><th className="num">D</th><th className="num">L</th><th className="num">GF</th><th className="num">GA</th></>}<th className="num">GD</th><th className="num">Pts</th>{!compact && <><th className="num">xG</th><th className="num">xGA</th><th className="num">xPts</th></>}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.clubId} className={r.clubId === career.humanId ? 'you' : ''} style={i === 17 ? { borderTop: '2px solid var(--bad)' } : undefined}>
              <td className="num">{i + 1}</td><td>{clubName(career, r.clubId)}{clubOf(career, r.clubId)?.promoted && <span className="muted small"> (promoted)</span>}</td><td className="num">{r.played}</td>
              {!compact && <><td className="num">{r.won}</td><td className="num">{r.drawn}</td><td className="num">{r.lost}</td><td className="num">{r.gf}</td><td className="num">{r.ga}</td></>}
              <td className="num">{r.gf - r.ga}</td><td className="num"><b>{r.points}</b></td>
              {!compact && <><td className="num">{f1(r.xgf)}</td><td className="num">{f1(r.xga)}</td><td className="num">{f1(r.xPoints)}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </Card>
  );
}

/** Results ticker: fixtures resolve top to bottom in about two seconds, skippable with one key. */
function Ticker({ career, from, to, tickKey, onDone }: { career: Career; from: number; to: number; tickKey: number; onDone: () => void }) {
  const rows = myMatches(career).filter((r) => r.round >= from && r.round <= to);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const step = Math.max(40, 2000 / Math.max(1, rows.length));
    const id = window.setInterval(() => setShown((s) => (s >= rows.length ? s : s + 1)), step);
    return () => window.clearInterval(id);
  }, [tickKey, rows.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); onDone(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);
  const finished = shown >= rows.length;
  const human0 = human(career);
  return (
    <Card title={`Matchdays ${from} to ${to}`} actions={<button type="button" className="btn primary" onClick={onDone} data-testid="ticker-continue">{finished ? (career.phase === 'january' ? 'Go to the January checkpoint' : career.phase === 'over' ? 'Continue' : 'Review the season') : 'Skip (Space)'}</button>}>
      <div aria-live="polite">
        {rows.map((r, i) => {
          const i0 = r.home ? 0 : 1;
          const m = r.res;
          const visible = i < shown && m;
          return (
            <div key={r.round} className={`ticker-row ${visible ? '' : 'pending'}`}>
              <span className="num muted">MD {r.round}</span>
              <span className="right">{r.home ? human0.name : clubName(career, r.opp)}</span>
              <b className="num" style={{ textAlign: 'center' }}>{visible ? `${m!.goals[0]} - ${m!.goals[1]}` : ' - '}</b>
              <span>{r.home ? clubName(career, r.opp) : human0.name}</span>
              <span className="small muted num">{visible ? `xG ${f2(m!.xg[i0])} - ${f2(m!.xg[1 - i0])}` : ''}</span>
            </div>
          );
        })}
      </div>
      {to === JANUARY_AFTER_ROUND && finished && <div className="small muted" style={{ marginTop: 6 }}>The season pauses here for January.</div>}
    </Card>
  );
}
