import { M, TURN } from '../sim/maths';
import { clear, ROOMS } from '../sim/room';
import { eyeOf, heightOf, REWARD, SUPPLIES, type World } from '../sim/world';

// Steps since your last throw: under a second when nobody is about, two seconds when someone is in front of you.
const ALONE = 45;
const WATCHED = 120;
const AHEAD = TURN / 6; // 60 degrees to either side

/**
 * Is this a good moment to top up what you are holding? Yes, if some of it is used and you have stopped throwing.
 * It waits longer while someone is in front of you, so it does not start in the middle of a fight. (The rules already reload anything that is completely empty.)
 * The answer becomes an ordinary press of Reload, so it is recorded like any other and replays still match.
 */
export function shouldTopUp(w: World, me: number, sinceThrow: number): boolean {
  const p = w.players[me];
  if (p.out > 0 || p.slot === REWARD || p.reload[p.slot] > 0 || p.ammo[p.slot] >= SUPPLIES[p.slot].amount || sinceThrow < ALONE) return false;
  if (sinceThrow >= WATCHED) return true;
  return !w.players.some((o, i) => {
    if (i === me || o.out > 0) return false;
    const way = (Math.atan2(o.y - p.y, o.x - p.x) / (2 * Math.PI)) * TURN;
    const off = Math.abs(((((way - p.yaw + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2);
    return off < AHEAD && clear(ROOMS[w.room], p.x, p.y, eyeOf(p), o.x, o.y, heightOf(o) - M / 6);
  });
}
