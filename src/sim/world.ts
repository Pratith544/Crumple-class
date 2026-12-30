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
export const PEN = 3;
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
  // Nothing of the pen's flies through the air: see `blast` below.
  { name: 'Ink pen', amount: 1, wait: 20, reload: 66, reloading: 'Pumping ink', damage: 75, speed: perStep(120), gravity: 0, radius: metres(0.03), slim: metres(0.01), bounces: 0, life: 1, parts: 1 },
  // The rewards cannot be reloaded. You can save up three.
  { name: 'Duster', amount: 3, wait: 30, reload: 0, reloading: '', damage: 0, speed: perStep(13), gravity: 120, radius: metres(0.1), slim: metres(0.03), bounces: 0, life: 84, parts: 2 },
  { name: 'Flask', amount: 3, wait: 30, reload: 0, reloading: '', damage: 0, speed: perStep(14), gravity: 120, radius: metres(0.09), slim: metres(0.025), bounces: 0, life: 240, parts: 3 },
];

/** How long a match can be, in seconds. Only the bell ends it, and whoever crumpled the most by then has won. */
export const LENGTH = { shortest: 60, usual: 180, longest: 300, by: 30 };
/** Any number, such as one from another computer, turned into a length that a match can have. */
export const matchLength = (seconds: unknown) => (typeof seconds === 'number' && Number.isFinite(seconds) ? Math.max(LENGTH.shortest, Math.min(LENGTH.longest, Math.round(seconds / LENGTH.by) * LENGTH.by)) : LENGTH.usual);

export const RULES = {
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
  /**
   * The fountain pen sprays nine blobs of ink at once: how far each goes to the side and up, in 65536ths of a circle.
   * Up close all of them hit, for the pen's full damage. Further away they spread, and some miss.
   */
  blast: {
    blobs: [[0, 0], [-250, 650], [250, -650], [600, 350], [-600, -350], [-900, 300], [900, -300], [1150, 600], [-1150, -600]] as [number, number][],
    reach: metres(9), stride: metres(0.09), push: perStep(5),
  },
  /** Things that go off, and what that does to people near them. */
  burst: {
    [DUSTER]: [{ within: metres(1.8), damage: 100 }, { within: metres(2.8), damage: 70 }, { within: metres(3.9), damage: 40 }],
    [FLASK]: [{ within: metres(1.6), damage: 100 }, { within: metres(2.6), damage: 70 }, { within: metres(3.6), damage: 40 }],
  } as Partial<Record<Kind, { within: number; damage: number }[]>>,
  /** Crumple this many without being crumpled yourself, and you get the room's reward. */
  streak: 5,
  /** Smoke hangs in the air for three seconds. In it you cough and cannot throw, and for half a second after you get out. */
  smoke: { ticks: 180, spread: 18, after: 30 },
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
  /** Steps left of the current reload, for each supply. */
  reload: number[];
  wait: number;
  /** Steps left of a ruler swing. */
  swing: number;
  struck: boolean;
  crouch: number;
  /** Steps until this player unfolds again. 0 means they are in play. */
  out: number;
  shield: number;
  /** Steps until this player can throw again after breathing in smoke. */
  cough: number;
}

/** Smoke from a duster or a flask. It does not bother whoever threw it. */
export interface Cloud { x: number; y: number; kind: Kind; owner: number; left: number }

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
  tick: number; /** The step at which the bell rings. */ ends: number; rng: number; nextId: number;
  players: Player[]; flying: Flying[]; clouds: Cloud[];
  lunch: number; lunchIn: number;
  over: boolean; winner: number;
}

/** Everything filled up, with this many rewards. */
export const fullBelt = (rewards: number) => [...SUPPLIES.slice(0, REWARD).map((k) => k.amount), rewards];

export function createWorld(seed: number, players: number, seconds = LENGTH.usual): World {
  const room = roomFor(players);
  return {
    room, tick: 0, ends: seconds * TICKS, rng: seed | 0, nextId: 1, flying: [], clouds: [], lunch: -1, lunchIn: RULES.lunchEvery, over: false, winner: -1,
    players: ROOMS[room].spawns.slice(0, players).map((s) => ({
      x: s.x, y: s.y, vx: 0, vy: 0, yaw: s.yaw, pitch: 0, hp: RULES.hp, score: 0, streak: 0, slot: 0,
      ammo: fullBelt(0), reload: Array<number>(SLOTS).fill(0), wait: 0, swing: 0, struck: false, crouch: 0,
      out: 0, shield: RULES.shieldTicks, cough: 0,
    })),
  };
}

const between = (from: number, to: number, crouch: number) => from + Math.trunc(((to - from) * crouch) / RULES.crouchSteps);
export const eyeOf = (p: Player) => between(RULES.eye, RULES.crouchEye, p.crouch);
export const heightOf = (p: Player) => between(RULES.height, RULES.crouchHeight, p.crouch);

/** How far a cloud reaches right now. It spreads quickly at first. */
export const reachOf = (w: World, c: Cloud) => Math.trunc((ROOMS[w.room].smoke * Math.min(RULES.smoke.spread, RULES.smoke.ticks - c.left)) / RULES.smoke.spread);
export const cloudAround = (w: World, who: number) => {
  const p = w.players[who];
  return w.clouds.find((c) => c.owner !== who && (c.x - p.x) * (c.x - p.x) + (c.y - p.y) * (c.y - p.y) < reachOf(w, c) * reachOf(w, c));
};

/** A copy that shares nothing with the original, so changing one never changes the other. */
export function cloneWorld(w: World): World {
  return { ...w, players: w.players.map((p) => ({ ...p, ammo: [...p.ammo], reload: [...p.reload] })), flying: w.flying.map((f) => ({ ...f })), clouds: w.clouds.map((c) => ({ ...c })) };
}

/** One number that stands for the whole world. If two worlds differ, their numbers almost certainly do too. */
export function fingerprint(w: World): number {
  let h = 0x811c9dc5;
  const add = (...values: number[]) => {
    for (const n of values) {
      h = Math.imul(h ^ (n & 0xffff), 0x01000193);
      h = Math.imul(h ^ (n >> 16), 0x01000193);
    }
  };
  add(w.tick, w.ends, w.rng, w.nextId, w.lunch, w.lunchIn, w.over ? 1 : 0, w.winner, w.flying.length);
  for (const p of w.players)
    add(p.x, p.y, p.vx, p.vy, p.yaw, p.pitch, p.hp, p.score, p.streak, p.slot, ...p.ammo, ...p.reload, p.wait, p.swing, p.struck ? 1 : 0, p.crouch, p.out, p.shield, p.cough);
  for (const c of w.clouds) add(c.x, c.y, c.kind, c.owner, c.left);
  for (const f of w.flying) add(f.id, f.kind, f.owner, f.x, f.y, f.z, f.vx, f.vy, f.vz, f.bounces, f.life, f.loose ? 1 : 0);
  return h >>> 0;
}
