import http from 'node:http';
import { WebSocketServer } from 'ws';

/*
 * The relay, for friends whose networks do not allow a direct connection. It runs as a Vercel Function.
 * It knows nothing about the game: it passes messages between the host of a class and the guests, and keeps nothing.
 *
 * Between the host and the relay, every message starts with the 8-letter id of the guest it is from or for.
 */
const CLASS = /^[A-Z]{5}$/;
const ID = /^[a-z0-9]{8}$/;
const MOST_GUESTS = 9;
const MOST_CLASSES = 500;
const HOST_MAY_BE_AWAY = 20_000; // a host that comes back in time finds everyone still here
const MESSAGES_A_SECOND = 200; // from one guest
const FROM_A_HOST = 1500; // a host writes to every guest

/** @type {Map<string, { host: import('ws').WebSocket, hostId: string, guests: Map<string, import('ws').WebSocket>, away?: NodeJS.Timeout }>} */
const classes = new Map();

const server = http.createServer((_, answer) => { answer.writeHead(426, { 'content-type': 'text/plain' }); answer.end('This address is only for the game.'); });
const sockets = new WebSocketServer({ server, maxPayload: 64 * 1024, perMessageDeflate: false });

const open = (socket) => socket && socket.readyState === 1;

function ownPage(request) {
  const { origin, host } = request.headers;
  if (!origin) return true;
  try { return [host, request.headers['x-forwarded-host']].includes(new URL(origin).host); } catch { return false; }
}

sockets.on('connection', (socket, request) => {
  const asked = new URL(request.url ?? '/', 'http://relay').searchParams;
  const code = asked.get('class') ?? '';
  const id = asked.get('id') ?? '';
  if (!ownPage(request) || !CLASS.test(code) || !ID.test(id)) { socket.close(4000, 'bad request'); return; }

  let count = 0;
  const clock = setInterval(() => { count = 0; }, 1000);
  const most = asked.get('role') === 'host' ? FROM_A_HOST : MESSAGES_A_SECOND;
  const tooMany = () => { if (++count <= most) return false; socket.close(4029, 'too many messages'); return true; };
  socket.on('error', () => {});
  socket.on('close', () => clearInterval(clock));

  if (asked.get('role') === 'host') {
    let room = classes.get(code);
    if (room && room.hostId !== id) { socket.close(4009, 'taken'); return; }
    if (!room) {
      if (classes.size >= MOST_CLASSES) { socket.close(4013, 'full'); return; }
      room = { host: socket, hostId: id, guests: new Map() };
      classes.set(code, room);
    } else { const old = room.host; room.host = socket; room.hostId = id; if (old !== socket) old.close(4010, 'replaced'); }
    clearTimeout(room.away);
    socket.on('message', (data) => { if (tooMany()) return; if (data.length === 1) socket.send(data); else if (data.length > 8) { const guest = room.guests.get(data.toString('latin1', 0, 8)); if (open(guest)) guest.send(data.subarray(8)); } });
    socket.on('close', () => {
      if (room.host !== socket) return;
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
  if (!room.guests.has(id) && room.guests.size >= MOST_GUESTS) { socket.close(4013, 'full'); return; }
  room.guests.get(id)?.close(4010, 'replaced');
  room.guests.set(id, socket);
  const from = Buffer.from(id, 'latin1');
  socket.on('message', (data) => { if (!tooMany() && open(room.host)) room.host.send(Buffer.concat([from, data])); });
  socket.on('close', () => { if (room.guests.get(id) === socket) room.guests.delete(id); });
});

export default server;
