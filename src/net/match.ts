import { Bot, type BotLevel } from '../game/bot';
import type { Member } from '../game/cast';
import { M } from '../sim/maths';
import { inputsAt, Recorder } from '../sim/replay';
import { step, type GameEvent } from '../sim/step';
import { Button, cloneWorld, createWorld, IDLE, LENGTH, TICKS, type Input, type World } from '../sim/world';

/*
 * How online play works
 *
 * One player's browser is the host. It decides what everyone pressed at each step and sends out only that.
 * Everybody runs the same rules on the same presses, so everybody gets the same match, and the same replay.
 *
 * Waiting for the host would make your own moves feel late. So a guest keeps two worlds: the agreed one, built only
 * from what the host has sent, and a guess that runs slightly ahead using the guest's own presses. When news comes,
 * the guess is rebuilt from the agreed world.
 */

/** `early` is false for someone who came in during the match, until their first presses arrive. */
interface Remote { waiting: Map<number, Input>; held: Input; newest: number; heard: number; early: boolean }

/** Sent in place of how early a guest's presses are while there is nothing to go by yet. */
export const UNKNOWN = 127;

/** Runs the real match: for playing alone, and for the host of an online one. */
export class HostMatch {
  readonly world: World;
  readonly recorder: Recorder;
  private bots: (Bot | null)[];
  private remotes = new Map<number, Remote>();

  constructor(private seed: number, cast: Member[], private level: BotLevel, seconds = LENGTH.usual) {
    this.world = createWorld(seed, cast.length, seconds);
    this.recorder = new Recorder(seed, cast.length, seconds);
    this.bots = cast.map((c, i) => (c.bot ? new Bot(seed + i, i, level) : null));
    cast.forEach((c, i) => { if (i > 0 && !c.bot) this.remotes.set(i, { waiting: new Map(), held: { ...IDLE, yaw: this.world.players[i].yaw }, newest: -1, heard: 0, early: true }); });
  }

  /** Presses from a guest. Ones that come too late are ignored, because that step has already been agreed. */
  take(slot: number, from: number, inputs: Input[]) {
    const r = this.remotes.get(slot);
    if (!r) return;
    r.heard = this.world.tick;
    r.early = true;
    inputs.forEach((input, i) => {
      const tick = from + i;
      // Far ahead of the match: a late message from the match before this one. Counting it would make this guest's game run slow.
      if (tick >= this.world.tick + 240) return;
      if (tick >= this.world.tick) r.waiting.set(tick, input);
      r.newest = Math.max(r.newest, tick);
    });
  }

  /** How many steps early the guest's latest presses are. Below zero, they arrive too late. */
  margin(slot: number) { const r = this.remotes.get(slot); return r && !r.early ? UNKNOWN : Math.min(UNKNOWN - 1, (r?.newest ?? 0) - this.world.tick); }

  /** Someone has gone. A bot takes over their place, so the match can carry on. */
  handToBot(slot: number) {
    if (!this.remotes.delete(slot)) return;
    this.bots[slot] = new Bot(this.seed + slot, slot, this.level);
  }

  /** Someone has come in, or come back. They take over a bot's place where it stands. */
  handToPerson(slot: number) {
    this.bots[slot] = null;
    const { yaw, pitch, slot: item } = this.world.players[slot];
    this.remotes.set(slot, { waiting: new Map(), held: { ...IDLE, yaw, pitch, slot: item }, newest: this.world.tick, heard: this.world.tick, early: false });
  }

  advance(mine: Input): GameEvent[] {
    const w = this.world;
    if (w.over) return [];
    const inputs = w.players.map((_, i) => {
      const r = this.remotes.get(i);
      if (!r) return this.bots[i]?.think(w) ?? mine;
      const input = r.waiting.get(w.tick);
      r.waiting.delete(w.tick);
      if (input) r.held = input;
      // Nothing came in time: carry on as before, but let go of the keys after half a second.
      else if (w.tick - r.heard > 30) r.held = { ...r.held, buttons: 0 };
      return r.held;
    });
    const events = step(w, inputs);
    this.recorder.add(inputs, w);
    return events;
  }
}

/** How quickly the picture catches up with the guess. Lower is smoother, and higher is closer to the truth. */
const SOFT = 14;
const SOFT_TURN = 18;
/** How many steps to believe that others keep walking the way they were. After that the guess lets them slow down. */
const SURE = 9;
/** How many steps early a guest's presses should reach the host. */
const EARLY = 2;

/** Runs the match for a guest. */
export class GuestMatch {
  /** The agreed match so far. */
  readonly agreed: World;
  readonly recorder: Recorder;
  /** The guess, a few steps ahead. This is what the guest sees. */
  world: World;
  previous: World;
  /**
   * How far the picture still is from the guess, and how fast that gap is changing. When the guess was wrong, both the
   * place and the speed of a person on screen carry on as they were, and a soft spring closes the gap.
   */
  slide: { x: number; y: number; yaw: number; vx: number; vy: number; vyaw: number }[];
  /** The host's game and this one came out differently. This should never happen. */
  drifted = false;
  private mine = new Map<number, Input>();
  private news = new Map<number, Input[]>();
  /** What the host's world came to at the end of each second, until this one gets there. */
  private checks = new Map<number, number>();
  private latest: Input[];
  private margins: number[] = [];
  private settle = 0;
  /** Steps still to gain (or lose, below zero) so that presses reach the host just in time. */
  private owed = 0;

  constructor(seed: number, players: number, readonly me: number, seconds = LENGTH.usual) {
    this.agreed = createWorld(seed, players, seconds);
    this.recorder = new Recorder(seed, players, seconds);
    this.world = cloneWorld(this.agreed);
    this.previous = cloneWorld(this.agreed);
    this.latest = this.agreed.players.map((p) => ({ ...IDLE, yaw: p.yaw }));
    this.slide = this.agreed.players.map(() => ({ x: 0, y: 0, yaw: 0, vx: 0, vy: 0, vyaw: 0 }));
  }

  /** Too far ahead of the last news to go on guessing. */
  get waiting() { return this.world.tick - this.agreed.tick > 60; }

  /** How fast time should run for this guest, 1 being normal. */
  pace(seconds: number) {
    const rate = Math.max(-0.25, Math.min(1, this.owed / 20));
    this.owed -= rate * seconds * 60;
    this.settle -= seconds;
    return 1 + rate;
  }

  advance(input: Input): GameEvent[] {
    if (this.world.over || this.waiting) return [];
    this.mine.set(this.world.tick, input);
    this.previous = cloneWorld(this.world);
    // Your own throws and swings are shown at once. Everything else waits until it is agreed.
    return step(this.world, this.guess(this.world.tick)).filter((e) => this.isMine(e));
  }

  isMine(e: GameEvent) { return (e.type === 'throw' || e.type === 'blast' || e.type === 'reload' || e.type === 'swing') && e.who === this.me; }

  private guess(tick: number): Input[] {
    return this.latest.map((held, i) => (i === this.me ? this.mine.get(tick) ?? held : { ...held, buttons: tick - this.agreed.tick < SURE ? held.buttons & ~(Button.throw | Button.ruler | Button.reload) : held.buttons & Button.crouch }));
  }

  receive(from: number, steps: Input[][], margin: number) {
    // Something is wrong with these: too many or too few players, or steps from after the end of the match.
    if (from + steps.length > this.agreed.ends + 1 || steps.some((s) => s.length !== this.agreed.players.length)) return;
    steps.forEach((inputs, i) => { if (from + i >= this.agreed.tick) this.news.set(from + i, inputs); });
    if (margin === UNKNOWN || this.settle > 0) return;
    this.margins.push(margin);
    // Judge by the worst of the recent arrivals, so an uneven connection gets a little more room.
    if (this.margins.length < (this.agreed.tick < 90 ? 4 : 30)) return;
    const off = EARLY - Math.min(...this.margins);
    this.margins = [];
    if (Math.abs(off) > 1) { this.owed = off; this.settle = 0.5 + Math.abs(off) / 40; }
  }

  /** There is nothing left to do here until more news comes. Near the end, that can be the last few steps. */
  get stuck() { return this.waiting || (this.world.over && !this.agreed.over); }

  /** The first step that is missing, if later ones are already here. */
  get gap() { return this.news.size > 0 && !this.news.has(this.agreed.tick) ? this.agreed.tick : null; }

  /** Works through the news and rebuilds the guess. */
  catchUp(): GameEvent[] {
    if (!this.news.has(this.agreed.tick)) return [];
    const events: GameEvent[] = [];
    for (let inputs = this.news.get(this.agreed.tick); inputs; inputs = this.news.get(this.agreed.tick)) {
      this.news.delete(this.agreed.tick);
      this.mine.delete(this.agreed.tick);
      events.push(...step(this.agreed, inputs));
      this.recorder.add(inputs, this.agreed);
      this.compare();
      this.latest = inputs;
      if (this.agreed.over) break;
    }
    const until = Math.max(this.world.tick, this.agreed.tick);
    const seen = this.world;
    this.world = cloneWorld(this.agreed);
    this.previous = cloneWorld(this.agreed);
    while (this.world.tick < until && !this.world.over) {
      if (this.world.tick === until - 1) this.previous = cloneWorld(this.world);
      step(this.world, this.guess(this.world.tick));
    }
    this.world.players.forEach((p, i) => {
      const s = this.slide[i];
      const was = seen.players[i];
      const [x, y] = [s.x + was.x - p.x, s.y + was.y - p.y];
      const far = Math.abs(x) + Math.abs(y) > 4 * M || p.out > 0 || was.out > 0;
      const yaw = s.yaw + ((((was.yaw - p.yaw) & 65535) + 32768) % 65536) - 32768;
      this.slide[i] = far ? { x: 0, y: 0, yaw: 0, vx: 0, vy: 0, vyaw: 0 }
        : { x, y, yaw: i === this.me ? 0 : yaw, vx: s.vx + (was.vx - p.vx) * 60, vy: s.vy + (was.vy - p.vy) * 60, vyaw: i === this.me ? 0 : s.vyaw };
    });
    return events.filter((e) => !this.isMine(e));
  }

  smooth(seconds: number) {
    const fade = (gap: number, speed: number, k: number): [number, number] => {
      const push = (speed + k * gap) * seconds;
      const keep = Math.exp(-k * seconds);
      return [(gap + push) * keep, (speed - k * push) * keep];
    };
    for (const s of this.slide) {
      [s.x, s.vx] = fade(s.x, s.vx, SOFT);
      [s.y, s.vy] = fade(s.y, s.vy, SOFT);
      [s.yaw, s.vyaw] = fade(s.yaw, s.vyaw, SOFT_TURN);
    }
  }

  /** The guess for where things are, but the agreed facts for who is hurt and who is out. */
  shown(): World {
    return { ...this.world, players: this.world.players.map((p, i) => { const a = this.agreed.players[i]; return { ...p, hp: a.hp, out: a.out, shield: a.shield, score: a.score, cough: a.cough }; }) };
  }

  /** The host's number usually comes in before its last steps have been played here, so it has to be kept until then. */
  check(index: number, value: number) {
    if (!Number.isInteger(index) || index < 0 || index > this.agreed.ends / TICKS) return;
    this.checks.set(index, value);
    this.compare();
  }

  private compare() {
    const mine = this.recorder.replay.checks;
    for (const [index, value] of this.checks) {
      if (index >= mine.length) continue;
      if (mine[index] !== value) this.drifted = true;
      this.checks.delete(index);
    }
  }
}

/** The presses of some steps, straight out of the recording. */
export function stepsFrom(recorder: Recorder, from: number, count: number): Input[][] {
  return Array.from({ length: count }, (_, i) => inputsAt(recorder.replay, from + i));
}
