import type { Member } from './cast';
import type { Timeline } from './timeline';
import { TICKS } from '../sim/world';

/** A moment of a finished match that is worth playing differently, and why. */
export interface WhatIf { tick: number; who: number; ask: string; why: string }

const EARLIER = 3.5 * TICKS;
const LAST_PART = 25;
/** Closer to the bell than this, there is not enough left to play. */
const TOO_LATE = 8 * TICKS;

/** What the clock on the wall said, as people remember it. */
const clock = (left: number) => { return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; };

/** Picks up to three moments, the most painful first. `since` is when you came into the match: before that, a bot had your place. */
export function whatIfs(timeline: Timeline, cast: Member[], me: number, since = 0): WhatIf[] {
  const scores = timeline.end.players.map((p) => p.score);
  const mine = scores[me];
  const best = Math.max(...scores.filter((_, i) => i !== me));
  const outs = timeline.marks.filter((m) => m.type === 'out' && m.who === me && m.tick > since + EARLIER && m.tick < timeline.length - TOO_LATE);
  const found: WhatIf[] = [];

  // The best streak that someone ended
  const lost = [...outs].sort((a, b) => b.streak - a.streak)[0];
  const dodge = (m: (typeof outs)[number]) => (m.by === me ? 'you had not crumpled yourself' : `you had dodged ${cast[m.by]?.name}`);
  if (lost && lost.streak >= 2) found.push({ tick: lost.tick - EARLIER, who: me, ask: `${dodge(lost)}?`, why: `You had ${lost.streak} in a row, with ${clock(Math.ceil((timeline.end.ends - lost.tick) / TICKS))} left` });

  // A match that was nearly won, or nearly lost
  const late = Math.max(0, timeline.length - LAST_PART * TICKS);
  if (late < since) { /* you were not there yet */ }
  else if (mine < best && best - mine <= 3) found.push({ tick: late, who: me, ask: 'you got the ending right?', why: `You lost by ${best - mine}. Play the last ${LAST_PART} seconds again` });
  else if (mine === best) found.push({ tick: late, who: me, ask: 'it was not a tie?', why: `Play the last ${LAST_PART} seconds again` });

  // The last time you were crumpled, if that is a different moment
  const last = outs[outs.length - 1];
  if (last && found.length < 2 && !found.some((f) => f.tick === last.tick - EARLIER)) found.push({ tick: last.tick - EARLIER, who: me, ask: last.by === me ? 'you had stood further back?' : `${cast[last.by]?.name} had missed you?`, why: `The last time you were crumpled, with ${clock(Math.ceil((timeline.end.ends - last.tick) / TICKS))} left` });

  // And the fun one: play on as whoever did worst of the others, from the middle of the match
  const worst = scores.reduce((least, s, i) => (i !== me && (least < 0 || s < scores[least]) ? i : least), -1);
  if (worst >= 0) found.push({ tick: timeline.length / 2, who: worst, ask: `you were ${cast[worst]?.name}?`, why: scores[worst] <= mine ? `Last with ${scores[worst]}. Save them from halfway through` : `They got ${scores[worst]}. Play on as them from halfway through` });
  return found.slice(0, 3);
}
