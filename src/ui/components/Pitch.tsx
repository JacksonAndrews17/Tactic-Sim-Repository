import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import type { Tactic } from '../../engine/model';
import type { Player } from '../../engine/players';
import { getShape, type Shape } from '../../engine/shapes';
import { getRole } from '../../engine/roles';
import { tacticShapes, type Point, type Side } from '../../engine/positions';

export type PitchView = 'ip' | 'oop' | 'both' | 'combined';
export type MoveMode = 'live' | 'drop' | 'key';

interface Props {
  tactic: Tactic;
  players: Map<string, Player>;
  view: PitchView;
  selected: number | null;
  onSelect: (slot: number) => void;
  onDropPlayer: (slot: number, playerId: string) => void;
  starsFor: (slot: number) => [number, number];
  readOnly?: boolean;
  /** Move a player on one phase's pitch: 'live' while dragging (live readout), 'drop' on release, 'key' for an arrow-key step. */
  onMove?: (side: Side, slot: number, p: Point, mode: MoveMode) => void;
  /** Display names of the two shapes (FM-style once players are moved). */
  names?: { ip: string; oop: string };
}

const W = 300, H = 400;
const toSvg = (p: Point) => ({ cx: 4 + (p.x / 100) * (W - 8), cy: H - 4 - (p.y / 100) * (H - 8) });

function short(name: string): string {
  const parts = name.split(' ');
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : name;
}

function roleAbbr(id: string): string {
  return getRole(id).name.split(/[\s(]/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
}

function PitchSvg({ shape, anchor, side, other, mix, label, ...p }: Props & { shape: Shape; anchor: Shape; side?: Side; other?: Shape; mix?: boolean; label: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ slot: number; x0: number; y0: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [live, setLive] = useState<{ slot: number; p: Point } | null>(null);
  const movable = !!side && !!p.onMove && !p.readOnly;
  // touch: only a drag that starts on a player stops the page scrolling (the chips carry
  // touch-action none); a swipe anywhere else on the pitch scrolls as usual
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !movable) return;
    const hold = (e: TouchEvent) => { if (drag.current) e.preventDefault(); };
    svg.addEventListener('touchmove', hold, { passive: false });
    return () => svg.removeEventListener('touchmove', hold);
  }, [movable]);

  const pos = (i: number): Point => {
    if (live && live.slot === i) return live.p;
    const a = shape.slots[i];
    if (mix && other) {
      const b = other.slots[i];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    return a;
  };
  const pitchPoint = (e: PointerEvent): Point | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(m.inverse());
    return { x: ((q.x - 4) / (W - 8)) * 100, y: ((H - 4 - q.y) / (H - 8)) * 100 };
  };
  const onDown = (e: PointerEvent, i: number) => {
    if (!movable || e.button !== 0) return;
    drag.current = { slot: i, x0: e.clientX, y0: e.clientY, moved: false };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
    d.moved = true;
    const q = pitchPoint(e);
    if (!q) return;
    setLive({ slot: d.slot, p: q });
    p.onMove!(side!, d.slot, q, 'live');
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      suppressClick.current = true;
      const q = pitchPoint(e);
      if (q) p.onMove!(side!, d.slot, q, 'drop');
    }
    setLive(null);
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onSelect(i); return; }
    if (!movable) return;
    const step = e.shiftKey ? 5 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const a = shape.slots[i];
    p.onMove!(side!, i, { x: a.x + dx, y: a.y + dy }, 'key');
  };
  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={label} data-testid={side ? `pitch-${side}` : 'pitch-combined'}
      style={{ display: 'block', maxHeight: 520 }} onPointerMove={onPMove} onPointerUp={onUp} onPointerCancel={() => { const d = drag.current; drag.current = null; if (d?.moved && live) p.onMove!(side!, d.slot, live.p, 'drop'); setLive(null); }}>
      <rect x="4" y="4" width={W - 8} height={H - 8} fill="none" stroke="var(--pitch-line)" strokeWidth="1.5" />
      <line x1="4" y1={H / 2} x2={W - 4} y2={H / 2} stroke="var(--pitch-line)" />
      <circle cx={W / 2} cy={H / 2} r="38" fill="none" stroke="var(--pitch-line)" />
      <rect x={W / 2 - 70} y={H - 64} width="140" height="60" fill="none" stroke="var(--pitch-line)" />
      <rect x={W / 2 - 70} y="4" width="140" height="60" fill="none" stroke="var(--pitch-line)" />
      {side && p.tactic.slots.map((_, i) => {
        // where the preset puts this player: a faint marker and a line when he has been moved
        const a = anchor.slots[i], now = pos(i);
        if (Math.hypot(a.x - now.x, a.y - now.y) < 0.5) return null;
        const A = toSvg(a), B = toSvg(now);
        return (
          <g key={`a${i}`} aria-hidden="true">
            <line x1={A.cx} y1={A.cy} x2={B.cx} y2={B.cy} stroke="var(--line-strong)" strokeDasharray="3 3" />
            <circle cx={A.cx} cy={A.cy} r="4" fill="none" stroke="var(--line-strong)" />
          </g>
        );
      })}
      {p.tactic.slots.map((s, i) => {
        const { cx, cy } = toSvg(pos(i));
        const pl = s.playerId ? p.players.get(s.playerId) : undefined;
        const [ips, oops] = p.starsFor(i);
        const sel = p.selected === i;
        const role = label.startsWith('In') ? s.ipRole : label.startsWith('Out') ? s.oopRole : s.ipRole;
        return (
          <g
            key={i}
            className={`slot-chip ${sel ? 'selected' : ''} ${movable ? 'movable' : ''}`}
            transform={`translate(${cx - 44},${cy - 17})`}
            tabIndex={0}
            role="button"
            aria-label={`Slot ${i + 1}: ${shape.slots[i].pos}, ${pl ? pl.name : 'empty'}, ${getRole(s.ipRole).name} in possession, ${getRole(s.oopRole).name} out of possession${movable ? '. Drag or use the arrow keys to move him on this pitch' : ''}`}
            data-testid={`slot-${i}`}
            onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } p.onSelect(i); }}
            onKeyDown={(e) => onKey(e, i)}
            onPointerDown={(e) => onDown(e, i)}
            onDragOver={(e: DragEvent) => { if (!p.readOnly) e.preventDefault(); }}
            onDrop={(e: DragEvent) => { e.preventDefault(); const id = e.dataTransfer.getData('text/player'); if (id && !p.readOnly) p.onDropPlayer(i, id); }}
          >
            <rect width="88" height="34" rx="5" fill={sel ? 'var(--accent-soft)' : 'var(--panel)'} stroke={pl?.injury ? 'var(--bad)' : 'var(--line-strong)'} />
            <text x="44" y="14" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--ink)">{pl ? short(pl.name) : 'Empty'}</text>
            <text x="44" y="27" textAnchor="middle" fontSize="8.5" fill="var(--ink-2)">{shape.slots[i].pos} · {roleAbbr(role)} · {label.startsWith('Out') ? oops : ips}★</text>
          </g>
        );
      })}
    </svg>
  );
}

export function Pitch(props: Props) {
  const { ip, oop } = tacticShapes(props.tactic);
  const ipA = getShape(props.tactic.ipShape, 'ip'), oopA = getShape(props.tactic.oopShape, 'oop');
  if (props.view === 'both') {
    return (
      <div className="grid cols-2" style={{ gap: 8 }}>
        <div className="pitch-wrap"><div className="small ink2" style={{ padding: '4px 8px' }}>In possession: {props.names?.ip ?? ip.name}</div><PitchSvg {...props} shape={ip} anchor={ipA} side="ip" label="In possession pitch" /></div>
        <div className="pitch-wrap"><div className="small ink2" style={{ padding: '4px 8px' }}>Out of possession: {props.names?.oop ?? oop.name}</div><PitchSvg {...props} shape={oop} anchor={oopA} side="oop" label="Out of possession pitch" /></div>
      </div>
    );
  }
  if (props.view === 'combined') {
    return <div className="pitch-wrap"><PitchSvg {...props} shape={ip} anchor={ipA} other={oop} mix label="Combined average positions" /></div>;
  }
  const side: Side = props.view === 'oop' ? 'oop' : 'ip';
  return (
    <div className="pitch-wrap">
      <PitchSvg {...props} shape={side === 'oop' ? oop : ip} anchor={side === 'oop' ? oopA : ipA} side={side} label={side === 'oop' ? 'Out of possession pitch' : 'In possession pitch'} />
    </div>
  );
}
