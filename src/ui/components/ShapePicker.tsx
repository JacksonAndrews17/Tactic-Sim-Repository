import { useEffect, useState } from 'react';
import { ipShapesFor, IP_SHAPES, OOP_SHAPES, type Shape } from '../../engine/shapes';

/**
 * Every preset shape in one pop-up: pick the out-of-possession shape, then the in-possession shape
 * that goes with it. Both phases offer the same presets. In-possession shapes are built for a back four
 * or a back three, so the ones that need the other back line are shown but cannot be picked until
 * you change the first choice; switching to a shape that rules out the current in-possession pick
 * selects the in-possession shape of the same name.
 */
export function ShapePicker({ oop, ip, onApply, onClose }: { oop: string; ip: string; onApply: (oop: string, ip: string) => void; onClose: () => void }) {
  const [o, setO] = useState(oop);
  const [i, setI] = useState(ip);
  const fits = ipShapesFor(o);
  const pickOop = (id: string) => {
    setO(id);
    const f = ipShapesFor(id);
    if (!f.some((s) => s.id === i)) setI((f.find((s) => s.id === id) ?? f[0]).id);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const backLine = (s: Shape) => (s.family === 'back3' ? 'a back three' : 'a back four');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Choose shapes" data-testid="shape-picker" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h2>Choose shapes</h2>
          <span className="grow" />
          <button type="button" className="btn small" onClick={onClose} autoFocus>Close</button>
        </div>
        <div className="modal-body">
          <h3 className="small ink2">Out of possession</h3>
          <div className="shape-grid">
            {OOP_SHAPES.map((s) => (
              <ShapeCard key={s.id} shape={s} selected={s.id === o} onPick={() => pickOop(s.id)} testid={`shape-oop-${s.id}`} />
            ))}
          </div>
          <h3 className="small ink2" style={{ marginTop: 14 }}>In possession</h3>
          <div className="shape-grid">
            {[...fits, ...IP_SHAPES.filter((s) => !fits.includes(s))].map((s) => {
              const ok = fits.includes(s);
              return <ShapeCard key={s.id} shape={s} selected={ok && s.id === i} disabled={!ok} note={ok ? undefined : `Needs ${backLine(s)} out of possession`} onPick={() => setI(s.id)} testid={`shape-ip-${s.id}`} />;
            })}
          </div>
        </div>
        <div className="modal-foot">
          <span className="small muted">Changing a shape puts that phase's players back on the new shape's spots.</span>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={o === oop && i === ip} onClick={() => onApply(o, i)} data-testid="shape-picker-apply">Use {OOP_SHAPES.find((s) => s.id === o)?.name} / {IP_SHAPES.find((s) => s.id === i)?.name}</button>
        </div>
      </div>
    </div>
  );
}

function ShapeCard({ shape, selected, disabled, note, onPick, testid }: { shape: Shape; selected: boolean; disabled?: boolean; note?: string; onPick: () => void; testid: string }) {
  return (
    <button type="button" className={`shape-card ${selected ? 'selected' : ''}`} disabled={disabled} aria-pressed={selected} onClick={onPick} data-testid={testid}>
      <MiniPitch shape={shape} />
      <b>{shape.name}</b>
      <span className="tiny ink2">{note ?? shape.note}</span>
    </button>
  );
}

const W = 60, H = 80;
export function MiniPitch({ shape }: { shape: Shape }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" className="mini-pitch">
      <rect x="1" y="1" width={W - 2} height={H - 2} fill="var(--pitch)" stroke="var(--pitch-line)" />
      <line x1="1" y1={H / 2} x2={W - 1} y2={H / 2} stroke="var(--pitch-line)" />
      <rect x={W / 2 - 14} y={H - 13} width="28" height="12" fill="none" stroke="var(--pitch-line)" />
      {shape.slots.map((s, i) => (
        <circle key={i} cx={2 + (s.x / 100) * (W - 4)} cy={H - 2 - (s.y / 100) * (H - 4)} r="3" fill={i === 0 ? 'var(--ink-3)' : 'var(--accent)'} />
      ))}
    </svg>
  );
}
