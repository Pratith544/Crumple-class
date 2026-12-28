import { M, TURN } from '../sim/maths';
import { clear, ROOMS } from '../sim/room';
import { eyeOf, heightOf, kindOf, SUPPLIES, type World } from '../sim/world';

const CIRCLE = TURN / (2 * Math.PI);
const NEAR = (11 / 360) * TURN;
const WIDE = (40 / 360) * TURN;

/**
 * How far to turn to face the classmate you are already nearly aiming at, or null if there is none.
 * Only touch screens use this, and only while Throw is held. If you are already pointing at them, it leaves your aim alone. It changes your recorded aim and nothing in the rules, so replays still match.
 */
export function towards(w: World, me: number, yaw: number, pitch: number, slot: number) {
  const p = w.players[me];
  const supply = SUPPLIES[kindOf(w, slot)];
  let best: { yaw: number; pitch: number; pull: number } | null = null;
  let least = Infinity;
  w.players.forEach((o, i) => {
    if (i === me || o.out > 0 || o.shield > 0) return;
    const x = o.x - p.x;
    const y = o.y - p.y;
    const distance = Math.hypot(x, y);
    if (distance > 13 * M ) return;
    // Someone ducking behind a desk may only show the top of their head.
    const free = (z: number) => clear(ROOMS[w.room], p.x, p.y, eyeOf(p), o.x, o.y, z);
    const aimAt = [heightOf(o) * 0.62, heightOf(o) - M * 0.06].map(Math.trunc).find(free);
    if (aimAt === undefined) return;
    const time = distance / supply.speed;
    const z = aimAt + (supply.gravity * time * time) / 2 - eyeOf(p);
    const all = ((((Math.atan2(y, x) * CIRCLE - yaw + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2;
    // Only as far as the edge of their body, so it never drags you to the middle
    const edge = Math.atan2(0.15 * M, distance) * CIRCLE;
    const right = Math.sign(all) * Math.max(0, Math.abs(all) - edge);
    const up = Math.atan2(z, distance) * CIRCLE - pitch;
    const off = Math.hypot(right, up);
    // Someone right in front of you crosses the screen much faster, so there it looks further to the side and pulls harder.
    const reach = Math.min(WIDE, Math.max(NEAR, Math.atan2(1.1 * M, distance) * CIRCLE));
    const pull = 0.12 + 0.2 * Math.max(0, Math.min(1, (4 * M - distance) / (2.5 * M)));
    if (Math.abs(all) < reach && Math.abs(up) < reach && off < least) { least = off; best = { yaw: right, pitch: up, pull }; }
  });
  return best as { yaw: number; pitch: number; pull: number } | null;
}

/** Is the cross on someone you can reach from here? Then it turns red. */
export function pointing(w: World, me: number, yaw: number, pitch: number): boolean {
  const p = w.players[me];
  return w.players.some((o, i) => {
    if (i === me || o.out > 0) return false;
    const [x, y] = [o.x - p.x, o.y - p.y];
    const distance = Math.hypot(x, y);
    const right = ((((Math.atan2(y, x) * CIRCLE - yaw + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2;
    if (distance > 16 * M || Math.abs(right) > Math.atan2(0.32 * M, distance) * CIRCLE) return false;
    const z = eyeOf(p) + Math.tan(pitch / CIRCLE) * distance;
    return z > 0 && z < heightOf(o) + 0.05 * M && clear(ROOMS[w.room], p.x, p.y, eyeOf(p), o.x, o.y, Math.trunc(z));
  });
}
