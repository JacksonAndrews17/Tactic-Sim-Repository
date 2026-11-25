import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { seasonInsights } from '../../engine/insights';
import { averageRating, PLAYING_TIME_LABEL, type Player } from '../../engine/players';
import { phaseStatsForHalf } from '../../engine/season';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { DataTable } from '../components/DataTable';
import { Card } from '../components/ui';
import { f1, f2, human } from '../format';

const STATS: { key: string; label: string; derive?: (h: Record<string, number>) => number }[] = [
  { key: 'buildUpRate', label: 'Build-up success %', derive: (h) => (100 * h.pastBuildUp) / Math.max(1, h.sequences) },
  { key: 'progressionRate', label: 'Progression %', derive: (h) => (100 * h.pastProgression) / Math.max(1, h.pastBuildUp) },
  { key: 'shots', label: 'Shots' },
  { key: 'xg', label: 'xG' },
  { key: 'xgAgainst', label: 'xG against' },
  { key: 'highTurnoversWon', label: 'High turnovers won' },
  { key: 'highTurnoversConceded', label: 'High turnovers conceded' },
  { key: 'transitionShotsConceded', label: 'Transition shots conceded' },
  { key: 'transitionXgConceded', label: 'Transition xG conceded' },
  { key: 'setPieceXg', label: 'Set-piece xG' },
  { key: 'lateXgAgainst', label: 'xG conceded after 70 minutes' },
  { key: 'lateFatigue', label: 'Late-game fatigue index' },
];

export function Analysis() {
  const { career } = useGame();
  const openPlayer = useUi((s) => s.openPlayer);
  const [highlight, setHighlight] = useState<string | null>(null);
  const club = career ? human(career) : null;
  const cols = useMemo<ColumnDef<Player, unknown>[]>(() => [
    { id: 'name', header: 'Player', accessorFn: (p) => p.name },
    { id: 'role', header: 'Role', accessorFn: (p) => PLAYING_TIME_LABEL[p.role] },
    { id: 'apps', header: 'Apps', accessorFn: (p) => p.season.starts + p.season.subApps, meta: { num: true } },
    { id: 'min', header: 'Minutes', accessorFn: (p) => p.season.minutes, meta: { num: true } },
    { id: 'avg', header: 'Avg rating', accessorFn: (p) => averageRating(p) ?? -1, cell: (c) => (averageRating(c.row.original) ? f1(averageRating(c.row.original)!) : 'none'), meta: { num: true } },
    { id: 'goals', header: 'Goals', accessorFn: (p) => p.season.goals, meta: { num: true } },
    { id: 'assists', header: 'Assists', accessorFn: (p) => p.season.assists, meta: { num: true } },
    { id: 'xg', header: 'xG', accessorFn: (p) => p.season.xg, cell: (c) => f2(c.getValue() as number), meta: { num: true } },
    { id: 'xa', header: 'xA', accessorFn: (p) => p.season.xa, cell: (c) => f2(c.getValue() as number), meta: { num: true } },
    { id: 'hito', header: 'High turnovers', accessorFn: (p) => p.season.highTurnovers, meta: { num: true } },
    { id: 'inj', header: 'Injuries', accessorFn: (p) => p.season.injuries, meta: { num: true } },
  ], []);
  if (!career || !club) return null;
  const halves = [1, 2].map((h) => phaseStatsForHalf(career, career.humanId, h as 1 | 2));
  const val = (h: { mine: Record<string, number>; league: Record<string, number> } | null, side: 'mine' | 'league', s: (typeof STATS)[number]) => (h ? (s.derive ? s.derive(h[side]) : h[side][s.key] ?? 0) : 0);
  const insights = seasonInsights(career);
  const pace = career.pace.map((p) => ({ round: p.round, 'Points minus par': Number((p.points - p.par).toFixed(1)), 'Expected points minus par': Number((p.xPoints - p.par).toFixed(1)) }));
  // availability heat strip: per player, per round, injured or not
  const injuredIn = (pid: string, round: number) => career.injuryLog.some((e) => e.season === career.season && e.playerId === pid && round > e.round && round <= e.round + Math.ceil(e.days / 7));
  const rounds = Array.from({ length: 38 }, (_, i) => i + 1);
  return (
    <>
      <h1>Analysis</h1>
      {career.round === 0 && <div className="notice">Stats appear once matches have been played.</div>}
      <Card title="Insights (click to see the stat behind each)">
        {insights.length ? <ul className="list-plain">{insights.map((l) => (
          <li key={l.id} className={`insight ${l.tone}`}><button type="button" className="btn ghost small" style={{ textAlign: 'left', whiteSpace: 'normal' }} onClick={() => { setHighlight(l.stat); document.getElementById(`stat-${l.stat}`)?.scrollIntoView({ block: 'center' }); }}>{l.text}</button></li>
        ))}</ul> : <span className="muted small">No insights yet.</span>}
      </Card>
      <div className="grid cols-3">
        {STATS.map((s) => {
          const data = [1, 2].map((h, i) => ({ half: h === 1 ? 'First half' : 'Second half', You: Number(val(halves[i], 'mine', s).toFixed(2)), League: Number(val(halves[i], 'league', s).toFixed(2)) })).filter((_, i) => halves[i]);
          return (
            <div key={s.key} id={`stat-${s.key}`} className="card" style={highlight === s.key ? { boxShadow: '0 0 0 2px var(--accent)' } : undefined}>
              <h3 className="small">{s.label} per match</h3>
              <div style={{ height: 150 }}>
                <ResponsiveContainer>
                  <BarChart data={data}>
                    <CartesianGrid stroke="var(--line)" />
                    <XAxis dataKey="half" fontSize={10} /><YAxis fontSize={10} /><Tooltip />
                    <Bar dataKey="You" fill="var(--accent)" isAnimationActive={false} />
                    <Bar dataKey="League" fill="var(--line-strong)" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>
      <Card title="Points vs par over the season" id="stat-xPoints">
        <div style={{ height: 240 }}>
          <ResponsiveContainer>
            <LineChart data={pace}>
              <CartesianGrid stroke="var(--line)" /><XAxis dataKey="round" /><YAxis /><Tooltip /><Legend />
              <Line dataKey="Points minus par" stroke="var(--accent)" dot={false} isAnimationActive={false} strokeWidth={2} />
              <Line dataKey="Expected points minus par" stroke="var(--ink-3)" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid cols-2">
        <Card title="Injury log">
          <table className="data"><thead><tr><th className="num">MD</th><th>Player</th><th>Injury</th><th>Severity</th><th className="num">Days</th></tr></thead>
            <tbody>{career.injuryLog.filter((e) => e.season === career.season).map((e, i) => <tr key={i}><td className="num">{e.round}</td><td>{e.name}</td><td>{e.kind}</td><td className="small">{e.severity}</td><td className="num">{e.days}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Availability by week">
          <div className="small ink2" style={{ marginBottom: 4 }}>Each square is a matchday; red means injured.</div>
          {club.squad.slice(0, 25).map((p) => (
            <div key={p.id} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <span className="tiny" style={{ width: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <div className="heat" style={{ flex: 1 }}>{rounds.map((r) => <div key={r} title={`MD ${r}`} style={{ background: r > career.round ? 'var(--panel-2)' : injuredIn(p.id, r) ? 'var(--bad)' : 'var(--good-soft)' }} />)}</div>
            </div>
          ))}
        </Card>
      </div>
      <Card title="Player season ratings">
        <DataTable label="Player season ratings" data={club.squad} columns={cols} onRowClick={(p) => openPlayer(p.id)} initialSort={[{ id: 'avg', desc: true }]} />
      </Card>
    </>
  );
}
