import type { ReactNode } from 'react';
import { stars as starString } from '../format';

export function Stars({ n, label }: { n: number; label?: string }) {
  return <span className="stars" aria-label={label ?? `${n} of 5 stars`} title={`${n} of 5`}>{starString(n)}</span>;
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className="kpi">
      <span className="label">{label}</span>
      <span className={`value ${tone ?? ''}`}>{value}</span>
      {sub !== undefined && <span className="sub">{sub}</span>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Horizontal bar around a league-average midpoint (diverging), value in rating units. */
export function PhaseBar({ label, value, range = 0.35 }: { label: string; value: number; range?: number }) {
  const clamped = Math.max(-range, Math.min(range, value));
  const w = (Math.abs(clamped) / range) * 50;
  return (
    <div className="phase-bar" title={`${label}: ${value >= 0 ? '+' : ''}${value.toFixed(2)} vs league average`}>
      <span className="ink2">{label}</span>
      <div className="bar-track">
        <div className="bar-mid" style={{ left: '50%' }} />
        <div className={`bar-fill ${value >= 0 ? '' : 'neutral'}`} style={{ left: value >= 0 ? '50%' : `${50 - w}%`, width: `${w}%`, background: value >= 0 ? 'var(--good)' : 'var(--bad)' }} />
      </div>
      <span className={`num right ${value >= 0 ? 'good' : 'bad'}`}>{value >= 0 ? '+' : ''}{value.toFixed(2)}</span>
    </div>
  );
}

/** Bar against a target band (0..1 scale). */
export function BandBar({ value, lo, hi, label }: { value: number; lo: number; hi: number; label?: string }) {
  const v = Math.max(0, Math.min(1, value));
  const outside = value < lo || value > hi;
  return (
    <div className="bar-track" style={{ width: '100%' }} title={label} aria-label={label}>
      <div className="band" style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }} />
      <div className="bar-fill" style={{ left: 0, width: `${v * 100}%`, background: outside ? 'var(--bad)' : 'var(--accent)', opacity: 0.85 }} />
    </div>
  );
}

export function Tag({ children, kind }: { children: ReactNode; kind?: 'you' | 'bad' | 'good' }) {
  return <span className={`tag ${kind ?? ''}`}>{children}</span>;
}

export function Card({ title, children, actions, id, section }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; id?: string; section?: string }) {
  return (
    <section className="card" id={id} data-section={section}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          <span className="grow" />
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Sparkline({ values, width = 140, height = 32, min, max }: { values: number[]; width?: number; height?: number; min?: number; max?: number }) {
  if (values.length < 2) return <span className="muted small">Not enough data yet</span>;
  const lo = min ?? Math.min(...values);
  const hi = max ?? Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - ((v - lo) / span) * (height - 4) - 2}`).join(' ');
  return (
    <svg width={width} height={height} role="img" aria-label={`Trend from ${values[0].toFixed(1)} to ${values[values.length - 1].toFixed(1)}`}>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
    </svg>
  );
}
