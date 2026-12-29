import { TURN } from '../sim/maths';
import { Button, REWARD, RULES, SLOTS, type Input } from '../sim/world';

/** Names follow the key's place, so other keyboard layouts work too. */
const KEYS: Record<string, number> = {
  KeyW: Button.forward, KeyS: Button.back, KeyA: Button.left, KeyD: Button.right, KeyR: Button.reload,
  KeyF: Button.ruler, KeyE: Button.ruler, Space: Button.throw, ShiftLeft: Button.crouch, ShiftRight: Button.crouch, KeyC: Button.crouch,
};
const LOOK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const PER_PIXEL = 0.0022 * (TURN / (2 * Math.PI));
/** How far a finger turns you, for each point it moves. A slow finger aims finely, and a quick swipe spins you round. */
const FINE = 0.0052 * (TURN / (2 * Math.PI));
const QUICK = 0.0165 * (TURN / (2 * Math.PI));
const PER_SECOND = 2.3 * (TURN / (2 * Math.PI));

/** Mouse and keyboard. Arrow keys also look around, for people without a mouse. */
export class Controls {
  yaw = 0;
  pitch = 0;
  /** What you are holding. Use choose() to change it. */
  slot = 0;
  /** You have a duster or a flask to throw. */
  rewarded = false;
  private usual = 0;
  sensitivity = 1;
  /** Set while someone plays with their fingers. The mouse events a tap also sends are then ignored. */
  touch = false;
  private pressed = 0;
  private stick = 0;
  /** Finger movement that still has to be shown. Spreading it over a few frames hides the shaking of a thumb. */
  private turning = { x: 0, y: 0 };
  private swipe = 0;
  /** Which way, and how fast, a finger is turning you. */
  turnRate = 0;
  /** Aim help makes this less than 1 when the cross is on someone, and then a finger turns you more slowly. */
  slow = 1;
  /** Seconds left in which a finger still counts as looking around. */
  private moved = 0;
  /** A finger is walking, or was turning you just now. */
  get touching() { return this.stick !== 0 || this.moved > 0; }
  private held = new Set<string>();
  private mouse = 0;
  private live = false;

  constructor(private canvas: HTMLCanvasElement, private onUnlock: () => void) {
    window.addEventListener('keydown', this.down);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.release);
    window.addEventListener('mousemove', this.move);
    window.addEventListener('mousedown', this.click);
    window.addEventListener('mouseup', this.lift);
    window.addEventListener('wheel', this.wheel, { passive: true });
    canvas.addEventListener('contextmenu', this.menu);
    document.addEventListener('pointerlockchange', this.lockChange);
  }

  destroy() {
    window.removeEventListener('keydown', this.down);
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.release);
    window.removeEventListener('mousemove', this.move);
    window.removeEventListener('mousedown', this.click);
    window.removeEventListener('mouseup', this.lift);
    window.removeEventListener('wheel', this.wheel);
    this.canvas.removeEventListener('contextmenu', this.menu);
    document.removeEventListener('pointerlockchange', this.lockChange);
    this.stop();
  }

  /** Call from a click. Without the lock the game still works, but the pointer can leave the window. */
  start() { this.live = true; this.release(); if (!this.touch) this.lock(); }

  stop() {
    this.live = false;
    this.release();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  private lock() {
    if (document.pointerLockElement === this.canvas) return;
    try {
      // Older browsers return nothing here. A refusal just after Esc is normal, and a click tries again.
      const asked = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      asked?.catch(() => {});
    } catch { /* play on without it */ }
  }

  /** The mouse is being used to look around, and cannot leave the game. */
  get locked() { return document.pointerLockElement === this.canvas; }

  face(yaw: number) { this.yaw = yaw; this.pitch = 0; this.slot = this.usual = 0; }

  /** Turning with the arrow keys happens smoothly, once per drawn frame. */
  turn(seconds: number) {
    const on = (k: string) => (this.held.has(k) ? 1 : 0);
    this.aim((on('ArrowRight') - on('ArrowLeft')) * PER_SECOND * seconds, (on('ArrowDown') - on('ArrowUp')) * PER_SECOND * 0.6 * seconds);
    this.moved = Math.max(0, this.moved - seconds);
    const part = 1 - Math.exp(-seconds * 60);
    this.turnRate = this.turning.x;
    this.aim(this.turning.x * part, this.turning.y * part);
    this.turning.x *= 1 - part;
    this.turning.y *= 1 - part;
  }

  choose(slot: number) {
    if (slot === REWARD && !this.rewarded) return;
    this.slot = slot;
    if (slot !== REWARD) this.usual = slot;
  }

  /** Call when the number of rewards changes. After the last one, you go back to what you held before. */
  setRewarded(on: boolean) {
    this.rewarded = on;
    if (!on && this.slot === REWARD) this.slot = this.usual;
  }

  read(): Input {
    let buttons = this.mouse | this.pressed;
    for (const k of this.held) buttons |= KEYS[k] ?? 0;
    return { buttons, yaw: Math.round(this.yaw) & 65535, pitch: Math.round(this.pitch), slot: this.slot, stick: this.stick };
  }

  press(button: number, on: boolean) { this.pressed = on ? this.pressed | button : this.pressed & ~button; }

  /** Each part of the thumb stick runs from -1 to 1. You walk exactly the way you push, slower if you push less. */
  walk(right: number, down: number) {
    const far = Math.hypot(right, down);
    const level = far < 0.18 ? 0 : far < 0.5 ? 1 : far < 0.8 ? 2 : 3;
    this.stick = level === 0 ? 0 : level * 64 + (Math.round((Math.atan2(right, -down) / (2 * Math.PI)) * 64) & 63);
  }

  /** `seconds` is the time since this finger last moved. */
  drag(right: number, down: number, seconds: number) {
    const speed = Math.hypot(right, down) / Math.max(0.004, Math.min(0.1, seconds)); // points a second
    this.swipe += (speed - this.swipe) * 0.6;
    const quick = Math.min(1, Math.max(0, (this.swipe - 420) / 1100));
    const per = (FINE + (QUICK - FINE) * quick * quick * (3 - 2 * quick)) * this.sensitivity * (1 - (1 - this.slow) * (1 - quick));
    this.turning.x += right * per;
    this.turning.y += down * Math.min(per, FINE * 1.6 * this.sensitivity);
    this.moved = 0.25;
  }

  /** The phone itself has turned this far, in degrees. */
  tilt(right: number, up: number) {
    if (!this.live) return;
    const per = (TURN / 360) * this.slow;
    this.turning.x += right * per;
    this.turning.y -= up * per;
    if (Math.hypot(right, up) > 0.05) this.moved = 0.25;
  }

  /** Moves the aim a little towards a target. */
  nudge(yaw: number, pitch: number) { this.aim(yaw, -pitch); }
  get throwing() { return (this.pressed & Button.throw) !== 0; }
  letGo() { this.pressed = this.stick = 0; this.turning = { x: 0, y: 0 }; this.swipe = this.turnRate = this.moved = 0; this.slow = 1; }

  private aim(right: number, down: number) {
    this.yaw = (((this.yaw + right) % TURN) + TURN) % TURN;
    this.pitch = Math.max(-RULES.maxPitch, Math.min(RULES.maxPitch, this.pitch - down));
  }

  private release = () => { this.held.clear(); this.mouse = 0; this.letGo(); };
  private menu = (e: Event) => e.preventDefault();
  private lockChange = () => {
    if (this.live && !this.locked) this.onUnlock();
    // The browser needs a moment to catch the mouse. If the game was paused in that moment, let it go again.
    if (!this.live && this.locked) document.exitPointerLock();
  };
  private up = (e: KeyboardEvent) => this.held.delete(e.code);
  private down = (e: KeyboardEvent) => {
    if (!this.live || e.ctrlKey || e.metaKey || e.altKey) return;
    const digit = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
    if (digit) this.choose(Number(digit[1]) - 1);
    else if (e.code in KEYS || LOOK.has(e.code)) this.held.add(e.code);
    else return;
    e.preventDefault();
  };
  private move = (e: MouseEvent) => {
    if (!this.live || this.touch) return;
    // Some browsers report one huge jump when the lock begins.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    this.aim(e.movementX * PER_PIXEL * this.sensitivity, e.movementY * PER_PIXEL * this.sensitivity);
  };
  private click = (e: MouseEvent) => {
    if (!this.live || this.touch || e.target !== this.canvas) return;
    this.lock();
    this.mouse |= e.button === 0 ? Button.throw : e.button === 2 ? Button.ruler : 0;
  };
  private lift = (e: MouseEvent) => { this.mouse &= ~(e.button === 0 ? Button.throw : e.button === 2 ? Button.ruler : 0); };
  private wheel = (e: WheelEvent) => {
    if (this.live && e.deltaY) {
      const count = this.rewarded ? SLOTS : REWARD;
      this.choose((this.slot + (e.deltaY > 0 ? 1 : count - 1)) % count);
    }
  };
}
