import { connect, type AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { WebSocket as Socket } from 'ws';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Aim, nearest, pointing } from '../src/game/aim';
import { Bot } from '../src/game/bot';
import { BOT_NAMES, castFor, cleanName, type Member } from '../src/game/cast';
import { GuestMatch, HostMatch, stepsFrom } from '../src/net/match';
import { type Before, Room, type RoomEvents } from '../src/net/room';
import { readLast } from '../src/net/last';
import { packPresses, packSteps, readPresses, readSteps, WIRE } from '../src/net/wire';
import { shouldTopUp } from '../src/game/topup';
import { M, metres } from '../src/sim/maths';
import { RULES_VERSION, verify } from '../src/sim/replay';
import { step } from '../src/sim/step';
import { Button, createWorld, fingerprint, IDLE, RULES, TICKS, type Input } from '../src/sim/world';
import { facing } from '../src/game/timeline';
// @ts-expect-error plain JavaScript, because Vercel runs it as it is
import relay from '../api/ws.js';

/** Plays a whole online match on a pretend network. `delay` gives the steps a message takes to arrive. */
function online(seed: number, guests: number, delay: () => number, total = 4) {
  const people = Array.from({ length: guests + 1 }, (_, i) => ({ name: `P${i}`, look: i }));
  const cast = castFor(people, total);
  const host = new HostMatch(seed, cast, 'normal');
  const sides = Array.from({ length: guests }, (_, i) => ({ match: new GuestMatch(seed, cast.length, i + 1), brain: new Bot(seed + 90 + i, i + 1, 'normal'), owed: 0, last: [0, 0] }));
  const hostBrain = new Bot(seed + 80, 0, 'normal');
  const post: { at: number; run: () => void }[] = [];
  let now = 0;
  let sent = 0;
  let wrong = 0;
  let looks = 0;
  // Messages on one connection never overtake each other.
  const send = (line: number[], way: number, run: () => void) => { line[way] = Math.max(line[way], now + delay()); post.push({ at: line[way], run }); };
  for (; now < 14_000 && !(host.world.over && sides.every((s) => s.match.agreed.over)); now++) {
    host.advance(hostBrain.think(host.world));
    if (now % 2 === 1 || host.world.over) {
      const count = host.world.tick - sent;
      if (count > 0) {
        const steps = stepsFrom(host.recorder, sent, count);
        const from = sent;
        sides.forEach((s, i) => { const bytes = packSteps(from, steps, host.margin(i + 1)); send(s.last, 0, () => { const m = readSteps(bytes); s.match.receive(m.from, m.steps, m.margin); }); });
        sent = host.world.tick;
      }
    }
    for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= now) post.splice(i, 1).forEach((p) => p.run());
    sides.forEach((s, i) => {
      s.match.catchUp();
      s.owed += s.match.pace(1 / 60);
      while (s.owed >= 1) {
        s.owed--;
        const tick = s.match.world.tick;
        const input: Input = s.brain.think(s.match.world);
        s.match.advance(input);
        if (s.match.world.tick === tick) continue;
        const bytes = packPresses(tick, [input]);
        send(s.last, 1, () => { const m = readPresses(bytes); host.take(i + 1, m.from, m.inputs); });
      }
      if (now > 300 && !host.world.over) { looks++; if (host.margin(i + 1) < 0) wrong++; }
    });
  }
  return { host, sides, late: wrong / Math.max(1, looks) };
}
const uneven = (from: number, to: number) => { let n = 7; return () => { n = (n * 16807) % 2147483647; return from + (n % (to - from + 1)); }; };

describe('an online match', () => {
  it('is the same match for everyone, with a replay that proves it', () => {
    for (const [seed, guests, delay, total] of [[1, 1, uneven(2, 2), 4], [2, 3, uneven(3, 6), 4], [3, 2, uneven(8, 14), 4], [4, 3, uneven(1, 20), 4], [5, 9, uneven(2, 9), 10]] as const) {
      const { host, sides, late } = online(seed, guests, delay, total);
      expect(host.world.players).toHaveLength(total);
      expect(host.world.over).toBe(true);
      for (const s of sides) {
        expect(fingerprint(s.match.agreed)).toBe(fingerprint(host.world));
        expect(s.match.recorder.replay).toEqual(host.recorder.replay);
        expect(verify(s.match.recorder.replay)).toEqual({ exact: true });
      }
      // Guests settle on being just early enough, so their presses nearly always count.
      expect(late).toBeLessThan(0.05);
    }
  }, 60_000);

  it('shows a guest almost exactly where they really are', () => {
    const cast = castFor([{ name: 'A', look: 0 }, { name: 'B', look: 1 }], 2);
    const host = new HostMatch(5, cast, 'easy');
    const guest = new GuestMatch(5, 2, 1);
    const walk: Input = { buttons: 1, yaw: 40960, pitch: 0, slot: 0 };
    const seen: number[] = [];
    const real: number[] = [];
    for (let i = 0; i < 6; i++) { guest.advance(walk); host.take(1, i, [walk]); }
    for (let i = 0; i < 60; i++) {
      const at = guest.world.tick; guest.advance(walk); host.take(1, at, [walk]); seen[guest.world.tick] = guest.world.players[1].x;
      host.advance({ buttons: 0, yaw: 0, pitch: 0, slot: 0 }); real[host.world.tick] = host.world.players[1].x;
      if (i % 5 === 4) { const from = guest.agreed.tick; guest.receive(from, stepsFrom(host.recorder, from, host.world.tick - from), 3); guest.catchUp(); }
    }
    for (let t = 10; t < 60; t++) expect(Math.abs(seen[t] - real[t])).toBeLessThan(M / 100);
  });

  it('shows other people moving about as smoothly as they really do', () => {
    const cast = castFor([{ name: 'A', look: 0 }, { name: 'B', look: 1 }], 2);
    const host = new HostMatch(3, cast, 'easy');
    const guest = new GuestMatch(3, 2, 1);
    const delay = uneven(2, 4); // about 100 ms there and back
    const still: Input = { buttons: 0, yaw: 0, pitch: 0, slot: 0 };
    // Changes direction and turns all the time, the way people do.
    const wander = (t: number): Input => ({ ...still, buttons: [1, 9, 8, 0, 4, 5, 1, 2][Math.floor(t / 23) % 8], yaw: Math.round(8000 * Math.sin(t / 31) + 5000 * Math.sin(t / 13)) & 65535 });
    const post: { at: number; run: () => void }[] = [];
    const real: number[][] = [];
    const shown: number[][] = [];
    let owed = 0;
    for (let now = 0; now < 1500; now++) {
      host.advance(wander(now));
      real.push([host.world.players[0].x, host.world.players[0].y]);
      const from = host.world.tick - 1;
      const [steps, margin] = [stepsFrom(host.recorder, from, 1), host.margin(1)];
      post.push({ at: now + delay(), run: () => guest.receive(from, steps, margin) });
      for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= now) post.splice(i, 1)[0].run();
      guest.catchUp();
      for (owed += guest.pace(1 / 60); owed >= 1; owed--) { const t = guest.world.tick; guest.advance(still); post.push({ at: now + delay(), run: () => host.take(1, t, [still]) }); }
      guest.smooth(1 / 60);
      const [a, b, s] = [guest.previous.players[0], guest.world.players[0], guest.slide[0]];
      shown.push([a.x + (b.x - a.x) * owed + s.x, a.y + (b.y - a.y) * owed + s.y]);
    }
    const jolts = (path: number[][]) => path.slice(200, -2).map((_, k) => Math.hypot(...[0, 1].map((n) => path[k + 202][n] - 2 * path[k + 201][n] + path[k + 200][n])) / M);
    const typical = (path: number[][]) => Math.sqrt(jolts(path).reduce((sum, j) => sum + j * j, 0) / jolts(path).length);
    expect(typical(shown)).toBeLessThan(typical(real) * 1.7);
    expect(Math.max(...jolts(shown))).toBeLessThan(0.2); // and never a visible jump
  });

  it('fills in lost steps, stops guessing when nothing comes, and hands a place to a bot', () => {
    const cast = castFor([{ name: 'A', look: 0 }, { name: 'B', look: 1 }], 3);
    const host = new HostMatch(9, cast, 'normal');
    const guest = new GuestMatch(9, 3, 1);
    const still: Input = { buttons: 0, yaw: 0, pitch: 0, slot: 0 };
    for (let i = 0; i < 200; i++) { host.advance(still); guest.advance(still); }
    expect(guest.waiting).toBe(true);
    guest.receive(100, stepsFrom(host.recorder, 100, 100), 0);
    guest.catchUp();
    expect(guest.agreed.tick).toBe(0);
    expect(guest.gap).toBe(0);
    guest.receive(0, stepsFrom(host.recorder, 0, 100), 0);
    guest.catchUp();
    expect(guest.agreed.tick).toBe(200);
    host.handToBot(1);
    const before = host.world.players[1].x;
    for (let i = 0; i < 240; i++) host.advance(still);
    expect(host.world.players[1].x).not.toBe(before);
    expect(verify(host.recorder.replay)).toEqual({ exact: true });
  });
});

describe('a guest', () => {
  const start = (players: number) => {
    const cast = Array.from({ length: players }, (_, i) => ({ name: `P${i}`, look: i, bot: i > 1 }));
    return { host: new HostMatch(5, cast, 'hard', 60), guest: new GuestMatch(5, players, 1, 60) };
  };
  it('notices when its match goes differently from the host’s', () => {
    for (const broken of [false, true]) {
      const { host, guest } = start(3);
      if (broken) guest.agreed.players[2].hp = 50;
      for (let t = 0; t < 600; t++) {
        host.advance(IDLE);
        // The steps and the number to compare with arrive between two pictures, before the guest has played them
        guest.receive(t, stepsFrom(host.recorder, t, 1), 2);
        if (host.world.tick % TICKS === 0) guest.check(host.recorder.replay.checks.length - 1, fingerprint(host.world));
        guest.advance(IDLE);
        guest.catchUp();
      }
      expect(guest.drifted).toBe(broken);
    }
  });
  it('knows that the very last steps are missing', () => {
    const { host, guest } = start(2);
    for (let t = 0; t < 60 * TICKS; t++) { host.advance(IDLE); if (t < 60 * TICKS - 10) guest.receive(t, stepsFrom(host.recorder, t, 1), 2); guest.advance(IDLE); guest.catchUp(); }
    for (let i = 0; i < 100; i++) guest.advance(IDLE);
    expect([host.world.over, guest.agreed.over, guest.stuck]).toEqual([true, false, true]);
    guest.receive(guest.agreed.tick, stepsFrom(host.recorder, guest.agreed.tick, 10), 2);
    guest.catchUp();
    expect([guest.agreed.over, guest.stuck]).toEqual([true, false]);
  });
});

describe('auto reload', () => {
  it('tops up when it is calm, and waits longer in the middle of a fight', () => {
    const w = createWorld(1, 2);
    const [me, other] = w.players;
    Object.assign(me, { x: metres(8), y: metres(4), yaw: 0 });
    Object.assign(other, { x: metres(6), y: metres(4) }); // behind me
    expect(shouldTopUp(w, 0, 999)).toBe(false); // full
    me.ammo[0] = 9;
    expect(shouldTopUp(w, 0, 10)).toBe(false); // only just threw
    expect(shouldTopUp(w, 0, 60)).toBe(true);
    other.x = metres(10); // now in front of me
    expect(shouldTopUp(w, 0, 60)).toBe(false);
    expect(shouldTopUp(w, 0, 130)).toBe(true);
    other.out = 50;
    expect(shouldTopUp(w, 0, 60)).toBe(true);
    me.reload[0] = 5;
    expect(shouldTopUp(w, 0, 60)).toBe(false); // already reloading
  });
});

describe('aim help on a phone', () => {
  const at = (distance: number, side: number) => {
    const w = createWorld(1, 2);
    Object.assign(w.players[0], { x: metres(5), y: metres(3.2) });
    Object.assign(w.players[1], { x: metres(5 + distance), y: metres(3.2 + side), shield: 0 });
    return w;
  };
  it('looks much further to the side for someone close', () => {
    expect(nearest(at(6, 1.6), 0, 0, 0, 0)).toBeNull();
    expect(nearest(at(1.6, 0.9), 0, 0, 0, 0)!.right).toBeGreaterThan(0);
  });
  it('sends a throw to where someone is walking, so that it hits them', () => {
    let tried = 0;
    for (const slot of [0, 1, 2]) for (const way of [-1, 0, 1]) for (const distance of [2.5, 5, 7.5]) {
      const crumpled = (level: 'off' | 'normal' | 'strong') => {
        const w = at(distance, 0);
        w.players[1].vy = way * RULES.walk;
        w.players[0].slot = slot; // already in your hand
        const aim = new Aim(); aim.level = level;
        // The cross is exactly on them. They keep walking sideways.
        const still: Input = { buttons: 0, yaw: 0, pitch: 0, slot };
        let hit = false;
        let blocked = false;
        for (let i = 0; i < 40 && !hit; i++) { const { y } = w.players[1]; hit = step(w, [i === 0 ? aim.bend(w, 0, { ...still, buttons: Button.throw }) : still, { ...still, buttons: way < 0 ? Button.left : way > 0 ? Button.right : 0 }]).some((e) => e.type === 'hit' && e.who === 1) || hit; blocked ||= !hit && Math.abs(w.players[1].y - y) < Math.abs(way) * RULES.walk * 0.9; }
        // Someone who is stopped by a desk was not where they were heading
        return hit ? 'hit' : blocked ? 'blocked' : 'missed';
      };
      expect([slot, way, distance, crumpled('strong')]).not.toEqual([slot, way, distance, 'missed']);
      expect([slot, way, distance, crumpled('normal')]).not.toEqual([slot, way, distance, 'missed']);
      if (way !== 0 && crumpled('normal') === 'hit' && crumpled('off') !== 'hit') tried++;
    }
    // Without the help, the same throws miss
    expect(tried).toBeGreaterThan(5);
  });
  it('leaves the presses alone when it is off, when nobody is near the cross, and when nothing can be thrown', () => {
    const press: Input = { buttons: Button.throw, yaw: 0, pitch: 0, slot: 1 };
    const aim = new Aim();
    expect(aim.bend(at(6, 1.2), 0, press)).toEqual(press);
    expect(aim.bend(at(6, 0.4), 0, press)).not.toEqual(press);
    expect(aim.bend(at(6, 0.4), 0, { ...press, buttons: 0 })).toEqual({ ...press, buttons: 0 });
    const empty = at(6, 0.4); empty.players[0].ammo[1] = 0;
    expect(aim.bend(empty, 0, press)).toEqual(press);
    aim.level = 'off';
    expect(aim.bend(at(6, 0.4), 0, press)).toEqual(press);
  });
  it('does not make the picture jerk in a replay', () => {
    const inputs = [0, 100, 200, 2300, 400, 500, 600, 700].flatMap((yaw) => [0, yaw, 0, 0, 0]);
    const replay = { version: 1, seed: 1, players: 1, seconds: 180, inputs, checks: [] };
    for (let tick = 3; tick < 7; tick++) for (const part of [0, 0.5, 1]) expect(Math.abs(facing(replay, tick, 0, part).yaw - (tick - 2 + part) * 100)).toBeLessThanOrEqual(100);
  });
  it('knows when the cross is on someone', () => {
    expect(pointing(at(4, 0), 0, 0, 0)).toBe(true);
    expect(pointing(at(4, 1), 0, 0, 0)).toBe(false);
    expect(pointing(at(4, 0), 0, 0, 3000)).toBe(false);
  });
});

describe('coming into a match that is on', () => {
  it('takes over from a bot, catches up, and ends with the same match and an exact replay', () => {
    const cast = castFor([{ name: 'A', look: 0 }], 2);
    const host = new HostMatch(11, cast, 'normal');
    const brain = new Bot(5, 0, 'normal');
    for (let i = 0; i < 2500; i++) host.advance(brain.think(host.world));
    host.handToPerson(1);
    expect(host.margin(1)).toBe(127); // nothing to go by yet
    const guest = new GuestMatch(11, 2, 1);
    const mine = new Bot(6, 1, 'normal');
    const post: { at: number; run: () => void }[] = [];
    const sendSteps = (now: number, from: number, count: number) => { const [steps, margin] = [stepsFrom(host.recorder, from, count), host.margin(1)]; post.push({ at: now + 3, run: () => guest.receive(from, steps, margin) }); };
    let owed = 0; let asked = -99; let late = 0; let looks = 0;
    for (let now = 0; now < 12_000 && !guest.agreed.over; now++) {
      const from = host.world.tick;
      host.advance(brain.think(host.world));
      if (host.world.tick > from) sendSteps(now, from, 1);
      for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= now) post.splice(i, 1)[0].run();
      if (guest.gap !== null && now - asked > 12) { const at = guest.agreed.tick; asked = now; post.push({ at: now + 3, run: () => sendSteps(now + 3, at, Math.min(1000, host.world.tick - at)) }); }
      guest.catchUp();
      for (owed += guest.pace(1 / 60); owed >= 1; owed--) { const t = guest.world.tick; const input = mine.think(guest.world); guest.advance(input); if (guest.world.tick > t) post.push({ at: now + 3, run: () => host.take(1, t, [input]) }); }
      if (now === 120) expect(host.world.tick - guest.agreed.tick).toBeLessThan(10);
      if (now > 400 && !host.world.over) { looks++; if (host.margin(1) < 0) late++; }
    }
    expect(guest.agreed.over).toBe(true);
    expect(fingerprint(guest.agreed)).toBe(fingerprint(host.world));
    expect(verify(guest.recorder.replay)).toEqual({ exact: true });
    expect(late / Math.max(1, looks)).toBeLessThan(0.05);
  }, 30_000);
});

describe('the host', () => {
  it('is not confused by a late message from the match before', () => {
    const host = new HostMatch(5, castFor([{ name: 'A', look: 0 }, { name: 'B', look: 1 }], 4), 'normal');
    const still: Input = { buttons: 0, yaw: 0, pitch: 0, slot: 0 };
    host.take(1, 6000, [still]);
    for (let i = 0; i < 300; i++) { host.take(1, i + 2, [still]); host.advance(still); }
    expect(host.margin(1)).toBeLessThan(5);
  });
});

describe('names', () => {
  it('are different for everyone, and short', () => {
    for (let i = 0; i < 200; i++) {
      const cast = castFor([{ name: 'Sam', look: 2 }, { name: 'Sam', look: 2 }], 10);
      expect(new Set(cast.map((c) => c.name)).size).toBe(10);
      expect(cast.filter((c) => c.bot)).toHaveLength(8);
    }
    expect(new Set(BOT_NAMES).size).toBe(BOT_NAMES.length);
    for (const n of BOT_NAMES) expect(n.length).toBeLessThanOrEqual(20);
    expect(cleanName('  a\u202e\n b  ')).toBe('a b');
    expect(cleanName('x'.repeat(99))).toHaveLength(16);
    expect(cleanName(null)).toBe('');
  });
});

describe('a class through the relay', () => {
  let address = '';
  beforeAll(async () => { await new Promise<void>((done) => (relay as Server).listen(0, '127.0.0.1', done)); address = `ws://127.0.0.1:${((relay as Server).address() as AddressInfo).port}/api/ws`; });
  afterAll(() => { (relay as Server).closeAllConnections(); (relay as Server).close(); });

  const until = async (test: () => boolean, what: string) => { for (let i = 0; i < 200; i++) { if (test()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`Waited too long: ${what}`); };
  const nothing: RoomEvents = { change() {}, start() {}, steps() {}, check() {}, presses() {}, need() {}, left() {}, seat: () => 0, renamed() {}, benched() {}, inherit() {}, moved() {} };

  it('lets friends in, starts a match, carries it, and notices who leaves', async () => {
    const heard: { place: number; from: number }[] = [];
    const left: number[] = [];
    const host = new Room(true, '', { name: 'Hosty', look: 0 }, { ...nothing, presses: (place, from) => heard.push({ place, from }), left: (p) => left.push(p) }, 'relay', address);
    await until(() => host.view().state === 'open', 'the class to open');
    const starts: { cast: Member[]; me: number }[] = [];
    const got: number[] = [];
    const join = (name: string) => new Room(false, host.code, { name, look: 3 }, { ...nothing, start: (_m, _s, cast, me) => starts.push({ cast, me }), steps: (from) => got.push(from), inherit: () => heirs.push(name) }, 'relay', address);
    const heirs: string[] = [];
    const a = join('Ana');
    await until(() => host.view().people.length === 2, 'Ana');
    const b = join('Bo');
    await until(() => host.view().people.length === 3 && b.view().state === 'open', 'Bo');
    expect(b.view().people.map((p) => [p.name, p.you, p.host])).toEqual([['Hosty', false, true], ['Ana', false, false], ['Bo', true, false]]);

    host.begin(42, castFor(host.players, 4));
    await until(() => starts.length === 2, 'the start');
    expect(starts.map((s) => s.me).sort()).toEqual([1, 2]);
    expect(starts[0].cast.map((c) => c.name).slice(0, 3)).toEqual(['Hosty', 'Ana', 'Bo']);
    const press: Input = { buttons: 17, yaw: 65535, pitch: -15000, slot: 3 };
    a.sendPresses(120, [press]);
    await until(() => heard.length > 0, 'the presses');
    expect(heard[0]).toEqual({ place: 1, from: 120 });
    for (const place of host.places) host.sendSteps(place, packSteps(7, [[press, press, press, press]], 2));
    await until(() => got.length === 2, 'the steps');

    // Too late for this match, so they wait for the next one.
    const late = join('Late');
    await until(() => late.view().state === 'open', 'Late');
    expect(late.view().playing).toBe(true);
    expect(starts).toHaveLength(2);
    a.leave();
    await until(() => left.length === 1, 'Ana leaving');
    expect(left).toEqual([1]);
    host.leave();
    // The first of those who are left gets the class, and the others go to them
    await until(() => heirs.length === 1 && [b, late].filter((r) => r.view().state === 'joining').length === 1, 'someone to get the class');
    b.leave(); late.leave();
  }, 20_000);

  it('lets the others carry on when the host leaves, and the old host back in as a guest', async () => {
    const news: string[] = [];
    const rooms: Room[] = [];
    // What the game does with these two events
    const person = (name: string, code: string, hosting: boolean, before: Before = { id: `${name}00000000`.toLowerCase().slice(0, 8) }): Room => {
      const room: Room = new Room(hosting, code, { name, look: 1 }, {
        ...nothing,
        inherit: (n) => { news.push(`${name}: ${n}`); room.leave(); person(name, code, true, { ...before, bots: 1 }); },
        moved: () => { room.leave(true); person(name, code, false, before); },
      }, 'relay', address, before);
      rooms.push(room);
      return room;
    };
    const now = (name: string) => rooms.filter((r) => r.view().people.some((p) => p.you && p.name === name)).pop()!.view();
    const first = person('Hosty', '', true);
    await until(() => first.view().state === 'open', 'the class');
    person('Asha', first.code, false);
    await until(() => first.view().people.length === 2, 'Asha');
    person('Ravi', first.code, false);
    await until(() => first.view().people.length === 3 && now('Asha').people.length === 3 && now('Ravi').people.length === 3, 'both to know each other');
    first.leave();
    await until(() => now('Asha').hosting && now('Asha').people.length === 2 && now('Ravi').people.find((p) => p.host)?.name === 'Asha', 'Asha to be the host');
    expect(news).toEqual(['Asha: Hosty left, so this is your class now.']);
    expect(now('Asha').code).toBe(first.code);
    expect(now('Asha').bots).toBe(1);
    person('Hosty', first.code, true); // the page was only reloaded, and still thinks it is the host
    await until(() => now('Asha').people.length === 3 && !now('Hosty').hosting && now('Hosty').state === 'open', 'Hosty to be back');
    rooms.forEach((r) => r.leave());
  }, 25_000);

  it('keeps the class while the host is away, and lets only its people take over', async () => {
    let moved = 0;
    const host = new Room(true, '', { name: 'H', look: 0 }, { ...nothing, moved: () => { moved++; host.leave(true); } }, 'relay', address, { id: 'hosthost' });
    await until(() => host.view().state === 'open', 'the class');
    const guest = new Room(false, host.code, { name: 'G', look: 1 }, nothing, 'relay', address, { id: 'guestgue' });
    await until(() => host.view().people.length === 2, 'the guest');
    // The host's phone sleeps: nothing is sent, but the connection stays
    const inside = host as unknown as { clock: ReturnType<typeof setInterval>; hear: unknown };
    clearInterval(inside.clock);
    inside.hear = () => {};
    await until(() => guest.view().away, 'the guest to notice');
    await new Promise((r) => setTimeout(r, 13_000)); // this used to be the end of the class
    expect(guest.view().state).toBe('open');
    const stranger = new Room(true, host.code, { name: 'S', look: 2 }, nothing, 'relay', address, { id: 'stranger' });
    await new Promise((r) => setTimeout(r, 2500));
    expect(stranger.view().state).toBe('joining');
    stranger.leave(true);
    guest.leave(true);
    const next = new Room(true, host.code, { name: 'G', look: 1 }, nothing, 'relay', address, { id: 'guestgue' });
    await until(() => next.view().state === 'open' && moved === 1, 'the guest to carry on');
    next.leave();
  }, 30_000);

  it('opens a locked door for people who were already in', async () => {
    const left: number[] = [];
    const host = new Room(true, '', { name: 'H', look: 0 }, { ...nothing, left: (p) => left.push(p) }, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    const guest = new Room(false, host.code, { name: 'G', look: 1 }, nothing, 'relay', address, { id: 'guestgue' });
    await until(() => host.view().people.length === 2, 'the guest');
    host.lock(true);
    guest.leave(); // reloads the page
    await until(() => host.view().people.length === 1, 'the guest to be gone');
    const again = new Room(false, host.code, { name: 'G', look: 1 }, nothing, 'relay', address, { id: 'guestgue' });
    const stranger = new Room(false, host.code, { name: 'S', look: 1 }, nothing, 'relay', address, { id: 'stranger' });
    await until(() => again.view().state === 'open' && stranger.view().state === 'closed', 'only the guest to get in');
    expect(stranger.view().final).toBe(true);
    again.leave(); host.leave();
  }, 15_000);

  it('remembers the class for half an hour, and nothing that makes no sense', () => {
    const now = 1e12;
    expect(readLast(JSON.stringify({ code: 'ABCDE', hosting: true, at: now - 60_000 }), now)).toEqual({ code: 'ABCDE', hosting: true, at: now - 60_000 });
    for (const text of [null, '', '7', '{"code":"ABC"}', JSON.stringify({ code: 'ABCDE', at: now - 31 * 60_000 }), JSON.stringify({ code: '<b>AB', at: now })]) expect(readLast(text, now)).toBeNull();
  });

  it('gets through a dropped connection', async () => {
    const host = new Room(true, '', { name: 'H', look: 0 }, nothing, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    const guest = new Room(false, host.code, { name: 'G', look: 1 }, nothing, 'relay', address);
    await until(() => guest.view().state === 'open', 'the guest');
    (guest as unknown as { socket: WebSocket }).socket.close();
    (host as unknown as { socket: WebSocket }).socket.close();
    await new Promise((r) => setTimeout(r, 6000));
    expect(guest.view().state).toBe('open');
    expect(host.view().people).toHaveLength(2);
    host.setUp('hard', 4);
    await until(() => guest.view().level === 'hard', 'news after the drop');
    host.leave(); guest.leave();
  }, 30_000);

  it('gives the place of someone who vanished to somebody new', async () => {
    const open: Socket[] = [];
    const go = (role: string, id: string) => new Promise<{ socket: Socket; closed: () => number }>((done) => {
      const socket = new Socket(`${address}?role=${role}&class=GHOST&id=${id}`);
      let code = 0;
      socket.on('close', (c) => { code = c; });
      socket.on('open', () => setTimeout(() => done({ socket, closed: () => code }), 80));
      open.push(socket);
    });
    await go('host', 'hosthost');
    const guests = [];
    for (let i = 0; i < 9; i++) guests.push(await go('guest', `person0${i}`));
    expect((await go('guest', 'toomany0')).closed()).toBe(4013);
    const real = Date.now;
    const later = vi.spyOn(Date, 'now').mockImplementation(() => real() + 20_000);
    try {
      for (const g of guests.slice(1)) g.socket.send(Buffer.from([0, 1]));
      await new Promise((r) => setTimeout(r, 100));
      expect((await go('guest', 'somebody')).closed()).toBe(0);
      expect(guests.map((g) => g.closed() !== 0)).toEqual([true, ...Array(8).fill(false)]);
    } finally { later.mockRestore(); open.forEach((s) => s.close()); }
  }, 15_000);

  it('removes the person whose name was on the button, even if the list has just changed', async () => {
    const host = new Room(true, '', { name: 'H', look: 0 }, nothing, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    const names = () => host.view().people.map((p) => p.name);
    const guests = [];
    for (const name of ['A', 'B', 'C']) { guests.push(new Room(false, host.code, { name, look: 1 }, nothing, 'relay', address)); await until(() => names().includes(name), name); }
    guests[0].leave();
    await until(() => names().length === 3, 'A leaving');
    host.remove(2, 'B'); // B was second when the button was drawn, and now that is C
    expect(names()).toEqual(['H', 'C']);
    host.remove(3, 'A');
    expect(names()).toEqual(['H', 'C']);
    host.leave(); guests.forEach((g) => g.leave());
  }, 15_000);

  it('keeps the number of bots when people come and go', async () => {
    const host = new Room(true, '', { name: 'H', look: 0 }, nothing, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    host.setUp('easy', 0);
    expect([host.view().total, host.view().bots]).toEqual([1, 0]);
    const join = () => new Room(false, host.code, { name: 'G', look: 1 }, nothing, 'relay', address);
    const first = join();
    await until(() => host.view().people.length === 2 && first.view().state === 'open', 'a friend');
    expect([host.view().total, host.view().bots, first.view().bots]).toEqual([2, 0, 0]);
    first.leave();
    await until(() => host.view().people.length === 1, 'the friend leaving');
    expect(host.view().bots).toBe(0); // this used to become 1, and the bot then had the friend's place
    const again = join();
    await until(() => host.view().people.length === 2, 'the friend coming back');
    expect([host.view().total, host.view().bots]).toEqual([2, 0]);
    expect(castFor(host.players, host.total).every((c) => !c.bot)).toBe(true);
    host.leave(); again.leave();
  }, 20_000);

  it('tells everyone how long the match is, and keeps it when the host changes', async () => {
    const host = new Room(true, '', { name: 'H', look: 0 }, nothing, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    let told = 0;
    let kept = 0;
    const guest: Room = new Room(false, host.code, { name: 'G', look: 1 }, { ...nothing, start: (_m, _s, _c, _me, seconds) => { told = seconds; }, inherit: () => { kept = guest.view().seconds; } }, 'relay', address);
    await until(() => host.view().people.length === 2, 'the guest');
    host.setUp('easy', 0, 270);
    await until(() => guest.view().seconds === 270, 'the new length');
    host.setUp('normal', 1); // changing something else leaves it alone
    expect(host.view().seconds).toBe(270);
    host.setUp('normal', 0, 9999);
    expect(host.view().seconds).toBe(300);
    host.begin(1, castFor(host.players, 2));
    await until(() => told === 300, 'the match');
    host.leave();
    await until(() => kept === 300, 'the guest to get the class');
    guest.leave();
  }, 15_000);

  it('changes to a fresh connection during a long match without missing anything', async () => {
    const got: number[] = [];
    const host = new Room(true, '', { name: 'H', look: 0 }, nothing, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    const guest = new Room(false, host.code, { name: 'G', look: 1 }, { ...nothing, steps: (from) => got.push(from) }, 'relay', address);
    await until(() => host.view().people.length === 2, 'the guest');
    host.begin(1, castFor(host.players, 2));
    let sent = 0;
    const clock = setInterval(() => host.sendSteps(1, packSteps(sent++, [[IDLE, IDLE]], 5)), 20);
    const [h, g] = [host, guest] as unknown as { socketBorn: number; socketTried: number; socket: WebSocket }[];
    const old = [h.socket, g.socket];
    for (const r of [h, g]) { r.socketBorn -= 240_000; r.socketTried -= 240_000; }
    await until(() => h.socket !== old[0] && g.socket !== old[1] && old.every((s) => s.readyState === 3), 'both to change');
    await new Promise((r) => setTimeout(r, 500));
    clearInterval(clock);
    await new Promise((r) => setTimeout(r, 200));
    expect(sent - new Set(got).size).toBeLessThanOrEqual(3);
    expect(host.view().people).toHaveLength(2);
    guest.leave(); host.leave();
  }, 15_000);

  it('shows two people with the same long name, and their ghosts, as different people everywhere', async () => {
    const name = 'Abcdefghijklmnop';
    const host = new Room(true, '', { name, look: 0 }, nothing, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    let seen: string[] = []; let ghost = '';
    const guest = new Room(false, host.code, { name, look: 1 }, { ...nothing, start: (_m, _s, cast) => { seen = cast.map((c) => c.name); }, renamed: (_p, m) => { ghost = m.name; } }, 'relay', address);
    await until(() => host.view().people.length === 2, 'the guest');
    host.begin(3, castFor(host.players, 2));
    await until(() => seen.length === 2, 'the start');
    expect(seen).toEqual([name, `${name} 2`]);
    host.rename(1, { name: `${name} 2’s ghost`, look: 1, bot: true });
    await until(() => ghost !== '', 'the ghost');
    expect(ghost).toBe(`${name} 2’s ghost`);
    host.leave(); guest.leave();
  }, 20_000);

  it('gives someone who comes in during a match the place of a bot', async () => {
    const taken: string[] = [];
    let free = 1;
    const cast = castFor([{ name: 'H', look: 0 }], 2);
    const host: Room = new Room(true, '', { name: 'H', look: 0 }, { ...nothing, seat: (p) => { taken.push(p.name); const place = free; free = 0; if (place) host.rename(place, { ...p, bot: false }); return place; }, left: () => { free = 1; } }, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    host.begin(7, cast);
    const starts: { who: string; cast: Member[]; me: number }[] = [];
    const join = (name: string) => new Room(false, host.code, { name, look: 4 }, { ...nothing, start: (_m, _s, c, me) => starts.push({ who: name, cast: c, me }) }, 'relay', address);
    const ana = join('Ana');
    await until(() => starts.length === 1, 'Ana getting a place');
    expect(starts[0]).toMatchObject({ who: 'Ana', me: 1, cast: [{ name: 'H' }, { name: 'Ana', bot: false, look: 4 }] });
    const bo = join('Bo'); // no place left, so Bo waits
    await until(() => bo.view().state === 'open', 'Bo');
    expect(starts).toHaveLength(1);
    ana.leave(); // now there is one
    await until(() => starts.length === 2, 'Bo getting a place');
    expect(starts[1]).toMatchObject({ who: 'Bo', me: 1 });
    host.leave(); bo.leave();
  }, 20_000);

  it('lets the host take someone out, and lock the door', async () => {
    const left: number[] = [];
    const host = new Room(true, '', { name: 'H', look: 0 }, { ...nothing, left: (p) => left.push(p) }, 'relay', address);
    await until(() => host.view().state === 'open', 'the class');
    const join = (name: string) => new Room(false, host.code, { name, look: 1 }, nothing, 'relay', address);
    const [good, bad] = [join('Good'), join('Bad')];
    await until(() => host.view().people.length === 3, 'both');
    host.begin(1, castFor(host.players, 3));
    const n = host.view().people.findIndex((p) => p.name === 'Bad');
    host.remove(n);
    await until(() => bad.view().state === 'closed', 'Bad being told');
    expect(bad.view().problem).toMatch(/took you out/);
    expect(left).toEqual([n]);
    host.lock(true);
    const late = join('Late');
    await until(() => late.view().state === 'closed', 'Late being turned away');
    expect(late.view().problem).toMatch(/locked/);
    expect(good.view().state).toBe('open');
    expect(host.view().people.map((p) => p.name)).toEqual(['H', 'Good']);
    host.leave(); good.leave();
  }, 20_000);

  it('survives any junk that other people send', async () => {
    let n = 5; const r = (k: number) => { n = (n * 48271) % 2147483647; return n % k; };
    const odd = [null, -1, 0, 1, 1e300, 4294967295, 'x'.repeat(5000), '\u202eevil', {}, [], [null], [{ name: {} }], true, '<img src=x onerror=alert(1)>', { name: 7, look: -3, bot: 'yes' }];
    const kinds = ['hello', 'ping', 'pong', 'need', 'who', 'no', 'class', 'start', 'check', 'renamed', 'toString', '__proto__'];
    const junk = () => {
      if (r(3) === 0) return Uint8Array.from({ length: 1 + r(90) }, (_, i) => (i === 0 ? r(4) : r(256)));
      const m: Record<string, unknown> = { t: kinds[r(kinds.length)] };
      for (const k of ['name', 'look', 'wire', 'rules', 'at', 'match', 'from', 'why', 'people', 'total', 'level', 'playing', 'seed', 'cast', 'place', 'index', 'value', 'member']) if (r(2)) m[k] = odd[r(odd.length)];
      const text = new TextEncoder().encode(JSON.stringify(m)); const out = new Uint8Array(text.length + 1); out.set(text, 1); return out;
    };
    const cast = castFor([{ name: 'A', look: 0 }, { name: 'B', look: 1 }], 2);
    const match = new HostMatch(1, cast, 'easy');
    const game = new GuestMatch(1, 2, 1);
    const seen: { cast: Member[]; seed: number; me: number }[] = [];
    const events: RoomEvents = { ...nothing, presses: (_, from, inputs) => match.take(1, from, inputs), start: (_m, seed, c, me) => { seen.push({ cast: c, seed, me }); new GuestMatch(seed, c.length, me); }, steps: (from, steps, margin) => game.receive(from, steps, margin), check: (i, v) => game.check(i, v), renamed: (_, m) => seen.push({ cast: [m], seed: 0, me: 0 }) };
    type Inside = { hear(id: string, link: object, b: Uint8Array): void; hearHost(link: object, b: Uint8Array): void; state: string } & Pick<Room, 'view' | 'begin' | 'leave'>;
    const [host, guest] = [true, false].map((hosting) => new Room(hosting, 'ABCDE', { name: 'Me', look: 0 }, events, 'direct') as unknown as Inside);
    let sent = 0;
    const link = () => ({ relayed: false, ready: true, heard: 0, send: () => { sent++; }, close() {} });
    const hello = new TextEncoder().encode('\0' + JSON.stringify({ t: 'hello', wire: WIRE, rules: RULES_VERSION, name: 'B', look: 1 }));
    host.hear('abcdefgh', link(), hello);
    host.begin(1, cast);
    for (let i = 0; i < 20_000; i++) {
      host.hear(['abcdefgh', 'zzzzzzz1'][r(2)], link(), junk());
      if (host.view().people.length < 2) host.hear('abcdefgh', link(), hello);
      guest.state = 'open'; guest.hearHost(link(), junk());
      if (i % 50 === 0) { match.advance({ buttons: r(256), yaw: r(65536), pitch: 0, slot: 0 }); game.catchUp(); }
    }
    expect(sent).toBeGreaterThan(0);
    for (const w of [match.world, game.agreed]) for (const p of w.players) expect([p.x, p.y, p.hp, p.yaw, p.pitch].every(Number.isInteger)).toBe(true);
    for (const m of [...seen.flatMap((s) => s.cast), ...host.view().people, ...guest.view().people]) {
      expect([...m.name].length).toBeLessThanOrEqual(26);
      expect(m.name).not.toMatch(/[\u0000-\u001f\u202a-\u202e]/);
      expect(Number.isInteger(m.look) && m.look >= 0 && m.look < 10).toBe(true);
    }
    // The same connection shouting is not listened to for long.
    const loud = link(); sent = 0;
    for (let i = 0; i < 5000; i++) host.hear('zzzzzzz1', loud, new TextEncoder().encode('\0{"t":"ping"}'));
    expect(sent).toBeLessThan(600);
    host.leave(); guest.leave();
  }, 40_000);

  it('keeps the relay running, whatever strangers do to it', async () => {
    const port = Number(new URL(address).port);
    const strange = (path: string, bytes?: number[]) => new Promise<void>((done) => {
      const s = connect(port, '127.0.0.1');
      s.on('error', () => {}); s.on('close', () => done());
      s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
      if (bytes) s.write(Buffer.from(bytes));
      setTimeout(() => s.destroy(), 150);
    });
    await strange('//');
    await strange('/api/ws?class=bad', [255, 255, 1, 2, 3, 4]); // each of these used to stop the whole relay
    await strange('/api/ws?role=host&class=JUNKY&id=abcdefgh', [0x81, 0xfe, 1]);
    const open = (role: string, code: string, id: string, localAddress = '127.0.0.1') => new Promise<{ s: Socket; code: () => number }>((done) => {
      let closed = 0;
      const s = new Socket(`${address}?role=${role}&class=${code}&id=${id}`, { localAddress });
      s.on('error', () => {}); s.on('close', (c) => { closed = c; done({ s, code: () => closed }); }); s.on('open', () => setTimeout(() => done({ s, code: () => closed }), 25));
    });
    const letters = (n: number) => 'QX' + String.fromCharCode(65 + (n % 26), 65 + Math.floor(n / 26), 65);
    const greedy = await Promise.all(Array.from({ length: 90 }, (_, i) => open('host', letters(i), 'greedy' + String(i).padStart(2, '0'), '127.0.0.9')));
    expect(greedy.filter((g) => g.code() === 0).length).toBe(20);
    const other = await open('host', 'FINEE', 'someone1', '127.0.0.8');
    expect(other.code()).toBe(0); // someone else can still open a class
    let got = 0; other.s.on('message', (d: Buffer) => { got += d.length; });
    const flood = await open('guest', 'FINEE', 'flooder1', '127.0.0.9');
    for (let i = 0; i < 300; i++) if (flood.s.readyState === 1) flood.s.send(Buffer.alloc(1500));
    await until(() => flood.code() !== 0, 'the flood being cut off');
    expect(flood.code()).toBe(4029);
    expect(got).toBeLessThan(80_000);
    [...greedy, other].forEach((g) => g.s.terminate());
  }, 30_000);

  it('turns away strangers', async () => {
    const codes = await Promise.all(['role=guest&class=ZZZZZ&id=abcdefgh', 'role=host&class=bad&id=abcdefgh', 'role=host&class=ABCDE&id=x'].map((q) =>
      new Promise<number>((done) => { const s = new WebSocket(`${address}?${q}`); s.onclose = (e) => done(e.code); })));
    expect(codes).toEqual([4004, 4000, 4000]);
  });
});
