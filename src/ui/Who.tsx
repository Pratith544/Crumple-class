import type { Member } from '../game/cast';

/** A name on its team's colour: people are yellow, and bots are purple with a small robot. */
export function Who({ member }: { member: Member | undefined }) {
  if (!member) return null;
  return (
    <span className={member.bot ? 'who bot' : 'who person'}>
      {member.bot && <svg viewBox="0 0 20 20" role="img" aria-label="Bot"><path d="M10 6V3" /><rect x="3" y="6" width="14" height="11" rx="3" /><path d="M7.5 11v1M12.5 11v1" /></svg>}
      <span>{member.name}</span>
    </span>
  );
}
