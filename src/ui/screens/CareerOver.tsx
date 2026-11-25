import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { Card, Kpi } from '../components/ui';
import { signed } from '../format';
import { careerScore, HistoryTable } from './History';

export function CareerOver() {
  const { career, quit } = useGame();
  const go = useUi((s) => s.go);
  if (!career) return null;
  const s = careerScore(career);
  return (
    <>
      <h1>Career over</h1>
      <div className="notice bad" data-testid="career-over-reason">{career.careerOver?.reason ?? 'Your time at the club is over.'}</div>
      <div className="grid cols-4">
        <Card><Kpi label="Seasons survived" value={s.seasons} /></Card>
        <Card><Kpi label="Trophies" value={s.trophies} /></Card>
        <Card><Kpi label="Sum of Z" value={signed(s.totalZ, 2)} tone={s.totalZ >= 0 ? 'good' : 'bad'} /></Card>
        <Card><Kpi label="Seed" value={<span className="num" style={{ fontSize: 16 }}>{career.seed}</span>} sub="Share it: friends get the same starting squad" /></Card>
      </div>
      <Card title="Your career"><HistoryTable career={career} /></Card>
      <div className="row"><button type="button" className="btn primary" onClick={() => { quit(); go('new'); }}>Start a new career</button></div>
    </>
  );
}
