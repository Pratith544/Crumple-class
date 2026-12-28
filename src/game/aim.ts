import { M, TURN } from '../sim/maths';
import { clear, ROOMS } from '../sim/room';
import { eyeOf, heightOf, SUPPLIES, type World } from '../sim/world';

const CIRCLE = TURN / (2 * Math.PI);
const NEAR = (13 / 360) * TURN;

/**
 * How far to turn to face the classmate you are already nearly aiming at, or null if there is none.
 * Only touch screens use this. It changes your recorded aim and nothing in the rules, so replays still match.
 */
export function towards(w: World, me: number, yaw: number, pitch: number, slot: number) {
  const p = w.players[me];
  const supply = SUPPLIES[slot];
  let best: { yaw: number; pitch: number } | null = null;
  let least = Infinity;
  w.players.forEach((o, i) => {
    if (i === me || o.out > 0 || o.shield > 0) return;
    const x = o.x - p.x;
    const y = o.y - p.y;
    const distance = Math.hypot(x, y);
    if (distance > 13 * M || !clear(ROOMS[w.room], p.x, p.y, eyeOf(p), o.x, o.y, heightOf(o) - M / 6)) return;
    const time = distance / supply.speed;
    const z = heightOf(o) * 0.62 + (supply.gravity * time * time) / 2 - eyeOf(p);
    const right = ((((Math.atan2(y, x) * CIRCLE - yaw + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2;
    const up = Math.atan2(z, distance) * CIRCLE - pitch;
    const off = Math.hypot(right, up);
    if (Math.abs(right) < NEAR && Math.abs(up) < NEAR && off < least) { least = off; best = { yaw: right, pitch: up }; }
  });
  return best as { yaw: number; pitch: number } | null;
}
