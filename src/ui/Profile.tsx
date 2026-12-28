import { useState } from 'react';
import { cleanName, guestName, LOOKS } from '../game/cast';
import { portrait } from '../view/papers';

/** Who you are in the game. It is kept in this browser only, so there is no account and no password. */
export interface Profile { name: string; look: number; played: number; won: number; crumpled: number }

const SAVED = 'crumple-class-profile';

export function loadProfile(): Profile {
  const fresh: Profile = { name: guestName(), look: Math.floor(Math.random() * LOOKS), played: 0, won: 0, crumpled: 0 };
  try {
    const old = JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<Profile>;
    const count = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? (n as number) : 0);
    return {
      name: cleanName(old.name) || fresh.name, look: Number.isInteger(old.look) ? Math.abs(old.look!) % LOOKS : fresh.look,
      played: count(old.played), won: count(old.won), crumpled: count(old.crumpled),
    };
  } catch { return fresh; }
}
export function saveProfile(p: Profile) { try { localStorage.setItem(SAVED, JSON.stringify(p)); } catch { /* private window */ } }

export function ProfileCard({ profile, change }: { profile: Profile; change: (p: Profile) => void }) {
  const [typed, setTyped] = useState(profile.name);
  const turn = (by: number) => change({ ...profile, look: (profile.look + by + LOOKS) % LOOKS });
  return (
    <section className="profile" aria-label="Your profile">
      <div className="looks">
        <button aria-label="Previous face" onClick={() => turn(-1)}>‹</button>
        <img src={portrait(profile.look)} alt="Your face in the game" width="72" height="72" />
        <button aria-label="Next face" onClick={() => turn(1)}>›</button>
      </div>
      <div>
        <label htmlFor="name">Your name</label>
        <input
          id="name" value={typed} maxLength={16} autoComplete="off" spellCheck={false} enterKeyHint="done"
          onChange={(e) => { setTyped(e.target.value); const name = cleanName(e.target.value); if (name) change({ ...profile, name }); }}
          onBlur={() => setTyped(profile.name)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        <p className="small">{profile.played === 0 ? 'Friends see this above your head.' : `Played ${profile.played}, won ${profile.won}, crumpled ${profile.crumpled}`}</p>
      </div>
    </section>
  );
}
