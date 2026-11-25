import { useEffect, useState } from 'react';
import { TIERS } from '../../engine/board';
import type { Tier } from '../../engine/model';
import { useGame } from '../../store/game';
import { deleteSave, listSaves, loadKey, type SaveMeta } from '../../store/saves';
import { useUi } from '../../store/ui';

function randomSeed(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = '';
  bytes.forEach((b, i) => { if (i === 4) s += '-'; s += alphabet[b % alphabet.length]; });
  return s;
}

function fromQuery(): { seed: string | null; tier: string | null } {
  const q = new URLSearchParams(location.search);
  return { seed: q.get('seed'), tier: q.get('tier') };
}

export function NewCareer() {
  const { newCareer, loadCareer, busy } = useGame();
  const go = useUi((s) => s.go);
  const q = fromQuery();
  const [seed, setSeed] = useState(q.seed ?? randomSeed());
  const [tier, setTier] = useState<Tier | 'random'>((TIERS.find((t) => t.tier === q.tier)?.tier ?? 'random') as Tier | 'random');
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  useEffect(() => { void listSaves().then(setSaves); }, []);
  const share = `${location.origin}${location.pathname}?seed=${encodeURIComponent(seed)}${tier !== 'random' ? `&tier=${encodeURIComponent(tier)}` : ''}`;

  const start = async () => {
    const c = await newCareer(seed.trim() || randomSeed(), tier);
    if (c) go('club');
  };
  const load = async (key: string) => {
    const c = await loadKey(key);
    if (c && (await loadCareer(c))) go(c.phase === 'january' ? 'january' : c.phase === 'review' ? 'review' : c.phase === 'summer' ? 'summer' : c.phase === 'over' ? 'over' : 'club');
  };

  return (
    <div className="content" style={{ maxWidth: 760, margin: '40px auto' }}>
      <div>
        <div className="row"><h1>Tactic Simulator</h1><span style={{ flex: 1 }} /><button type="button" className="btn ghost small" onClick={() => go('home')}>What is this?</button></div>
        <p className="ink2">A random squad, two shapes, in-game situations, and a board that judges you against what your squad should achieve.</p>
      </div>
      <section className="card stack">
        <h2>New career</h2>
        <label className="field">
          Seed (shareable: friends with the same seed get the same league and squad)
          <div className="row">
            <input type="text" value={seed} onChange={(e) => setSeed(e.target.value)} aria-label="Seed" data-testid="seed" style={{ width: 220 }} />
            <button type="button" className="btn" onClick={() => setSeed(randomSeed())}>New seed</button>
          </div>
        </label>
        <label className="field">
          Club assignment
          <select value={tier} onChange={(e) => setTier(e.target.value as Tier | 'random')} aria-label="Club assignment" data-testid="tier" style={{ width: 260 }}>
            <option value="random">Random (default)</option>
            {TIERS.map((t) => <option key={t.tier} value={t.tier}>{t.tier} (squad rank {t.from} to {t.to})</option>)}
          </select>
        </label>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => void start()} disabled={!!busy} data-testid="start">Start</button>
          <span className="muted small">Share link: <span className="num" data-testid="share-link">{share}</span></span>
        </div>
      </section>
      {saves.length > 0 && (
        <section className="card stack">
          <h2>Continue</h2>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Save</th><th>Club</th><th>Season</th><th>Phase</th><th>Seed</th><th>Saved</th><th /></tr></thead>
            <tbody>
              {saves.map((s) => (
                <tr key={s.key}>
                  <td>{s.label}</td><td>{s.club}</td><td className="num">{s.season}</td><td>{s.phase}</td><td className="num">{s.seed}</td>
                  <td className="small muted">{new Date(s.savedAt).toLocaleString()}</td>
                  <td className="row">
                    <button type="button" className="btn small" onClick={() => void load(s.key)} data-testid={`load-${s.label}`}>Load</button>
                    <button type="button" className="btn small ghost danger" onClick={() => void deleteSave(s.key).then(() => listSaves().then(setSaves))}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
