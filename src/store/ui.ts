/** UI store: route (mirrored in the URL hash), match view, player drawer, theme. */
import { create } from 'zustand';

export type Route = 'home' | 'new' | 'club' | 'squad' | 'tactics' | 'season' | 'match' | 'january' | 'review' | 'summer' | 'analysis' | 'history' | 'over';
const ROUTES: Route[] = ['home', 'new', 'club', 'squad', 'tactics', 'season', 'match', 'january', 'review', 'summer', 'analysis', 'history', 'over'];

function fromHash(): { route: Route; arg: string | null } {
  const h = typeof location !== 'undefined' ? location.hash.replace(/^#\/?/, '') : '';
  const [r, arg] = h.split('/');
  // the bare address is the landing page; a shared seed link goes straight to the new-career form
  if (!r) return { route: typeof location !== 'undefined' && new URLSearchParams(location.search).has('seed') ? 'new' : 'home', arg: null };
  return { route: (ROUTES.includes(r as Route) ? r : 'new') as Route, arg: arg ?? null };
}

interface UiState {
  route: Route;
  arg: string | null;
  drawerPlayerId: string | null;
  theme: 'light' | 'dark' | 'system';
  go: (r: Route, arg?: string | null) => void;
  syncFromHash: () => void;
  openPlayer: (id: string | null) => void;
  setTheme: (t: 'light' | 'dark' | 'system') => void;
}

function storedTheme(): 'light' | 'dark' | 'system' {
  try {
    const t = localStorage.getItem('tactic-sim:theme');
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

export const useUi = create<UiState>((set) => ({
  ...fromHash(),
  drawerPlayerId: null,
  theme: storedTheme(),
  go: (route, arg = null) => {
    const hash = `#/${route}${arg ? `/${arg}` : ''}`;
    if (location.hash !== hash) history.pushState(null, '', hash);
    set({ route, arg, drawerPlayerId: null });
    window.scrollTo(0, 0);
  },
  syncFromHash: () => set({ ...fromHash() }),
  openPlayer: (id) => set({ drawerPlayerId: id }),
  setTheme: (theme) => {
    try { localStorage.setItem('tactic-sim:theme', theme); } catch { /* ignore */ }
    set({ theme });
  },
}));
