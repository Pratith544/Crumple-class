import { describe, expect, it } from 'vitest';
import { Order, turnOf } from '../src/game/gyro';
import { Controls } from '../src/game/input';

type Three = [number, number, number];
/** Turns a phone around its own axes for a while, and gives what its sensors would say. `apple` phones give gravity the other way round. */
function* phone(rates: (t: number) => Three, apple: boolean) {
  let g: Three = [3, 4, 8.4];
  for (let i = 0; i < 400; i++) {
    const w = rates(i / 60);
    yield { w, g: g.map((v) => (apple ? -v : v)) as Three };
    const [x, y, z] = w.map((d) => (d * Math.PI) / 180 / 60);
    g = [g[0] - (y * g[2] - z * g[1]), g[1] - (z * g[0] - x * g[2]), g[2] - (x * g[1] - y * g[0])];
    const size = Math.hypot(...g);
    g = g.map((v) => (v / size) * 9.81) as Three;
  }
}
const wave = (t: number): Three => [60 * Math.sin(t * 3), 45 * Math.cos(t * 2), 20 * Math.sin(t * 5)];

describe('aiming with the gyro', () => {
  it('goes the same way as the phone, whichever way up it is held', () => {
    // Which way are "up" and "right" on the screen, seen from the phone itself?
    for (const [angle, up, right] of [[0, [0, 1, 0], [1, 0, 0]], [90, [1, 0, 0], [0, -1, 0]], [180, [0, -1, 0], [-1, 0, 0]], [270, [-1, 0, 0], [0, 1, 0]], [-90, [-1, 0, 0], [0, 1, 0]]] as [number, Three, Three][]) {
      // Turning right is clockwise seen from above; looking up lifts the back of the phone
      expect(turnOf(up.map((v) => -10 * v) as Three, angle).right).toBeCloseTo(10);
      expect(turnOf(up.map((v) => -10 * v) as Three, angle).up).toBeCloseTo(0);
      expect(turnOf(right.map((v) => 10 * v) as Three, angle).up).toBeCloseTo(10);
      expect(turnOf([0, 0, 50], angle)).toEqual({ right: expect.closeTo(0), up: expect.closeTo(0) }); // like a steering wheel: does nothing
    }
  });
  it('finds out by itself in which order a browser gives the numbers', () => {
    for (const apple of [false, true]) for (const standard of [false, true]) {
      const order = new Order();
      let last: Three = [0, 0, 0];
      let real: Three = [0, 0, 0];
      for (const { w, g } of phone(wave, apple)) { real = w; const [x, y, z] = w; last = standard ? order.read(z, x, y, g, 1 / 60) : order.read(x, y, z, g, 1 / 60); }
      expect(order.swapped).toBe(standard);
      last.forEach((v, i) => expect(v).toBeCloseTo(real[i]));
    }
  });
  it('turns you as far as the phone, and not while the game is paused', () => {
    const nop = () => {};
    Object.assign(globalThis, { window: { addEventListener: nop, removeEventListener: nop }, document: { addEventListener: nop, removeEventListener: nop, pointerLockElement: null } });
    const c = new Controls({ addEventListener: nop, removeEventListener: nop } as unknown as HTMLCanvasElement, nop);
    c.touch = true;
    c.tilt(90, 0);
    for (let i = 0; i < 60; i++) c.turn(1 / 60);
    expect(c.yaw).toBe(0);
    c.start();
    for (let i = 0; i < 60; i++) { c.tilt(1.5, 0.25); c.turn(1 / 60); }
    for (let i = 0; i < 60; i++) c.turn(1 / 60);
    expect((c.yaw / 65536) * 360).toBeCloseTo(90, 1);
    expect((c.pitch / 65536) * 360).toBeCloseTo(15, 1);
  });
});
