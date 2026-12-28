import { along, below, cos, metres, nextRandom, sin } from './maths';
import { clear, ROOMS, solid, standable } from './room';
import {
  Button, ERASER, eyeOf, fullBelt, heightOf, IDLE, kindOf, PENCIL, REWARD, RULER, RULES, SHARPENER, SLOTS, SUPPLIES,
  type Cause, type Flying, type Input, type Kind, type Player, type World,
} from './world';

/** Things that happened in a step, for sound and effects. The rules never read them. */
export type GameEvent =
  | { type: 'throw'; who: number; kind: Kind }
  | { type: 'reload'; who: number; kind: Kind }
  | { type: 'swing'; who: number }
  | { type: 'land'; kind: Kind; x: number; y: number; z: number; axis: 0 | 1 | 2; id: number }
  | { type: 'bounce'; kind: Kind; x: number; y: number; z: number }
  | { type: 'burst'; kind: Kind; x: number; y: number; z: number }
  | { type: 'bat'; who: number; x: number; y: number; z: number }
  | { type: 'hit'; who: number; by: number; how: Cause; damage: number; head: boolean; x: number; y: number; z: number }
  | { type: 'shielded'; who: number; by: number; x: number; y: number; z: number }
  | { type: 'out'; who: number; by: number; how: Cause; x: number; y: number }
  | { type: 'reward'; who: number; kind: Kind; streak: number }
  | { type: 'back'; who: number; x: number; y: number }
  | { type: 'lunch'; who: number; x: number; y: number }
  | { type: 'over' };

/** Moves the world forward by exactly one step (1/60 second). */
export function step(w: World, inputs: readonly Input[]): GameEvent[] {
  const events: GameEvent[] = [];
  if (w.over) return events;
  w.tick++;
  w.players.forEach((p, i) => stepPlayer(w, p, i, inputs[i] ?? IDLE, events));
  w.flying = w.flying.filter((f) => stepFlying(w, f, events));
  stepLunch(w, events);
  const top = Math.max(...w.players.map((p) => p.score));
  if (top >= ROOMS[w.room].win || w.tick >= RULES.matchTicks) {
    w.over = true;
    const leaders = w.players.flatMap((p, i) => (p.score === top ? [i] : []));
    w.winner = leaders.length === 1 ? leaders[0] : -1;
    events.push({ type: 'over' });
  }
  return events;
}

function stepPlayer(w: World, p: Player, who: number, input: Input, events: GameEvent[]) {
  if (p.out > 0) {
    if (--p.out === 0) comeBack(w, p, who, events);
    return;
  }
  const on = (button: number) => (input.buttons & button) !== 0;
  p.yaw = input.yaw & 65535;
  p.pitch = Math.max(-RULES.maxPitch, Math.min(RULES.maxPitch, input.pitch));
  if (p.wait > 0) p.wait--;
  if (p.shield > 0) p.shield--;
  if (p.swing > 0) p.swing--;
  p.crouch = on(Button.crouch) ? Math.min(RULES.crouchSteps, p.crouch + 1) : Math.max(0, p.crouch - 1);

  walk(w, p, who, input);

  // Switching stops a reload, except the sharpener, which refills by itself.
  if (input.slot !== p.slot && input.slot >= 0 && input.slot < SLOTS && (input.slot !== REWARD || p.ammo[REWARD] > 0)) {
    if (p.slot !== SHARPENER) p.reload[p.slot] = 0;
    p.slot = input.slot;
    p.wait = Math.max(p.wait, 12);
  }
  p.reload.forEach((left, slot) => {
    if (left === 0) return;
    p.reload[slot] = left - 1;
    if (left === 1) p.ammo[slot] = SUPPLIES[slot].amount;
  });

  const { slot } = p;
  const kind = kindOf(w, slot);
  const supply = SUPPLIES[kind];
  const wantsReload = on(Button.reload) && p.ammo[slot] < supply.amount;
  if (supply.reload > 0 && p.reload[slot] === 0 && (wantsReload || p.ammo[slot] === 0)) {
    p.reload[slot] = supply.reload;
    events.push({ type: 'reload', who, kind });
  }

  if (on(Button.ruler) && p.swing === 0 && p.wait === 0) {
    p.swing = RULES.ruler.active;
    p.struck = false;
    p.wait = RULES.ruler.wait;
    p.shield = 0;
    if (kind !== SHARPENER) p.reload[slot] = 0;
    events.push({ type: 'swing', who });
  }
  if (p.swing > 0) swingRuler(w, p, who, events);

  if (on(Button.throw) && p.wait === 0 && p.reload[slot] === 0 && p.ammo[slot] > 0) {
    p.ammo[slot]--;
    p.wait = supply.wait;
    p.shield = 0;
    const flat = along(supply.speed, cos(p.pitch));
    // It starts at the eye, so it goes where the cross points and never begins behind a wall.
    w.flying.push({
      id: w.nextId++, kind, owner: who, x: p.x, y: p.y, z: eyeOf(p),
      vx: along(flat, cos(p.yaw)), vy: along(flat, sin(p.yaw)), vz: along(supply.speed, sin(p.pitch)),
      bounces: supply.bounces, life: supply.life, loose: false,
    });
    events.push({ type: 'throw', who, kind });
  }
}

const toward = (from: number, to: number) => (Math.abs(to - from) < 5 ? to : from + Math.trunc((to - from) / 5));

const STICK_SPEED = [0, 420, 730, 1024]; // out of 1024
const SLIP = metres(0.03);
const ROUND = metres(0.24);

function walk(w: World, p: Player, who: number, { buttons, stick = 0 }: Input) {
  let speed: number = p.crouch > 4 ? RULES.crawl : RULES.walk;
  let [toX, toY] = [0, 0];
  if (stick > 0) {
    // A thumb stick goes any way, and slower when it is not pushed all the way.
    speed = Math.trunc((speed * STICK_SPEED[(stick >> 6) & 3]) / 1024);
    const way = (p.yaw + (stick & 63) * 1024) & 65535;
    [toX, toY] = [along(speed, cos(way)), along(speed, sin(way))];
  } else {
    const ahead = (buttons & Button.forward ? 1 : 0) - (buttons & Button.back ? 1 : 0);
    const side = (buttons & Button.right ? 1 : 0) - (buttons & Button.left ? 1 : 0);
    if (ahead && side) speed = Math.trunc((speed * 724) / 1024);
    const [c, s] = [cos(p.yaw), sin(p.yaw)];
    [toX, toY] = [along(speed * ahead, c) - along(speed * side, s), along(speed * ahead, s) + along(speed * side, c)];
  }
  p.vx = toward(p.vx, toX);
  p.vy = toward(p.vy, toY);
  // One direction at a time, so you slide along furniture instead of sticking to it.
  if (canStand(w, who, p.x + p.vx, p.y)) p.x += p.vx;
  else if (!slipRound(w, p, who, p.vx, 0)) p.vx = 0;
  if (canStand(w, who, p.x, p.y + p.vy)) p.y += p.vy;
  else if (!slipRound(w, p, who, 0, p.vy)) p.vy = 0;
}

/** Walking into the corner of a desk, or into someone's shoulder, steers you round it instead of stopping you. */
function slipRound(w: World, p: Player, who: number, vx: number, vy: number): boolean {
  if (Math.abs(vx) + Math.abs(vy) < RULES.crawl) return false;
  const on = SLIP * 2;
  for (const side of [1, -1]) {
    const [nearX, nearY] = vx !== 0 ? [0, side * SLIP] : [side * SLIP, 0];
    const [farX, farY] = vx !== 0 ? [Math.sign(vx) * on, side * ROUND] : [side * ROUND, Math.sign(vy) * on];
    if (!canStand(w, who, p.x + nearX, p.y + nearY) || !canStand(w, who, p.x + farX, p.y + farY)) continue;
    p.x += nearX;
    p.y += nearY;
    return true;
  }
  return false;
}

const square = (n: number) => n * n;

function canStand(w: World, who: number, x: number, y: number) {
  if (!standable(ROOMS[w.room], x, y, RULES.radius)) return false;
  const me = w.players[who];
  return !w.players.some((o, i) => {
    if (i === who || o.out > 0) return false;
    const after = square(o.x - x) + square(o.y - y);
    // Moving apart is always allowed, so two players can never lock together.
    return after < square(2 * RULES.radius) && after < square(o.x - me.x) + square(o.y - me.y);
  });
}

/** Is a point within reach and roughly in front? */
function inFront(p: Player, x: number, y: number, reach: number) {
  const dx = x - p.x;
  const dy = y - p.y;
  const distance = dx * dx + dy * dy;
  if (distance > reach * reach) return false;
  const forward = (dx * cos(p.yaw) + dy * sin(p.yaw)) / 16384;
  return forward > 0 && forward * forward * 4 > distance; // within 60 degrees
}

/** Nothing is in the way of someone's chest, or at least of their head. */
const canReach = (w: World, x: number, y: number, z: number, o: Player) =>
  clear(ROOMS[w.room], x, y, z, o.x, o.y, Math.trunc(heightOf(o) / 2)) || clear(ROOMS[w.room], x, y, z, o.x, o.y, heightOf(o) - metres(0.05));

function swingRuler(w: World, p: Player, who: number, events: GameEvent[]) {
  const { damage, reach, push, batSpeed } = RULES.ruler;
  for (const f of w.flying) {
    if (f.owner === who || !inFront(p, f.x, f.y, reach)) continue;
    const speed = Math.trunc(SUPPLIES[f.kind].speed * batSpeed);
    const flat = along(speed, cos(p.pitch));
    Object.assign(f, {
      owner: who, vx: along(flat, cos(p.yaw)), vy: along(flat, sin(p.yaw)), vz: along(speed, sin(p.pitch)), loose: false,
      life: SUPPLIES[f.kind].life,
    });
    events.push({ type: 'bat', who, x: f.x, y: f.y, z: f.z });
  }
  if (p.struck) return;
  w.players.forEach((o, i) => {
    if (i === who || o.out > 0 || p.struck || !inFront(p, o.x, o.y, reach)) return;
    const chest = Math.trunc(heightOf(o) / 2);
    if (!canReach(w, p.x, p.y, eyeOf(p), o)) return;
    p.struck = true;
    o.vx += along(push, cos(p.yaw));
    o.vy += along(push, sin(p.yaw));
    hurt(w, i, who, damage, RULER, false, o.x, o.y, chest, events);
  });
}

const DUCK_ROOM = metres(0.02);

function stepFlying(w: World, f: Flying, events: GameEvent[]): boolean {
  const supply = SUPPLIES[f.kind];
  if (--f.life <= 0) {
    if (RULES.burst[f.kind]) burst(w, f, events);
    else events.push({ type: 'land', kind: f.kind, x: f.x, y: f.y, z: f.z, axis: 2, id: f.id });
    return false;
  }
  f.vz -= supply.gravity;
  for (let part = 0; part < supply.parts; part++) {
    for (let axis = 0 as 0 | 1 | 2; axis < 3; axis = (axis + 1) as 0 | 1 | 2) {
      const at = (['x', 'y', 'z'] as const)[axis];
      const speed = (['vx', 'vy', 'vz'] as const)[axis];
      const before = f[at];
      f[at] += Math.trunc((f[speed] * (part + 1)) / supply.parts) - Math.trunc((f[speed] * part) / supply.parts);
      if (!solid(ROOMS[w.room], f.x, f.y, f.z, supply.slim)) continue;
      f[at] = before;
      if (f.bounces <= 0) {
        if (RULES.burst[f.kind]) { burst(w, f, events); return false; } // the flask breaks on whatever it touches
        events.push({ type: 'land', kind: f.kind, x: f.x, y: f.y, z: f.z, axis, id: f.id });
        return false;
      }
      f.bounces--;
      f.loose = true;
      const lively = f.kind === ERASER ? 3 : 2; // quarters of the speed kept
      if (Math.abs(f[speed]) > 4000) events.push({ type: 'bounce', kind: f.kind, x: f.x, y: f.y, z: f.z });
      f[speed] = -Math.trunc((f[speed] * lively) / 4);
      if (axis === 2) { f.vx = Math.trunc((f.vx * 7) / 8); f.vy = Math.trunc((f.vy * 7) / 8); }
    }
    for (let i = 0; i < w.players.length; i++) {
      const p = w.players[i];
      if (p.out > 0 || (i === f.owner && !f.loose)) continue;
      const height = heightOf(p);
      // A near miss counts, except on someone who is ducking: otherwise cover would not cover them.
      const ducking = p.crouch > 4;
      const size = supply.radius + (ducking ? 0 : RULES.kind);
      if (f.z > height + (ducking ? DUCK_ROOM : size) || square(p.x - f.x) + square(p.y - f.y) > square(RULES.radius + size)) continue;
      if (RULES.burst[f.kind]) burst(w, f, events);
      else {
        const head = f.z > height - RULES.headPart;
        const damage = head ? Math.trunc((supply.damage * 3) / 2) : supply.damage;
        hurt(w, i, f.owner, damage, f.kind, head, f.x, f.y, f.z, events);
      }
      return false;
    }
  }
  return true;
}

/** A sharpener pops open, a duster goes up in chalk, or a flask breaks. */
function burst(w: World, f: Flying, events: GameEvent[]) {
  const rings = RULES.burst[f.kind]!;
  events.push({ type: 'burst', kind: f.kind, x: f.x, y: f.y, z: f.z });
  w.players.forEach((p, i) => {
    if (p.out > 0) return;
    const chest = Math.trunc(heightOf(p) / 2);
    const distance = square(p.x - f.x) + square(p.y - f.y) + square(chest - f.z);
    const ring = rings.find((r) => distance < square(r.within));
    if (!ring || !canReach(w, f.x, f.y, f.z, p)) return;
    hurt(w, i, f.owner, i === f.owner ? ring.damage / 2 : ring.damage, f.kind, false, p.x, p.y, chest, events);
  });
}

function hurt(w: World, who: number, by: number, damage: number, how: Cause, head: boolean, x: number, y: number, z: number, events: GameEvent[]) {
  const p = w.players[who];
  if (p.out > 0) return;
  if (p.shield > 0) { events.push({ type: 'shielded', who, by, x, y, z }); return; }
  p.hp -= damage;
  events.push({ type: 'hit', who, by, how, damage, head, x, y, z });
  if (p.hp > 0) return;
  p.hp = 0;
  p.out = RULES.outTicks;
  p.vx = p.vy = p.swing = 0;
  if (who === by) p.score = Math.max(0, p.score - 1);
  else w.players[by].score++;
  p.streak = 0;
  events.push({ type: 'out', who, by, how, x: p.x, y: p.y });
  const other = w.players[by];
  if (who === by || other.out > 0) return;
  other.streak++;
  if (other.streak % RULES.streak !== 0) return;
  other.ammo[REWARD] = Math.min(SUPPLIES[ROOMS[w.room].reward].amount, other.ammo[REWARD] + 1);
  events.push({ type: 'reward', who: by, kind: ROOMS[w.room].reward, streak: other.streak });
}

function comeBack(w: World, p: Player, who: number, events: GameEvent[]) {
  // Return as far as possible from everyone else.
  const { spawns } = ROOMS[w.room];
  let best = spawns[0];
  let most = -1;
  for (const s of spawns) {
    let nearest = Number.MAX_SAFE_INTEGER;
    w.players.forEach((o, i) => { if (i !== who && o.out === 0) nearest = Math.min(nearest, square(o.x - s.x) + square(o.y - s.y)); });
    if (nearest > most) [best, most] = [s, nearest];
  }
  Object.assign(p, {
    x: best.x, y: best.y, vx: 0, vy: 0, yaw: best.yaw, pitch: 0, hp: RULES.hp, slot: PENCIL, wait: 0, swing: 0, crouch: 0,
    shield: RULES.shieldTicks, ammo: fullBelt(p.ammo[REWARD]), reload: Array<number>(SLOTS).fill(0), // an unused reward is kept
  });
  events.push({ type: 'back', who, x: p.x, y: p.y });
}

function stepLunch(w: World, events: GameEvent[]) {
  if (w.lunch < 0) {
    if (--w.lunchIn > 0) return;
    const [value, state] = nextRandom(w.rng);
    w.rng = state;
    w.lunch = below(value, ROOMS[w.room].lunch.length);
    return;
  }
  const spot = ROOMS[w.room].lunch[w.lunch];
  const who = w.players.findIndex((p) => p.out === 0 && p.hp < RULES.hp && square(p.x - spot.x) + square(p.y - spot.y) < square(RULES.radius * 2));
  if (who < 0) return;
  w.players[who].hp = Math.min(RULES.hp, w.players[who].hp + RULES.lunchHeals);
  w.lunch = -1;
  w.lunchIn = RULES.lunchEvery;
  events.push({ type: 'lunch', who, x: spot.x, y: spot.y });
}
