import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { moraleLabel } from '../../engine/morale';
import { PLAYING_TIME_LABEL, PLAYING_TIME_ROLES, POSITION_GROUP, ROLE_START_BAND, type PlayingTimeRole } from '../../engine/players';
import { slotScore } from '../../engine/ratings';
import { getShape } from '../../engine/shapes';
import { MAX_SQUAD, RESERVES, STARTERS, SUBSTITUTES, tierCounts } from '../../engine/squadRules';
import { activeTactic } from '../../engine/tactics';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import { DataTable } from '../components/DataTable';
import { RoleSelect } from '../components/RoleSelect';
import { BandBar, Card, Seg, Stars, Tag } from '../components/ui';
import { f1, f2, human, pct, posLabel, positionsOf } from '../format';
import { playerRows, roleName, type PlayerRow } from '../view';

const ROLE_SHADE: Record<PlayingTimeRole, string> = {
  star: 'var(--accent)', important: 'color-mix(in srgb, var(--accent) 72%, var(--panel))', regular: 'color-mix(in srgb, var(--accent) 50%, var(--panel))',
  squad: 'color-mix(in srgb, var(--ink-3) 85%, var(--panel))', prospect: 'color-mix(in srgb, var(--ink-3) 60%, var(--panel))', fringe: 'color-mix(in srgb, var(--ink-3) 40%, var(--panel))', emergency: 'color-mix(in srgb, var(--ink-3) 22%, var(--panel))',
};

type Tab = 'table' | 'time' | 'depth';

export function Squad() {
  const [tab, setTab] = useState<Tab>('table');
  return (
    <>
      <div className="row"><h1>Squad</h1><span className="grow" style={{ flex: 1 }} /><Seg label="Squad view" value={tab} onChange={setTab} options={[{ v: 'table', label: 'Table' }, { v: 'time', label: 'Playing time' }, { v: 'depth', label: 'Depth chart' }]} /></div>
      {tab === 'table' && <SquadTable />}
      {tab === 'time' && <PlayingTime />}
      {tab === 'depth' && <DepthChart />}
    </>
  );
}

function SquadTable() {
  const { career } = useGame();
  const openPlayer = useUi((s) => s.openPlayer);
  const [group, setGroup] = useState<'all' | 'GK' | 'DEF' | 'MID' | 'FWD'>('all');
  const [tagFilter, setTagFilter] = useState<'all' | 'NEW' | 'ACADEMY' | 'INJURED' | 'POACH RISK'>('all');
  const club = career ? human(career) : null;
  const rows = useMemo(() => (career && club ? playerRows(career, club) : []), [career, club]);
  const filtered = rows.filter((r) => (group === 'all' || POSITION_GROUP[r.p.primary] === group) && (tagFilter === 'all' || r.flags.includes(tagFilter)));
  const columns = useMemo<ColumnDef<PlayerRow, unknown>[]>(() => [
    { id: 'name', header: 'Name', accessorFn: (r) => r.p.name, cell: (c) => <b>{c.getValue() as string}</b> },
    { id: 'flags', header: 'Flags', accessorFn: (r) => r.flags.join(' '), cell: (c) => <span className="flags">{(c.row.original.flags).map((f) => <Tag key={f} kind={f === 'INJURED' || f === 'POACH RISK' ? 'bad' : f === 'NEW' ? 'you' : undefined}>{f}</Tag>)}</span> },
    { id: 'age', header: 'Age', accessorFn: (r) => r.p.age, cell: (c) => Math.floor(c.getValue() as number), meta: { num: true } },
    { id: 'pos', header: 'Positions', accessorFn: (r) => positionsOf(r.p) },
    { id: 'tier', header: 'Squad tier', accessorFn: (r) => r.tier, cell: (c) => <span className="small">{({ starter: 'Starter', substitute: 'Substitute', reserve: 'Reserve' } as const)[c.getValue() as 'starter']}</span> },
    {
      id: 'role', header: 'Playing-time role', accessorFn: (r) => r.p.role,
      cell: (c) => <RoleSelect p={c.row.original.p} testid={`role-${c.row.original.p.id}`} />,
    },
    { id: 'ip', header: 'IP role', accessorFn: (r) => r.ipStars, cell: (c) => <span className="small">{roleName(c.row.original.ipRole)} <Stars n={c.row.original.ipStars} /></span> },
    { id: 'oop', header: 'OOP role', accessorFn: (r) => r.oopStars, cell: (c) => <span className="small">{roleName(c.row.original.oopRole)} <Stars n={c.row.original.oopStars} /></span> },
    { id: 'overall', header: 'Overall', accessorFn: (r) => r.overall, meta: { num: true } },
    { id: 'cond', header: 'Condition', accessorFn: (r) => Math.round(r.p.condition), meta: { num: true } },
    { id: 'morale', header: 'Morale', accessorFn: (r) => r.p.morale, cell: (c) => <span className="small">{moraleLabel(c.getValue() as number)}</span> },
    { id: 'starts', header: 'Starts', accessorFn: (r) => r.p.season.starts, meta: { num: true } },
    { id: 'subs', header: 'Sub apps', accessorFn: (r) => r.p.season.subApps, meta: { num: true } },
    { id: 'min', header: 'Minutes', accessorFn: (r) => r.p.season.minutes, meta: { num: true } },
    { id: 'avg', header: 'Avg rating', accessorFn: (r) => r.avgRating ?? -1, cell: (c) => (c.row.original.avgRating === null ? <span className="muted">none</span> : f1(c.row.original.avgRating)), meta: { num: true } },
    { id: 'goals', header: 'Goals', accessorFn: (r) => r.p.season.goals, meta: { num: true } },
    { id: 'assists', header: 'Assists', accessorFn: (r) => r.p.season.assists, meta: { num: true } },
    { id: 'xg', header: 'xG', accessorFn: (r) => r.p.season.xg, cell: (c) => f2(c.getValue() as number), meta: { num: true } },
    { id: 'xa', header: 'xA', accessorFn: (r) => r.p.season.xa, cell: (c) => f2(c.getValue() as number), meta: { num: true } },
    { id: 'contract', header: 'Contract', accessorFn: (r) => r.p.contractYears, cell: (c) => `${c.getValue()} yr`, meta: { num: true } },
  ], []);
  if (!career || !club) return null;
  const counts = tierCounts(club);
  return (
    <Card>
      <div className="row" style={{ marginBottom: 8 }}>
        <Seg label="Position group" value={group} onChange={setGroup} options={[{ v: 'all', label: 'All' }, { v: 'GK', label: 'GK' }, { v: 'DEF', label: 'DEF' }, { v: 'MID', label: 'MID' }, { v: 'FWD', label: 'FWD' }]} />
        <label className="small ink2">Tag <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value as typeof tagFilter)} aria-label="Tag filter">
          <option value="all">Any</option><option value="NEW">NEW</option><option value="ACADEMY">ACADEMY</option><option value="INJURED">INJURED</option><option value="POACH RISK">POACH RISK</option>
        </select></label>
      </div>
      <DataTable label="Squad" data={filtered} columns={columns} columnToggle onRowClick={(r) => openPlayer(r.p.id)} initialSort={[{ id: 'overall', desc: true }]}
        footer={<span data-testid="squad-count">{club.squad.length} of {MAX_SQUAD} registered: {counts.starter} starters / {counts.substitute} substitutes / {counts.reserve} reserves (cap {STARTERS} / {SUBSTITUTES} / {RESERVES}). Academy: {club.academy.length} outside the 25.</span>} />
    </Card>
  );
}

function PlayingTime() {
  const { career } = useGame();
  if (!career) return null;
  const club = human(career);
  const t = activeTactic(club);
  const xi = new Set(t.slots.map((s) => s.playerId));
  const projected = career.round === 0;
  const matches = Math.max(1, career.round);
  const rows = club.squad.map((p) => {
    const [lo, hi] = ROLE_START_BAND[p.role];
    const share = projected ? (xi.has(p.id) ? Math.min(0.97, (lo + hi) / 2 + 0.03) : (lo + hi) / 2) : p.season.availableMatches ? p.season.starts / p.season.availableMatches : 0;
    const minutes = projected ? share * 38 * 88 : p.season.minutes;
    return { p, share, minutes, lo, hi };
  });
  const total = rows.reduce((s, r) => s + r.minutes, 0) || 1;
  const byPlayer = rows.filter((r) => r.minutes > 0).sort((a, b) => b.minutes - a.minutes).map((r) => ({ name: r.p.name, value: Math.round(r.minutes), role: r.p.role }));
  const byRole = PLAYING_TIME_ROLES.map((role) => {
    const rs = rows.filter((r) => r.p.role === role);
    if (!rs.length) return null;
    const [lo, hi] = ROLE_START_BAND[role];
    return { role: PLAYING_TIME_LABEL[role], actual: Math.round((100 * rs.reduce((s, r) => s + r.share, 0)) / rs.length), lo: Math.round(lo * 100), hi: Math.round(hi * 100), minutesShare: Math.round((100 * rs.reduce((s, r) => s + r.minutes, 0)) / total) };
  }).filter(Boolean) as { role: string; actual: number; lo: number; hi: number; minutesShare: number }[];
  return (
    <>
      <div className="notice">{projected ? 'Projected from the selection rules: each role\'s typical start share when fit. After each half this shows actual minutes.' : `Actual playing time after ${matches} matchdays. Start shares are per match the player was fit for.`}</div>
      <div className="grid cols-2">
        <Card title={`Share of ${projected ? 'projected ' : ''}minutes by player`}>
          <div style={{ height: 300 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={byPlayer} dataKey="value" nameKey="name" outerRadius={120} innerRadius={50} isAnimationActive={false}>
                  {byPlayer.map((d) => <Cell key={d.name} fill={ROLE_SHADE[d.role]} stroke="var(--panel)" />)}
                </Pie>
                <Tooltip formatter={(v: number) => [`${v} minutes`, 'Minutes']} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="row small">{PLAYING_TIME_ROLES.map((r) => <span key={r} className="row" style={{ gap: 4 }}><span className="swatch" style={{ background: ROLE_SHADE[r] }} />{PLAYING_TIME_LABEL[r]}</span>)}</div>
        </Card>
        <Card title="Start share by role vs the role's target band">
          <div style={{ height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={byRole} layout="vertical" margin={{ left: 40 }}>
                <XAxis type="number" domain={[0, 100]} unit="%" />
                <YAxis type="category" dataKey="role" width={140} />
                <Tooltip formatter={(v: number, n: string) => [`${v}%`, n === 'actual' ? 'Start share' : n === 'lo' ? 'Band low' : 'Band high']} />
                <Legend />
                <Bar dataKey="lo" name="Band low" fill="var(--line-strong)" isAnimationActive={false} />
                <Bar dataKey="hi" name="Band high" fill="var(--line)" isAnimationActive={false} />
                <Bar dataKey="actual" name="Start share" fill="var(--accent)" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <Card title="Per player: start share against the role's band">
        <table className="data">
          <thead><tr><th>Player</th><th>Role</th><th style={{ width: '40%' }}>Start share (band shaded)</th><th className="num">Share</th><th className="num">Band</th><th /></tr></thead>
          <tbody>
            {rows.sort((a, b) => b.share - a.share).map((r) => {
              const out = r.share < r.lo || r.share > r.hi;
              return (
                <tr key={r.p.id}>
                  <td>{r.p.name}</td><td className="small">{PLAYING_TIME_LABEL[r.p.role]}</td>
                  <td><BandBar value={r.share} lo={r.lo} hi={r.hi} label={`${pct(r.share)} against ${pct(r.lo)} to ${pct(r.hi)}`} /></td>
                  <td className="num">{pct(r.share)}</td><td className="num small muted">{pct(r.lo)} to {pct(r.hi)}</td>
                  <td>{out && !projected && <Tag kind="bad">{r.share < r.lo ? 'Below band' : 'Above band'}</Tag>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </>
  );
}

function DepthChart() {
  const { career } = useGame();
  const openPlayer = useUi((s) => s.openPlayer);
  if (!career) return null;
  const club = human(career);
  const t = activeTactic(club);
  const ip = getShape(t.ipShape, 'ip'), oop = getShape(t.oopShape, 'oop');
  const pop = career.normalisation.pop;
  return (
    <Card title={`Depth chart for ${t.name} (${oop.name} out of possession, ${ip.name} in possession)`}>
      <table className="data">
        <tbody>
          {oop.slots.map((sl, i) => {
            const ranked = club.squad.map((p) => ({ p, s: slotScore(p, ip.slots[i].pos, sl.pos, pop) })).sort((a, b) => b.s - a.s).slice(0, 5);
            return (
              <tr key={i}>
                <td style={{ width: 90 }}><b>{posLabel(sl.pos)}</b>{ip.slots[i].pos !== sl.pos && <span className="muted small"> / {posLabel(ip.slots[i].pos)}</span>}</td>
                {ranked.map(({ p, s }) => (
                  <td key={p.id}>
                    <button type="button" className={`btn small ${t.slots[i].playerId === p.id ? 'primary' : ''}`} onClick={() => openPlayer(p.id)} title={`Fit score ${s.toFixed(2)}`}>
                      {p.name}
                    </button>{' '}
                    <span className="tag">{PLAYING_TIME_LABEL[p.role]}</span>{p.injury && <Tag kind="bad">INJ</Tag>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
