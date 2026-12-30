import http from 'node:http';
import { WebSocketServer } from 'ws';

/*
 * The relay, for friends whose networks do not allow a direct connection. It runs as a Vercel Function.
 * It knows nothing about the game: it passes messages between the host of a class and the guests, and keeps nothing.
 *
 * Between the host and the relay, every message starts with the 8-letter id of the guest it is from or for.
 *
 * Anyone on the internet can reach this, so nothing that arrives may stop it, and nobody may use it all up.
 */
const CLASS = /^[A-Z]{5}$/;
const ID = /^[a-z0-9]{8}$/;
const MOST_GUESTS = 9;
const MOST_CLASSES = 500;
const HOST_MAY_BE_AWAY = 90_000; // a host that comes back in time finds everyone still here
/** A host writes once a second. After this long without, its phone sleeps, and a guest may carry on with the class. */
const HOST_IS_GONE = 15_000;
/** The host said goodbye on purpose. */
const GOODBYE = 4100;
/** What one connection may send in a second, and in one message. A host writes to every guest, so it gets more. */
const GUEST = { messages: 200, bytes: 64 * 1024, longest: 2048 };
const HOST = { messages: 1500, bytes: 4 * 1024 * 1024, longest: 64 * 1024 };
/** For one internet address. A whole school or phone company can share one, so this is far above what a few friends need. */
const FROM_ONE_ADDRESS = { open: 60, classes: 20, aMinute: 300 };
/** A guest writes once a second. After this long without, somebody else may have their place in a class that is full. */
const GUEST_IS_GONE = 15_000;
/** A receiver this many bytes behind has stopped listening. */
const TOO_FAR_BEHIND = 1024 * 1024;

/** @type {Map<string, { host: import('ws').WebSocket, hostId: string, heard: number, members: Set<string>, address: string, guests: Map<string, import('ws').WebSocket>, away?: NodeJS.Timeout }>} */
const classes = new Map();
/** @type {Map<string, number>} */
const connected = new Map();
/** @type {Map<string, number>} */
const recent = new Map();
/** @type {WeakMap<import('ws').WebSocket, number>} */
const lastHeard = new WeakMap();
/** Reasons already written to the log in this minute. */
const logged = new Set();
setInterval(() => { recent.clear(); logged.clear(); }, 60_000).unref();

/** Turns someone away. The log says why, once a minute for each reason, or nobody would ever know that a limit is too low. */
function refuse(socket, number, why) {
  socket.close(number, why);
  if (logged.has(why)) return;
  logged.add(why);
  console.warn(`Turned away: ${why}. Classes: ${classes.size}, addresses: ${connected.size}.`);
}

const server = http.createServer((_, answer) => { answer.writeHead(426, { 'content-type': 'text/plain' }); answer.end('This address is only for the game.'); });
const sockets = new WebSocketServer({ server, maxPayload: HOST.longest, perMessageDeflate: false });

const open = (socket) => socket && socket.readyState === 1;
function send(socket, data) {
  if (!open(socket)) return;
  if (socket.bufferedAmount > TOO_FAR_BEHIND) { socket.terminate(); return; }
  socket.send(data);
}

const onVercel = (request) => Boolean(process.env.VERCEL || request.headers['x-vercel-id']);
function ownPage(request) {
  const { headers } = request;
  // Browsers always say which page they are on. Only a script would leave it out.
  if (!headers.origin) return !onVercel(request);
  try { return [headers.host, headers['x-forwarded-host']].includes(new URL(headers.origin).host); } catch { return false; }
}
/**
 * Where someone is connecting from. Vercel sets these headers itself, so a visitor cannot make them up there.
 * Empty if it is not known: then there is no limit, because otherwise everyone would count as one person.
 */
const addressOf = (request) => (onVercel(request) ? String(request.headers['x-real-ip'] ?? request.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : request.socket.remoteAddress ?? '');
function questionOf(request) { try { return new URL(request.url ?? '/', 'http://relay').searchParams; } catch { return new URLSearchParams(); } }

sockets.on('error', () => {});
sockets.on('connection', (socket, request) => {
  // This comes first: a connection that breaks with nobody listening for it would stop the whole relay.
  socket.on('error', () => {});

  const asked = questionOf(request);
  const code = asked.get('class') ?? '';
  const id = asked.get('id') ?? '';
  const hosting = asked.get('role') === 'host';
  if (!ownPage(request) || !CLASS.test(code) || !ID.test(id)) { socket.close(4000, 'bad request'); return; }

  const address = addressOf(request);
  const now = (connected.get(address) ?? 0) + 1;
  const lately = (recent.get(address) ?? 0) + 1;
  recent.set(address, lately);
  if (address && (now > FROM_ONE_ADDRESS.open || lately > FROM_ONE_ADDRESS.aMinute)) { refuse(socket, 4030, 'too many connections from one address'); return; }
  connected.set(address, now);

  const most = hosting ? HOST : GUEST;
  let [messages, bytes] = [0, 0];
  const clock = setInterval(() => { messages = bytes = 0; }, 1000);
  const tooMuch = (data) => {
    bytes += data.length;
    if (++messages <= most.messages && bytes <= most.bytes && data.length <= most.longest) return false;
    refuse(socket, 4029, `too many messages from a ${hosting ? 'host' : 'guest'}`);
    return true;
  };
  socket.on('close', () => {
    clearInterval(clock);
    const left = (connected.get(address) ?? 1) - 1;
    if (left > 0) connected.set(address, left); else connected.delete(address);
  });

  if (hosting) {
    let room = classes.get(code);
    if (room && room.hostId !== id) {
      // Only someone who was in the class can carry on with it, and only when its host has gone.
      const gone = !open(room.host) || Date.now() - room.heard > HOST_IS_GONE;
      if (room.hostId !== '' && !(gone && room.members.has(id))) { socket.close(4009, 'taken'); return; }
      const old = room.host;
      Object.assign(room, { hostId: id, host: socket });
      old.close(4009, 'taken over');
    }
    if (!room) {
      const own = [...classes.values()].filter((r) => r.address === address).length;
      if (classes.size >= MOST_CLASSES || (address && own >= FROM_ONE_ADDRESS.classes)) { refuse(socket, 4013, classes.size >= MOST_CLASSES ? 'too many classes' : 'too many classes from one address'); return; }
      room = { host: socket, hostId: id, heard: 0, members: new Set(), address, guests: new Map() };
      classes.set(code, room);
    } else { const old = room.host; room.host = socket; if (old !== socket) old.close(4010, 'replaced'); }
    clearTimeout(room.away);
    room.heard = Date.now();
    socket.on('message', (data) => {
      room.heard = Date.now();
      if (!open(socket) || tooMuch(data)) return;
      if (data.length === 1) send(socket, data);
      else if (data.length > 8) send(room.guests.get(data.toString('latin1', 0, 8)), data.subarray(8));
    });
    socket.on('close', (reason) => {
      if (room.host !== socket) return;
      if (reason === GOODBYE) {
        room.hostId = '';
        if (room.guests.size === 0) { classes.delete(code); return; }
      }
      room.away = setTimeout(() => {
        if (open(room.host)) return;
        classes.delete(code);
        for (const guest of room.guests.values()) guest.close(4001, 'host left');
      }, HOST_MAY_BE_AWAY);
    });
    return;
  }

  const room = classes.get(code);
  if (!room) { socket.close(4004, 'no such class'); return; }
  if (!room.guests.has(id) && room.guests.size >= MOST_GUESTS) {
    // A phone that lost its network never says goodbye, and would keep its place until the connection runs out
    const gone = [...room.guests].find(([, guest]) => Date.now() - (lastHeard.get(guest) ?? 0) > GUEST_IS_GONE);
    if (!gone) { socket.close(4013, 'full'); return; }
    room.guests.delete(gone[0]);
    gone[1].terminate();
  }
  room.guests.get(id)?.close(4010, 'replaced');
  room.guests.set(id, socket);
  lastHeard.set(socket, Date.now());
  if (room.members.size < 100) room.members.add(id);
  const from = Buffer.from(id, 'latin1');
  socket.on('message', (data) => { lastHeard.set(socket, Date.now()); if (open(socket) && !tooMuch(data)) send(room.host, Buffer.concat([from, data])); });
  socket.on('close', () => { if (room.guests.get(id) === socket) room.guests.delete(id); });
});

export default server;
