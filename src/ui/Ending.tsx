import type { Member } from '../game/cast';
import { scenesOf, type Fate } from '../game/fates';

export const FATE: Record<Fate, string> = { homework: 'Homework', chicken: 'Class chicken', warning: 'Warning', star: 'Gold star' };

/** What the teacher says after the match, scene by scene. */
export function Ending({ scene, scores, cast, mine, skip }: { scene: number; scores: number[]; cast: Member[]; mine: number; skip: () => void }) {
  const now = scenesOf(scores)[scene];
  if (!now) return null;
  const { kind, who } = now;
  const me = who.includes(mine);
  const others = who.filter((i) => i !== mine).map((i) => cast[i]?.name ?? '');
  const named = [...(me ? ['You'] : []), ...others];
  const names = named.length < 3 ? named.join(' and ') : named.length === 3 ? `${named[0]}, ${named[1]} and ${named[2]}` : `${named.slice(0, 2).join(', ')} and ${named.length - 2} more`;
  const many = me || named.length > 1;
  const says = {
    angry: ['WHO did this to my classroom?!', 'The teacher is back.'],
    homework: [scores[who[0]] === 0 ? 'All that time, and NOBODY studied?!' : 'Do ALL of this by tomorrow!', `${names} came first with ${scores[who[0]]} crumpled and ${many ? 'are' : 'is'} buried in homework.`],
    chicken: ['And YOU! Class chicken until the bell!', `${names} came second. Bawk. Sob. Bawk.`],
    warning: ['This is your LAST warning!', `${names} got off with a warning.`],
    star: ['Finally! Somebody who behaves!', `${names} made the least trouble and ${many ? 'get' : 'gets'} a gold star.`],
  }[kind];
  return (
    <div className={`ending ${kind}`}>
      <div key={kind} className="says" role="status"><strong>{says[0]}</strong><span>{says[1]}</span></div>
      <button onClick={skip}>Skip</button>
    </div>
  );
}
