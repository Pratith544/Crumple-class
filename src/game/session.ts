import { inputsAt, lengthOf, Recorder, verify, type Replay, type Verdict } from '../sim/replay';
import { step, type GameEvent } from '../sim/step';
import { createWorld, RULES, SUPPLIES, TICKS, type World } from '../sim/world';
import { capture, View, type Moment } from '../view/view';
import { towards } from './aim';
import { Bot, type BotLevel } from './bot';
import { Controls } from './input';
import { Sound } from './sound';

export type Phase = 'menu' | 'play' | 'over' | 'replay';
export interface Note { id: number; by: number; who: number; how: number; at: number }

/** What the React screens need to know. A new object is sent only when something in it changes. */
export interface Status {
  phase: Phase;
  paused: boolean;
  secondsLeft: number;
  scores: number[];
  eyes: number;
  me: { hp: number; slot: number; ammo: number[]; reload: number[]; out: number; shielded: boolean } | null;
  notes: Note[];
  /** Counts up with every hit you land or take, so the screen can react to each one. */
  landed: number;
  landedBig: boolean;
  taken: number;
  lastOut: { by: number; how: number } | null;
  winner: number;
  verdict: Verdict | null;
  progress: number;
  ended: boolean;
}

const STEP = 1 / TICKS;

/** Runs one match or replay: reads input, advances the rules at a fixed pace and draws the result. */
export class Session {
  readonly sound = new Sound();
  readonly controls: Controls;
  private view: View;
  private world!: World;
  private before!: Moment;
  private phase: Phase = 'menu';
  private bots: (Bot | null)[] = [];
  private recorder: Recorder | null = null;
  private replay: Replay | null = null;
  private verdict: Verdict | null = null;
  private eyes = -1;
  private paused = false;
  private speed = 1;
  private owed = 0;
  private last = 0;
  private frame = 0;
  private overFor = 0;
  private notes: Note[] = [];
  private noteId = 0;
  private landed = 0;
  private landedBig = false;
  private taken = 0;
  private lastOut: Status['lastOut'] = null;
  private sent = '';
  private watcher: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, private onStatus: (s: Status) => void) {
    this.view = new View(canvas, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.controls = new Controls(canvas, () => this.pause(true));
    this.watcher = new ResizeObserver(() => this.view.resize());
    this.watcher.observe(canvas);
    document.addEventListener('visibilitychange', this.hidden);
    this.menu();
    this.frame = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    this.controls.destroy();
    this.view.destroy();
    document.removeEventListener('visibilitychange', this.hidden);
  }

  private hidden = () => { if (document.hidden) this.pause(true); };

  private begin(seed: number, phase: Phase, eyes: number) {
    this.world = createWorld(seed, 4);
    this.before = capture(this.world);
    Object.assign(this, { phase, eyes, paused: false, owed: 0, overFor: 0, notes: [], landed: 0, taken: 0, lastOut: null });
    this.view.clear();
  }

  /** Four bots making a mess behind the menu. */
  menu() {
    const seed = freshSeed();
    this.controls.stop();
    this.bots = [0, 1, 2, 3].map((i) => new Bot(seed + i, i, 'normal'));
    this.recorder = null;
    this.speed = 1;
    this.begin(seed, 'menu', -1);
  }

  /** Call from a click, because the browser only gives up the mouse pointer then. */
  start(level: BotLevel) {
    const seed = freshSeed();
    this.bots = [null, ...[1, 2, 3].map((i) => new Bot(seed + i, i, level))];
    this.recorder = new Recorder(seed, 4);
    this.replay = this.verdict = null;
    this.speed = 1;
    this.begin(seed, 'play', 0);
    this.controls.face(this.world.players[0].yaw);
    this.controls.start();
    this.sound.wake();
    setTimeout(() => this.sound.bell(), 60);
  }

  watch() {
    if (!this.replay) return;
    this.controls.stop();
    this.begin(this.replay.seed, 'replay', 0);
  }

  look(eyes: number) { this.eyes = eyes; }
  setSpeed(speed: number) { this.speed = speed; }

  leaveReplay() {
    if (!this.replay) return;
    while (this.world.tick < lengthOf(this.replay)) step(this.world, inputsAt(this.replay, this.world.tick));
    this.before = capture(this.world);
    this.view.clear();
    Object.assign(this, { phase: 'over', eyes: 0, paused: false, speed: 1 });
  }

  pause(paused: boolean) {
    if (this.phase !== 'play' && this.phase !== 'replay') return;
    if (this.phase === 'play' && this.paused !== paused) { if (paused) this.controls.stop(); else this.controls.start(); }
    this.paused = paused;
  }

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop);
    // After a long gap, such as a hidden tab, carry on from here and don't race to catch up.
    const seconds = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const moving = this.paused ? 0 : seconds * (this.phase === 'replay' ? this.speed : 1);
    if (this.phase === 'play' && !this.paused) this.controls.turn(seconds);
    this.owed += moving;
    while (this.owed >= STEP) { this.owed -= STEP; this.advance(); }
    const live = this.phase === 'play' && !this.world.over;
    this.view.draw(this.world, this.before, this.world.over ? 1 : this.owed / STEP, this.eyes, live ? this.controls : null, moving);
    this.report();
  };

  private advance() {
    const w = this.world;
    this.before = capture(w);
    if (w.over || (this.phase === 'replay' && w.tick >= lengthOf(this.replay!))) {
      this.overFor++;
      if (this.phase === 'menu' && this.overFor > 200) this.menu();
      if (this.phase === 'play' && this.overFor > 80) this.finish();
      return;
    }
    if (this.phase === 'play' && this.controls.touch) this.helpAim();
    const inputs = this.phase === 'replay' ? inputsAt(this.replay!, w.tick) : this.bots.map((b) => b?.think(w) ?? this.controls.read());
    const events = step(w, inputs);
    if (this.phase === 'play') this.recorder!.add(inputs, w);
    this.view.events(events, this.eyes);
    if (this.phase === 'play' || this.phase === 'replay') { this.sound.play(events, this.eyes, w.players); this.notice(events); }
    if (events.length === 0) return;
    const back = events.find((e) => e.type === 'back' && e.who === 0);
    if (back && this.phase === 'play') this.controls.face(w.players[0].yaw);
  }

  /** Thumbs are less exact than a mouse, so on a touch screen the aim leans towards someone you nearly have. */
  private helpAim() {
    const c = this.controls;
    if (!c.looking || this.world.players[0].out > 0) return;
    const off = towards(this.world, 0, c.yaw, c.pitch, c.slot);
    const pull = c.throwing ? 0.16 : 0.04;
    if (off) c.nudge(off.yaw * pull, off.pitch * pull);
  }

  private notice(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'hit' && e.by === this.eyes && e.who !== this.eyes) { this.landed++; this.landedBig = this.world.players[e.who].hp <= 0; }
      if (e.type === 'hit' && e.who === this.eyes) this.taken++;
      if (e.type !== 'out') continue;
      this.notes = [...this.notes, { id: ++this.noteId, by: e.by, who: e.who, how: e.how, at: this.world.tick }].slice(-4);
      if (e.who === this.eyes) this.lastOut = { by: e.by, how: e.how };
    }
    if (this.notes.length && this.world.tick - this.notes[0].at > 5 * TICKS) this.notes = this.notes.slice(1);
  }

  private finish() {
    this.replay = this.recorder!.replay;
    this.verdict = verify(this.replay);
    this.phase = 'over';
    this.controls.stop();
  }

  private report() {
    const w = this.world;
    const p = w.players[this.eyes];
    const status: Status = {
      phase: this.phase, paused: this.paused, eyes: this.eyes,
      secondsLeft: Math.ceil((RULES.matchTicks - w.tick) / TICKS),
      scores: w.players.map((q) => q.score),
      me: p ? {
        hp: p.hp, slot: p.slot, ammo: p.ammo, out: Math.ceil(p.out / TICKS), shielded: p.shield > 0,
        reload: p.reload.map((left, i) => (left ? Math.ceil((1 - left / SUPPLIES[i].reload) * 24) / 24 : 0)),
      } : null,
      notes: this.notes, landed: this.landed, landedBig: this.landedBig, taken: this.taken, lastOut: this.lastOut,
      winner: w.winner, verdict: this.verdict, ended: w.over,
      progress: this.phase === 'replay' ? Math.round((w.tick / lengthOf(this.replay!)) * 500) / 500 : 0,
    };
    const text = JSON.stringify(status);
    if (text === this.sent) return;
    this.sent = text;
    this.onStatus(JSON.parse(text) as Status);
  }
}

const freshSeed = () => Math.floor(Math.random() * 2 ** 31);
