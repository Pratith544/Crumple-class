import type { CSSProperties } from 'react';

/** Everything on a phone's screen that a player can move. */
export const PARTS = {
  stick: { name: 'Walking stick', width: 116, height: 116 },
  throw: { name: 'Throw', width: 96, height: 96 },
  second: { name: 'Second Throw', width: 72, height: 72 },
  slap: { name: 'Ruler', width: 66, height: 66 },
  again: { name: 'Reload', width: 66, height: 66 },
  duck: { name: 'Duck', width: 66, height: 66 },
  cards: { name: 'Cards', width: 290, height: 60 },
  health: { name: 'Health', width: 231, height: 26 },
  scores: { name: 'Scores', width: 150, height: 96 },
  pause: { name: 'Pause', width: 48, height: 48 },
};
export type Part = keyof typeof PARTS;
export const ALL = Object.keys(PARTS) as Part[];

/**
 * Where a part is. It is measured from the nearest edge of the screen, or from the middle, so a button in a corner
 * stays in that corner on every phone, and when the browser's bars come and go. `x` and `y` are in pixels.
 */
export interface Place { side: 'left' | 'middle' | 'right'; x: number; end: 'top' | 'bottom'; y: number; size: number; clear: number; on: boolean }
export type Screen = Record<Part, Place>;
/** A phone on its side needs other places than a phone held upright. */
export interface Layout { wide: Screen; tall: Screen }

const at = (side: Place['side'], x: number, end: Place['end'], y: number, on = true): Place => ({ side, x, end, y, size: 1, clear: 1, on });
export const USUAL: Layout = {
  wide: {
    stick: at('left', 18, 'bottom', 26), throw: at('right', 0, 'bottom', 0), second: at('left', 148, 'bottom', 8, false),
    slap: at('right', 106, 'bottom', 0), again: at('right', 84, 'bottom', 78), duck: at('right', 4, 'bottom', 106),
    cards: at('middle', 0, 'bottom', 0), health: at('middle', 0, 'bottom', 64), scores: at('left', 0, 'top', 0), pause: at('right', 0, 'top', 0),
  },
  tall: {
    stick: at('left', 18, 'bottom', 118), throw: at('right', 0, 'bottom', 104), second: at('left', 18, 'bottom', 250, false),
    slap: at('right', 106, 'bottom', 104), again: at('right', 84, 'bottom', 182), duck: at('right', 4, 'bottom', 210),
    cards: at('middle', 0, 'bottom', 0), health: at('middle', 0, 'bottom', 64), scores: at('left', 0, 'top', 0), pause: at('right', 0, 'top', 0),
  },
};
export const SMALLEST = 0.7;
export const BIGGEST = 1.6;
/** A part you can hardly see is one you cannot find again. */
export const FAINTEST = 0.25;

const between = (n: unknown, least: number, most: number, usual: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(least, Math.min(most, n)) : usual);

/** What was saved can be old or damaged, so take over only what makes sense. */
export function readLayout(text: string | null): Layout {
  let old: Partial<Record<string, Partial<Record<string, Partial<Place>>>>> = {};
  try { old = JSON.parse(text ?? '{}') ?? {}; } catch { /* use the usual places */ }
  const screen = (which: 'wide' | 'tall') => Object.fromEntries(ALL.map((part) => {
    const usual = USUAL[which][part];
    const p = old[which]?.[part];
    if (!p || typeof p !== 'object') return [part, { ...usual }];
    const side = p.side === 'left' || p.side === 'middle' || p.side === 'right' ? p.side : usual.side;
    const end = p.end === 'top' || p.end === 'bottom' ? p.end : usual.end;
    return [part, {
      side, end, x: between(p.x, -2000, 2000, usual.x), y: between(p.y, -60, 2000, usual.y),
      size: between(p.size, SMALLEST, BIGGEST, 1), clear: between(p.clear, FAINTEST, 1, 1),
      on: part === 'second' ? p.on === true : true, // only the second Throw can be left out
    }];
  })) as Screen;
  return { wide: screen('wide'), tall: screen('tall') };
}

const SAVED = 'crumple-class-buttons';
export function loadLayout(): Layout { try { return readLayout(localStorage.getItem(SAVED)); } catch { return readLayout(null); } }
export function saveLayout(l: Layout) { try { localStorage.setItem(SAVED, JSON.stringify(l)); } catch { /* private window */ } }

/** The style that puts a part in its place. Whatever the screen, no part can end up outside it. */
export function spot(part: Part, p: Place): CSSProperties {
  const [w, h] = [Math.round(PARTS[part].width * p.size), Math.round(PARTS[part].height * p.size)];
  const [x, y] = [Math.round(p.x), Math.round(p.y)];
  const across = p.side === 'middle' ? { left: `clamp(${Math.ceil(w / 2)}px, calc(50% + ${x}px), calc(100% - ${Math.ceil(w / 2)}px))`, right: 'auto' }
    : p.side === 'left' ? { left: `clamp(0px, calc(var(--l) + ${x}px), calc(100% - ${w}px))`, right: 'auto' }
      : { right: `clamp(0px, calc(var(--r) + ${x}px), calc(100% - ${w}px))`, left: 'auto' };
  const down = p.end === 'top' ? { top: `clamp(0px, calc(var(--t) + ${y}px), calc(100% - ${h}px))`, bottom: 'auto' }
    : { bottom: `clamp(0px, calc(var(--b) + ${y}px), calc(100% - ${h}px))`, top: 'auto' };
  return {
    ...across, ...down, opacity: p.clear < 1 ? p.clear : undefined,
    transform: `${p.side === 'middle' ? 'translateX(-50%) ' : ''}scale(${p.size})`, transformOrigin: `${p.side === 'middle' ? 'center' : p.side} ${p.end}`,
  };
}

/** Edges in pixels. `safe` leaves out the notch and the rounded corners. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** The other way round: which place belongs to a part that was dropped at `box`? */
export function placeAt(box: Box, safe: Box, width: number, height: number): Pick<Place, 'side' | 'x' | 'end' | 'y'> {
  const [cx, cy] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const side = cx < width / 3 ? 'left' : cx > (width * 2) / 3 ? 'right' : 'middle';
  const end = cy < height / 2 ? 'top' : 'bottom';
  return {
    side, end,
    x: Math.round(side === 'left' ? box.left - safe.left : side === 'right' ? safe.right - box.right : cx - width / 2),
    y: Math.round(end === 'top' ? box.top - safe.top : safe.bottom - box.bottom),
  };
}
