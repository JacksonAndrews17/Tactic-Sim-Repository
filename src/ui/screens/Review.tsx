import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { reviewLines } from '../../engine/insights';
import { averageRating, devOverall, PLAYING_TIME_LABEL } from '../../engine/players';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { Card, Kpi } from '../components/ui';
import { f1, human, ordinal, signed } from '../format';
import { LeagueTable } from './Season';

export function Review() {
  const { career } = useGame();
  const openPlayer = useUi((s) => s.openPlayer);
  if (!career) return null;
  const rec = career.history.find((h) => h.season === career.season) ?? career.history[career.history.length - 1];
  if (!rec) return <Card><span className="muted">The review appears after matchday 38.</span></Card>;
  const club = human(career);
  const pie = [...club.squad].filter((p) => p.season.minutes > 0).sort((a, b) => b.season.minutes - a.season.minutes).map((p) => ({ name: p.name, value: p.season.minutes }));
  const top = [...club.squad].filter((p) => p.season.minutes >= 900).map((p) => ({ p, avg: averageRating(p) ?? 0 })).sort((a, b) => b.avg - a.avg).slice(0, 5);
  const dev = [...club.squad].map((p) => ({ p, d: devOverall(p) - p.dev.seasonStartOverall })).sort((a, b) => b.d - a.d);
  const lines = reviewLines(career);
  const luck = rec.points - rec.xPoints;
  return (
    <>
      <h1>Season review</h1>
      {career.careerOver && <div className="notice bad">{career.careerOver.reason}</div>}
      <div className="grid cols-4" data-testid="verdict">
        <Card><Kpi label="Target vs result" value={`${ordinal(rec.position)}`} sub={`Target ${ordinal(rec.targetPosition)} (${rec.tier})`} tone={rec.position <= rec.targetPosition ? 'good' : 'bad'} /></Card>
        <Card><Kpi label="Points vs par" value={`${rec.points} vs ${f1(rec.par)}`} sub={`Score Z = ${signed(rec.z, 2)}`} tone={rec.z >= 0 ? 'good' : 'bad'} /></Card>
        <Card><Kpi label="Luck split" value={`${signed(luck, 1)} pts`} sub={`Actual ${rec.points} vs expected from chances ${f1(rec.xPoints)}`} /></Card>
        <Card><Kpi label="Grade" value={<span data-testid="grade">{rec.grade}</span>} sub={`Years left ${rec.yearsBefore} to ${rec.yearsAfter}`} /></Card>
      </div>
      <div className="grid cols-2">
        <LeagueTable career={career} />
        <div className="stack">
          <Card title="What worked">{lines.worked.length ? <ul className="list-plain">{lines.worked.map((l) => <li key={l.id} className="insight good">{l.text}</li>)}</ul> : <span className="muted small">Nothing stood out above the league average.</span>}</Card>
          <Card title="What did not">{lines.didnt.length ? <ul className="list-plain">{lines.didnt.map((l) => <li key={l.id} className="insight bad">{l.text}</li>)}</ul> : <span className="muted small">No clear weak spot against the league average.</span>}</Card>
          <Card title="Playing time this season">
            <div style={{ height: 220 }}>
              <ResponsiveContainer>
                <PieChart><Pie data={pie} dataKey="value" nameKey="name" outerRadius={90} innerRadius={40} isAnimationActive={false}>
                  {pie.map((d, i) => <Cell key={d.name} fill={`color-mix(in srgb, var(--accent) ${Math.max(15, 90 - i * 4)}%, var(--panel))`} stroke="var(--panel)" />)}
                </Pie><Tooltip formatter={(v: number) => [`${v} minutes`, 'Minutes']} /></PieChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </div>
      <div className="grid cols-2">
        <Card title="Top performers (900+ minutes)">
          <table className="data"><thead><tr><th>Player</th><th>Role</th><th className="num">Avg rating</th><th className="num">Goals</th><th className="num">Assists</th></tr></thead>
            <tbody>{top.map(({ p, avg }) => <tr key={p.id} className="click" onClick={() => openPlayer(p.id)}><td>{p.name}</td><td className="small">{PLAYING_TIME_LABEL[p.role]}</td><td className="num">{f1(avg)}</td><td className="num">{p.season.goals}</td><td className="num">{p.season.assists}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Biggest improvers (development this season)">
          <table className="data"><thead><tr><th>Player</th><th className="num">Age</th><th className="num">Change</th></tr></thead>
            <tbody>{[...dev.slice(0, 4), ...dev.slice(-2)].map(({ p, d }) => <tr key={p.id} className="click" onClick={() => openPlayer(p.id)}><td>{p.name}</td><td className="num">{Math.floor(p.age)}</td><td className={`num ${d >= 0 ? 'good' : 'bad'}`}>{signed(d, 1)}</td></tr>)}</tbody></table>
        </Card>
      </div>
    </>
  );
}
