import { useEffect, useMemo, useRef, useState } from 'react';
import type { CornerRoutine, MarkingScheme, OpponentBand, Tactic } from '../../engine/model';
import { PLAYING_TIME_LABEL, type Player } from '../../engine/players';
import { fmtCount, PHASE_LABEL, type Readout } from '../../engine/readout';
import { roleStars, slotScore } from '../../engine/ratings';
import { getRole, rolesForSlot } from '../../engine/roles';
import { ipShapesFor, OOP_SHAPES, restDefenceBodies } from '../../engine/shapes';
import { clampPoint, snapPoint, tacticShapes, type Point, type Side } from '../../engine/positions';
import { activeTactic, cloneTactic, movedSlots, placeSlot, resetPositions, tacticDistance, validateRoles } from '../../engine/tactics';
import { INSTRUCTION_KEYS, withDefaults, type Instructions } from '../../engine/instructions';
import { PHASE_KEYS, type Sliders, type StartMinute } from '../../engine/types';
import { useGame } from '../../store/game';
import { useUi } from '../../store/ui';
import type { ReadoutResult } from '../../worker/protocol';
import { Pitch, type MoveMode, type PitchView } from '../components/Pitch';
import { Card, PhaseBar, Seg, Tag } from '../components/ui';
import { f2, human, pct, posLabel } from '../format';

type NumInstruction = 'buildUp' | 'patience' | 'freedom' | 'overload' | 'trap' | 'tackling' | 'crossEngage';
type Control =
  | { kind: 'slider'; key: keyof Sliders; label: string; lo: string; hi: string }
  | { kind: 'ins'; key: NumInstruction; label: string; lo: string; hi: string }
  | { kind: 'trapSide' }
  | { kind: 'offside' }
  | { kind: 'restart' };

/** Every control in its docs/07 panel. */
const PANELS: { title: string; controls: Control[] }[] = [
  { title: 'Build-up', controls: [
    { kind: 'slider', key: 'directness', label: 'Directness', lo: 'Short, patient', hi: 'Long, direct' },
    { kind: 'ins', key: 'buildUp', label: 'Build-up route', lo: 'Through the press', hi: 'Over the press' },
  ] },
  { title: 'Progression', controls: [
    { kind: 'slider', key: 'tempo', label: 'Tempo', lo: 'Slow', hi: 'Fast' },
    { kind: 'ins', key: 'freedom', label: 'Creative freedom', lo: 'Disciplined', hi: 'Expressive' },
  ] },
  { title: 'Final third', controls: [
    { kind: 'slider', key: 'width', label: 'Width', lo: 'Narrow', hi: 'Wide' },
    { kind: 'ins', key: 'patience', label: 'Patience in final third', lo: 'Shoot early', hi: 'Work it into the box' },
    { kind: 'ins', key: 'overload', label: 'Overload side', lo: 'Left', hi: 'Right' },
  ] },
  { title: 'Transitions', controls: [{ kind: 'slider', key: 'counterpress', label: 'Defensive transition', lo: 'Regroup', hi: 'Counter-press' }] },
  { title: 'Press and block', controls: [
    { kind: 'slider', key: 'engagement', label: 'Line of engagement', lo: 'Low block', hi: 'High press' },
    { kind: 'slider', key: 'line', label: 'Defensive line', lo: 'Deep', hi: 'Very high' },
    { kind: 'ins', key: 'trap', label: 'Pressing trap', lo: 'Off', hi: 'Full' },
    { kind: 'trapSide' },
    { kind: 'ins', key: 'tackling', label: 'Tackling', lo: 'Ease off', hi: 'Aggressive' },
    { kind: 'ins', key: 'crossEngage', label: 'Cross engagement', lo: 'Hold position', hi: 'Contest' },
    { kind: 'offside' },
    { kind: 'restart' },
  ] },
];

export function Tactics() {
  const { career, readout, updateTactic, confirmJanuaryTactic, setActiveTactic, addTactic, deleteTactic, busy } = useGame();
  const openPlayer = useUi((s) => s.openPlayer);
  const club = career ? human(career) : null;
  const saved = club ? activeTactic(club) : null;
  const [draft, setDraft] = useState<Tactic | null>(saved ? cloneTactic(saved) : null);
  const [past, setPast] = useState<Tactic[]>([]);
  const [future, setFuture] = useState<Tactic[]>([]);
  const [view, setView] = useState<PitchView>('both');
  const [selected, setSelected] = useState<number | null>(null);
  const [ro, setRo] = useState<ReadoutResult | null>(null);
  const [compare, setCompare] = useState<string | null>(null);
  const [newUse, setNewUse] = useState<OpponentBand>('stronger');
  const [snap, setSnap] = useState(true);
  const dragBase = useRef<Tactic | null>(null);
  const savedId = saved?.id;
  const savedJson = saved ? JSON.stringify(saved) : '';

  // reset the draft when the saved tactic changes (switching tactic, after saving)
  useEffect(() => {
    if (saved) { setDraft(cloneTactic(saved)); setPast([]); setFuture([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedId, savedJson]);

  const phase = career?.phase;
  const january = phase === 'january';
  const editable = phase === 'preseason' || phase === 'summer' || january;
  const timer = useRef<number | undefined>(undefined);
  const lastSent = useRef(0);
  useEffect(() => {
    if (!draft) return;
    // throttled rather than debounced, so the readout follows a player while he is being dragged
    window.clearTimeout(timer.current);
    const wait = Math.max(0, 120 - (Date.now() - lastSent.current));
    timer.current = window.setTimeout(() => { lastSent.current = Date.now(); void readout(draft, january ? draft.id : undefined).then(setRo).catch(() => {}); }, wait);
    return () => window.clearTimeout(timer.current);
  }, [draft, readout, january]);

  const players = useMemo(() => new Map((club?.squad ?? []).map((p) => [p.id, p])), [club]);
  if (!career || !club || !saved || !draft) return null;
  const pop = career.normalisation.pop;
  // effective shapes: custom coordinates and the labels the roles follow
  const { ip, oop } = tacticShapes(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const edit = (fn: (t: Tactic) => void) => {
    const next = cloneTactic(draft);
    fn(next);
    setPast((p) => [...p.slice(-40), draft]);
    setFuture([]);
    setDraft(next);
  };
  const undo = () => { if (!past.length) return; setFuture((f) => [draft, ...f]); setDraft(past[past.length - 1]); setPast((p) => p.slice(0, -1)); };
  const redo = () => { if (!future.length) return; setPast((p) => [...p, draft]); setDraft(future[0]); setFuture((f) => f.slice(1)); };

  // after a shape change, any role the slot no longer allows is replaced by the best allowed one
  const fixRoles = (t: Tactic) => validateRoles(t, club.squad, pop);
  // sandbox positions: a drag edits the draft live and lands in the undo history once, on release.
  // Roles always revalidate from the roles before the drag, so a label that flips and back costs nothing.
  const movePlayer = (side: Side, slot: number, p: Point, mode: MoveMode) => {
    if (!dragBase.current) dragBase.current = draft;
    const base = dragBase.current;
    const next = cloneTactic(base);
    const q = clampPoint(slot, p);
    placeSlot(next, side, slot, mode === 'drop' && snap ? snapPoint(side, q) : q);
    fixRoles(next);
    if (mode !== 'live') {
      setPast((ps) => [...ps.slice(-40), base]);
      setFuture([]);
      dragBase.current = null;
    }
    setDraft(next);
  };
  const resetSides: Side[] = view === 'ip' ? ['ip'] : view === 'oop' ? ['oop'] : ['ip', 'oop'];
  const movedIp = movedSlots(draft, 'ip').length, movedOop = movedSlots(draft, 'oop').length;
  const placePlayer = (slot: number, id: string) => edit((t) => {
    const from = t.slots.findIndex((s) => s.playerId === id);
    const prev = t.slots[slot].playerId;
    if (from >= 0) t.slots[from].playerId = prev;
    t.slots[slot].playerId = id;
    t.bench = t.bench.filter((b) => b !== id);
    if (prev && from < 0) t.bench = [prev, ...t.bench].slice(0, 10);
  });
  const starsFor = (i: number): [number, number] => {
    const s = draft.slots[i];
    const p = s.playerId ? players.get(s.playerId) : undefined;
    return p ? [roleStars(p, s.ipRole, ip.slots[i].pos, pop), roleStars(p, s.oopRole, oop.slots[i].pos, pop)] : [0, 0];
  };

  const save = async () => {
    if (january) await confirmJanuaryTactic(draft);
    else await updateTactic(draft);
  };
  const r: Readout | undefined = ro?.readout;
  const inXi = new Set(draft.slots.map((s) => s.playerId));
  const benchSet = new Set(draft.bench);
  const outside = club.squad.filter((p) => !inXi.has(p.id) && !benchSet.has(p.id));
  const sel = selected !== null ? draft.slots[selected] : null;
  const selPlayer = sel?.playerId ? players.get(sel.playerId) : undefined;

  return (
    <>
      <div className="row">
        <h1>Tactics</h1>
        {january && <span className="badge">January: changes to the tactic cost familiarity</span>}
        {!editable && <Tag>Read only until the next window</Tag>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn small" onClick={undo} disabled={!past.length} aria-label="Undo">Undo</button>
        <button type="button" className="btn small" onClick={redo} disabled={!future.length} aria-label="Redo">Redo</button>
        <button type="button" className="btn small" onClick={() => { setDraft(cloneTactic(saved)); setPast([]); setFuture([]); }} disabled={!dirty}>Discard changes</button>
        {editable && (
          <button type="button" className="btn primary" onClick={() => void save()} disabled={!dirty || !!busy} data-testid="save-tactic">
            {january ? `Confirm change (${r?.january ? `familiarity to ${pct(r.january.familiarityAfter)}` : 'free'})` : 'Save tactic'}
          </button>
        )}
      </div>

      <TacticList club={club} activeId={saved.id} onActivate={(id) => void setActiveTactic(id)} onDelete={(id) => void deleteTactic(id)} onAdd={() => void addTactic(saved.id, newUse)} newUse={newUse} setNewUse={setNewUse} onCompare={setCompare} compare={compare} editable={editable} />
      {compare && <Compare a={saved} b={club.tactics.find((t) => t.id === compare)!} onClose={() => setCompare(null)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr) 290px', gap: 16, alignItems: 'start' }}>
        {/* pitch */}
        <div className="stack">
          <Card>
            <div className="row" style={{ marginBottom: 8 }}>
              <Seg label="Pitch view" value={view} onChange={setView} options={[{ v: 'ip', label: 'In possession' }, { v: 'oop', label: 'Out of possession' }, { v: 'both', label: 'Both' }, { v: 'combined', label: 'Combined' }]} />
            </div>
            <div className="row" style={{ marginBottom: 8 }}>
              <label className="small ink2">Out of possession{' '}
                <select value={draft.oopShape} disabled={!editable} aria-label="Out of possession shape" data-testid="oop-shape" onChange={(e) => edit((t) => {
                  t.oopShape = e.target.value;
                  const fams = ipShapesFor(t.oopShape);
                  // a new preset is a new anchor: its phase starts from the preset spots
                  if (!fams.some((x) => x.id === t.ipShape)) { t.ipShape = fams[0].id; resetPositions(t, ['ip']); }
                  resetPositions(t, ['oop']);
                  fixRoles(t);
                })}>{OOP_SHAPES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </label>
              <label className="small ink2">In possession{' '}
                <select value={draft.ipShape} disabled={!editable} aria-label="In possession shape" data-testid="ip-shape" onChange={(e) => edit((t) => { t.ipShape = e.target.value; resetPositions(t, ['ip']); fixRoles(t); })}>
                  {ipShapesFor(draft.oopShape).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </div>
            {editable && view !== 'combined' && (
              <div className="row small ink2" style={{ marginBottom: 6 }}>
                <span>Drag a player to place him on this pitch{view === 'both' ? ' (each pitch is its own phase)' : ''}.</span>
                <span style={{ flex: 1 }} />
                <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} data-testid="snap-positions" /> Snap to preset spots</label>
                <button type="button" className="btn small" data-testid="reset-positions" disabled={!resetSides.some((s) => draft.positions?.[s])}
                  onClick={() => edit((t) => { resetPositions(t, resetSides); fixRoles(t); })}>Reset to preset</button>
              </div>
            )}
            <Pitch tactic={draft} players={players} view={view} selected={selected} onSelect={setSelected} onDropPlayer={placePlayer} starsFor={starsFor} readOnly={!editable} onMove={movePlayer} />
            <div className="small ink2" style={{ marginTop: 6 }} data-testid="rest-defence">Rest defence: {fmtCount(r?.restDefence ?? 0)} behind the ball in possession{movedIp ? '' : ` (${ip.note.toLowerCase()})`}{restDefenceBodies(ip) > 4.001 || restDefenceBodies(ip) < 1.999 ? `; you have placed ${fmtCount(restDefenceBodies(ip))} there, and rest defence counts 2 to 4` : ''}.</div>
            {(movedIp > 0 || movedOop > 0) && (
              <div className="small ink2" data-testid="custom-positions">
                Custom positions: {movedIp} moved in possession, {movedOop} out of possession. Within 6 units of his preset spot a player plays exactly as the preset; further away his weights, familiarity and role options come from where he stands.
              </div>
            )}
            {r && r.coverage.length > 0 && (
              <ul className="list-plain small" data-testid="coverage-warnings" style={{ marginTop: 4 }}>
                {r.coverage.map((g) => <li key={g.phase} className={g.short >= 0.5 ? 'warn' : 'ink2'}>{PHASE_LABEL[g.phase]}: thinly covered, about {fmtCount(g.short)} players short of the preset shape.</li>)}
              </ul>
            )}
          </Card>

          {sel && selected !== null && (
            <Card title={`Slot ${selected + 1}: ${posLabel(oop.slots[selected].pos)} out of possession, ${posLabel(ip.slots[selected].pos)} in possession`} actions={<button type="button" className="btn small" onClick={() => setSelected(null)}>Close</button>}>
              <div className="grid cols-3">
                <label className="field">Player
                  <select value={sel.playerId ?? ''} disabled={!editable} aria-label="Player in slot" data-testid="slot-player" onChange={(e) => placePlayer(selected, e.target.value)}>
                    {club.squad.map((p) => ({ p, s: slotScore(p, ip.slots[selected].pos, oop.slots[selected].pos, pop) })).sort((a, b) => b.s - a.s).map(({ p, s }) => (
                      <option key={p.id} value={p.id}>{p.name} ({s.toFixed(1)}){p.injury ? ' injured' : ''}</option>
                    ))}
                  </select>
                </label>
                <label className="field">In-possession role
                  <select value={sel.ipRole} disabled={!editable} aria-label="In-possession role" data-testid="slot-ip-role" onChange={(e) => edit((t) => { t.slots[selected].ipRole = e.target.value; })}>
                    {rolesForSlot(ip, oop, selected, 'ip').map((ro2) => ({ ro2, st: selPlayer ? roleStars(selPlayer, ro2.id, ip.slots[selected].pos, pop) : 0 })).sort((a, b) => b.st - a.st).map(({ ro2, st }) => (
                      <option key={ro2.id} value={ro2.id}>{ro2.name} {'★'.repeat(st)}</option>
                    ))}
                  </select>
                </label>
                <label className="field">Out-of-possession role
                  <select value={sel.oopRole} disabled={!editable} aria-label="Out-of-possession role" data-testid="slot-oop-role" onChange={(e) => edit((t) => { t.slots[selected].oopRole = e.target.value; })}>
                    {rolesForSlot(ip, oop, selected, 'oop').map((ro2) => ({ ro2, st: selPlayer ? roleStars(selPlayer, ro2.id, oop.slots[selected].pos, pop) : 0 })).sort((a, b) => b.st - a.st).map(({ ro2, st }) => (
                      <option key={ro2.id} value={ro2.id}>{ro2.name} {'★'.repeat(st)}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="small muted" style={{ marginTop: 6 }}>{getRole(sel.ipRole).blurb}. Out of possession: {getRole(sel.oopRole).blurb.toLowerCase()}.</div>
            </Card>
          )}

          <Card title="Bench order (10 substitutes)">
            <BenchList draft={draft} players={players} editable={editable} onChange={(bench) => edit((t) => { t.bench = bench; })} onOpen={openPlayer} />
            {outside.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div className="small ink2">Reserves (drag onto a slot, or add to the bench)</div>
                <div className="row" style={{ marginTop: 4 }}>
                  {outside.map((p) => (
                    <span key={p.id} className="bench-item" draggable={editable} onDragStart={(e) => e.dataTransfer.setData('text/player', p.id)}>
                      {p.name} <span className="muted small">{p.primary}</span>
                      {editable && draft.bench.length < 10 && <button type="button" className="btn small ghost" onClick={() => edit((t) => { t.bench = [...t.bench, p.id]; })}>Add</button>}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* instructions */}
        <div className="stack">
          {PANELS.map((g) => (
            <Card key={g.title} title={g.title}>
              {g.controls.map((c) => <ControlRow key={c.kind === 'slider' || c.kind === 'ins' ? c.key : c.kind} c={c} draft={draft} ro={ro} editable={editable} edit={edit} />)}
            </Card>
          ))}
          <Card title="Set pieces">
            <div className="grid cols-2">
              <label className="field">Corners
                <select value={draft.setPieces.corners} disabled={!editable} aria-label="Corner routine" onChange={(e) => edit((t) => { t.setPieces.corners = e.target.value as CornerRoutine; })}>
                  <option value="near">Near post (anticipation, heading)</option><option value="far">Far post (jumping, heading, strength)</option><option value="short">Short (passing, first touch)</option>
                </select>
              </label>
              <label className="field">Marking
                <select value={draft.setPieces.marking} disabled={!editable} aria-label="Set-piece marking" onChange={(e) => edit((t) => { t.setPieces.marking = e.target.value as MarkingScheme; })}>
                  <option value="zonal">Zonal (positioning, heading)</option><option value="man">Man (marking, strength)</option><option value="hybrid">Hybrid</option>
                </select>
              </label>
            </div>
          </Card>
          <SituationPanel draft={draft} readout={r} editable={editable} onChange={(fn) => edit(fn)} />
        </div>

        {/* readout rail */}
        <ReadoutRail readout={r} draft={draft} saved={saved} january={january} />
      </div>
    </>
  );
}

function ControlRow({ c, draft, ro, editable, edit }: { c: Control; draft: Tactic; ro: ReadoutResult | null; editable: boolean; edit: (fn: (t: Tactic) => void) => void }) {
  const ins = withDefaults(draft.instructions);
  const setIns = (fn: (i: Instructions) => void) => edit((t) => { t.instructions = withDefaults(t.instructions); fn(t.instructions); });
  if (c.kind === 'slider') {
    return <SliderRow label={c.label} lo={c.lo} hi={c.hi} value={draft.sliders[c.key]} league={ro?.leagueSliders[c.key]} tradeoff={ro?.tradeoffs[c.key]} disabled={!editable}
      testid={`slider-${c.key}`} onChange={(v) => edit((t) => { t.sliders[c.key] = v; })} />;
  }
  if (c.kind === 'ins') {
    return <SliderRow label={c.label} lo={c.lo} hi={c.hi} value={ins[c.key]} league={ro?.leagueSliders[c.key]} tradeoff={ro?.tradeoffs[c.key]} disabled={!editable}
      testid={`ins-${c.key}`} onChange={(v) => setIns((i) => { i[c.key] = v; })} />;
  }
  if (c.kind === 'trapSide') {
    if (ins.trap <= 0.02) return null;
    return (
      <div className="row small" style={{ marginBottom: 8 }}>
        <span className="ink2">Trap forces play</span>
        <Seg label="Pressing trap side" value={ins.trapSide} onChange={(v) => { if (editable) setIns((i) => { i.trapSide = v; }); }} options={[{ v: 'wide', label: 'Wide' }, { v: 'inside', label: 'Inside' }]} />
      </div>
    );
  }
  if (c.kind === 'offside') {
    return (
      <div className="stack" style={{ gap: 2, marginBottom: 8 }}>
        <label className="row small"><input type="checkbox" checked={ins.offsideTrap} disabled={!editable} data-testid="ins-offsideTrap" onChange={(e) => setIns((i) => { i.offsideTrap = e.target.checked; })} /> <b>Offside trap</b></label>
        {ro?.tradeoffs.offsideTrap && <div className="small ink2">{ro.tradeoffs.offsideTrap}</div>}
      </div>
    );
  }
  const r = draft.restartPress;
  return (
    <div className="stack" style={{ gap: 2, marginTop: 4 }}>
      <label className="row small"><input type="checkbox" checked={!!r} disabled={!editable} data-testid="restart-press"
        onChange={(e) => edit((t) => { t.restartPress = e.target.checked ? { engagement: Math.min(1, t.sliders.engagement + 0.3), line: t.sliders.line, trap: withDefaults(t.instructions).trap } : null; })} /> <b>Different settings against restarts from deep</b></label>
      {ro?.tradeoffs.restart && <div className="small ink2">{ro.tradeoffs.restart}</div>}
      {r && (
        <div style={{ paddingLeft: 12, borderLeft: '2px solid var(--line)' }}>
          <SliderRow label="Restarts: line of engagement" lo="Low block" hi="High press" value={r.engagement} disabled={!editable} testid="restart-engagement" onChange={(v) => edit((t) => { t.restartPress!.engagement = v; })} />
          <SliderRow label="Restarts: defensive line" lo="Deep" hi="Very high" value={r.line} disabled={!editable} testid="restart-line" onChange={(v) => edit((t) => { t.restartPress!.line = v; })} />
          <SliderRow label="Restarts: pressing trap" lo="Off" hi="Full" value={r.trap} disabled={!editable} testid="restart-trap" onChange={(v) => edit((t) => { t.restartPress!.trap = v; })} />
        </div>
      )}
    </div>
  );
}

function SliderRow({ label, lo, hi, value, league, tradeoff, onChange, disabled, testid }: { label: string; lo: string; hi: string; value: number; league?: number; tradeoff?: string; onChange: (v: number) => void; disabled?: boolean; testid: string }) {
  return (
    <div className="stack" style={{ gap: 2, marginBottom: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><b className="small">{label}</b><span className="num small">{Math.round(value * 100)}</span></div>
      <div style={{ position: 'relative' }}>
        <input type="range" min={0} max={100} step={1} value={Math.round(value * 100)} disabled={disabled} aria-label={label} data-testid={testid}
          title={tradeoff} onChange={(e) => onChange(Number(e.target.value) / 100)} />
        {league !== undefined && <div title={`League average ${Math.round(league * 100)}`} style={{ position: 'absolute', left: `calc(${league * 100}% - 1px)`, top: -2, width: 2, height: 6, background: 'var(--ink-3)' }} />}
      </div>
      <div className="row tiny muted" style={{ justifyContent: 'space-between' }}><span>{lo}</span>{league !== undefined && <span>league average marked</span>}<span>{hi}</span></div>
      {tradeoff && <div className="small ink2">{tradeoff}</div>}
    </div>
  );
}

function SituationPanel({ draft, readout, editable, onChange }: { draft: Tactic; readout?: Readout; editable: boolean; onChange: (fn: (t: Tactic) => void) => void }) {
  const st = draft.situational;
  const rows: { key: 'lead' | 'trail' | 'level'; title: string; lo: string; hi: string; min: number; value: number; from: StartMinute; set: (t: Tactic, v: number) => void; setFrom: (t: Tactic, m: StartMinute) => void }[] = [
    { key: 'lead', title: 'When leading', lo: 'Protect the lead', hi: 'Push for more', min: -1, value: st.leadMode, from: st.leadFrom, set: (t, v) => { t.situational.leadMode = v; }, setFrom: (t, m) => { t.situational.leadFrom = m; } },
    { key: 'trail', title: 'When trailing', lo: 'Stay patient', hi: 'All-out attack', min: 0, value: st.trailMode, from: st.trailFrom, set: (t, v) => { t.situational.trailMode = v; }, setFrom: (t, m) => { t.situational.trailFrom = m; } },
    { key: 'level', title: 'When level', lo: 'Settle for the point', hi: 'Go for the win', min: -1, value: st.levelMode, from: st.levelFrom, set: (t, v) => { t.situational.levelMode = v; }, setFrom: (t, m) => { t.situational.levelFrom = m; } },
  ];
  return (
    <Card title="In-game situations">
      <div className="notice small" style={{ marginBottom: 8 }}>Changing these costs no familiarity: the team plays the same football, leaning one way late in games.</div>
      {rows.map((r) => {
        const line = readout?.situations.find((x) => x.key === r.key);
        return (
          <div key={r.key} className="stack" style={{ gap: 2, marginBottom: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b className="small">{r.title}</b>
              <span className="row small">
                <span className="num">{r.value.toFixed(2)}</span>
                <label>from <select value={r.from} disabled={!editable} aria-label={`${r.title} start minute`} onChange={(e) => onChange((t) => r.setFrom(t, Number(e.target.value) as StartMinute))}>
                  <option value={60}>60</option><option value={70}>70</option><option value={80}>80</option>
                </select> min</label>
              </span>
            </div>
            <input type="range" min={r.min * 100} max={100} step={5} value={Math.round(r.value * 100)} disabled={!editable} aria-label={r.title} data-testid={`situation-${r.key}`} onChange={(e) => onChange((t) => r.set(t, Number(e.target.value) / 100))} />
            <div className="row tiny muted" style={{ justifyContent: 'space-between' }}><span>{r.lo}</span><span>{r.hi}</span></div>
            {line && <div className={`small ${line.verdict === 'hurts' ? 'bad' : line.verdict === 'helps' ? 'good' : 'ink2'}`}>{line.text}</div>}
          </div>
        );
      })}
    </Card>
  );
}

function ReadoutRail({ readout, draft, saved, january }: { readout?: Readout; draft: Tactic; saved: Tactic; january: boolean }) {
  if (!readout) return <Card title="Readout"><span className="muted">Reading your eleven</span></Card>;
  const dist = tacticDistance(saved, draft);
  return (
    <div className="stack" data-testid="readout">
      <Card title="Phase ratings vs league average">
        <div className="stack" style={{ gap: 4 }}>
          {PHASE_KEYS.map((k) => <PhaseBar key={k} label={PHASE_LABEL[k]} value={readout.ratings[k]} />)}
        </div>
      </Card>
      <Card title="Risk flags">
        {readout.flags.length === 0 ? <span className="muted small">No obvious risks for this squad.</span> : (
          <ul className="list-plain">{readout.flags.map((f) => <li key={f.text} className={`small ${f.level === 'warn' ? 'warn' : 'ink2'}`}>{f.text}</li>)}</ul>
        )}
      </Card>
      <Card title="Physical load">
        <div className="bar-track"><div className="bar-fill" style={{ left: 0, width: `${Math.min(100, (readout.load / 0.6) * 100)}%`, background: readout.load > 0.25 ? 'var(--bad)' : 'var(--accent)' }} /></div>
        <div className="small ink2" style={{ marginTop: 4 }}>Load {f2(readout.load)}: about {readout.loadCost.toFixed(1)} points a season through fatigue, before rotation.</div>
      </Card>
      <Card title="Familiarity">
        <div className="bar-track"><div className="bar-fill" style={{ left: 0, width: `${readout.familiarity * 100}%` }} /></div>
        <div className="small ink2" style={{ marginTop: 4 }} data-testid="familiarity">Now {pct(readout.familiarity)} for the starting eleven.</div>
      </Card>
      {january && readout.january && (
        <Card title="January change cost">
          <div className="stack small" data-testid="change-cost">
            <span>Tactic distance <b className="num">{readout.january.distance.toFixed(2)}</b> (situational sliders, roles and bench order are free)</span>
            <span>Familiarity after the change <b className="num">{pct(readout.january.familiarityAfter)}</b>, recovering over about 10 matches</span>
            <span className={readout.january.pointsCost > 0.5 ? 'bad' : 'ink2'}>Estimated cost over the remaining 19 games: <b className="num">{readout.january.pointsCost.toFixed(1)}</b> points, before any benefit from a better fit</span>
            {dist > 0 && <Diff a={saved} b={draft} />}
          </div>
        </Card>
      )}
    </div>
  );
}

function diffLines(a: Tactic, b: Tactic): string[] {
  const out: string[] = [];
  if (a.oopShape !== b.oopShape) out.push(`Out of possession ${a.oopShape} to ${b.oopShape}`);
  if (a.ipShape !== b.ipShape) out.push(`In possession ${a.ipShape} to ${b.ipShape}`);
  for (const side of ['ip', 'oop'] as const) {
    const pa = JSON.stringify(a.positions?.[side] ?? null), pb = JSON.stringify(b.positions?.[side] ?? null);
    if (pa !== pb) out.push(`${side === 'ip' ? 'In possession' : 'Out of possession'} positions changed (${movedSlots(b, side).length} placed off the preset)`);
  }
  for (const k of Object.keys(a.sliders) as (keyof Sliders)[]) if (Math.abs(a.sliders[k] - b.sliders[k]) > 0.005) out.push(`${k} ${Math.round(a.sliders[k] * 100)} to ${Math.round(b.sliders[k] * 100)}`);
  const ia = withDefaults(a.instructions), ib = withDefaults(b.instructions);
  for (const k of INSTRUCTION_KEYS) if (ia[k] !== ib[k]) out.push(`${INSTRUCTION_LABEL[k]} ${fmtIns(ia[k])} to ${fmtIns(ib[k])}`);
  if (ia.trapSide !== ib.trapSide && ib.trap > 0) out.push(`Pressing trap now forces play ${ib.trapSide}`);
  if (JSON.stringify(a.restartPress) !== JSON.stringify(b.restartPress)) out.push('Restart pressing changed');
  a.slots.forEach((s, i) => {
    if (s.ipRole !== b.slots[i].ipRole) out.push(`Slot ${i + 1} in possession: ${getRole(s.ipRole).name} to ${getRole(b.slots[i].ipRole).name}`);
    if (s.oopRole !== b.slots[i].oopRole) out.push(`Slot ${i + 1} out of possession: ${getRole(s.oopRole).name} to ${getRole(b.slots[i].oopRole).name}`);
  });
  if (a.setPieces.corners !== b.setPieces.corners || a.setPieces.marking !== b.setPieces.marking) out.push('Set-piece routines changed');
  return out;
}

const INSTRUCTION_LABEL: Record<(typeof INSTRUCTION_KEYS)[number], string> = {
  buildUp: 'Build-up route', patience: 'Patience', freedom: 'Creative freedom', overload: 'Overload side', trap: 'Pressing trap', tackling: 'Tackling', crossEngage: 'Cross engagement', offsideTrap: 'Offside trap',
};
const fmtIns = (v: number | boolean) => (typeof v === 'boolean' ? (v ? 'on' : 'off') : String(Math.round(v * 100)));

function Diff({ a, b }: { a: Tactic; b: Tactic }) {
  const lines = diffLines(a, b);
  return <ul className="list-plain tiny">{lines.map((l) => <li key={l} className="diff-add">{l}</li>)}</ul>;
}

function BenchList({ draft, players, editable, onChange, onOpen }: { draft: Tactic; players: Map<string, Player>; editable: boolean; onChange: (b: string[]) => void; onOpen: (id: string) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    const b = [...draft.bench];
    const [x] = b.splice(from, 1);
    b.splice(to, 0, x);
    onChange(b);
  };
  return (
    <ol className="list-plain" aria-label="Bench order">
      {draft.bench.map((id, i) => {
        const p = players.get(id);
        if (!p) return null;
        return (
          <li key={id} className="bench-item" draggable={editable}
            onDragStart={(e) => { setDrag(i); e.dataTransfer.setData('text/player', id); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (drag !== null && drag !== i) move(drag, i); setDrag(null); }}>
            <span className="num muted" style={{ width: 18 }}>{i + 1}</span>
            <button type="button" className="btn ghost small" onClick={() => onOpen(id)}>{p.name}</button>
            <span className="muted small">{p.primary} · {PLAYING_TIME_LABEL[p.role]}</span>
            {p.injury && <Tag kind="bad">INJ</Tag>}
            <span style={{ flex: 1 }} />
            {editable && (
              <>
                <button type="button" className="btn small" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>Up</button>
                <button type="button" className="btn small" aria-label={`Move ${p.name} down`} disabled={i === draft.bench.length - 1} onClick={() => move(i, i + 1)}>Down</button>
                <button type="button" className="btn small ghost" aria-label={`Remove ${p.name} from the bench`} onClick={() => onChange(draft.bench.filter((x) => x !== id))}>Remove</button>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function TacticList({ club, activeId, onActivate, onDelete, onAdd, newUse, setNewUse, onCompare, compare, editable }: {
  club: ReturnType<typeof human>; activeId: string; onActivate: (id: string) => void; onDelete: (id: string) => void; onAdd: () => void; newUse: OpponentBand; setNewUse: (u: OpponentBand) => void; onCompare: (id: string | null) => void; compare: string | null; editable: boolean;
}) {
  const fam = (id: string) => {
    const t = club.tactics.find((x) => x.id === id)!;
    const xi = t.slots.map((s) => club.squad.find((p) => p.id === s.playerId)).filter(Boolean) as Player[];
    return xi.length ? xi.reduce((s, p) => s + (p.tacticFamiliarity[id] ?? 0.4), 0) / xi.length : 0;
  };
  const useLabel: Record<OpponentBand, string> = { all: 'All opponents', stronger: 'Vs stronger', similar: 'Vs similar', weaker: 'Vs weaker' };
  return (
    <Card>
      <div className="row">
        {club.tactics.map((t) => (
          <div key={t.id} className={`cardlet ${t.id === activeId ? 'selected' : ''}`} style={{ minWidth: 190 }}>
            <div className="row"><b>{t.name}</b><span className="muted small">{useLabel[t.use]}</span></div>
            <div className="bar-track"><div className="bar-fill" style={{ left: 0, width: `${fam(t.id) * 100}%` }} /></div>
            <div className="tiny muted">Familiarity {pct(fam(t.id))}</div>
            <div className="row">
              {t.id !== activeId && <button type="button" className="btn small" onClick={() => onActivate(t.id)}>Edit</button>}
              {t.id !== activeId && <button type="button" className="btn small" onClick={() => onCompare(compare === t.id ? null : t.id)}>Compare</button>}
              {editable && club.tactics.length > 1 && <button type="button" className="btn small ghost danger" onClick={() => onDelete(t.id)}>Delete</button>}
            </div>
          </div>
        ))}
        {editable && club.tactics.length < 3 && (
          <div className="cardlet">
            <b className="small">Add an opponent variant</b>
            <select value={newUse} onChange={(e) => setNewUse(e.target.value as OpponentBand)} aria-label="Variant used against">
              <option value="stronger">Vs stronger</option><option value="similar">Vs similar</option><option value="weaker">Vs weaker</option>
            </select>
            <button type="button" className="btn small" onClick={onAdd}>Copy current tactic</button>
            <span className="tiny muted">Every extra tactic splits training time: each is less familiar.</span>
          </div>
        )}
      </div>
    </Card>
  );
}

function Compare({ a, b, onClose }: { a: Tactic; b: Tactic; onClose: () => void }) {
  const lines = diffLines(a, b);
  const rows: [string, string, string][] = [
    ['Out of possession', a.oopShape, b.oopShape], ['In possession', a.ipShape, b.ipShape],
    ['Players placed off the preset', `${movedSlots(a, 'ip').length} in, ${movedSlots(a, 'oop').length} out`, `${movedSlots(b, 'ip').length} in, ${movedSlots(b, 'oop').length} out`],
    ...(Object.keys(a.sliders) as (keyof Sliders)[]).map((k) => [k, String(Math.round(a.sliders[k] * 100)), String(Math.round(b.sliders[k] * 100))] as [string, string, string]),
    ...INSTRUCTION_KEYS.map((k) => [INSTRUCTION_LABEL[k], fmtIns(withDefaults(a.instructions)[k]), fmtIns(withDefaults(b.instructions)[k])] as [string, string, string]),
    ['Corners', a.setPieces.corners, b.setPieces.corners], ['Marking', a.setPieces.marking, b.setPieces.marking],
    ['When leading', a.situational.leadMode.toFixed(2), b.situational.leadMode.toFixed(2)], ['When trailing', a.situational.trailMode.toFixed(2), b.situational.trailMode.toFixed(2)],
    ['When level', a.situational.levelMode.toFixed(2), b.situational.levelMode.toFixed(2)],
  ];
  return (
    <Card title={`Compare ${a.name} and ${b.name}`} actions={<button type="button" className="btn small" onClick={onClose}>Close</button>}>
      <table className="data">
        <thead><tr><th>Setting</th><th>{a.name}</th><th>{b.name}</th></tr></thead>
        <tbody>{rows.map(([k, x, y]) => <tr key={k} className={x !== y ? 'diff-add' : ''}><td>{k}</td><td className="num">{x}</td><td className="num">{y}</td></tr>)}</tbody>
      </table>
      <div className="small muted" style={{ marginTop: 6 }}>{lines.length} differences. Tactic distance {tacticDistance(a, b).toFixed(2)}.</div>
    </Card>
  );
}
