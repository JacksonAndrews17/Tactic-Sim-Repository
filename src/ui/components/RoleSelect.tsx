import { useState } from 'react';
import { PLAYING_TIME_LABEL, PLAYING_TIME_ROLES, ROLE_RANK, type Player, type PlayingTimeRole } from '../../engine/players';
import { useGame } from '../../store/game';

/**
 * Playing-time role picker. Changing a role costs no familiarity; a big demotion (two or more steps)
 * dents the player's morale for a few matches, so it is previewed and confirmed inline first.
 */
export function RoleSelect({ p, testid }: { p: Player; testid?: string }) {
  const setRole = useGame((s) => s.setRole);
  const [pending, setPending] = useState<PlayingTimeRole | null>(null);
  const choose = (r: PlayingTimeRole) => {
    if (ROLE_RANK[r] - ROLE_RANK[p.role] >= 2) setPending(r);
    else void setRole(p.id, r);
  };
  return (
    <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
      <select value={pending ?? p.role} aria-label={`Playing-time role for ${p.name}`} data-testid={testid} onChange={(e) => choose(e.target.value as PlayingTimeRole)}>
        {PLAYING_TIME_ROLES.map((r) => <option key={r} value={r}>{PLAYING_TIME_LABEL[r]}</option>)}
      </select>
      {pending && (
        <span className="row small warn" style={{ gap: 4, flexWrap: 'nowrap' }} role="alert">
          Big demotion: morale dips for about 5 matches.
          <button type="button" className="btn small" onClick={() => { void setRole(p.id, pending); setPending(null); }}>Confirm</button>
          <button type="button" className="btn small ghost" onClick={() => setPending(null)}>Cancel</button>
        </span>
      )}
    </span>
  );
}
