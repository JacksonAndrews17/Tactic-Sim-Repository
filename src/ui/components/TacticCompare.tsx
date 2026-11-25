import { useEffect, useMemo, useState } from 'react';
import type { Club, Tactic } from '../../engine/model';
import { PHASE_LABEL, type Readout } from '../../engine/readout';
import { tacticDistance } from '../../engine/tactics';
import { PHASE_KEYS } from '../../engine/types';
import { useGame } from '../../store/game';
import { bestIndex, compareSections, USE_LABEL } from '../compare';
import { f2, pct } from '../format';
import { Card } from './ui';

/**
 * Every tactic side by side, the active one first. Fixed-width columns so each header sits over its
 * values; on a narrow screen the table scrolls sideways with the setting names pinned. Cells that
 * differ from the active tactic are highlighted; by default only the settings that differ are shown.
 */
export function TacticCompare({ club, activeId, onClose }: { club: Club; activeId: string; onClose: () => void }) {
  const readout = useGame((s) => s.readout);
  const ts: Tactic[] = useMemo(() => {
    const a = club.tactics.find((t) => t.id === activeId);
    return a ? [a, ...club.tactics.filter((t) => t.id !== activeId)] : club.tactics;
  }, [club, activeId]);
  const [diffOnly, setDiffOnly] = useState(true);
  const [ro, setRo] = useState<(Readout | null)[] | null>(null);
  useEffect(() => {
    let live = true;
    setRo(null);
    void Promise.all(ts.map((t) => readout(t).then((r) => r.readout).catch(() => null))).then((r) => { if (live) setRo(r); });
    return () => { live = false; };
  }, [ts, readout]);

  const names = useMemo(() => new Map(club.squad.map((p) => [p.id, p.name])), [club]);
  const sections = compareSections(ts, (id) => names.get(id) ?? 'Unknown');
  const total = sections.reduce((s, x) => s + x.rows.length, 0);
  const differing = sections.reduce((s, x) => s + x.rows.filter((r) => r.differs).length, 0);
  const n = ts.length;

  return (
    <Card title="Compare tactics" section="compare"
      actions={<>
        <label className="row small ink2" style={{ gap: 4 }}><input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} data-testid="compare-diff-only" /> Differences only</label>
        <button type="button" className="btn small" onClick={onClose}>Close</button>
      </>}>
      <div className="table-wrap compare-wrap">
        <table className="data compare" aria-label="Tactic comparison" data-testid="compare-table" style={{ ['--n' as string]: n }}>
          <colgroup>
            <col className="c-label" />
            {ts.map((t) => <col key={t.id} className="c-val" />)}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="c-sticky">Setting</th>
              {ts.map((t, i) => (
                <th key={t.id} scope="col" className="c-val" data-testid={`compare-col-${i}`}>
                  <div>{t.name}</div>
                  <div className="tiny muted">{i === 0 ? 'Active' : USE_LABEL[t.use]}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <SectionHead title="How each one rates" n={n} />
            {PHASE_KEYS.map((k) => {
              const vals = ro?.map((r) => r?.ratings[k] ?? 0) ?? [];
              const best = ro ? bestIndex(vals) : -1;
              return (
                <tr key={k}>
                  <th scope="row" className="c-sticky">{PHASE_LABEL[k]}</th>
                  {ts.map((t, i) => (
                    <td key={t.id} className={`c-val ${ro ? (vals[i] >= 0 ? 'good' : 'bad') : 'muted'} ${best === i ? 'best' : ''}`}>
                      {ro ? `${vals[i] >= 0 ? '+' : ''}${vals[i].toFixed(2)}` : '...'}
                    </td>
                  ))}
                </tr>
              );
            })}
            <tr>
              <th scope="row" className="c-sticky">Familiarity</th>
              {ts.map((t, i) => <td key={t.id} className="c-val">{ro?.[i] ? pct(ro[i]!.familiarity) : '...'}</td>)}
            </tr>
            <tr>
              <th scope="row" className="c-sticky">Physical load</th>
              {ts.map((t, i) => <td key={t.id} className="c-val">{ro?.[i] ? f2(ro[i]!.load) : '...'}</td>)}
            </tr>
            <tr>
              <th scope="row" className="c-sticky">Distance from {ts[0].name}</th>
              {ts.map((t, i) => <td key={t.id} className="c-val">{i === 0 ? '0.00' : tacticDistance(ts[0], t).toFixed(2)}</td>)}
            </tr>
            {sections.map((sec) => {
              const rows = diffOnly ? sec.rows.filter((r) => r.differs) : sec.rows;
              if (!rows.length) return null;
              return [
                <SectionHead key={`h-${sec.title}`} title={sec.title} n={n} />,
                ...rows.map((r) => (
                  <tr key={r.id} className={r.differs ? 'differs' : ''}>
                    <th scope="row" className="c-sticky">{r.label}</th>
                    {r.values.map((v, i) => <td key={ts[i].id} className={`c-val ${i > 0 && v !== r.values[0] ? 'changed' : ''}`}>{v}</td>)}
                  </tr>
                )),
              ];
            })}
            {diffOnly && differing === 0 && (
              <tr><td colSpan={n + 1} className="muted" data-testid="compare-identical">Every setting is the same. Change one of the tactics to see the differences here.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="small muted" style={{ marginTop: 8 }} data-testid="compare-summary">
        {differing} of {total} settings differ. Highlighted values differ from {ts[0].name}. Ratings are each tactic with its own eleven, against the league average.
      </div>
    </Card>
  );
}

function SectionHead({ title, n }: { title: string; n: number }) {
  return (
    <tr className="compare-section">
      <th scope="colgroup" colSpan={n + 1}><span>{title}</span></th>
    </tr>
  );
}
