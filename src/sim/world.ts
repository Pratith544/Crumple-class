import { metres } from './maths';
import { roomFor, ROOMS } from './room';

export const TICKS = 60; // steps per second

export const Button = { forward: 1, back: 2, left: 4, right: 8, throw: 16, ruler: 32, reload: 64, crouch: 128 } as const;

/** What one player does in one step. Only these are saved in a replay. */
export interface Input {
  buttons: number; yaw: number; pitch: number; slot: number;
  /** A thumb stick: 0 when let go, otherwise (how far, 1 to 3) * 64 + (which way, in 64ths of a circle, clockwise from ahead). */
  stick?: number;
}
export const IDLE: Input = { buttons: 0, yaw: 0, pitch: 0, slot: 0 };

/** What can fly through the air. The last two are the reward for a streak: which one depends on the room. */
export type Kind = 0 | 1 | 2 | 3 | 4 | 5;
export const PENCIL = 0;
export const PAPER = 1;
export const ERASER = 2;
export const SHARPENER = 3;
export const DUSTER = 4;
export const FLASK = 5;
export type Cause = Kind | 6;
export const RULER: Cause = 6;

/** Places on the belt: the four supplies, and one for the reward. */
export const SLOTS = 5;
export const REWARD = 4;
export const kindOf = (w: { room: number }, slot: number) => (slot === REWARD ? ROOMS[w.room].reward : slot) as Kind;

const perStep = (metresPerSecond: number) => metres(metresPerSecond / TICKS);

export interface Supply {
  name: string;
  /** How many before you must reload. */
  amount: number;
  /** Steps between throws. */
  wait: number;
  reload: number;
  reloading: string;
  damage: number;
  speed: number;
  gravity: number;
  /** Its size against people. */
  radius: number;
  /** Its size against furniture and walls. Smaller, so what flies past a desk on your screen flies past it in the rules. */
  slim: number;
  bounces: number;
  life: number;
  /** Small moves per step, so fast things can't skip through thin ones. */
  parts: number;
}

export const SUPPLIES: Supply[] = [
  { name: 'Pencil', amount: 10, wait: 11, reload: 85, reloading: 'Sharpening', damage: 11, speed: perStep(27), gravity: 6, radius: metres(0.03), slim: metres(0.004), bounces: 0, life: 90, parts: 6 },
  { name: 'Paper ball', amount: 3, wait: 24, reload: 60, reloading: 'Scrunching up a page', damage: 34, speed: perStep(16), gravity: 100, radius: metres(0.09), slim: metres(0.02), bounces: 0, life: 240, parts: 3 },
  { name: 'Eraser', amount: 2, wait: 28, reload: 75, reloading: 'Digging in the pencil case', damage: 32, speed: perStep(14), gravity: 130, radius: metres(0.06), slim: metres(0.015), bounces: 4, life: 240, parts: 3 },
  { name: 'Sharpener', amount: 1, wait: 30, reload: 300, reloading: 'Finding another sharpener', damage: 60, speed: perStep(11), gravity: 130, radius: metres(0.07), slim: metres(0.02), bounces: 9, life: 75, parts: 2 },
  // The rewards cannot be reloaded. You can save up three.
  { name: 'Duster', amount: 3, wait: 30, reload: 0, reloading: '', damage: 0, speed: perStep(13), gravity: 120, radius: metres(0.1), slim: metres(0.03), bounces: 8, life: 84, parts: 2 },
  { name: 'Flask', amount: 3, wait: 30, reload: 0, reloading: '', damage: 0, speed: perStep(14), gravity: 120, radius: metres(0.09), slim: metres(0.025), bounces: 0, life: 240, parts: 3 },
];

export const RULES = {
  matchTicks: 180 * TICKS,
  hp: 100,
  radius: metres(0.3),
  height: metres(1.62),
  crouchHeight: metres(0.62),
  eye: metres(1.48),
  crouchEye: metres(0.54),
  crouchSteps: 9,
  headPart: metres(0.34),
  /** A throw that only just misses still counts. */
  kind: metres(0.08),
  walk: perStep(4.6),
  crawl: perStep(2.2),
  ruler: { damage: 45, reach: metres(1.95), wait: 30, active: 9, push: perStep(9), batSpeed: 1.25 },
  /** Things that go off, and what that does to people near them. */
  burst: {
    [SHARPENER]: [{ within: metres(0.9), damage: 60 }, { within: metres(1.6), damage: 40 }, { within: metres(2.4), damage: 20 }],
    [DUSTER]: [{ within: metres(1.8), damage: 100 }, { within: metres(2.8), damage: 70 }, { within: metres(3.9), damage: 40 }],
    [FLASK]: [{ within: metres(1.6), damage: 100 }, { within: metres(2.6), damage: 70 }, { within: metres(3.6), damage: 40 }],
  } as Partial<Record<Kind, { within: number; damage: number }[]>>,
  /** Crumple this many without being crumpled yourself, and you get the room's reward. */
  streak: 5,
  outTicks: 150,
  shieldTicks: 90,
  lunchEvery: 720,
  lunchHeals: 50,
  maxPitch: 15000,
} as const;

export interface Player {
  x: number; y: number; vx: number; vy: number;
  yaw: number; pitch: number;
  hp: number; score: number;
  /** Classmates crumpled since you last were. */
  streak: number;
  slot: number;
  ammo: number[];
  /** Steps left of the current reload, for each supply. The sharpener refills by itself. */
  reload: number[];
  wait: number;
  /** Steps left of a ruler swing. */
  swing: number;
  struck: boolean;
  crouch: number;
  /** Steps until this player unfolds again. 0 means they are in play. */
  out: number;
  shield: number;
}

export interface Flying {
  id: number; kind: Kind; owner: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  bounces: number; life: number;
  /** After bouncing or being batted it can hit the person who threw it. */
  loose: boolean;
}

export interface World {
  /** Which map: a place in ROOMS. */
  room: number;
  tick: number; rng: number; nextId: number;
  players: Player[]; flying: Flying[];
  lunch: number; lunchIn: number;
  over: boolean; winner: number;
}

/** Everything filled up, with this many rewards. */
export const fullBelt = (rewards: number) => [...SUPPLIES.slice(0, REWARD).map((k) => k.amount), rewards];

export function createWorld(seed: number, players: number): World {
  const room = roomFor(players);
  return {
    room, tick: 0, rng: seed | 0, nextId: 1, flying: [], lunch: -1, lunchIn: RULES.lunchEvery, over: false, winner: -1,
    players: ROOMS[room].spawns.slice(0, players).map((s) => ({
      x: s.x, y: s.y, vx: 0, vy: 0, yaw: s.yaw, pitch: 0, hp: RULES.hp, score: 0, streak: 0, slot: 0,
      ammo: fullBelt(0), reload: Array<number>(SLOTS).fill(0), wait: 0, swing: 0, struck: false, crouch: 0,
      out: 0, shield: RULES.shieldTicks,
    })),
  };
}

const between = (from: number, to: number, crouch: number) => from + Math.trunc(((to - from) * crouch) / RULES.crouchSteps);
export const eyeOf = (p: Player) => between(RULES.eye, RULES.crouchEye, p.crouch);
export const heightOf = (p: Player) => between(RULES.height, RULES.crouchHeight, p.crouch);

/** One number that stands for the whole world. If two worlds differ, their numbers almost certainly do too. */
export function fingerprint(w: World): number {
  let h = 0x811c9dc5;
  const add = (...values: number[]) => {
    for (const n of values) {
      h = Math.imul(h ^ (n & 0xffff), 0x01000193);
      h = Math.imul(h ^ (n >> 16), 0x01000193);
    }
  };
  add(w.tick, w.rng, w.nextId, w.lunch, w.lunchIn, w.over ? 1 : 0, w.winner, w.flying.length);
  for (const p of w.players)
    add(p.x, p.y, p.vx, p.vy, p.yaw, p.pitch, p.hp, p.score, p.streak, p.slot, ...p.ammo, ...p.reload, p.wait, p.swing, p.struck ? 1 : 0, p.crouch, p.out, p.shield);
  for (const f of w.flying) add(f.id, f.kind, f.owner, f.x, f.y, f.z, f.vx, f.vy, f.vz, f.bounces, f.life, f.loose ? 1 : 0);
  return h >>> 0;
}
