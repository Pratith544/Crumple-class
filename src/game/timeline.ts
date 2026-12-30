import { TURN } from '../sim/maths';
import { inputsAt, lengthOf, verify, type Replay, type Verdict } from '../sim/replay';
import { step } from '../sim/step';
import { cloneWorld, createWorld, type Cause, type World } from '../sim/world';

/** Something worth finding again: someone was crumpled, or earned a reward. `streak` is how many in a row they had by then. */
export interface Mark { tick: number; type: 'out' | 'reward'; who: number; by: number; how: Cause; streak: number }

/** Keep a copy of the world this often. Any moment is then at most this many steps away from a copy. */
const EVERY = 300;

/**
 * Makes every moment of a replay quick to reach. A replay holds only what people pressed, so the only way to a moment is
 * to play up to it. This plays the whole match once and keeps a copy every few seconds, and then it never has to start far away.
 */
export class Timeline {
  readonly verdict: Verdict;
  readonly marks: Mark[] = [];
  readonly length: number;
  end: World;
  private copies: World[];

  constructor(readonly replay: Replay) {
    this.length = lengthOf(replay);
    this.copies = [createWorld(replay.seed, replay.players, replay.seconds)];
    this.end = this.copies[0];
    let streaks = this.end.players.map(() => 0);
    this.verdict = verify(replay, (w, events) => {
      for (const e of events) {
        if (e.type === 'out') this.marks.push({ tick: w.tick, type: 'out', who: e.who, by: e.by, how: e.how, streak: streaks[e.who] });
        if (e.type === 'reward') this.marks.push({ tick: w.tick, type: 'reward', who: e.who, by: e.who, how: e.kind, streak: e.streak });
      }
      streaks = w.players.map((p) => p.streak);
      if (w.tick % EVERY === 0) this.copies.push(cloneWorld(w));
      this.end = w;
    });
  }

  /** The world as it was at this step. It is a copy, so you may change it. */
  at(tick: number): World {
    const to = Math.max(0, Math.min(this.length, Math.round(tick)));
    const w = cloneWorld(this.copies[Math.min(this.copies.length - 1, Math.floor(to / EVERY))]);
    while (w.tick < to && !w.over) step(w, inputsAt(this.replay, w.tick));
    return w;
  }
}

/**
 * Which way someone looks in a replay, `part` of the way from the step before to this one. Aim help on a phone can turn
 * a player for one single step, as something leaves their hand. The middle one of three steps leaves such a jerk out.
 */
export function facing(replay: Replay, tick: number, who: number, part: number): { yaw: number; pitch: number } {
  const last = replay.inputs.length / replay.players / 5 - 1;
  const at = (t: number, what: number) => replay.inputs[(Math.max(0, Math.min(last, t)) * replay.players + who) * 5 + what];
  const round = (a: number) => ((((a + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2;
  const base = at(tick - 1, 1);
  const middle = (t: number, what: number) => [t - 1, t, t + 1].map((n) => (what === 1 ? round(at(n, 1) - base) : at(n, 2))).sort((a, b) => a - b)[1];
  const mixed = (what: number) => { const from = middle(tick - 2, what); return from + (middle(tick - 1, what) - from) * part; };
  return { yaw: base + mixed(1), pitch: mixed(2) };
}
