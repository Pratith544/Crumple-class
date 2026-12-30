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
 * Plays the match again from its inputs alone and compares it with the original, second by second.
 * `each` is called after every step, for anyone who wants to look at the match on the way.
 */
export function verify(replay: Replay, each?: (w: World, events: GameEvent[]) => void): Verdict {
  if (replay.version !== RULES_VERSION) return { exact: false, tick: 0, reason: 'The replay was made with different rules.' };
  const w = createWorld(replay.seed, replay.players, replay.seconds);
  let check = 0;
  let wrong: Verdict | null = null;
  for (let tick = 0; tick < lengthOf(replay) && !(wrong && !each); tick++) {
    const events = step(w, inputsAt(replay, tick));
    each?.(w, events);
    if (w.tick % TICKS !== 0 && !w.over) continue;
    if (fingerprint(w) !== replay.checks[check++]) wrong ??= { exact: false, tick: w.tick, reason: 'The replay played out differently.' };
  }
  return wrong ?? (check === replay.checks.length ? { exact: true } : { exact: false, tick: w.tick, reason: 'The replay is incomplete.' });
}
