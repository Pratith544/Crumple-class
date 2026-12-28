import { TURN } from '../sim/maths';
import { Button, RULES, SUPPLIES, type Input } from '../sim/world';

/** Names follow the key's place, so other keyboard layouts work too. */
const KEYS: Record<string, number> = {
  KeyW: Button.forward, KeyS: Button.back, KeyA: Button.left, KeyD: Button.right, KeyR: Button.reload,
  KeyF: Button.ruler, KeyE: Button.ruler, Space: Button.throw, ShiftLeft: Button.crouch, ShiftRight: Button.crouch, KeyC: Button.crouch,
};
const LOOK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const PER_PIXEL = 0.0022 * (TURN / (2 * Math.PI));
const PER_TOUCH = 0.0062 * (TURN / (2 * Math.PI));
const PER_SECOND = 2.3 * (TURN / (2 * Math.PI));

/** Mouse and keyboard. Arrow keys also look around, for people without a mouse. */
export class Controls {
  yaw = 0;
  pitch = 0;
  slot = 0;
  sensitivity = 1;
  /** Set while someone plays with their fingers. The mouse events a tap also sends are then ignored. */
  touch = false;
  /** A finger is turning the view. */
  looking = false;
  private pressed = 0;
  private steps = 0;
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

  face(yaw: number) { this.yaw = yaw; this.pitch = 0; this.slot = 0; }

  /** Turning with the arrow keys happens smoothly, once per drawn frame. */
  turn(seconds: number) {
    const on = (k: string) => (this.held.has(k) ? 1 : 0);
    this.aim((on('ArrowRight') - on('ArrowLeft')) * PER_SECOND * seconds, (on('ArrowDown') - on('ArrowUp')) * PER_SECOND * 0.6 * seconds);
  }

  read(): Input {
    let buttons = this.mouse | this.pressed | this.steps;
    for (const k of this.held) buttons |= KEYS[k] ?? 0;
    return { buttons, yaw: Math.round(this.yaw) & 65535, pitch: Math.round(this.pitch), slot: this.slot };
  }

  press(button: number, on: boolean) { this.pressed = on ? this.pressed | button : this.pressed & ~button; }

  /** Each part of the thumb stick runs from -1 to 1. Walking goes in eight directions, as with the keys. */
  walk(right: number, down: number) {
    const far = Math.hypot(right, down);
    this.steps = 0;
    if (far < 0.25) return;
    if (right / far > 0.38) this.steps |= Button.right;
    if (right / far < -0.38) this.steps |= Button.left;
    if (down / far > 0.38) this.steps |= Button.back;
    if (down / far < -0.38) this.steps |= Button.forward;
  }

  drag(right: number, down: number) { this.aim(right * PER_TOUCH * this.sensitivity, down * PER_TOUCH * this.sensitivity); }

  /** Moves the aim a little towards a target. */
  nudge(yaw: number, pitch: number) { this.aim(yaw, -pitch); }
  get throwing() { return (this.pressed & Button.throw) !== 0; }
  letGo() { this.pressed = this.steps = 0; this.looking = false; }

  private aim(right: number, down: number) {
    this.yaw = (((this.yaw + right) % TURN) + TURN) % TURN;
    this.pitch = Math.max(-RULES.maxPitch, Math.min(RULES.maxPitch, this.pitch - down));
  }

  private release = () => { this.held.clear(); this.mouse = 0; this.letGo(); };
  private menu = (e: Event) => e.preventDefault();
  private lockChange = () => { if (this.live && document.pointerLockElement !== this.canvas) this.onUnlock(); };
  private up = (e: KeyboardEvent) => this.held.delete(e.code);
  private down = (e: KeyboardEvent) => {
    if (!this.live || e.ctrlKey || e.metaKey || e.altKey) return;
    const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (digit) this.slot = Number(digit[1]) - 1;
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
    if (this.live && e.deltaY) this.slot = (this.slot + (e.deltaY > 0 ? 1 : SUPPLIES.length - 1)) % SUPPLIES.length;
  };
}
