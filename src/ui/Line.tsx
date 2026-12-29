import { useMemo } from 'react';
import type { Session, Status } from '../game/session';

/** The line under a replay. Drag it to any moment. The marks show where whoever you are watching crumpled someone, was crumpled, or earned a reward. */
export function Line({ session, status }: { session: Session; status: Status }) {
  const { eyes, progress } = status;
  const marks = useMemo(() => session.marks(eyes).filter((m) => m.type === 'out').map((m) => ({ at: m.tick / session.length, lost: m.who === eyes })), [session, eyes]);
  const clock = Math.max(0, status.secondsLeft);
  return (
    <div className="line">
      <div className="points" aria-hidden="true">
        {marks.map((m, i) => (
          <svg key={i} className={m.lost ? 'lost' : 'got'} viewBox="0 0 16 16" style={{ left: `${m.at * 100}%` }}>
            {m.lost ? <path d="m3 3 10 10M13 3 3 13" /> : <path d="m8 1 2 5 5 .4-3.800 3.300 1.200 5L8 12l-4.400 2.700 1.200-5L1 6.400 6 6z" />}
          </svg>
        ))}
      </div>
      <input
        type="range" min={0} max={1000} step={1} value={Math.round(progress * 1000)} aria-label="Moment in the match"
        aria-valuetext={`${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')} left on the clock`}
        onChange={(e) => session.seek(Number(e.target.value) / 1000)}
      />
    </div>
  );
}
