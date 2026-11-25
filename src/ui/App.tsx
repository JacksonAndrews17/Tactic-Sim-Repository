import { useEffect } from 'react';
import { useGame } from '../store/game';
import { useUi, type Route } from '../store/ui';
import { PHASE_NAME, human, seasonName } from './format';
import { PlayerDrawer } from './components/PlayerDrawer';
import { NewCareer } from './screens/NewCareer';
import { ClubBrief } from './screens/ClubBrief';
import { Squad } from './screens/Squad';
import { Tactics } from './screens/Tactics';
import { Season } from './screens/Season';
import { MatchView } from './screens/MatchView';
import { January } from './screens/January';
import { Review } from './screens/Review';
import { Summer } from './screens/Summer';
import { Analysis } from './screens/Analysis';
import { History } from './screens/History';
import { CareerOver } from './screens/CareerOver';
import { Landing } from './screens/Landing';

const NAV: { route: Route; label: string; key: string }[] = [
  { route: 'club', label: 'Club', key: '1' },
  { route: 'squad', label: 'Squad', key: '2' },
  { route: 'tactics', label: 'Tactics', key: '3' },
  { route: 'season', label: 'Season', key: '4' },
  { route: 'analysis', label: 'Analysis', key: '5' },
  { route: 'history', label: 'History', key: '6' },
];

/** The Club destination follows the season's rhythm: brief, January checkpoint, review, summer. */
function clubRoute(phase: string): Route {
  return phase === 'january' ? 'january' : phase === 'review' ? 'review' : phase === 'summer' ? 'summer' : phase === 'over' ? 'over' : 'club';
}

function usePrimary() {
  const { career, toJanuary, secondHalf, startSummer, nextSeason, busy } = useGame();
  const { route, go } = useUi();
  if (!career) return null;
  const p = career.phase;
  if (p === 'preseason') return { label: 'Simulate to January', disabled: !!busy, run: async () => { const c = await toJanuary(); if (c) go(c.phase === 'over' ? 'season' : 'season'); } };
  const over = career.pendingRelease;
  const releaseHint = over > 0 ? `Release or loan ${over} player${over > 1 ? 's' : ''} to get back to 25` : undefined;
  if (p === 'january') return { label: 'Continue to second half', disabled: !!busy || over > 0, blocked: releaseHint, fix: 'january' as Route, run: async () => { if (await secondHalf()) go('season'); } };
  if (p === 'review') {
    if (route !== 'review') return { label: 'Review season', disabled: !!busy, run: async () => go('review') };
    return { label: career.careerOver ? 'See career summary' : 'Continue to summer', disabled: !!busy, run: async () => { const c = await startSummer(); if (c) go(c.phase === 'over' ? 'over' : 'summer'); } };
  }
  if (p === 'summer') {
    const due = (career.loansOut ?? []).filter((l) => l.due).length;
    const loanHint = due ? `Decide on ${due} player${due > 1 ? 's' : ''} back from loan` : undefined;
    const blocked = career.summerStep === 'pick' ? 'Choose a board option first' : loanHint ?? releaseHint;
    return { label: 'Start next season', disabled: !!busy || !!blocked, blocked, fix: 'summer' as Route, run: async () => { if (await nextSeason()) go('club'); } };
  }
  if (p === 'over') return { label: 'New career', disabled: false, run: async () => { useGame.getState().quit(); go('new'); } };
  return { label: 'Simulating', disabled: true, run: async () => {} };
}

export function App() {
  const { career, busy, error, clearError } = useGame();
  const { route, go, syncFromHash, theme, setTheme } = useUi();
  const primary = usePrimary();

  useEffect(() => {
    const onPop = () => syncFromHash();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [syncFromHash]);

  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'system') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', theme);
  }, [theme]);

  // keyboard: Alt+1..6 jumps between destinations
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!career || !e.altKey) return;
      const n = NAV.find((x) => x.key === e.key);
      if (n) { e.preventDefault(); go(n.route === 'club' ? clubRoute(career.phase) : n.route); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [career, go]);

  if (route === 'home') {
    return (
      <>
        <Landing onStart={() => go('new')} resume={career ? { label: `Back to ${human(career).name}`, go: () => go(clubRoute(career.phase)) } : undefined} />
        {busy && <Busy text={busy} />}
        {error && <ErrorToast text={error} onClose={clearError} />}
      </>
    );
  }
  if (!career || route === 'new') {
    return (
      <>
        <NewCareer />
        {busy && <Busy text={busy} />}
        {error && <ErrorToast text={error} onClose={clearError} />}
      </>
    );
  }
  const club = human(career);
  const active = (r: Route) => (r === 'club' ? ['club', 'january', 'review', 'summer', 'over'].includes(route) : r === 'season' ? route === 'season' || route === 'match' : route === r);
  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <button type="button" className="brand" onClick={() => go('home')} title="About Tactic Simulator">Tactic Simulator</button>
        {NAV.map((n) => (
          <button key={n.route} type="button" aria-current={active(n.route) ? 'page' : undefined} onClick={() => go(n.route === 'club' ? clubRoute(career.phase) : n.route)} title={`Alt+${n.key}`}>
            {n.label}
          </button>
        ))}
        <span className="spacer" />
        <div className="rail-extra"><Extras seed={career.seed} theme={theme} setTheme={setTheme} onSaves={() => { useGame.getState().quit(); go('new'); }} /></div>
      </nav>
      <div className="main">
        <header className="topbar">
          <span className="swatch" style={{ background: club.colours.primary }} aria-hidden />
          <b className="club-name">{club.name}</b>
          <div className="meta">
            <span>Season <b>{seasonName(career)}</b></span>
            <span>Phase <b data-testid="phase">{PHASE_NAME[career.phase]}</b></span>
            <span>Years left <b data-testid="years-left">{career.board.yearsLeft}</b></span>
            {career.round > 0 && career.phase !== 'summer' && <span>Matchday <b>{career.round}</b> of 38</span>}
          </div>
          <span className="grow" />
          {primary?.blocked && !busy && (
            <button type="button" className="btn ghost small warn" data-testid="primary-blocked"
              onClick={() => { if (primary.fix) go(primary.fix); setTimeout(() => document.querySelector('[data-section="board-pick"], [data-section="loans"], [data-section="release"]')?.scrollIntoView({ block: 'start' }), 50); }}>
              {primary.blocked}
            </button>
          )}
          {primary && (
            <button type="button" className="btn primary" data-testid="primary-action" disabled={primary.disabled} onClick={() => void primary.run()}>
              {primary.label}
            </button>
          )}
        </header>
        <main className="content">
          {route === 'club' && <ClubBrief />}
          {route === 'squad' && <Squad />}
          {route === 'tactics' && <Tactics />}
          {route === 'season' && <Season />}
          {route === 'match' && <MatchView />}
          {route === 'january' && <January />}
          {route === 'review' && <Review />}
          {route === 'summer' && <Summer />}
          {route === 'analysis' && <Analysis />}
          {route === 'history' && <History />}
          {route === 'over' && <CareerOver />}
          <div className="mobile-extra"><Extras seed={career.seed} theme={theme} setTheme={setTheme} onSaves={() => { useGame.getState().quit(); go('new'); }} /></div>
        </main>
      </div>
      <PlayerDrawer />
      {busy && <Busy text={busy} />}
      {error && <ErrorToast text={error} onClose={clearError} />}
    </div>
  );
}

/** Seed, theme and saves: the foot of the rail on desktop, the foot of the page on a phone. */
function Extras({ seed, theme, setTheme, onSaves }: { seed: string; theme: 'light' | 'dark' | 'system'; setTheme: (t: 'light' | 'dark' | 'system') => void; onSaves: () => void }) {
  return (
    <>
      <div className="small">Seed <b className="num">{seed}</b></div>
      <label className="small" style={{ padding: '4px 10px' }}>
        Theme{' '}
        <select value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')} aria-label="Theme">
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <button type="button" className="small" onClick={onSaves}>Saves and new career</button>
    </>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <div className="busy" role="status" aria-live="polite">
      <div className="card"><b>{text}</b><div className="muted small">The engine is working in the background.</div></div>
    </div>
  );
}

function ErrorToast({ text, onClose }: { text: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="error-toast notice bad" role="alert">
      <div className="row"><span style={{ flex: 1 }}>{text}</span><button type="button" className="btn small" onClick={onClose}>Close</button></div>
    </div>
  );
}
