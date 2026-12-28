import { metres } from './maths';

export type Furniture = 'desk' | 'teacher' | 'shelf' | 'stack' | 'locker' | 'stool' | 'cabinet' | 'bench' | 'vent' | 'jars' | 'crate' | 'skeleton' | 'volcano';

/** Every solid thing: position of one corner, then size, all in metres. */
export interface Thing { kind: Furniture; x: number; y: number; w: number; d: number; h: number }
export interface Box {
  x0: number; y0: number; x1: number; y1: number; h: number;
  /** Too low to see in front of your feet, so you step over it. Things still bounce off it. */
  low: boolean;
  /** Round, with this radius: at the height `from`, and at the top. Below `from` it is still a box. */
  round?: { x: number; y: number; from: number; wide: number; top: number };
}
export interface Place { x: number; y: number }

/** A map. x runs along the board, y runs away from it, z is height. */
export interface Room {
  name: string;
  /** In metres, for drawing. */
  size: { width: number; depth: number; height: number };
  things: Thing[];
  /** The rest is in units, for the rules. */
  width: number; depth: number; height: number;
  boxes: Box[];
  /** `yaw` faces the middle of the room. */
  spawns: (Place & { yaw: number })[];
  lunch: Place[];
  /** What a streak earns here: 4 is the duster, 5 the conical flask. */
  reward: 4 | 5;
  /** How far the smoke of a duster or flask reaches: about a quarter of the floor. */
  smoke: number;
  /** The first to crumple this many classmates wins. */
  win: number;
}

const place = (x: number, y: number): Place => ({ x: metres(x), y: metres(y) });

/** Builds a room from its left half. Both halves are the same, so no side has better cover. */
function room(name: string, size: Room['size'], half: Thing[], middle: Thing[], rest: Pick<Room, 'spawns' | 'lunch' | 'win' | 'reward' | 'smoke'>): Room {
  const things = [...half, ...half.map((t) => ({ ...t, x: size.width - t.x - t.w })), ...middle];
  return {
    name, size, things, width: metres(size.width), depth: metres(size.depth), height: metres(size.height),
    boxes: things.map((t) => ({
      x0: metres(t.x), y0: metres(t.y), x1: metres(t.x + t.w), y1: metres(t.y + t.d), h: metres(t.h), low: t.h < 0.5,
      ...(t.kind === 'volcano' && { round: { x: metres(t.x + t.w / 2), y: metres(t.y + t.d / 2), from: metres(0.55), wide: metres(0.85), top: metres(0.2) } }),
      ...(t.kind === 'skeleton' && { round: { x: metres(t.x + t.w / 2), y: metres(t.y + t.d / 2), from: 0, wide: metres(0.24), top: metres(0.2) } }),
    })),
    ...rest,
  };
}

const classroom: Thing[] = [
  { kind: 'desk', x: 3.0, y: 3.9, w: 1.5, d: 0.7, h: 0.78 },
  { kind: 'desk', x: 6.0, y: 4.3, w: 1.5, d: 0.7, h: 0.78 },
  { kind: 'desk', x: 2.2, y: 6.6, w: 1.5, d: 0.7, h: 0.78 },
  { kind: 'desk', x: 6.3, y: 8.9, w: 1.5, d: 0.7, h: 0.78 },
  { kind: 'desk', x: 3.7, y: 10.0, w: 0.7, d: 1.5, h: 0.78 },
  { kind: 'stack', x: 5.0, y: 6.3, w: 0.7, d: 1.5, h: 1.56 },
  { kind: 'shelf', x: 1.4, y: 8.5, w: 1.9, d: 0.45, h: 2.0 },
  { kind: 'cabinet', x: 0.0, y: 0.9, w: 0.5, d: 1.8, h: 1.1 },
  { kind: 'stool', x: 3.5, y: 5.0, w: 0.38, d: 0.38, h: 0.46 },
  { kind: 'stool', x: 6.9, y: 9.95, w: 0.38, d: 0.38, h: 0.46 },
  { kind: 'stool', x: 4.9, y: 2.3, w: 0.38, d: 0.38, h: 0.46 },
];


export const CLASSROOM = room('Classroom', { width: 18, depth: 13, height: 3.6 }, classroom, [
  { kind: 'teacher', x: 7.9, y: 1.7, w: 2.2, d: 0.85, h: 0.85 },
  { kind: 'stack', x: 8.25, y: 6.35, w: 1.5, d: 0.7, h: 1.56 },
  { kind: 'locker', x: 6.6, y: 12.45, w: 4.8, d: 0.55, h: 1.9 },
], {
  spawns: [
    { ...place(1.2, 4.6), yaw: 0 }, { ...place(16.8, 11.8), yaw: 40960 }, { ...place(16.8, 4.6), yaw: 32768 },
    { ...place(1.2, 11.8), yaw: 57344 }, { ...place(9, 0.8), yaw: 16384 }, { ...place(9, 10.6), yaw: 49152 },
  ],
  lunch: [place(9, 5.2), place(9, 8.2), place(1.2, 7.7), place(16.8, 7.7)],
  win: 10,
  reward: 4,
  smoke: metres(4.3),
});

const lab: Thing[] = [
  { kind: 'bench', x: 2.6, y: 3.6, w: 3.0, d: 1.0, h: 0.95 },
  { kind: 'bench', x: 8.2, y: 3.9, w: 2.6, d: 1.0, h: 0.95 },
  { kind: 'bench', x: 3.0, y: 6.7, w: 1.0, d: 3.0, h: 0.95 },
  { kind: 'bench', x: 6.6, y: 7.3, w: 2.8, d: 1.0, h: 0.95 },
  { kind: 'bench', x: 2.4, y: 12.6, w: 3.0, d: 1.0, h: 0.95 },
  { kind: 'bench', x: 8.6, y: 11.4, w: 1.0, d: 2.6, h: 0.95 },
  { kind: 'jars', x: 5.3, y: 10.4, w: 1.9, d: 0.45, h: 2.0 },
  { kind: 'vent', x: 2.8, y: 0, w: 1.8, d: 0.75, h: 2.2 },
  { kind: 'crate', x: 0, y: 6.4, w: 0.8, d: 1.6, h: 1.2 },
  { kind: 'skeleton', x: 6.6, y: 1.5, w: 0.5, d: 0.5, h: 1.7 },
  { kind: 'shelf', x: 6.4, y: 16.5, w: 1.9, d: 0.45, h: 2.0 },
  { kind: 'stool', x: 3.9, y: 5.1, w: 0.38, d: 0.38, h: 0.46 },
  { kind: 'stool', x: 7.4, y: 8.8, w: 0.38, d: 0.38, h: 0.46 },
  { kind: 'stool', x: 9.4, y: 2.9, w: 0.38, d: 0.38, h: 0.46 },
  { kind: 'stool', x: 3.4, y: 14.1, w: 0.38, d: 0.38, h: 0.46 },
];

export const LAB = room('Science lab', { width: 26, depth: 17, height: 4.2 }, lab, [
  { kind: 'teacher', x: 11.9, y: 1.7, w: 2.2, d: 0.85, h: 0.85 },
  { kind: 'volcano', x: 12.1, y: 7.4, w: 1.8, d: 1.8, h: 1.5 },
  { kind: 'locker', x: 10.6, y: 16.45, w: 4.8, d: 0.55, h: 1.9 },
], {
  spawns: [
    { ...place(1.2, 5.2), yaw: 0 }, { ...place(24.8, 15.7), yaw: 40960 }, { ...place(24.8, 5.2), yaw: 32768 }, { ...place(1.2, 15.7), yaw: 57344 },
    { ...place(13, 0.8), yaw: 16384 }, { ...place(13, 13.6), yaw: 49152 }, { ...place(1.2, 10.6), yaw: 0 }, { ...place(24.8, 10.6), yaw: 32768 },
    { ...place(8.6, 1.4), yaw: 8192 }, { ...place(17.4, 1.4), yaw: 24576 }, { ...place(7.2, 15.0), yaw: 57344 }, { ...place(18.8, 15.0), yaw: 40960 },
  ],
  lunch: [place(13, 5.4), place(13, 11.2), place(1.4, 12.0), place(24.6, 12.0), place(6.8, 5.8), place(19.2, 5.8)],
  win: 15,
  reward: 5,
  smoke: metres(5.9),
});

export const ROOMS = [CLASSROOM, LAB];
/** Small groups play in the classroom. From seven players on, everyone needs more space. */
export const roomFor = (players: number) => (players > CLASSROOM.spawns.length ? 1 : 0);

/** Is this point, grown by `r`, inside furniture, a wall, the floor or the ceiling? */
export function solid(room: Room, x: number, y: number, z: number, r: number): boolean {
  if (x < r || y < r || z < r || x > room.width - r || y > room.depth - r || z > room.height - r) return true;
  for (const b of room.boxes) {
    if (z >= b.h + r || x <= b.x0 - r || x >= b.x1 + r || y <= b.y0 - r || y >= b.y1 + r) continue;
    if (!b.round || z < b.round.from) return true;
    const { wide, top, from } = b.round;
    const here = r + wide - Math.trunc(((wide - top) * (Math.min(z, b.h) - from)) / (b.h - from));
    if ((x - b.round.x) * (x - b.round.x) + (y - b.round.y) * (y - b.round.y) < here * here) return true;
  }
  return false;
}

/** Can a round body of radius `r` stand here? */
export function standable(room: Room, x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > room.width - r || y > room.depth - r) return false;
  for (const b of room.boxes) {
    if (b.low) continue;
    if (b.round && b.round.from === 0) {
      const [ox, oy, reach] = [x - b.round.x, y - b.round.y, r + b.round.wide];
      if (ox * ox + oy * oy < reach * reach) return false;
      continue;
    }
    const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
    const dy = y < b.y0 ? b.y0 - y : y > b.y1 ? y - b.y1 : 0;
    if (dx * dx + dy * dy < r * r) return false;
  }
  return true;
}

/** True when nothing solid lies between two points. */
export function clear(room: Room, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const longest = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  const steps = Math.ceil(longest / 6400);
  for (let i = 1; i < steps; i++) {
    const at = (a: number, b: number) => a + Math.trunc(((b - a) * i) / steps);
    if (solid(room, at(x0, x1), at(y0, y1), at(z0, z1), 0)) return false;
  }
  return true;
}
