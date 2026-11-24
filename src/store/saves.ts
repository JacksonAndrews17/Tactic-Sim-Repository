/** Saves in IndexedDB (idb-keyval): an autosave plus three manual slots. Versioned with the career. */
import { del, get, set } from 'idb-keyval';
import type { Career } from '../engine/model';

const AUTO = 'tactic-sim:autosave';
const slotKey = (n: number) => `tactic-sim:slot:${n}`;

export interface SaveMeta {
  key: string;
  label: string;
  seed: string;
  club: string;
  season: number;
  phase: string;
  savedAt: string;
}

function metaOf(key: string, label: string, c: Career, savedAt: string): SaveMeta {
  const club = c.clubs.find((x) => x.id === c.humanId)?.name ?? '';
  return { key, label, seed: c.seed, club, season: c.season, phase: c.phase, savedAt };
}

export async function autosave(c: Career): Promise<void> {
  try {
    await set(AUTO, { career: c, savedAt: new Date().toISOString() });
  } catch {
    /* storage can be unavailable (private mode); the game still works */
  }
}

export async function saveSlot(n: number, c: Career): Promise<void> {
  await set(slotKey(n), { career: c, savedAt: new Date().toISOString() });
}

export async function loadKey(key: string): Promise<Career | null> {
  try {
    const v = (await get(key)) as { career: Career } | undefined;
    return v?.career ?? null;
  } catch {
    return null;
  }
}

export async function listSaves(): Promise<SaveMeta[]> {
  const out: SaveMeta[] = [];
  try {
    const keys = [AUTO, slotKey(1), slotKey(2), slotKey(3)];
    for (const [i, k] of keys.entries()) {
      const v = (await get(k)) as { career: Career; savedAt: string } | undefined;
      if (v?.career) out.push(metaOf(k, i === 0 ? 'Autosave' : `Slot ${i}`, v.career, v.savedAt));
    }
  } catch {
    /* ignore */
  }
  return out;
}

export async function deleteSave(key: string): Promise<void> {
  try { await del(key); } catch { /* ignore */ }
}

export const AUTOSAVE_KEY = AUTO;
export { slotKey };
