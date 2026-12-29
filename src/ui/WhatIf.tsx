import { useMemo } from 'react';
import type { Session, Status } from '../game/session';

/** Everyone with the same score shares a place. */
const placeOf = (scores: number[], who: number) => 1 + scores.filter((s) => s > scores[who]).length;
const named = (place: number) => ['1st', '2nd', '3rd'][place - 1] ?? `${place}th`;
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/** After a second try: what really happened, and what you made of it. */
export function Endings({ status, session, watch }: { status: Status; session: Session; watch: (from?: number) => void }) {
  const { mine, scores, cast } = status;
  const { real } = status.trial!;
  const name = cast[mine]?.name;
  const [was, now] = [placeOf(real, mine), placeOf(scores, mine)];
  // Your place says how it went. With the same place, your points do.
  const better = was - now || scores[mine] - real[mine];
  return (
    <>
      <h2>{now === 1 && was > 1 ? 'You changed the ending!' : better > 0 ? 'That went better' : better < 0 ? 'Maybe it was fine before' : 'Same score, different story'}</h2>
      <div className="endings">
        <div><span>What really happened</span><b>{named(was)}</b><em>{points(real[mine])}</em></div>
        <div className="new"><span>What if</span><b>{named(now)}</b><em>{points(scores[mine])}</em></div>
      </div>
      <p className="small">You played {name}. This does not count towards your profile.</p>
      <button className="main" onClick={(e) => { e.currentTarget.blur(); session.tryAgain(); }}>Try that moment again</button>
      <button onClick={() => watch(status.trial!.from)}>Watch this version</button>
      <button className="link" onClick={() => session.showOriginal()}>Back to the real results</button>
    </>
  );
}

/** On the results page: moments that could have gone another way. One tap, and you are back there. */
export function WhatIfs({ session, match }: { session: Session; match: number }) {
  // `match` changes with every finished match, and then there are other moments
  const list = useMemo(() => session.whatIfs(), [session, match]);
  if (list.length === 0) return null;
  return (
    <section className="ifs" aria-labelledby="ifs">
      <h3 id="ifs">What if…</h3>
      {list.map((w) => <button key={w.tick} onClick={(e) => { e.currentTarget.blur(); session.tryWhatIf(w); }}><b>…{w.ask}</b><span>{w.why}</span></button>)}
    </section>
  );
}
