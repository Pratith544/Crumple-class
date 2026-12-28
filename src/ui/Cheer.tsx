import type { Member } from '../game/cast';
import { RULES, SUPPLIES } from '../sim/world';
import { portrait } from '../view/papers';
import { SupplyIcon } from './icons';

/** What you shout, by how many you have crumpled in a row. */
const SHOUTS: Record<number, string[]> = {
  3: ['Is this... my true power?!', 'I am only warming up!!', 'They cannot follow my hands!!'],
  4: ['ONE MORE!!!', 'It ends with the next one!!', 'This is my moment!!!'],
  5: ['MAXIMUM CRUMPLE!!!', 'You made me use THIS!!!', 'Behold!! School supplies!!!'],
};

/** An anime-style cut-in when you are close to a streak's reward, and when you get it. */
export function Cheer({ cheer, member, reward, small }: { cheer: { id: number; count: number }; member: Member; reward: number; small: boolean }) {
  const { id, count } = cheer;
  const shouts = SHOUTS[count];
  if (!shouts) return null;
  const left = RULES.streak - count;
  const prize = SUPPLIES[reward].name.toLowerCase();
  return (
    <div key={id} className={`cheer level${count}`} role="status">
      <div className="lines" aria-hidden="true" />
      <div className="strip">
        <img src={portrait(member.look)} alt="" />
        <div>
          <strong>{shouts[id % shouts.length]}</strong>
          <span>{left > 0 ? `${count} in a row! ${left} more without getting crumpled for the ${prize}` : `${RULES.streak} in a row! ${small ? 'Tap the last card' : 'Press 5'} to throw the ${prize}`}</span>
        </div>
        <SupplyIcon kind={reward} />
      </div>
    </div>
  );
}
