import { useEffect, useState } from 'react';
import { Room, type RoomEvents } from '../net/room';

const quiet: RoomEvents = { change() {}, start() {}, steps() {}, check() {}, presses() {}, need() {}, left() {}, seat: () => 0, renamed() {}, benched() {}, inherit() {}, moved() {} };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Opens a class and joins it from the same page, using one route only. Returns the delay in milliseconds, or null. */
async function attempt(route: 'relay' | 'direct'): Promise<number | null> {
  const host = new Room(true, '', { name: 'Test host', look: 0 }, quiet, route);
  let guest: Room | null = null;
  try {
    for (let i = 0; i < 75 && host.view().state === 'joining'; i++) await wait(200);
    if (host.view().state !== 'open') return null;
    guest = new Room(false, host.code, { name: 'Test guest', look: 1 }, quiet, route);
    for (let i = 0; i < 75; i++) { const other = host.view().people[1]; if (guest.view().state === 'open' && other?.ping) return other.ping; await wait(200); }
    return null;
  } finally { guest?.leave(); host.leave(); }
}

/** Can this browser draw the classroom at all? */
function draws(): boolean { try { return document.createElement('canvas').getContext('webgl2') !== null; } catch { return false; } }

/** For when a friend cannot get in: open the game's address with ?check at the end. */
export function Check() {
  const [relay, setRelay] = useState<number | null | undefined>();
  const [direct, setDirect] = useState<number | null | undefined>();
  useEffect(() => { void attempt('relay').catch(() => null).then(setRelay); void attempt('direct').catch(() => null).then(setDirect); }, []);
  const say = (n: number | null | undefined) => (n === undefined ? 'Checking…' : n === null ? 'Not working' : `Working, ${n} ms`);
  const [graphics] = useState(draws);
  const done = relay !== undefined && direct !== undefined;
  return (
    <main className="failed">
      <h1>Connection check</h1>
      <dl className="keys">
        <div><dt>3D graphics</dt><dd>{graphics ? 'Working' : 'Not working: turn on graphics acceleration in the browser’s settings'}</dd></div>
        <div><dt>Through our server</dt><dd>{say(relay)}</dd></div>
        <div><dt>Directly</dt><dd>{say(direct)}</dd></div>
      </dl>
      <p role="status">{!done ? 'This takes up to half a minute.' : relay === null && direct === null ? 'Playing with friends will not work on this connection. Try another network.' : 'Playing with friends should work here. One of the two is enough.'}</p>
      <a href={location.pathname}>Go to the game</a>
    </main>
  );
}
