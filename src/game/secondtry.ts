import { inputsAt, Recorder } from '../sim/replay';
import { step, type GameEvent } from '../sim/step';
import { RULES, TICKS, type Input, type World } from '../sim/world';
import { Bot, type BotLevel } from './bot';
import type { Timeline } from './timeline';

/** For this long, everyone else does exactly what they really did. So you get to dodge the very throw that crumpled you. */
export const REPEAT = 4 * TICKS;
/** A little time to look around before something happens. */
const BEFORE = 3 * TICKS;

/**
 * A finished match, played on from the middle with one person doing something else.
 * The match up to that moment is the real one, so the recording of a second try is a replay like any other, and can be watched, checked and taken over again.
 */
export class SecondTry {
  readonly world: World;
  /** The match as it really went, moving along at the same time. */
  readonly real: World;
  readonly recorder: Recorder;
  /** Everyone else is still repeating their real moves. */
  copying = true;
  private bots: Bot[];

  constructor(private timeline: Timeline, readonly from: number, readonly who: number, level: BotLevel) {
    const { seed, players, inputs, checks } = timeline.replay;
    this.world = timeline.at(from);
    this.real = timeline.at(from);
    this.recorder = new Recorder(seed, players, timeline.replay.seconds);
    this.recorder.replay.inputs = inputs.slice(0, from * players * 5);
    this.recorder.replay.checks = checks.slice(0, Math.floor(from / TICKS));
    this.bots = Array.from({ length: players }, (_, i) => new Bot(seed + from + i, i, level));
  }

  advance(mine: Input): GameEvent[] {
    const { world, real, timeline, who } = this;
    if (world.over) return [];
    if (world.tick - this.from >= REPEAT || world.tick >= timeline.length) this.copying = false;
    const then = world.tick < timeline.length ? inputsAt(timeline.replay, world.tick) : [];
    const inputs = world.players.map((_, i) => (i === who ? mine : this.copying ? then[i] : this.bots[i].think(world)));
    if (!real.over && then.length > 0) step(real, then);
    const events = step(world, inputs);
    this.recorder.add(inputs, world);
    // You have changed something for them, so their old moves make no sense any more.
    if (events.some((e) => e.type === 'hit' && e.by === who && e.who !== who)) this.copying = false;
    return events;
  }
}

/** The nearest moment to start from. While you are crumpled there is nothing to do, so that goes back to shortly before it happened. */
export function startFrom(timeline: Timeline, tick: number, who: number): number {
  let from = Math.max(0, Math.min(timeline.length - TICKS, Math.round(tick)));
  for (let i = 0; i < 20 && from > 0; i++) {
    const { out } = timeline.at(from).players[who];
    if (out === 0) break;
    from = Math.max(0, from - (RULES.outTicks - out) - 1 - BEFORE);
  }
  return from;
}
