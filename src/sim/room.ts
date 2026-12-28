import { metres } from './maths';

/** The classroom. x runs along the blackboard wall, y runs away from it, z is height. */
export const ROOM_M = { width: 18, depth: 13, height: 3.6 };
export const ROOM = { width: metres(ROOM_M.width), depth: metres(ROOM_M.depth), height: metres(ROOM_M.height) };

export type Furniture = 'desk' | 'teacher' | 'shelf' | 'stack' | 'locker' | 'stool' | 'cabinet';

/** Every solid thing: position of one corner, then size, all in metres. */
export interface Thing { kind: Furniture; x: number; y: number; w: number; d: number; h: number }

const half: Thing[] = [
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

/** Both halves of the room are the same, so no side has better cover. */
export const THINGS: Thing[] = [
  ...half,
  ...half.map((t) => ({ ...t, x: ROOM_M.width - t.x - t.w })),
  { kind: 'teacher', x: 7.9, y: 1.7, w: 2.2, d: 0.85, h: 0.85 },
  { kind: 'stack', x: 8.25, y: 6.35, w: 1.5, d: 0.7, h: 1.56 },
  { kind: 'locker', x: 6.6, y: 12.45, w: 4.8, d: 0.55, h: 1.9 },
];

export interface Box { x0: number; y0: number; x1: number; y1: number; h: number }
export const BOXES: Box[] = THINGS.map((t) => ({
  x0: metres(t.x), y0: metres(t.y), x1: metres(t.x + t.w), y1: metres(t.y + t.d), h: metres(t.h),
}));

const place = (x: number, y: number) => ({ x: metres(x), y: metres(y) });
/** `yaw` faces the middle of the room. */
export const SPAWNS = [
  { ...place(1.2, 4.6), yaw: 0 }, { ...place(16.8, 11.8), yaw: 40960 }, { ...place(16.8, 4.6), yaw: 32768 },
  { ...place(1.2, 11.8), yaw: 57344 }, { ...place(9, 0.8), yaw: 16384 }, { ...place(9, 10.6), yaw: 49152 },
];
export const LUNCH_SPOTS = [place(9, 5.2), place(9, 8.2), place(1.2, 7.7), place(16.8, 7.7)];

/** Is this point, grown by `r`, inside furniture, a wall, the floor or the ceiling? */
export function solid(x: number, y: number, z: number, r: number): boolean {
  if (x < r || y < r || z < r || x > ROOM.width - r || y > ROOM.depth - r || z > ROOM.height - r) return true;
  for (const b of BOXES) if (z < b.h + r && x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r) return true;
  return false;
}

/** Can a round body of radius `r` stand here? */
export function standable(x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > ROOM.width - r || y > ROOM.depth - r) return false;
  for (const b of BOXES) {
    const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
    const dy = y < b.y0 ? b.y0 - y : y > b.y1 ? y - b.y1 : 0;
    if (dx * dx + dy * dy < r * r) return false;
  }
  return true;
}

/** True when nothing solid lies between two points. */
export function clear(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const longest = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  const steps = Math.ceil(longest / 6400);
  for (let i = 1; i < steps; i++) {
    const at = (a: number, b: number) => a + Math.trunc(((b - a) * i) / steps);
    if (solid(at(x0, x1), at(y0, y1), at(z0, z1), 0)) return false;
  }
  return true;
}
