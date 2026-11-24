import { useGame } from '../../store/game';
import { Card, Kpi } from '../components/ui';
import { clubName, f1, ordinal, signed } from '../format';
import { seasonLabel } from '../../engine/career';
import type { Career } from '../../engine/model';

export function HistoryTable({ career }: { career: Career }) {
  return (
    <table className="data" aria-label="Career history" data-testid="history-table">
      <thead><tr><th>Season</th><th>Club</th><th>Tier</th><th className="num">Target</th><th className="num">Finish</th><th className="num">Points</th><th className="num">Par</th><th className="num">Z</th><th>Grade</th><th className="num">Years left</th><th>Champion</th><th>Trophies</th></tr></thead>
      <tbody>
        {career.history.map((h) => (
          <tr key={h.season}>
            <td>{seasonLabel(h.season)}</td><td>{h.clubName}</td><td className="small">{h.tier}</td><td className="num">{ordinal(h.targetPosition)}</td>
            <td className={`num ${h.position <= h.targetPosition ? 'good' : 'bad'}`}>{ordinal(h.position)}</td><td className="num">{h.points}</td><td className="num">{f1(h.par)}</td>
            <td className={`num ${h.z >= 0 ? 'good' : 'bad'}`}>{signed(h.z, 2)}</td><td>{h.grade}</td><td className="num">{h.yearsBefore} to {h.yearsAfter}</td>
            <td className="small">{clubName(career, h.champion)}</td><td className="small">{h.trophies.join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function careerScore(c: Career) {
  return {
    seasons: c.history.length,
    trophies: c.history.flatMap((h) => h.trophies).length,
    totalZ: c.history.reduce((s, h) => s + h.z, 0),
  };
}

export function History() {
  const { career } = useGame();
  if (!career) return null;
  const s = careerScore(career);
  const link = `${location.origin}${location.pathname}?seed=${encodeURIComponent(career.seed)}`;
  return (
    <>
      <h1>History</h1>
      <div className="grid cols-4">
        <Card><Kpi label="Seasons" value={s.seasons} /></Card>
        <Card><Kpi label="Trophies" value={s.trophies} /></Card>
        <Card><Kpi label="Total Z" value={signed(s.totalZ, 2)} tone={s.totalZ >= 0 ? 'good' : 'bad'} /></Card>
        <Card><Kpi label="Seed to share" value={<span className="num" style={{ fontSize: 16 }}>{career.seed}</span>} sub={<span className="small">{link}</span>} /></Card>
      </div>
      <Card title="Seasons">{career.history.length ? <HistoryTable career={career} /> : <span className="muted">Your first season is still in progress.</span>}</Card>
    </>
  );
}
