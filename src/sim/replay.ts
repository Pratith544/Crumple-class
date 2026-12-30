import { step, type GameEvent } from './step';
import { createWorld, fingerprint, LENGTH, TICKS, type Input, type World } from './world';

/** Raise this whenever a rule, a supply or the room changes, because old replays would play out differently. */
export const RULES_VERSION = 5;

/** A whole match: the starting number and what every player did. No positions are stored. */
export interface Replay {
  version: number;
  seed: number;
  players: number;
  /** How long the match is. */
  seconds: number;
  /** Five numbers per player per step: buttons, yaw, pitch, slot, stick. */
  inputs: number[];
  /** The world's fingerprint at the end of every second, and at the end of the match. */
  checks: number[];
}

export class Recorder {
  readonly replay: Replay;
  constructor(seed: number, players: number, seconds = LENGTH.usual) {
    this.replay = { version: RULES_VERSION, seed, players, seconds, inputs: [], checks: [] };
  }
  add(inputs: Input[], after: World) {
    for (const i of inputs) this.replay.inputs.push(i.buttons, i.yaw, i.pitch + 0, i.slot, i.stick ?? 0);
    if (after.tick % TICKS === 0 || after.over) this.replay.checks.push(fingerprint(after));
  }
}

export const lengthOf = (r: Replay) => r.inputs.length / (5 * r.players);

export function inputsAt(r: Replay, tick: number): Input[] {
  return Array.from({ length: r.players }, (_, p) => {
    const at = (tick * r.players + p) * 5;
    return { buttons: r.inputs[at], yaw: r.inputs[at + 1], pitch: r.inputs[at + 2], slot: r.inputs[at + 3], stick: r.inputs[at + 4] };
  });
}

export type Verdict = { exact: true } | { exact: false; tick: number; reason: string };

/**
 * Plays a match again from its inputs alone and compares it with the original, second by second. It can do that bit by
 * bit, even while the match is still going on. `each` is called after every step, for anyone who wants to look on.
 */
export class Checker {
  readonly world: World;
  private checked = 0;
  private wrong: Verdict | null = null;

  constructor(private replay: Replay, private each?: (w: World, events: GameEvent[]) => void) {
    this.world = createWorld(replay.seed, replay.players, replay.seconds);
    if (replay.version !== RULES_VERSION) this.wrong = { exact: false, tick: 0, reason: 'The replay was made with different rules.' };
  }

  /** Plays on, for at most this many steps. */
  grow(most = Infinity) {
    const w = this.world;
    if (this.replay.version !== RULES_VERSION) return;
    for (const to = Math.min(lengthOf(this.replay), w.tick + most); w.tick < to && !w.over && !(this.wrong && !this.each);) {
      const events = step(w, inputsAt(this.replay, w.tick));
      this.each?.(w, events);
      if (w.tick % TICKS !== 0 && !w.over) continue;
      if (fingerprint(w) !== this.replay.checks[this.checked++]) this.wrong ??= { exact: false, tick: w.tick, reason: 'The replay played out differently.' };
    }
  }

  get verdict(): Verdict {
    return this.wrong ?? (this.checked === this.replay.checks.length && this.world.tick === lengthOf(this.replay) ? { exact: true } : { exact: false, tick: this.world.tick, reason: 'The replay is incomplete.' });
  }
}

export function verify(replay: Replay): Verdict {
  const checker = new Checker(replay);
  checker.grow();
  return checker.verdict;
}
