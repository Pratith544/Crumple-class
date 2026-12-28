/** What the teacher has in store for everyone when the match is over. Winning is not a good thing in this class. */
export type Fate = 'homework' | 'chicken' | 'warning' | 'star';

/** Everyone from most crumples to fewest. Equal scores keep their place in the class, so all screens agree. */
export const ranked = (scores: number[]) => scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);

/**
 * First place started it all and is buried in homework, and so is anyone who ties with them. With more than three players,
 * the next one is the class chicken. The quietest gets a gold star, and everyone in between a warning.
 */
export function fatesOf(scores: number[]): Fate[] {
  const order = ranked(scores);
  const top = scores[order[0]];
  const last = order[order.length - 1];
  const second = order.find((i) => scores[i] !== top);
  return scores.map((score, i) => (score === top ? 'homework' : i === last ? 'star' : i === second && scores.length > 3 ? 'chicken' : 'warning'));
}

/** The scenes after a match, in order, with how long each one lasts in seconds. */
export interface Scene { kind: 'angry' | Fate; who: number[]; from: number; to: number }
export function scenesOf(scores: number[]): Scene[] {
  const fates = fatesOf(scores);
  const order = ranked(scores);
  let at = 0;
  const scene = (kind: Scene['kind'], length: number): Scene => {
    const who = kind === 'angry' ? order : order.filter((i) => fates[i] === kind);
    return { kind, who, from: at, to: who.length ? (at += length) : at };
  };
  return [scene('angry', 2.4), scene('homework', 3.4), scene('chicken', 3.6), scene('warning', 2.6), scene('star', 3.2)].filter((s) => s.who.length > 0);
}
