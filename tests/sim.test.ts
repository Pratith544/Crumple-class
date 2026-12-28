import { describe, expect, it } from 'vitest';
import { Bot, type BotLevel } from '../src/game/bot';
import { cos, metres, sin, TURN } from '../src/sim/maths';
import { inputsAt, Recorder, verify } from '../src/sim/replay';
import { LUNCH_SPOTS, ROOM, solid, SPAWNS, standable } from '../src/sim/room';
import { step, type GameEvent } from '../src/sim/step';
import { Button, createWorld, ERASER, fingerprint, IDLE, PAPER, PENCIL, RULES, SHARPENER, SUPPLIES, type Input } from '../src/sim/world';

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

describe('the room', () => {
  it('has clear spawn and lunch spots', () => {
    for (const s of [...SPAWNS, ...LUNCH_SPOTS]) expect(standable(s.x, s.y, RULES.radius + metres(0.05))).toBe(true);
  });
  it('is the same on both sides', () => {
    for (let x = 0; x <= ROOM.width / 2; x += 9000) for (let y = 0; y < ROOM.depth; y += 9000)
      expect(solid(x + 1, y + 1, metres(0.3), 0)).toBe(solid(ROOM.width - x - 1, y + 1, metres(0.3), 0));
  });
  it('never lets anyone into furniture or walls, and keeps whole numbers', () => {
    const w = createWorld(3, 4);
    const bots = [0, 1, 2, 3].map((i) => new Bot(i, i, 'hard'));
    while (!w.over) {
      step(w, bots.map((b) => b.think(w)));
      for (const p of w.players) expect(standable(p.x, p.y, RULES.radius) && Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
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
    for (const slot of [PENCIL, PAPER, ERASER, SHARPENER]) {
      const { w, press, rest } = duel();
      const events: GameEvent[] = [];
      for (let i = 0; i < 100; i++) events.push(...step(w, [press(i < 20 ? Button.throw : 0, { slot }), rest]));
      expect(events.some((e) => e.type === 'hit' && e.who === 1 && e.how === slot), SUPPLIES[slot].name).toBe(true);
    }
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
