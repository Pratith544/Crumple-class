import { M, TURN } from '../sim/maths';
import { clear, ROOMS } from '../sim/room';
import { Button, eyeOf, heightOf, kindOf, PEN, RULES, SUPPLIES, type Input, type World } from '../sim/world';
import type { Controls } from './input';

const CIRCLE = TURN / (2 * Math.PI);
const degrees = (n: number) => (n / 360) * TURN;
/** The shortest way round from one direction to another. */
const around = (angle: number) => ((((angle + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2;

/**
 * Thumbs are less exact than a mouse, so on touch screens the game helps in four ways:
 * - slow: turning gets slower while the cross is on someone or very near them
 * - follow: the view goes along with part of their movement, but only while a thumb is on the screen
 * - pull: while Throw is held, the cross leans towards someone it nearly has
 * - bend: the throw itself goes where they are walking to, if the cross is close enough (in degrees)
 * All of it only changes your own aim and nothing in the rules, so replays still match.
 */
export const HELP = {
  off: null,
  normal: { slow: 0.4, follow: 0.5, pull: 1, bend: 1.5, part: 0.85 },
  strong: { slow: 0.55, follow: 0.75, pull: 1.5, bend: 4, part: 1 },
};
export type AimHelp = keyof typeof HELP;

interface Mark { who: number; /** Which way they are, seen from you. */ way: number; height: number; /** From your cross to the middle of their body. */ right: number; /** From your cross to the nearest height worth hitting, so 0 if you already aim at one. */ up: number; /** Half as wide as their body looks. */ half: number; distance: number; /** From your cross to where a throw has to go to meet them. */ meet: { right: number; up: number } }

/** The classmate nearest to your cross, out of those you can see, or null if nobody is near it. */
export function nearest(w: World, me: number, yaw: number, pitch: number, slot: number): Mark | null {
  const p = w.players[me];
  const kind = kindOf(w, slot);
  const { speed, gravity } = SUPPLIES[kind];
  let best: Mark | null = null;
  let least = Infinity;
  w.players.forEach((o, i) => {
    if (i === me || o.out > 0 || o.shield > 0) return;
    const x = o.x - p.x;
    const y = o.y - p.y;
    const distance = Math.max(1, Math.hypot(x, y));
    if (distance > 13 * M) return;
    const way = Math.atan2(y, x) * CIRCLE;
    const right = around(way - yaw);
    // Someone right in front of you crosses the screen much faster, so there it looks further to the side.
    const reach = Math.min(degrees(40), Math.max(degrees(11), Math.atan2(1.1 * M, distance) * CIRCLE));
    if (Math.abs(right) > reach) return;
    // Someone ducking behind a desk may only show the top of their head.
    const free = (tx: number, ty: number, z: number) => clear(ROOMS[w.room], p.x, p.y, eyeOf(p), Math.trunc(tx), Math.trunc(ty), z);
    // If you aim at the head, or the legs, that is where the help aims too.
    const tall = heightOf(o);
    const yours = Math.max(tall * 0.35, Math.min(tall * 0.94, eyeOf(p) + Math.tan(pitch / CIRCLE) * distance));
    const z = [yours, tall * 0.62, tall - M * 0.06].map(Math.trunc).find((h) => free(o.x, o.y, h));
    if (z === undefined) return;
    const height = Math.atan2(z - eyeOf(p), distance) * CIRCLE;
    const up = height - pitch;
    const off = Math.hypot(right, up);
    if (Math.abs(up) > reach || off >= least) return;

    // Where will they be when it gets there? A wall or a desk in between means they will not get that far.
    let [mx, my, time] = [x, y, distance / speed];
    if (kind !== PEN) for (let n = 0; n < 2; n++) { [mx, my] = [x + o.vx * time, y + o.vy * time]; time = Math.hypot(mx, my) / speed; }
    if (!free(p.x + mx, p.y + my, z)) { [mx, my, time] = [x, y, distance / speed]; }
    const far = Math.max(1, Math.hypot(mx, my));
    // Aim higher for things that drop on the way
    const meet = { right: around(Math.atan2(my, mx) * CIRCLE - yaw), up: Math.atan2(z - eyeOf(p) + (gravity * time * time) / 2, far) * CIRCLE - pitch };
    least = off;
    best = { who: i, way, height, right, up, half: Math.atan2(0.3 * M, distance) * CIRCLE, distance, meet };
  });
  return best;
}

/** How far the cross is from someone: from their body, or from anywhere between it and where a throw would meet them. */
function gap(m: Mark): number {
  const from = Math.min(m.right, m.meet.right) - m.half;
  const to = Math.max(m.right, m.meet.right) + m.half;
  return Math.hypot(Math.max(0, from, -to), m.up);
}

export class Aim {
  level: AimHelp = 'normal';
  private last: { who: number; way: number; height: number } | null = null;

  /** Once a step, before the presses are read. */
  help(w: World, me: number, c: Controls) {
    const help = HELP[this.level];
    const m = help && c.touch && w.players[me].out === 0 ? nearest(w, me, c.yaw, c.pitch, c.slot) : null;
    const { last } = this;
    this.last = m && { who: m.who, way: m.way, height: m.height };
    c.slow = 1;
    if (!help || !m) return;
    // 1 on their body, down to 0 at five degrees next to it
    const near = Math.max(0, 1 - gap(m) / degrees(5));
    c.slow = 1 - help.slow * near;
    const [moved, rose] = last?.who === m.who ? [around(m.way - last.way), m.height - last.height] : [0, 0];
    // A big jump is not someone walking: the match has skipped ahead, or a new one began.
    if (Math.abs(moved) < degrees(6) && (c.touching || c.throwing)) c.nudge(moved * help.follow * near, rose * help.follow * near);
    if (!c.throwing) return;
    // Only as far as the inside of their body, so it never drags you to the middle. Harder when they are close.
    const right = Math.sign(m.right) * Math.max(0, Math.abs(m.right) - m.half * 0.4);
    const pull = Math.min(0.5, (0.12 + 0.2 * Math.max(0, Math.min(1, (4 * M - m.distance) / (2.5 * M)))) * help.pull);
    // It never works against the way you are turning.
    const against = m.right * c.turnRate < 0 && Math.abs(c.turnRate) > 150;
    c.nudge(against ? 0 : right * pull, m.up * pull);
  }

  /** The presses for this step. A throw that leaves your hand now is sent where they are going. */
  bend(w: World, me: number, input: Input): Input {
    const help = HELP[this.level];
    const p = w.players[me];
    if (!help || !(input.buttons & Button.throw) || p.out > 0 || p.wait > 1 || p.reload[input.slot] > 0 || p.ammo[input.slot] === 0) return input;
    const m = nearest(w, me, input.yaw, input.pitch, input.slot);
    if (!m || gap(m) > degrees(help.bend)) return input;
    const up = Math.round(input.pitch + m.meet.up * help.part);
    return { ...input, yaw: Math.round(input.yaw + m.meet.right * help.part) & (TURN - 1), pitch: Math.max(-RULES.maxPitch, Math.min(RULES.maxPitch, up)) };
  }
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
