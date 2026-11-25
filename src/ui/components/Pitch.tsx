import type { DragEvent, KeyboardEvent } from 'react';
import type { Tactic } from '../../engine/model';
import type { Player } from '../../engine/players';
import { getShape, type Shape } from '../../engine/shapes';
import { getRole } from '../../engine/roles';

export type PitchView = 'ip' | 'oop' | 'both' | 'combined';

interface Props {
  tactic: Tactic;
  players: Map<string, Player>;
  view: PitchView;
  selected: number | null;
  onSelect: (slot: number) => void;
  onDropPlayer: (slot: number, playerId: string) => void;
  starsFor: (slot: number) => [number, number];
  readOnly?: boolean;
}

const W = 300, H = 400;

function short(name: string): string {
  const parts = name.split(' ');
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : name;
}

function roleAbbr(id: string): string {
  return getRole(id).name.split(/[\s(]/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
}

function PitchSvg({ shape, other, mix, label, ...p }: Props & { shape: Shape; other?: Shape; mix?: boolean; label: string }) {
  const pos = (i: number) => {
    const a = shape.slots[i];
    if (mix && other) {
      const b = other.slots[i];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    return a;
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onSelect(i); }
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={label} style={{ display: 'block', maxHeight: 520 }}>
      <rect x="4" y="4" width={W - 8} height={H - 8} fill="none" stroke="var(--pitch-line)" strokeWidth="1.5" />
      <line x1="4" y1={H / 2} x2={W - 4} y2={H / 2} stroke="var(--pitch-line)" />
      <circle cx={W / 2} cy={H / 2} r="38" fill="none" stroke="var(--pitch-line)" />
      <rect x={W / 2 - 70} y={H - 64} width="140" height="60" fill="none" stroke="var(--pitch-line)" />
      <rect x={W / 2 - 70} y="4" width="140" height="60" fill="none" stroke="var(--pitch-line)" />
      {p.tactic.slots.map((s, i) => {
        const { x, y } = pos(i);
        const cx = 4 + (x / 100) * (W - 8);
        const cy = H - 4 - (y / 100) * (H - 8);
        const pl = s.playerId ? p.players.get(s.playerId) : undefined;
        const [ips, oops] = p.starsFor(i);
        const sel = p.selected === i;
        const role = label.startsWith('In') ? s.ipRole : label.startsWith('Out') ? s.oopRole : s.ipRole;
        return (
          <g
            key={i}
            className={`slot-chip ${sel ? 'selected' : ''}`}
            transform={`translate(${cx - 44},${cy - 17})`}
            tabIndex={0}
            role="button"
            aria-label={`Slot ${i + 1}: ${shape.slots[i].pos}, ${pl ? pl.name : 'empty'}, ${getRole(s.ipRole).name} in possession, ${getRole(s.oopRole).name} out of possession`}
            data-testid={`slot-${i}`}
            onClick={() => p.onSelect(i)}
            onKeyDown={(e) => onKey(e, i)}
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
  const ip = getShape(props.tactic.ipShape, 'ip');
  const oop = getShape(props.tactic.oopShape, 'oop');
  if (props.view === 'both') {
    return (
      <div className="grid cols-2" style={{ gap: 8 }}>
        <div className="pitch-wrap"><div className="small ink2" style={{ padding: '4px 8px' }}>In possession: {ip.name}</div><PitchSvg {...props} shape={ip} label="In possession pitch" /></div>
        <div className="pitch-wrap"><div className="small ink2" style={{ padding: '4px 8px' }}>Out of possession: {oop.name}</div><PitchSvg {...props} shape={oop} label="Out of possession pitch" /></div>
      </div>
    );
  }
  const shape = props.view === 'oop' ? oop : ip;
  return (
    <div className="pitch-wrap">
      <PitchSvg {...props} shape={props.view === 'combined' ? ip : shape} other={oop} mix={props.view === 'combined'} label={props.view === 'oop' ? 'Out of possession pitch' : props.view === 'combined' ? 'Combined average positions' : 'In possession pitch'} />
    </div>
  );
}
