import { useState } from 'react';
import type { BotLevel } from '../game/bot';
import { MOST } from '../game/cast';
import { ROOMS, roomFor } from '../sim/room';
import { LENGTH } from '../sim/world';
import { cleanCode, type RoomView } from '../net/room';
import { portrait } from '../view/papers';

export const SITE = 'https://crumple-class.vercel.app/';
/** Inside another page, or opened as a file, the browser does not allow the connections that friends need. */
export const canGoOnline = location.protocol.startsWith('http') && window.self === window.top;

const invited = canGoOnline ? cleanCode(new URLSearchParams(location.search).get('class') ?? '') : '';
export const invite = invited.length === 5 ? invited : null;
let pending = invite;
/** An invite counts once, so neither a reload nor the next visit to this page goes back to an old class. */
export const hasInvite = () => pending !== null;
export const forgetInvite = () => { if (pending) history.replaceState(null, '', location.pathname); pending = null; };

export function Friends({ enter, back, extra }: { extra: React.ReactNode; enter: (code: string | null) => void; back: () => void }) {
  const [code, setCode] = useState(pending ?? '');
  const [asked, setAsked] = useState(pending !== null);
  if (!canGoOnline) return (
    <>
      <h2>Play with friends</h2>
      <p>This copy of the game can only play against bots. To play with friends, open <a href={SITE} target="_blank" rel="noreferrer">crumple-class.vercel.app</a>.</p>
      <button onClick={back}>Back</button>
    </>
  );
  if (asked) return (
    <>
      <h2>You’re invited to class {code}</h2>
      <p>Pick a name and a face, then go in.</p>
      <button className="main" onClick={() => { setAsked(false); enter(code); }}>Join the class</button>
      <button className="link" onClick={back}>Not now</button>
    </>
  );
  return (
    <>
      <h2>Play with friends</h2>
      {extra}
      <p>Open a class and send your friends the link, or type in the code of a friend’s class.</p>
      <button className="main" onClick={() => enter(null)}>Open a new class</button>
      <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.length === 5) enter(code); }}>
        <label htmlFor="code">Class code</label>
        <input id="code" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="5 letters" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <button disabled={code.length !== 5}>Join</button>
      </form>
      <button className="link" onClick={back}>Back</button>
    </>
  );
}

const written = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const spoken = (s: number) => (s === 60 ? '1 minute' : `${s % 60 ? s / 60 : Math.floor(s / 60)} minutes`);

export function People({ room, remove }: { room: RoomView; remove: (n: number, name: string) => void }) {
  return (
    <ul className="people">
      {room.people.map((p, i) => (
        <li key={i}>
          <img src={portrait(p.look)} alt="" width="36" height="36" /><b>{p.name}{p.you ? ' (you)' : ''}</b>
          <span>{p.host ? 'host' : p.ping > 0 ? `${p.ping} ms${p.relayed ? ', relayed' : ''}` : ''}</span>
          {room.hosting && !p.host && <button aria-label={`Remove ${p.name} from the class`} onClick={() => remove(i, p.name)}>Remove</button>}
        </li>
      ))}
    </ul>
  );
}

export function Lobby({ room, levels, setUp, start, leave, lock, remove, retry, carryOn }: { retry: () => void; carryOn: () => void;
  room: RoomView; levels: { id: BotLevel; name: string }[]; setUp: (level: BotLevel, bots: number, seconds?: number) => void; start: () => void; leave: () => void; lock: (on: boolean) => void; remove: (n: number, name: string) => void;
}) {
  const [copied, setCopied] = useState('');
  const link = `${location.origin}${location.pathname}?class=${room.code}`;
  const send = async () => {
    // Phones have a share sheet, which is the quickest way into a chat.
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Crumple Class', text: `Join my paper fight! Class code ${room.code}`, url: link }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(link); setCopied('Link copied. Send it to your friends.'); } catch { setCopied(link); }
  };
  if (room.state === 'closed') return (
    <>
      <h2>{room.final ? 'You are out of the class' : `Lost class ${room.code}`}</h2>
      <p role="alert">{room.problem}</p>
      {!room.final && <button className="main" onClick={retry}>Try to get back in</button>}
      <button className={room.final ? 'main' : 'link'} onClick={leave}>Back</button>
    </>
  );
  if (room.state === 'joining') return (
    <>
      <h2>{room.hosting ? 'Opening a class…' : `Joining ${room.code}…`}</h2>
      {room.news && <p>{room.news}</p>}
      <p role="status">{room.slow ? 'No answer yet, still trying. Your friend needs to have the game open on their screen.' : 'This can take a few seconds.'}</p>
      <button onClick={leave}>Cancel</button>
    </>
  );
  const people = room.people.length;
  const { bots } = room;
  const map = ROOMS[roomFor(Math.max(people, room.total))];
  const host = room.people.find((p) => p.host)?.name ?? 'the host';
  return (
    <>
      <h2>Class {room.code}</h2>
      {room.news && <p className="news" role="status">{room.news}</p>}
      <Away room={room} carryOn={carryOn} />
      <People room={room} remove={remove} />
      {room.hosting ? (
        <>
          <button onClick={send}>Invite friends</button>
          {copied && <p className="small copied" role="status">{copied}</p>}
          <div className="bots">
            <span id="length">Match length</span>
            <div className="stepper" role="group" aria-labelledby="length">
              <button aria-label="Shorter" disabled={room.seconds <= LENGTH.shortest} onClick={() => setUp(room.level, bots, room.seconds - LENGTH.by)}>−</button>
              <output aria-live="polite" aria-label={spoken(room.seconds)}>{written(room.seconds)}</output>
              <button aria-label="Longer" disabled={room.seconds >= LENGTH.longest} onClick={() => setUp(room.level, bots, room.seconds + LENGTH.by)}>+</button>
            </div>
          </div>
          <div className="bots">
            <span id="bots">Bots</span>
            <div className="stepper" role="group" aria-labelledby="bots">
              <button aria-label="One bot fewer" disabled={bots === 0} onClick={() => setUp(room.level, bots - 1)}>−</button>
              <output aria-live="polite">{bots}</output>
              <button aria-label="One bot more" disabled={room.total >= MOST} onClick={() => setUp(room.level, bots + 1)}>+</button>
            </div>
          </div>
          {bots > 0 && <div className="choice" role="group" aria-label="How good the bots are">
            {levels.map((l) => <button key={l.id} aria-pressed={room.level === l.id} onClick={() => setUp(l.id, bots)}>{l.name}</button>)}
          </div>}
          <p className="small">{room.total < 2 ? 'One against one as soon as a friend joins,' : `${room.total} playing`} in the <b>{map.name.toLowerCase()}</b>. Most crumples wins.{room.total === 5 || room.total === 6 ? ' With 7 or more, you move to the science lab.' : ''}</p>
          <button className="main" disabled={room.total < 2} onClick={start}>{room.total < 2 ? 'Waiting for a friend to join…' : 'Start the paper fight'}</button>
        </>
      ) : !room.away && <p role="status">{room.playing ? 'A match is on, and every place is taken. You will be in the next one.' : `Waiting for ${host} to start.`} {!room.playing && `Matches last ${spoken(room.seconds)}.`}</p>}
      {room.hosting && people > 1 && <button onClick={() => lock(!room.locked)}>{room.locked ? 'Locked: let new people in' : 'Lock the class: nobody new'}</button>}
      <button className="link" onClick={leave}>{room.hosting && people === 1 ? 'Close the class' : 'Leave the class'}</button>
      {room.hosting && people > 1 && <p className="small">If you leave, {room.people[1].name} becomes the host.</p>}
    </>
  );
}

/** For guests, while nothing comes from the host. They stay in the class, so there is nothing they have to do. */
export function Away({ room, carryOn }: { room: RoomView; carryOn: () => void }) {
  if (!room.away) return null;
  const host = room.people.find((p) => p.host)?.name ?? 'the host';
  return (
    <div className="away" role="status">
      <p><b>Connection lost.</b> {room.alone ? `${host} may be in another app. You go back in by yourself as soon as they return.` : 'Getting you back in…'}</p>
      {room.alone && <button onClick={carryOn}>Carry on without {host}</button>}
    </div>
  );
}
