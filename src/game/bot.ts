import { below, M, nextRandom, TURN } from '../sim/maths';
import { clear, ROOMS, standable, type Room } from '../sim/room';
import {
  Button, cloudAround, ERASER, eyeOf, heightOf, kindOf, PAPER, PEN, PENCIL, REWARD, RULES, SUPPLIES, type Input, type Player, type World,
} from '../sim/world';

export type BotLevel = 'easy' | 'normal' | 'hard';

/** error: how far off it aims, in degrees. notice: steps before it reacts. turn: degrees per step. eager: chance to throw. dance: how fast it sidesteps when you are close, 1 to 3. flap: how much worse it aims at arm's length. */
const SKILL: Record<BotLevel, { error: number; notice: number; turn: number; eager: number; dance: 1 | 2 | 3; flap: number; /** How often it picks the pen up close. */ pen: number }> = {
  easy: { error: 14, notice: 90, turn: 1.6, eager: 0.03, dance: 1, flap: 4, pen: 0.12 },
  normal: { error: 7.5, notice: 36, turn: 3, eager: 0.1, dance: 1, flap: 3.2, pen: 0.35 },
  hard: { error: 3.2, notice: 18, turn: 5, eager: 0.35, dance: 2, flap: 2, pen: 0.6 },
};

const CELL = M / 2;
const middle = (i: number) => i * CELL + CELL / 2;
/** The floor of each room as a grid, with the squares a bot can stand on. */
const GRIDS = ROOMS.map((room: Room) => {
  const cols = Math.floor(room.width / CELL);
  const rows = Math.floor(room.depth / CELL);
  return { room, cols, rows, open: Array.from({ length: cols * rows }, (_, i) => standable(room, middle(i % cols), middle(Math.floor(i / cols)), RULES.radius + 1500)) };
});
const degrees = (d: number) => (d / 360) * TURN;

/**
 * The computer player. It produces the same inputs a person would, and those are recorded.
 * Replays never run the bot, so it may use ordinary decimal maths.
 */
export class Bot {
  private rng: number;
  private path: number[] = [];
  private replan = 0;
  private yaw = 0;
  private pitch = 0;
  private error = { yaw: 0, pitch: 0 };
  private flap = 1;
  private seen = 0;
  private strafe = 1;
  private duck = false;
  private slot = PENCIL;
  private started = false;
  private still = 0;
  private last = { x: 0, y: 0 };
  private grid = GRIDS[0];

  constructor(seed: number, private me: number, private level: BotLevel) {
    this.rng = seed ^ 0x5bd1e995;
  }

  private roll() {
    const [value, state] = nextRandom(this.rng);
    this.rng = state;
    return below(value, 1000) / 1000;
  }

  think(w: World): Input {
    this.grid = GRIDS[w.room];
    const p = w.players[this.me];
    if (p.out > 0 || !this.started) {
      this.started = true;
      this.path = [];
      this.seen = 0;
      this.yaw = p.yaw;
      this.pitch = 0;
      if (p.out > 0) return { buttons: 0, yaw: this.yaw, pitch: 0, slot: PENCIL };
    }
    const skill = SKILL[this.level];
    if (w.tick % 24 === 0) {
      this.error = { yaw: degrees((this.roll() * 2 - 1) * skill.error), pitch: degrees((this.roll() * 2 - 1) * skill.error * 0.5) };
      if (this.roll() < 0.4) this.strafe = this.roll() < 0.5 ? -1 : 1;
      this.duck = this.roll() < 0.22;
    }

    const smoke = cloudAround(w, this.me);
    if (smoke) {
      // Cannot throw in here, so run for the edge.
      this.path = [];
      const off = this.turn(Math.atan2(p.y - smoke.y, p.x - smoke.x), 0, 9, false);
      return this.done((off < degrees(60) ? Button.forward : 0) | (this.stuck(p) || this.still > 8 ? (this.strafe > 0 ? Button.right : Button.left) : 0));
    }

    const target = this.visible(w, p);
    let buttons = 0;
    if (target) {
      this.seen++;
      const distance = Math.hypot(target.x - p.x, target.y - p.y);
      this.slot = this.choose(p, distance);
      const supply = SUPPLIES[kindOf(w, this.slot)];
      const time = distance / supply.speed;
      const lead = this.level === 'easy' ? 0 : time;
      const x = target.x + target.vx * lead - p.x;
      const y = target.y + target.vy * lead - p.y;
      const drop = (supply.gravity * time * time) / 2;
      const z = heightOf(target) * 0.62 + drop - eyeOf(p);
      // A few degrees off still hits someone at arm's length, so up close a bot has to be clumsier to be fair.
      this.flap = 1 + (skill.flap - 1) * Math.max(0, Math.min(1, (M * 4.5 - distance) / (M * 3)));
      const off = this.turn(Math.atan2(y, x), Math.atan2(z, distance), skill.turn, true);
      if (this.seen > skill.notice) {
        if (distance < RULES.ruler.reach * 0.9 && off < degrees(35)) buttons |= Button.ruler;
        else if (off < degrees(5) && this.roll() < skill.eager) buttons |= Button.throw;
      }
      if (distance > M * 6.5) buttons |= Button.forward;
      else if (distance < M * 2.6 && this.level !== 'hard') buttons |= Button.back;
      else if (distance < M * 2.6) buttons |= Button.forward;
      let stick = 0;
      if (distance < M * 4.5) {
        // Close up, sidestepping at full speed is no fun to aim at.
        const ahead = distance < M * 2.6 ? -1 : 0;
        stick = skill.dance * 64 + (Math.round((Math.atan2(this.strafe, ahead) / (2 * Math.PI)) * 64) & 63);
      }
      buttons |= this.strafe > 0 ? Button.right : Button.left;
      if (this.duck && distance > M * 4) buttons |= Button.crouch;
      this.path = [];
      if (this.stuck(p)) this.strafe = -this.strafe;
      return this.done(buttons, stick);
    }

    this.seen = 0;
    if (p.slot !== REWARD && p.ammo[p.slot] < SUPPLIES[p.slot].amount && p.reload[p.slot] === 0) buttons |= Button.reload;
    if (--this.replan <= 0 || this.path.length === 0) {
      this.path = this.route(p, this.goal(w, p));
      this.replan = 70;
    }
    while (this.path.length > 1 && this.walkable(p, this.path[1])) this.path.shift();
    const next = this.path[0];
    if (next === undefined) return this.done(buttons);
    const dx = middle(next % this.grid.cols) - p.x;
    const dy = middle(Math.floor(next / this.grid.cols)) - p.y;
    if (Math.hypot(dx, dy) < CELL / 2) this.path.shift();
    const off = this.turn(Math.atan2(dy, dx), 0, 5, false);
    if (off < degrees(50)) buttons |= Button.forward;
    if (this.stuck(p)) { this.path = []; this.replan = 0; buttons |= this.roll() < 0.5 ? Button.left : Button.right; }
    return this.done(buttons);
  }

  private done(buttons: number, stick = 0): Input {
    return { stick, buttons, yaw: Math.round(this.yaw) & 65535, pitch: Math.round(this.pitch), slot: this.slot };
  }

  /** Turns part of the way there and says how far off it still is. */
  private turn(yaw: number, pitch: number, limit: number, aiming: boolean) {
    const circle = TURN / (2 * Math.PI);
    const wantYaw = yaw * circle + (aiming ? this.error.yaw * this.flap : 0);
    const wantPitch = pitch * circle + (aiming ? this.error.pitch * Math.min(2, this.flap) : 0);
    const off = ((((wantYaw - this.yaw + TURN / 2) % TURN) + TURN) % TURN) - TURN / 2;
    const most = degrees(limit);
    this.yaw += Math.max(-most, Math.min(most, off));
    this.pitch += Math.max(-most, Math.min(most, wantPitch - this.pitch));
    return Math.abs(off);
  }

  private stuck(p: Player) {
    this.still = Math.hypot(p.x - this.last.x, p.y - this.last.y) < 300 ? this.still + 1 : 0;
    this.last = { x: p.x, y: p.y };
    if (this.still < 18) return false;
    this.still = 0;
    return true;
  }

  private choose(p: Player, distance: number) {
    const ready = (slot: number) => p.ammo[slot] > 0 && p.reload[slot] === 0;
    // Far enough away not to be caught in it
    if (ready(REWARD) && distance > M * 4 && distance < M * 10) return REWARD;
    const current = this.slot === REWARD ? PENCIL : this.slot;
    // The pen only reaches so far. Up close, a bot mostly stays with it while it pumps.
    if (current === PEN ? distance < M * 5.5 && this.roll() < 0.988 : ready(current) && this.roll() < 0.985) return current;
    const wishes = distance > M * 7 ? [PENCIL, ERASER, PAPER] : distance < M * 5 && this.roll() < SKILL[this.level].pen ? [PEN, PAPER, ERASER, PENCIL]
      : this.roll() < 0.5 ? [PAPER, ERASER, PENCIL] : [PENCIL, PAPER, ERASER];
    return wishes.find(ready) ?? current;
  }

  private visible(w: World, p: Player) {
    let best: Player | null = null;
    let nearest = Infinity;
    w.players.forEach((o, i) => {
      if (i === this.me || o.out > 0) return;
      const distance = Math.hypot(o.x - p.x, o.y - p.y);
      if (distance < nearest && clear(this.grid.room, p.x, p.y, eyeOf(p), o.x, o.y, heightOf(o) - M / 6)) [best, nearest] = [o, distance];
    });
    return best as Player | null;
  }

  private goal(w: World, p: Player) {
    if (w.lunch >= 0 && p.hp < 65) return this.grid.room.lunch[w.lunch];
    const others = w.players.filter((o, i) => i !== this.me && o.out === 0);
    return others[Math.floor(this.roll() * others.length)] ?? this.grid.room.lunch[Math.floor(this.roll() * this.grid.room.lunch.length)];
  }

  private walkable(p: Player, cell: number) {
    const x = middle(cell % this.grid.cols);
    const y = middle(Math.floor(cell / this.grid.cols));
    const steps = Math.ceil(Math.hypot(x - p.x, y - p.y) / (M / 5));
    for (let i = 1; i <= steps; i++) if (!standable(this.grid.room, p.x + ((x - p.x) * i) / steps, p.y + ((y - p.y) * i) / steps, RULES.radius + 600)) return false;
    return true;
  }

  /** The shortest way across the room, one half-metre square at a time. */
  private route(p: Player, goal: { x: number; y: number }): number[] {
    const { cols, rows, open } = this.grid;
    const cellAt = (x: number, y: number) => {
      const col = Math.min(cols - 1, Math.floor(x / CELL));
      const row = Math.min(rows - 1, Math.floor(y / CELL));
      for (let ring = 0; ring < 4; ring++)
        for (let r = row - ring; r <= row + ring; r++)
          for (let c = col - ring; c <= col + ring; c++)
            if (r >= 0 && c >= 0 && r < rows && c < cols && open[r * cols + c]) return r * cols + c;
      return row * cols + col;
    };
    const start = cellAt(p.x, p.y);
    const end = cellAt(goal.x, goal.y);
    const from = new Int32Array(cols * rows).fill(-1);
    from[start] = start;
    const queue = [start];
    for (let i = 0; i < queue.length && from[end] < 0; i++) {
      const at = queue[i];
      const col = at % cols;
      for (const next of [col > 0 ? at - 1 : -1, col < cols - 1 ? at + 1 : -1, at - cols, at + cols])
        if (next >= 0 && next < open.length && open[next] && from[next] < 0) { from[next] = at; queue.push(next); }
    }
    const path: number[] = [];
    for (let at = end; from[at] >= 0 && at !== start; at = from[at]) path.unshift(at);
    path.unshift(start);
    return path;
  }
}
