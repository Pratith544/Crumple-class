import { describe, expect, it } from 'vitest';
import { Bot, type BotLevel } from '../src/game/bot';
import { REPEAT, SecondTry, startFrom } from '../src/game/secondtry';
import { Timeline } from '../src/game/timeline';
import { HostMatch } from '../src/net/match';
import { whatIfs } from '../src/game/whatif';
import { cos, metres, sin, TURN } from '../src/sim/maths';
import { inputsAt, Recorder, verify } from '../src/sim/replay';
import { CLASSROOM, LAB, ROOMS, solid, standable } from '../src/sim/room';
import { step, type GameEvent } from '../src/sim/step';
import { Button, createWorld, DUSTER, ERASER, FLASK, fingerprint, IDLE, matchLength, PAPER, PEN, PENCIL, REWARD, RULES, SUPPLIES, TICKS, type Input } from '../src/sim/world';

function playMatch(seed: number, levels: BotLevel[]) {
  const w = createWorld(seed, levels.length);
  const bots = levels.map((level, i) => new Bot(seed * 10 + i, i, level));
  const recorder = new Recorder(seed, levels.length);
  const events: GameEvent[] = [];
  while (!w.over) {
    const inputs = bots.map((b) => b.think(w));
    events.push(...step(w, inputs));
    recorder.add(inputs, w);
  }
  return { w, events, replay: recorder.replay };
}

/** Two players facing each other in the open space at the back, two metres apart unless told otherwise. */
function duel(apart = 2) {
  const w = createWorld(1, 2);
  Object.assign(w.players[0], { x: metres(8), y: metres(4), yaw: 0, shield: 0 });
  Object.assign(w.players[1], { x: metres(8 + apart), y: metres(4), yaw: TURN / 2, shield: 0 });
  const press = (buttons: number, more: Partial<Input> = {}): Input => ({ ...IDLE, buttons, ...more });
  const rest: Input = { ...IDLE, yaw: TURN / 2 };
  return { w, press, rest };
}

describe('replays', () => {
  const matches = Array.from({ length: 60 }, (_, i) => playMatch(i * 7919 + 1, ['normal', 'normal', 'hard', 'easy']));

  it('60 four-player matches replay exactly, even after being saved as text', () => {
    for (const { replay } of matches) expect(verify(JSON.parse(JSON.stringify(replay)))).toEqual({ exact: true });
  });

  it('makes for a lively match', () => {
    const count = (pick: (e: GameEvent) => boolean) => matches.reduce((sum, m) => sum + m.events.filter(pick).length, 0) / matches.length;
    const stats = {
      seconds: Math.round(matches.reduce((s, m) => s + m.w.tick / 60, 0) / matches.length),
      outs: count((e) => e.type === 'out'), bats: count((e) => e.type === 'bat'), lunches: count((e) => e.type === 'lunch'),
      byCause: [0, 1, 2, 3, 4].map((how) => +count((e) => e.type === 'out' && e.how === how).toFixed(1)),
      wins: [0, 1, 2, 3].map((i) => matches.filter((m) => m.w.winner === i).length),
    };
    expect(stats.outs).toBeGreaterThan(8);
    expect(stats.wins[2]).toBeGreaterThan(stats.wins[3]);
    for (const outs of stats.byCause) expect(outs).toBeGreaterThan(0);
  });

  it('notices one changed input', () => {
    const { replay } = matches[0];
    const changed = { ...replay, inputs: [...replay.inputs] };
    changed.inputs[300 * 16 + 1] += 900;
    expect(verify(changed).exact).toBe(false);
    expect(inputsAt(replay, 5)).toHaveLength(4);
  });
});

describe('the rooms', () => {
  it('are picked by the number of players', () => {
    expect([2, 4, 6, 7, 10].map((n) => ROOMS[createWorld(1, n).room].name)).toEqual(['Classroom', 'Classroom', 'Classroom', 'Science lab', 'Science lab']);
    expect(createWorld(1, 10).players).toHaveLength(10);
  });
  it.each([CLASSROOM, LAB])('$name has clear places, all joined up', (room) => {
    const places = [...room.spawns, ...room.lunch];
    for (const s of places) expect(standable(room, s.x, s.y, RULES.radius + metres(0.05))).toBe(true);
    // Walk everywhere from the first place, in steps of a quarter of a metre.
    const cell = metres(0.25);
    const key = (x: number, y: number) => `${Math.round(x / cell)},${Math.round(y / cell)}`;
    const seen = new Set([key(room.spawns[0].x, room.spawns[0].y)]);
    const queue = [...seen];
    for (const at of queue) {
      const [c, r] = at.split(',').map(Number);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = `${c + dc},${r + dr}`;
        if (!seen.has(next) && standable(room, (c + dc) * cell, (r + dr) * cell, RULES.radius)) { seen.add(next); queue.push(next); }
      }
    }
    for (const s of places) expect(seen.has(key(s.x, s.y))).toBe(true);
  });
  it.each([CLASSROOM, LAB])('$name is the same on both sides', (room) => {
    for (let x = 0; x <= room.width / 2; x += 9000) for (let y = 0; y < room.depth; y += 9000)
      expect(solid(room, x + 1, y + 1, metres(0.3), 0)).toBe(solid(room, room.width - x - 1, y + 1, metres(0.3), 0));
  });
  it.each([4, 10])('never let %i players into furniture or walls, and keep whole numbers', (n) => {
    const w = createWorld(3, n);
    const bots = w.players.map((_, i) => new Bot(i, i, 'hard'));
    while (!w.over) {
      step(w, bots.map((b) => b.think(w)));
      for (const p of w.players) expect(standable(ROOMS[w.room], p.x, p.y, RULES.radius) && Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
      for (const f of w.flying) expect([f.x, f.y, f.z, f.vx, f.vy, f.vz].every(Number.isInteger)).toBe(true);
    }
  });
});

describe('supplies', () => {
  it('has a correct angle table', () => {
    for (let a = 0; a < TURN; a += 77) {
      expect(Math.abs(sin(a) - 16384 * Math.sin((a / TURN) * 2 * Math.PI))).toBeLessThan(2);
      expect(Math.abs(cos(a) - 16384 * Math.cos((a / TURN) * 2 * Math.PI))).toBeLessThan(2);
    }
  });

  it('pencil: ten leads, then it must be sharpened', () => {
    const { w, press, rest } = duel(3);
    w.players[1].x = metres(1.2); // out of the way
    let thrown = 0;
    for (let i = 0; i < 115; i++) thrown += step(w, [press(Button.throw), rest]).filter((e) => e.type === 'throw').length;
    expect(thrown).toBe(10);
    expect(w.players[0].reload[PENCIL]).toBeGreaterThan(0);
    for (let i = 0; i < SUPPLIES[PENCIL].reload; i++) step(w, [IDLE, rest]);
    expect(w.players[0].ammo[PENCIL]).toBe(10);
  });

  it('every thrown supply can hit someone in front', () => {
    for (const slot of [PENCIL, PAPER, ERASER, PEN]) {
      const { w, press, rest } = duel();
      const events: GameEvent[] = [];
      for (let i = 0; i < 100; i++) events.push(...step(w, [press(i < 20 ? Button.throw : 0, { slot }), rest]));
      expect(events.some((e) => e.type === 'hit' && e.who === 1 && e.how === slot), SUPPLIES[slot].name).toBe(true);
    }
  });

  it('fountain pen: takes 75 in one shot up close, less from further away, and must be pumped each time', () => {
    const shot = (gap: number) => {
      const { w, press, rest } = duel(gap);
      const events: GameEvent[] = [];
      for (let i = 0; i < 60; i++) events.push(...step(w, [press(i > 14 ? Button.throw : 0, { slot: PEN, pitch: -500 }), rest]));
      expect(events.filter((e) => e.type === 'throw')).toHaveLength(1);
      expect(events.filter((e) => e.type === 'hit').length).toBeLessThanOrEqual(1); // one hit, however many blobs
      return 100 - w.players[1].hp;
    };
    expect(shot(0.8)).toBe(75);
    expect(shot(2)).toBe(75);
    expect(shot(3)).toBe(75);
    const [middle, far] = [shot(5), shot(6.4)];
    expect(middle).toBeLessThan(75); expect(middle).toBeGreaterThan(30); expect(far).toBeLessThanOrEqual(middle); expect(far).toBeGreaterThan(10);
    const { w, press, rest } = duel(3);
    w.players[1].x = metres(1.2);
    const at: number[] = [];
    for (let i = 0; i < 200; i++) if (step(w, [press(Button.throw, { slot: PEN }), rest]).some((e) => e.type === 'throw')) at.push(i);
    expect((at[1] - at[0]) / 60).toBeCloseTo(1.1, 1);
  });

  it('eraser bounces off the wall', () => {
    const { w, press, rest } = duel();
    Object.assign(w.players[0], { x: metres(2), y: metres(5.8) });
    const events: GameEvent[] = [];
    for (let i = 0; i < 60; i++) events.push(...step(w, [press(i < 20 ? Button.throw : 0, { slot: ERASER, yaw: TURN / 2 }), rest]));
    expect(events.filter((e) => e.type === 'bounce').length).toBeGreaterThan(0);
  });

  it('ruler: hits once a swing, pushes back, and does not reach across the room', () => {
    const near = duel(1.2);
    const hits = Array.from({ length: 9 }, () => step(near.w, [near.press(Button.ruler), near.rest])).flat().filter((e) => e.type === 'hit');
    expect(hits).toHaveLength(1);
    expect(near.w.players[1].x).toBeGreaterThan(metres(9.2));
    const far = duel(3);
    expect(Array.from({ length: 9 }, () => step(far.w, [far.press(Button.ruler), far.rest])).flat().some((e) => e.type === 'hit')).toBe(false);
  });

  it('ruler bats a paper ball back at whoever threw it', () => {
    const { w, press, rest } = duel(5);
    const events: GameEvent[] = [];
    for (let i = 0; i < 120; i++) {
      const close = w.flying.some((f) => f.owner === 0 && Math.abs(f.x - w.players[1].x) < metres(1.6));
      events.push(...step(w, [press(i < 14 ? Button.throw : 0, { slot: PAPER, pitch: 500 }), { ...rest, buttons: close ? Button.ruler : 0, pitch: 500 }]));
    }
    expect(events.some((e) => e.type === 'bat' && e.who === 1)).toBe(true);
    expect(events.some((e) => e.type === 'hit' && e.who === 0 && e.by === 1)).toBe(true);
  });

  it('crouching behind a desk blocks a straight throw', () => {
    const { w, press, rest } = duel();
    Object.assign(w.players[0], { x: metres(3.7), y: metres(1) });
    Object.assign(w.players[1], { x: metres(3.7), y: metres(4.95) });
    const everHit = (buttons: number) => {
      const ready = structuredClone(w);
      for (let i = 0; i < 12; i++) step(ready, [IDLE, { ...rest, buttons }]);
      return [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000].some((down) => {
        const copy = structuredClone(ready);
        return Array.from({ length: 40 }, () => step(copy, [press(Button.throw, { yaw: TURN / 4, pitch: -down }), { ...rest, buttons }])).flat().some((e) => e.type === 'hit');
      });
    };
    expect(everHit(Button.crouch)).toBe(false);
    expect(everHit(0)).toBe(true);
  });

  it('gives a different fingerprint when anything changes', () => {
    const a = createWorld(3, 2);
    const b = createWorld(3, 2);
    expect(fingerprint(a)).toBe(fingerprint(b));
    b.players[0].yaw++;
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });
});

describe('walking', () => {
  it('goes exactly the way a thumb stick points, and slower when it is pushed less', () => {
    const go = (stick: number) => { const { w } = duel(3); const p = w.players[0]; const from = { x: p.x, y: p.y }; for (let i = 0; i < 30; i++) step(w, [{ ...IDLE, stick }, IDLE]); return [p.x - from.x, p.y - from.y]; };
    const [ax, ay] = go(3 * 64 + 5); // 28 degrees to the right of ahead
    expect((Math.atan2(ay, ax) * 180) / Math.PI).toBeCloseTo(28.1, 0);
    const [sx, sy] = go(64 + 5);
    expect(Math.hypot(sx, sy) / Math.hypot(ax, ay)).toBeCloseTo(0.41, 1);
  });
  it('steers you round the corner of a desk', () => {
    const w = createWorld(1, 2);
    Object.assign(w.players[1], { x: metres(16), y: metres(12) });
    // Straight at a desk that ends at 5.0 m, with half a shoulder in its way
    Object.assign(w.players[0], { x: metres(5.2), y: metres(5.15), yaw: 0 });
    for (let i = 0; i < 60; i++) step(w, [{ ...IDLE, buttons: Button.forward }, IDLE]);
    expect(w.players[0].x).toBeGreaterThan(metres(7.5));
  });
});

describe('smoke', () => {
  /** Player 0 is in the smoke, player 1 made it, and player 2 is far away. */
  function smoky(at = 9) {
    const w = createWorld(1, 3);
    w.players.forEach((p, i) => Object.assign(p, { shield: 0, x: metres([at, 9, 16.8][i]), y: metres([3.2, 11.9, 11.8][i]) }));
    w.clouds.push({ x: metres(9), y: metres(3.2), kind: DUSTER, owner: 1, left: RULES.smoke.ticks });
    return w;
  }
  it('covers about a quarter of each map', () => {
    for (const r of ROOMS) expect((Math.PI * r.smoke ** 2) / (r.width * r.depth)).toBeCloseTo(0.25, 1);
  });
  it('stops you throwing for three seconds, and half a second more', () => {
    const w = smoky();
    const thrown: number[] = [];
    for (let i = 1; i <= 240; i++) if (step(w, [{ ...IDLE, buttons: Button.throw }]).some((e) => e.type === 'throw' && e.who === 0)) thrown.push(i);
    expect(thrown[0]).toBeLessThanOrEqual(2); // before it has spread
    expect(thrown.find((t) => t > 20)! / 60).toBeCloseTo(3.5, 1);
  });
  it('lets go half a second after you get out, and never bothers the thrower or people far away', () => {
    const w = smoky();
    for (let i = 0; i < 40; i++) step(w, []);
    expect(w.players.map((p) => p.cough > 0)).toEqual([true, false, false]);
    Object.assign(w.players[0], { x: metres(1.2), y: metres(11.8) });
    for (let i = 0; i < 28; i++) step(w, []);
    expect(w.players[0].cough).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) step(w, []);
    expect(w.players[0].cough).toBe(0);
    Object.assign(w.players[1], { x: metres(9), y: metres(3.2) });
    step(w, []);
    expect(w.players[1].cough).toBe(0);
  });
  it('starts where the duster or flask lands, not where it would roll to', () => {
    for (const players of [4, 8]) {
      const w = createWorld(1, players);
      const middle = players > 6 ? 13 : 9;
      w.players.forEach((p, i) => Object.assign(p, { shield: 0, x: metres(1 + i * 0.7), y: metres(12) }));
      Object.assign(w.players[0], { x: metres(middle - 4.5), y: metres(3.1) });
      w.players[0].ammo[REWARD] = 1;
      let at: number | null = null;
      for (let i = 0; i < 90 && at === null; i++) {
        const burst = step(w, [{ buttons: i === 20 ? Button.throw : 0, yaw: 0, pitch: -3000, slot: REWARD }]).find((e) => e.type === 'burst');
        if (burst?.type === 'burst') at = burst.x / metres(1);
      }
      expect(at).not.toBeNull();
      expect(Math.abs(at! - middle)).toBeLessThan(1.6);
      expect(w.clouds).toHaveLength(1);
    }
  });
  it('still lets you use the ruler', () => {
    const w = smoky();
    for (let i = 0; i < 40; i++) step(w, []);
    expect(step(w, [{ ...IDLE, buttons: Button.ruler }]).some((e) => e.type === 'swing')).toBe(true);
  });
});

describe('timeline', () => {
  it('reaches any moment exactly, whichever way you jump', () => {
    const { replay } = playMatch(21, ['normal', 'easy', 'hard', 'normal']);
    const line = new Timeline(replay).grow();
    expect(line.verdict).toEqual({ exact: true });
    const straight = createWorld(replay.seed, replay.players);
    const real = new Map<number, number>();
    while (!straight.over) { real.set(straight.tick, fingerprint(straight)); step(straight, inputsAt(replay, straight.tick)); }
    for (const tick of [line.length - 1, 0, 299, 300, 301, 2000, 17, 1999]) expect(fingerprint(line.at(tick))).toBe(real.get(tick));
    expect(fingerprint(line.at(1e9))).toBe(fingerprint(straight));
    line.at(300).players[0].hp = 1; // a copy: changing it must not change the timeline
    expect(fingerprint(line.at(300))).toBe(real.get(300));
    const outs = line.marks.filter((m) => m.type === 'out');
    expect(outs.length).toBeGreaterThan(0);
    for (const m of outs) {
      expect(line.at(m.tick - 1).players[m.who].out).toBeLessThanOrEqual(1); // still standing, or just coming back
      expect(line.at(m.tick).players[m.who].out).toBeGreaterThanOrEqual(RULES.outTicks - 1);
    }
  });
});

describe('a second try', () => {
  const { replay } = playMatch(33, ['normal', 'hard', 'easy', 'normal']);
  const line = new Timeline(replay).grow();
  const doing = (tick: number, who: number) => inputsAt(replay, tick)[who];

  it('goes exactly like the real match for as long as you do the same', () => {
    // From just after someone was crumpled, so that nothing is hit in the first moments
    const from = startFrom(line, 700, 0);
    const again = new SecondTry(line, from, 0, 'normal');
    for (let i = 0; i < 200 && again.copying; i++) { again.advance(doing(again.world.tick, 0)); expect(fingerprint(again.world)).toBe(fingerprint(again.real)); }
    expect(again.world.tick).toBeGreaterThan(from);
  });

  it('is a new future once you do something else, and an exact replay of its own that can be taken over again', () => {
    const first = new SecondTry(line, startFrom(line, 900, 2), 2, 'normal');
    const me = new Bot(77, 2, 'hard');
    while (!first.world.over) first.advance(me.think(first.world));
    expect(first.copying).toBe(false);
    expect(fingerprint(first.world)).not.toBe(fingerprint(first.real));
    const second = new Timeline(first.recorder.replay).grow();
    expect(second.verdict).toEqual({ exact: true });
    expect(fingerprint(second.at(first.from))).toBe(fingerprint(line.at(first.from))); // the same past
    const third = new SecondTry(second, startFrom(second, 1500, 1), 1, 'easy');
    while (!third.world.over) third.advance(IDLE);
    expect(verify(third.recorder.replay)).toEqual({ exact: true });
    expect(new Timeline(replay).grow().verdict).toEqual({ exact: true }); // the real match has not changed
  });

  it('others repeat their moves for four seconds at most, and never starts while you are crumpled', () => {
    const t = new SecondTry(line, 600, 0, 'normal');
    let steps = 0;
    while (t.copying) { t.advance(IDLE); steps++; }
    expect(steps).toBeLessThanOrEqual(REPEAT + 1);
    for (let who = 0; who < 4; who++) for (let tick = 0; tick < line.length; tick += 37) {
      const from = startFrom(line, tick, who);
      expect(from).toBeLessThanOrEqual(tick);
      expect(from === 0 || line.at(from).players[who].out === 0).toBe(true);
    }
  });
});

describe('the bell', () => {
  it('is the only thing that ends a match, however many are crumpled', () => {
    for (const players of [2, 4, 10]) for (const seconds of [60, 150, 300]) {
      const w = createWorld(7, players, seconds);
      w.players[0].score = 40; // the first to 10 used to win on the spot
      const still = Array.from({ length: players }, () => IDLE);
      while (!w.over && w.tick < 30_000) step(w, still);
      expect(w.tick).toBe(seconds * TICKS);
      expect(w.winner).toBe(0);
    }
  });
  it('leaves nobody the winner when two have the most', () => {
    const w = createWorld(7, 3, 60);
    w.players[1].score = w.players[2].score = 5;
    while (!w.over) step(w, [IDLE, IDLE, IDLE]);
    expect(w.winner).toBe(-1);
  });
  it('rings at the right moment in a replay and in a second try of it', () => {
    const cast = Array.from({ length: 3 }, (_, i) => ({ name: `P${i}`, look: i, bot: true }));
    const host = new HostMatch(77, cast, 'hard', 90);
    while (!host.world.over) host.advance(IDLE);
    const line = new Timeline(host.recorder.replay).grow();
    expect(line.verdict).toEqual({ exact: true });
    expect(line.length).toBe(90 * TICKS);
    const again = new SecondTry(line, startFrom(line, 40 * TICKS, 0), 0, 'normal');
    while (!again.world.over) again.advance(IDLE);
    expect(again.world.tick).toBe(90 * TICKS);
    expect(verify(again.recorder.replay)).toEqual({ exact: true });
  });
  it('can only be set between one and five minutes', () => {
    expect([60, 150, 300].map(matchLength)).toEqual([60, 150, 300]);
    expect([0, -5, 1e9, 299, NaN, Infinity, '90', null, undefined, {}].map(matchLength)).toEqual([60, 60, 300, 300, 180, 180, 180, 180, 180, 180]);
  });
});

describe('what if', () => {
  it('suggests up to three moments that can really be played, for all kinds of matches', () => {
    for (let seed = 50; seed < 58; seed++) {
      const { replay, w } = playMatch(seed, ['easy', 'normal', 'hard', 'normal']);
      const line = new Timeline(replay).grow();
      const cast = w.players.map((_, i) => ({ name: `P${i}`, look: i, bot: i > 0 }));
      for (let me = 0; me < 4; me++) {
        const list = whatIfs(line, cast, me);
        expect(list.length).toBeGreaterThan(0);
        expect(list.length).toBeLessThanOrEqual(3);
        for (const { tick, who, ask, why } of list) {
          expect(ask + why).not.toMatch(/undefined|NaN/);
          if (why.startsWith('Last with')) expect(w.players[who].score).toBe(Math.min(...w.players.map((p) => p.score)));
          const from = startFrom(line, tick, who);
          expect(line.length - from).toBeGreaterThanOrEqual(TICKS);
          expect(line.at(from).players[who].out).toBe(0);
        }
        expect(new Set(list.map((l) => l.ask)).size).toBe(list.length);
        // Someone who came in late is not asked about what a bot did in their place
        for (const l of whatIfs(line, cast, me, 4000)) if (l.who === me) expect(l.tick).toBeGreaterThanOrEqual(4000);
        // The first is about you, not about someone else, whenever you were crumpled at all
        if (line.marks.some((m) => m.type === 'out' && m.who === me && m.tick > 300 && m.tick < line.length - 600)) expect(list[0].who).toBe(me);
      }
    }
  });
});

describe('fair fights', () => {
  it.each([PENCIL, PAPER, ERASER])('supply %i gets over a desk and hits the head of someone ducking behind it', (slot) => {
    // The desk is 3.9 to 4.6 m deep and 0.78 m high. From here you see the top of their head.
    const lands = Array.from({ length: 40 }, (_, k) => -5200 + k * 100).some((pitch) => {
      const w = createWorld(1, 2);
      Object.assign(w.players[0], { x: metres(3.9), y: metres(2.8), yaw: 16384, slot, shield: 0 });
      Object.assign(w.players[1], { x: metres(3.9), y: metres(5.4), yaw: 49152, crouch: 9, shield: 0 });
      let hit = false;
      for (let i = 0; i < 40; i++) hit ||= step(w, [{ ...IDLE, yaw: 16384, pitch, slot, buttons: i === 0 ? Button.throw : 0 }, { ...IDLE, yaw: 49152, buttons: Button.crouch }]).some((e) => e.type === 'hit' && e.who === 1);
      return hit;
    });
    expect(lands).toBe(true);
  });
  it('lets the ruler reach someone ducking right behind a desk', () => {
    for (const ducker of [1]) {
      const w = createWorld(1, 2);
      Object.assign(w.players[0], { x: metres(3.9), y: metres(3.55), yaw: 16384, shield: 0, crouch: ducker === 0 ? 9 : 0 });
      Object.assign(w.players[1], { x: metres(3.9), y: metres(4.95), yaw: 49152, shield: 0, crouch: ducker === 1 ? 9 : 0 });
      const duck = (i: number) => (ducker === i ? Button.crouch : 0);
      const events = Array.from({ length: 5 }, () => step(w, [{ ...IDLE, yaw: 16384, buttons: Button.ruler | duck(0) }, { ...IDLE, yaw: 49152, buttons: duck(1) }])).flat();
      expect(events.some((e) => e.type === 'hit' && e.who === 1)).toBe(true);
    }
  });
  it('never stops you at a stool, which you cannot see at your feet', () => {
    const w = createWorld(1, 2);
    Object.assign(w.players[0], { x: metres(3.69), y: metres(5.9), yaw: 49152 });
    Object.assign(w.players[1], { x: metres(16), y: metres(12) });
    for (let i = 0; i < 12; i++) step(w, [{ ...IDLE, yaw: 49152, buttons: Button.forward }, IDLE]);
    expect(w.players[0].y).toBeLessThan(metres(5.4));
  });
});

describe('a streak', () => {
  /** Crumples player 1 with the ruler, `times` times, without ever being hit. */
  function streak(players: number, times: number) {
    const w = createWorld(1, players);
    const events: GameEvent[] = [];
    w.players.slice(2).forEach((p, i) => Object.assign(p, { x: metres(1), y: metres(9 + i * 0.7) }));
    for (let n = 0; n < times; n++) {
      Object.assign(w.players[0], { x: metres(8), y: metres(players > 6 ? 5.4 : 4), yaw: 0, shield: 0, wait: 0, swing: 0 });
      Object.assign(w.players[1], { x: metres(9), y: metres(players > 6 ? 5.4 : 4), hp: 1, out: 0, shield: 0 });
      events.push(...step(w, [{ ...IDLE, buttons: Button.ruler }]));
    }
    return { w, rewards: events.filter((e) => e.type === 'reward') };
  }
  it('of five earns a duster in the classroom and a flask in the lab', () => {
    expect(streak(4, 4).rewards).toHaveLength(0);
    expect(streak(4, 4).w.players[0].ammo[REWARD]).toBe(0);
    expect(streak(4, 5).rewards).toEqual([{ type: 'reward', who: 0, kind: DUSTER, streak: 5 }]);
    expect(streak(8, 5).rewards).toEqual([{ type: 'reward', who: 0, kind: FLASK, streak: 5 }]);
    expect(streak(8, 10).w.players[0].ammo[REWARD]).toBe(2);
  });
  it('starts again when you are crumpled, but you keep a reward you have not thrown', () => {
    const { w } = streak(4, 6);
    Object.assign(w.players[1], { x: metres(9), y: metres(4), yaw: TURN / 2, hp: 100, out: 0, shield: 0, wait: 0 });
    Object.assign(w.players[0], { hp: 1, shield: 0, swing: 0 });
    step(w, [IDLE, { ...IDLE, yaw: TURN / 2, buttons: Button.ruler }]);
    expect(w.players[0].out).toBeGreaterThan(0);
    expect(w.players[0].streak).toBe(0);
    for (let i = 0; i < RULES.outTicks; i++) step(w, []);
    expect(w.players[0].ammo[REWARD]).toBe(1);
  });
  it('cannot be thrown before it is earned, or reloaded', () => {
    const { w } = duel(3);
    for (let i = 0; i < 40; i++) step(w, [{ ...IDLE, slot: REWARD, buttons: Button.throw | Button.reload }]);
    expect(w.flying.every((f) => f.kind === PENCIL)).toBe(true);
    expect(w.players[0].ammo[REWARD]).toBe(0);
  });
  it.each([[4, DUSTER], [8, FLASK]])('with %i players goes off among them, but not through a shelf', (players, kind) => {
    const w = createWorld(1, players);
    w.players.forEach((p, i) => Object.assign(p, { x: metres(1.2 + i * 0.7), y: metres(players > 6 ? 16.2 : 12.4), shield: 0 }));
    const y = players > 6 ? 6.0 : 3.2;
    Object.assign(w.players[0], { x: metres(7), y: metres(y), yaw: 0 });
    Object.assign(w.players[1], { x: metres(11.5), y: metres(y) });
    Object.assign(w.players[2], { x: metres(12.6), y: metres(y) });
    w.players[0].ammo[REWARD] = 1;
    const events: GameEvent[] = [];
    for (let i = 0; i < 200; i++) events.push(...step(w, [{ ...IDLE, slot: REWARD, pitch: 700, buttons: i > 20 ? Button.throw : 0 }]));
    const bursts = events.filter((e) => e.type === 'burst');
    expect(bursts).toHaveLength(1);
    expect(bursts[0]).toMatchObject({ kind });
    expect(new Set(events.flatMap((e) => (e.type === 'hit' && e.how === kind ? [e.who] : [])))).toEqual(new Set([1, 2]));
    expect(w.players[3].hp).toBe(100);
  });
});
