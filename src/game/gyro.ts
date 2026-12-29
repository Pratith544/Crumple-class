import type { Controls } from './input';

/** When turning the phone turns you: never, only while Throw is held, or always. */
export type GyroMode = 'off' | 'throwing' | 'always';
/** What the phone says about it. Nobody knows whether a phone has a gyro until it sends something. */
export type GyroState = 'unknown' | 'working' | 'refused' | 'missing';

type Three = [number, number, number];
const cross = (a: Three, b: Three): Three => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * How fast you turn right and look up, in degrees a second, when the phone turns around its own three axes:
 * x to the right of the phone, y to its top, and z out of the screen. `angle` is how the picture is turned on the phone.
 */
export function turnOf([x, y]: Three, angle: number): { right: number; up: number } {
  switch (((Math.round(angle / 90) % 4) + 4) % 4) {
    case 1: return { right: -x, up: -y }; // top of the phone to the left
    case 2: return { right: y, up: -x };
    case 3: return { right: x, up: y }; // top of the phone to the right
    default: return { right: -y, up: x };
  }
}

/**
 * Browsers call the three numbers alpha, beta and gamma. Phones give them as x, y and z, but the first written standard
 * says z, x and y. While a phone turns, the direction of gravity turns the other way, and that shows which one it is.
 */
export class Order {
  private wrong = [0, 0];
  private seen = 0;
  private before: Three | null = null;
  swapped = false;

  read(alpha: number, beta: number, gamma: number, gravity: Three | null, seconds: number): Three {
    const ways: [Three, Three] = [[alpha, beta, gamma], [beta, gamma, alpha]];
    const { before } = this;
    const size = gravity ? Math.hypot(...gravity) : 0;
    // Someone who shakes the phone feels more than gravity, so leave those moments out.
    const down = gravity && size > 8.5 && size < 11.2 ? (gravity.map((g) => g / size) as Three) : null;
    this.before = down;
    if (before && down && Math.hypot(alpha, beta, gamma) > 25 && seconds > 0) {
      const moved = down.map((d, i) => d - before[i]) as Three;
      ways.forEach((w, i) => {
        const should = cross(w, before).map((c) => -c * (Math.PI / 180) * seconds) as Three;
        this.wrong[i] += Math.hypot(moved[0] - should[0], moved[1] - should[1], moved[2] - should[2]);
      });
      if (++this.seen >= 40) {
        if (this.wrong[1] < this.wrong[0] * 0.5) this.swapped = true;
        else if (this.wrong[0] < this.wrong[1] * 0.5) this.swapped = false;
        this.wrong = [0, 0];
        this.seen = 0;
      }
    }
    return ways[this.swapped ? 1 : 0];
  }
}

/** An iPhone only gives motion to a page after asking its owner, and only right after a tap. */
const asks = () => (typeof DeviceMotionEvent === 'undefined' ? undefined : (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission);

/** Aim by turning the phone. */
export class Gyro {
  mode: GyroMode = 'off';
  speed = 1.5;
  state: GyroState = 'unknown';
  private listening = false;
  private asked = false;
  private last = 0;
  private order = new Order();

  constructor(private controls: Pick<Controls, 'throwing' | 'tilt'>) {}

  /** Call from a tap, because an iPhone asks for permission then. */
  async wake(again = false) {
    if (this.mode === 'off' || this.listening || (this.asked && !again)) return;
    if (typeof DeviceMotionEvent === 'undefined') { this.state = 'missing'; return; }
    this.asked = true;
    try {
      if (asks() && (await asks()!.call(DeviceMotionEvent)) !== 'granted') { this.state = 'refused'; return; }
    } catch { this.asked = false; return; } // that was not a real tap, so the next one tries again
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('devicemotion', this.motion);
    setTimeout(() => { if (this.state !== 'working') { this.sleep(); this.state = 'missing'; } }, 2000);
  }

  sleep() {
    window.removeEventListener('devicemotion', this.motion);
    this.listening = this.asked = false;
    this.last = 0;
  }

  private motion = (e: DeviceMotionEvent) => {
    const r = e.rotationRate;
    if (!r || r.alpha === null || r.beta === null || r.gamma === null) return;
    this.state = 'working';
    const seconds = this.last ? Math.min(0.25, Math.max(0, (e.timeStamp - this.last) / 1000)) : 0;
    this.last = e.timeStamp;
    const g = e.accelerationIncludingGravity;
    const rate = this.order.read(r.alpha, r.beta, r.gamma, g && g.x !== null && g.y !== null && g.z !== null ? [g.x, g.y, g.z] : null, seconds);
    if (this.mode === 'off' || (this.mode === 'throwing' && !this.controls.throwing)) return;
    const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
    const { right, up } = turnOf(rate, angle);
    // A hand is never quite still. The slowest movements count for less, so the cross does not swim.
    const steady = Math.min(1, Math.hypot(right, up) / 2.5);
    this.controls.tilt(right * steady * seconds * this.speed, up * steady * seconds * this.speed);
  };
}
