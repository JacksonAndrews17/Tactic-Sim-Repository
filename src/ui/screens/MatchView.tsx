import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { matchInsights } from '../../engine/insights';
import type { Career, Lineup, MatchResult } from '../../engine/model';
import { getShape } from '../../engine/shapes';
import { tacticShapes } from '../../engine/positions';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { Card } from '../components/ui';
import { clubName, f2 } from '../format';

const TYPE_LABEL: Record<string, string> = { open: 'Open play', transition: 'Counter-attack', setpiece: 'Set piece', secondball: 'Second ball after a regain' };

const SUB_REASON: Record<string, string> = { tired: 'tired', injury: 'injury', tactical: 'tactical', protect: 'Protecting the lead', push: 'Chasing the game' };

export function MatchView() {
  const { career } = useGame();
  const { arg, go } = useUi();
  if (!career || !arg) return null;
  const r = career.results[arg];
  if (!r) return <Card><span className="muted">That match is from a previous season.</span> <button type="button" className="btn small" onClick={() => go('season')}>Back to the season</button></Card>;
  const names = [clubName(career, r.home), clubName(career, r.away)];
  return (
    <>
      <div className="row">
        <button type="button" className="btn small" onClick={() => go('season')}>Back</button>
        <h1 data-testid="match-title">{names[0]} {r.goals[0]} - {r.goals[1]} {names[1]}</h1>
        <span className="muted">Matchday {r.round} · xG {f2(r.xg[0])} - {f2(r.xg[1])} · shots {r.shots[0]} - {r.shots[1]}</span>
      </div>
      <Card title="Insights">
        <ul className="list-plain">{matchInsights(r, career.humanId).map((l) => <li key={l} className="insight">{l}</li>)}</ul>
      </Card>
      <div className="grid cols-2">
        <XgTimeline r={r} names={names} you={r.home === career.humanId ? 0 : 1} />
        <Momentum r={r} names={names} you={r.home === career.humanId ? 0 : 1} />
      </div>
      <div className="grid cols-2">
        <Funnels r={r} names={names} you={r.home === career.humanId ? 0 : 1} />
        <Transitions r={r} names={names} />
      </div>
      <div className="grid cols-2">
        <LineupCard career={career} r={r} lineup={r.lineups[0]} name={names[0]} />
        <LineupCard career={career} r={r} lineup={r.lineups[1]} name={names[1]} />
      </div>
      <ShotList career={career} r={r} />
    </>
  );
}

function XgTimeline({ r, names, you }: { r: MatchResult; names: string[]; you: number }) {
  const col = (t: number) => (t === you ? 'var(--accent)' : 'var(--ink-3)');
  const cum = [0, 0];
  const pts: { minute: number; home: number; away: number }[] = [{ minute: 0, home: 0, away: 0 }];
  const goals: { minute: number; team: number; y: number }[] = [];
  for (const s of [...r.shotList].sort((a, b) => a.minute - b.minute)) {
    const t = s.clubId === r.home ? 0 : 1;
    cum[t] += s.xg;
    pts.push({ minute: s.minute, home: Number(cum[0].toFixed(3)), away: Number(cum[1].toFixed(3)) });
    if (s.goal) goals.push({ minute: s.minute, team: t, y: cum[t] });
  }
  pts.push({ minute: 90, home: Number(cum[0].toFixed(3)), away: Number(cum[1].toFixed(3)) });
  const bands: { x1: number; x2: number; team: number; mode: string }[] = [];
  for (const seg of r.segments) for (const t of [0, 1]) if (seg.mode[t] !== 'normal') bands.push({ x1: seg.minute, x2: seg.minute + 10, team: t, mode: seg.mode[t] });
  const merged: typeof bands = [];
  for (const b of bands) {
    const last = merged.find((m) => m.team === b.team && m.mode === b.mode && m.x2 === b.x1);
    if (last) last.x2 = b.x2; else merged.push({ ...b });
  }
  return (
    <Card title="xG timeline">
      <div style={{ height: 260 }}>
        <ResponsiveContainer>
          <LineChart data={pts}>
            <CartesianGrid stroke="var(--line)" />
            <XAxis dataKey="minute" type="number" domain={[0, 90]} ticks={[0, 15, 30, 45, 60, 75, 90]} />
            <YAxis />
            <Tooltip formatter={(v: number) => v.toFixed(2)} labelFormatter={(m) => `Minute ${m}`} />
            <Legend />
            {merged.map((b, i) => (
              <ReferenceArea key={i} x1={b.x1} x2={b.x2} y1={0} fill={col(b.team)} fillOpacity={0.1} />
            ))}
            <Line type="stepAfter" dataKey="home" name={names[0]} stroke={col(0)} dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="away" name={names[1]} stroke={col(1)} dot={false} strokeWidth={2} isAnimationActive={false} />
            {goals.map((g, i) => <ReferenceDot key={i} x={g.minute} y={g.y} r={5} fill={col(g.team)} stroke="var(--panel)" label={{ value: 'Goal', position: 'top', fontSize: 9 }} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="small ink2">
        {merged.length ? `Shaded: ${merged.map((b) => `${names[b.team]} ${b.mode === 'protect' ? 'protecting a lead' : 'pushing'}, ${b.x1} to ${b.x2} minutes`).join('; ')}.` : 'No situational modes were active in this match.'}
      </div>
    </Card>
  );
}

function Momentum({ r, names, you }: { r: MatchResult; names: string[]; you: number }) {
  const data = r.segments.map((s) => ({ seg: `${s.minute}-${s.minute + 10}`, home: Number(s.xg[0].toFixed(3)), away: -Number(s.xg[1].toFixed(3)) }));
  return (
    <Card title="Momentum: xG per 10 minutes">
      <div style={{ height: 260 }}>
        <ResponsiveContainer>
          <BarChart data={data} stackOffset="sign">
            <CartesianGrid stroke="var(--line)" />
            <XAxis dataKey="seg" fontSize={10} />
            <YAxis tickFormatter={(v: number) => Math.abs(v).toFixed(1)} />
            <Tooltip formatter={(v: number, n: string) => [Math.abs(v).toFixed(2), n === 'home' ? names[0] : names[1]]} />
            <ReferenceLine y={0} stroke="var(--ink-3)" />
            <Bar dataKey="home" name={names[0]} stackId="a" fill={you === 0 ? 'var(--accent)' : 'var(--ink-3)'} isAnimationActive={false} />
            <Bar dataKey="away" name={names[1]} stackId="a" fill={you === 1 ? 'var(--accent)' : 'var(--ink-3)'} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function Funnels({ r, names, you }: { r: MatchResult; names: string[]; you: number }) {
  const steps: { key: keyof MatchResult['stats'][0]; label: string }[] = [
    { key: 'sequences', label: 'Sequences' }, { key: 'pastBuildUp', label: 'Past build-up' }, { key: 'pastProgression', label: 'Past progression' },
    { key: 'finalThirdEntries', label: 'Final-third entries' }, { key: 'shots', label: 'Shots' }, { key: 'bigChances', label: 'Big chances' },
  ];
  return (
    <Card title="Possession funnel: where attacks broke down">
      <div className="grid cols-2">
        {[0, 1].map((t) => {
          const data = steps.map((s) => ({ step: s.label, value: r.stats[t][s.key] as number }));
          return (
            <div key={t}>
              <h3 className="small">{names[t]}</h3>
              <div style={{ height: 200 }}>
                <ResponsiveContainer>
                  <BarChart data={data} layout="vertical" margin={{ left: 10 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="step" width={110} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="value" isAnimationActive={false} label={{ position: 'right', fontSize: 10 }}>
                      {data.map((d) => <Cell key={d.step} fill={t === you ? 'var(--accent)' : 'var(--ink-3)'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Transitions({ r, names }: { r: MatchResult; names: string[] }) {
  const s = r.stats;
  const rows: [string, string, string][] = [
    ['High turnovers won', String(s[0].highTurnoversWon), String(s[1].highTurnoversWon)],
    ['Counter-press regains', String(s[0].counterpressRegains), String(s[1].counterpressRegains)],
    ['Counter-attack shots', String(s[0].transitionShots), String(s[1].transitionShots)],
    ['Counter-attack xG', f2(s[0].transitionXg), f2(s[1].transitionXg)],
    ['Set-piece xG', f2(s[0].setPieceXg), f2(s[1].setPieceXg)],
    ['Possession (estimate)', `${Math.round(s[0].possession * 100)}%`, `${Math.round(s[1].possession * 100)}%`],
    ['xG conceded after 70 minutes', f2(s[0].lateXgAgainst), f2(s[1].lateXgAgainst)],
    ['High turnovers from restarts', String(s[0].highTurnoversFromRestarts ?? 0), String(s[1].highTurnoversFromRestarts ?? 0)],
    ['Fouls (estimate)', String(Math.round(s[0].fouls ?? 0)), String(Math.round(s[1].fouls ?? 0))],
    ['Set pieces conceded', String(s[0].setPiecesConceded ?? 0), String(s[1].setPiecesConceded ?? 0)],
    ['Crosses faced (estimate)', String(Math.round(s[0].crossesFaced ?? 0)), String(Math.round(s[1].crossesFaced ?? 0))],
    ['Offside catches (estimate)', String(Math.round(s[0].offsideCatches ?? 0)), String(Math.round(s[1].offsideCatches ?? 0))],
    ['Offside trap beaten', String(s[0].trapBeaten ?? 0), String(s[1].trapBeaten ?? 0)],
  ];
  return (
    <Card title="Transitions and set pieces">
      <table className="data"><thead><tr><th /><th className="num">{names[0]}</th><th className="num">{names[1]}</th></tr></thead>
        <tbody>{rows.map(([k, a, b]) => <tr key={k}><td>{k}</td><td className="num">{a}</td><td className="num">{b}</td></tr>)}</tbody></table>
    </Card>
  );
}

function nameOf(r: MatchResult, id: string | null | undefined): string {
  return id ? r.names?.[id] ?? '' : '';
}

function LineupCard({ career, r, lineup, name }: { career: Career; r: MatchResult; lineup: Lineup; name: string }) {
  const openPlayer = useUi((s) => s.openPlayer);
  const club = career.clubs.find((c) => c.id === lineup.clubId);
  const t = club?.tactics.find((x) => x.id === lineup.tacticId);
  const shape = t ? tacticShapes(t).oop : getShape('4-3-3', 'oop');
  const line = (id: string) => r.players.find((p) => p.playerId === id);
  const W = 360, H = 260;
  return (
    <Card title={`${name} line-up`}>
      <div className="small ink2">Familiarity {Math.round(lineup.familiarity * 100)}% · chemistry {Math.round(lineup.chemistry * 100)}% · bench gap {lineup.benchGap.toFixed(2)}</div>
      <div className="pitch-wrap" style={{ marginTop: 6 }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${name} line-up`}>
          {lineup.starters.map((s) => {
            const sl = shape.slots[s.slot];
            const x = 6 + (sl.x / 100) * (W - 12), y = H - 6 - (sl.y / 100) * (H - 12);
            const l = line(s.playerId);
            const sub = r.subs.find((x2) => x2.off === s.playerId);
            return (
              <g key={s.playerId} transform={`translate(${x - 34},${y - 15})`} style={{ cursor: 'pointer' }} onClick={() => openPlayer(s.playerId)}>
                <title>{`${nameOf(r, s.playerId)}: rating ${l ? l.rating.toFixed(1) : 'none'}, ${l?.minutes ?? 0} minutes, condition ${s.condition} at kick-off${sub ? `, off at ${sub.minute}'` : ''}`}</title>
                <rect width="68" height="30" rx="4" fill="var(--panel)" stroke="var(--line-strong)" />
                <text x="34" y="12" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="var(--ink)">{nameOf(r, s.playerId).split(' ').slice(-1)[0]}</text>
                <text x="34" y="24" textAnchor="middle" fontSize="7.5" fill="var(--ink-2)">{l ? l.rating.toFixed(1) : ''} · {sub ? `${sub.minute}'` : `${l?.minutes ?? 0}m`} · c{s.condition}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="small" style={{ marginTop: 6 }}>
        Substitutions: {r.subs.filter((s) => s.clubId === lineup.clubId).map((s) => `${s.minute}' ${nameOf(r, s.on)} for ${nameOf(r, s.off)} (${SUB_REASON[s.reason]})`).join('; ') || 'none'}
      </div>
      <div className="small muted">Bench: {lineup.bench.map((id) => nameOf(r, id)).filter(Boolean).join(', ')}</div>
      <div className="tiny muted">Chips: match rating · minutes (or minute substituted) · condition at kick-off.</div>
    </Card>
  );
}

function ShotList({ career, r }: { career: Career; r: MatchResult }) {
  return (
    <Card title="Shot list">
      <table className="data" aria-label="Shot list">
        <thead><tr><th className="num">Min</th><th>Team</th><th>Player</th><th>Assist</th><th>Chance type</th><th className="num">xG</th><th>Outcome</th></tr></thead>
        <tbody>
          {[...r.shotList].sort((a, b) => a.minute - b.minute).map((s, i) => (
            <tr key={i} className={s.clubId === career.humanId ? 'you' : ''}>
              <td className="num">{s.minute}</td><td>{clubName(career, s.clubId)}</td><td>{nameOf(r, s.playerId)}</td>
              <td className="small">{nameOf(r, s.assistId)}</td><td className="small">{TYPE_LABEL[s.type] ?? s.type}</td>
              <td className="num">{f2(s.xg)}</td><td>{s.goal ? <b className="good">Goal</b> : <span className="muted">No goal</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
