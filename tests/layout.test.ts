import { describe, expect, it } from 'vitest';
import { ALL, BIGGEST, FAINTEST, PARTS, placeAt, readLayout, USUAL } from '../src/ui/layout';

describe('the buttons on a phone', () => {
  it('come back as they were saved', () => {
    const mine = readLayout(null);
    mine.wide.throw = { side: 'left', x: 40, end: 'top', y: 12, size: 1.3, clear: 0.5, on: true };
    mine.tall.second.on = true;
    expect(readLayout(JSON.stringify(mine))).toEqual(mine);
  });
  it('are in their usual places when nothing, or nonsense, was saved', () => {
    for (const text of [null, '', 'null', '7', '[]', '{"wide":3,"tall":null}', '{"wide":{"throw":"big"}}', '{"wide":{"throw":{"side":"up","x":"1","y":null,"size":{}}}}']) expect(readLayout(text)).toEqual(USUAL);
  });
  it('never become invisible, huge or impossible to find', () => {
    const { throw: t, pause } = readLayout('{"wide":{"throw":{"size":99,"clear":0,"x":1e99},"pause":{"on":false}}}').wide;
    expect([t.size, t.clear, pause.on]).toEqual([BIGGEST, FAINTEST, true]);
    expect(t.x).toBeLessThanOrEqual(2000);
  });
  it('stay near the edge that they were dropped at, whatever the size of the screen', () => {
    const safe = { left: 12, top: 8, right: 832, bottom: 380 };
    const drop = (left: number, top: number, w: number, h: number) => placeAt({ left, top, right: left + w, bottom: top + h }, safe, 844, 390);
    expect(drop(736, 284, 96, 96)).toEqual({ side: 'right', x: 0, end: 'bottom', y: 0 });
    expect(drop(0, 0, 48, 48)).toEqual({ side: 'left', x: -12, end: 'top', y: -8 });
    expect(drop(277, 320, 290, 60)).toEqual({ side: 'middle', x: 0, end: 'bottom', y: 0 });
  });
  it('do not cover each other in the usual places', () => {
    for (const [which, W, H] of [['wide', 740, 300], ['tall', 360, 640]] as const) {
      const boxes = ALL.filter((p) => USUAL[which][p].on).map((p) => {
        const { side, x, end, y } = USUAL[which][p];
        const { width: w, height: h } = PARTS[p];
        const left = side === 'left' ? 12 + x : side === 'right' ? W - 12 - x - w : W / 2 + x - w / 2;
        const top = end === 'top' ? 8 + y : H - 10 - y - h;
        return { p, x: left + w / 2, y: top + h / 2, w, h };
      });
      const knobs = boxes.filter((b) => b.w === b.h);
      for (const a of knobs) for (const b of knobs) if (a.p < b.p) expect([a.p, b.p, Math.hypot(a.x - b.x, a.y - b.y) >= (a.w + b.w) / 2 - 4]).toEqual([a.p, b.p, true]);
    }
  });
});
