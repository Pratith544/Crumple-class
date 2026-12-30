import * as THREE from 'three';
import { M, TURN } from '../sim/maths';
import { ROOMS } from '../sim/room';
import type { GameEvent } from '../sim/step';
import type { Member } from '../game/cast';
import { DUSTER, ERASER, eyeOf, FLASK, kindOf, PAPER, PENCIL, RULER, RULES, SUPPLIES, TICKS, type Flying, type World } from '../sim/world';
import { Ending } from './ending';
import { Ink } from './ink';
import { Smoke } from './smoke';
import { Bits } from './bits';
import { buildRoom, type Stage } from './classroom';
import { Doodle } from './doodle';
import { Hands } from './hands';
import { flying, lunchbox } from './items';
import { Noises } from './noises';
import { SHIRTS } from './papers';

export interface Pose { x: number; y: number; yaw: number; pitch: number; eye: number }
export interface Moment { players: Pose[]; flying: Map<number, [number, number, number]> }

const angle = (a: number) => (a / TURN) * Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixAngle = (a: number, b: number, t: number) => a + (((((b - a) & 65535) + 32768) % 65536) - 32768) * t;

/** While an online guess is being corrected, an id can briefly mean something else, so the owner and kind count too. */
const keyOf = (f: Flying) => f.id * 256 + f.owner * 8 + f.kind;

export const capture = (w: World): Moment => ({
  players: w.players.map((p) => ({ x: p.x, y: p.y, yaw: p.yaw, pitch: p.pitch, eye: eyeOf(p) })),
  flying: new Map(w.flying.map((f) => [keyOf(f), [f.x, f.y, f.z]])),
});

/** Some laptops refuse the best picture, but can still draw a simpler one. */
function startGraphics(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  try { return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { return new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'default' }); }
}

/** Draws the classroom. It reads the world and never changes it. */
export class View {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
  private stages: (Stage | undefined)[] = [];
  private room!: Stage;
  private smoke: Smoke;
  private ink: Ink;
  private ending: Ending;
  /** After the match: the scores, and how many seconds ago it ended. */
  after: { scores: number[]; at: number } | null = null;
  /** In a second try: what you really did at this moment. */
  ghost: { now: World['players'][number]; before: Pose } | null = null;
  private haunt: Doodle | null = null;
  private place = -1;
  private doodles: Doodle[] = [];
  private cast: Member[] = [];
  private hands = new Hands();
  private bits: Bits;
  private noises: Noises;
  private air = new Map<number, { mesh: THREE.Object3D; kind: number }>();
  private lunch = lunchbox();
  private last = { x: 0, y: 0, yaw: 0, pitch: 0 };
  private step = 0;
  /** How fast you walk, smoothed, for the steps of the camera and the hands. */
  private walking = 0;
  private shake = 0;
  private quality = 1.5;
  private slowFrames = 0;
  private frames = 0;
  private spent = 0;
  /** Just lowered the quality: what it was, and how long a frame took then. */
  private trying: { from: number; frame: number } | null = null;
  /** Rounds to wait before trying a lower quality again, because it did not help. */
  private rest = 0;
  private restFor = 40;
  private time = 0;

  constructor(private canvas: HTMLCanvasElement, private calm: boolean) {
    this.renderer = startGraphics(canvas);
    canvas.addEventListener('webglcontextlost', this.gone);
    canvas.addEventListener('webglcontextrestored', this.returned);
    this.renderer.shadowMap.enabled = true;
    this.renderer.autoClear = false;
    this.scene.background = new THREE.Color('#a9dcf5');
    this.bits = new Bits(this.scene, calm);
    this.noises = new Noises(this.scene, calm);
    this.ink = new Ink(this.scene);
    this.smoke = new Smoke(this.scene, calm);
    this.ending = new Ending(this.scene, this.bits, calm);
    this.scene.add(this.lunch);
    this.camera.rotation.order = 'YXZ';
    this.resize();
  }

  /** Half of what you can see from left to right, in degrees. */
  get halfWidth() { return (Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect) * 180) / Math.PI; }

  /** Shows this map. A map is built the first time someone plays in it. */
  private goTo(place: number) {
    if (place === this.place) return;
    if (this.room) this.scene.remove(this.room.root);
    let stage = this.stages[place];
    if (!stage) {
      stage = this.stages[place] = buildRoom(ROOMS[place]);
      if (window.matchMedia('(pointer: coarse)').matches) stage.sun.shadow.mapSize.set(1024, 1024);
    }
    this.room = stage;
    this.place = place;
    this.room.sun.shadow.autoUpdate = this.quality >= 0.9;
    this.room.sun.shadow.needsUpdate = true;
    this.bits.room = ROOMS[place];
    this.scene.add(stage.root);
  }

  /** Puts these classmates in the room. */
  setCast(cast: Member[]) {
    if (cast.length === this.doodles.length && cast.every((c, i) => c.look === this.look[i])) {
      // The same faces, as when you try a moment again: only the name tags can differ
      this.cast = cast;
      this.doodles.forEach((d, i) => d.call(cast[i]));
      return;
    }
    this.doodles.forEach((d) => { this.scene.remove(d.root); d.dispose(); });
    this.cast = cast;
    this.look = cast.map((c) => c.look);
    this.doodles = cast.map((c) => new Doodle(c, cast.length > 6));
    this.doodles.forEach((d) => this.scene.add(d.root));
  }
  /** The see-through copy of whoever you play in a second try. */
  setGhost(member: Member | null) {
    if (this.haunt) { this.scene.remove(this.haunt.root); this.haunt.dispose(); this.haunt = null; }
    if (!member) return;
    this.haunt = new Doodle(member, false);
    this.haunt.haunt();
    this.scene.add(this.haunt.root);
  }

  /** The same place in the match, but now it is someone else. */
  rename(who: number, member: Member) {
    const was = this.doodles[who];
    if (!was) return;
    const same = this.look[who] === member.look;
    this.cast[who] = member;
    this.look[who] = member.look;
    if (same) { was.call(member); return; }
    this.scene.remove(was.root); was.dispose();
    this.doodles[who] = new Doodle(member, this.cast.length > 6);
    this.scene.add(this.doodles[who].root);
  }
  /** The face each doodle was made with. */
  private look: number[] = [];
  private shirt(who: number) { return SHIRTS[this.cast[who]?.look ?? 0]; }

  /** The browser has taken the graphics away, as phones do when they run out of memory. Three.js carries on if they come back. */
  lost = false;
  private gone = () => { this.lost = true; };
  private returned = () => { this.lost = false; };

  destroy() {
    this.canvas.removeEventListener('webglcontextlost', this.gone);
    this.canvas.removeEventListener('webglcontextrestored', this.returned);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  resize() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality));
    this.renderer.setSize(w, h, false);
    for (const c of [this.camera, this.hands.camera]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }

  /**
   * If the PC or phone struggles, draw fewer pixels. The rules are not affected.
   * A phone that saves power shows 30 pictures a second whatever we do. Fewer pixels do not help there, so then the sharp picture comes back.
   */
  private pace(seconds: number) {
    this.frames++;
    this.spent += seconds;
    if (seconds > 0.024) this.slowFrames++;
    if (this.frames < 150) return;
    const frame = this.spent / this.frames;
    const slow = this.slowFrames > 75;
    this.frames = this.slowFrames = this.spent = 0;
    if (this.trying) {
      const { from, frame: before } = this.trying;
      this.trying = null;
      if (slow && frame > before * 0.92) { this.sharpness(from); this.rest = this.restFor; this.restFor *= 2; return; }
    }
    if (this.rest > 0) { this.rest--; return; }
    if (!slow || this.quality <= 0.6) return;
    this.trying = { from: this.quality, frame };
    this.sharpness(this.quality > 1.2 ? 1 : this.quality > 0.9 ? 0.8 : 0.6);
  }

  private sharpness(quality: number) {
    this.quality = quality;
    this.room.sun.shadow.autoUpdate = quality >= 0.9;
    this.resize();
  }

  clear() {
    this.bits.clear();
    this.ink.clear();
    this.noises.clear();
    this.air.forEach((a) => this.scene.remove(a.mesh));
    this.air.clear();
    this.doodles.forEach((d) => d.recover());
    this.shake = 0;
  }

  events(events: GameEvent[], eyes: number, w: World) {
    for (const e of events) {
      const at = 'z' in e ? [e.x / M, e.z / M, e.y / M] as const : 'x' in e ? [e.x / M, 0.8, e.y / M] as const : null;
      switch (e.type) {
        case 'throw': this.doodles[e.who].threw(); if (e.who === eyes) this.hands.threw(); break;
        case 'land': {
          const f = [...this.air].find(([key, a]) => key >> 8 === e.id && a.kind === e.kind)?.[1].mesh;
          if (e.kind === PAPER) { const v = f ? new THREE.Vector3(0, 0, 1).applyQuaternion(f.quaternion) : new THREE.Vector3(); this.bits.drop(...at!, e.axis === 0 ? -v.x : v.x, e.axis === 1 ? -v.z : v.z); }
          else if (e.kind === PENCIL && f) this.bits.stick(...at!, new THREE.Vector3(0, 0, -1).applyQuaternion(f.quaternion));
          else if (e.kind === ERASER) this.bits.burst(...at!, 5, 0.8, 0.03, ['#ef8f9b', '#fff']);
          break;
        }
        case 'bounce': this.bits.burst(...at!, 3, 0.9, 0.025, ['#ef8f9b', '#ffffff'], 0.5); break;
        case 'blast': {
          const p = w.players[e.who];
          const [c, s] = [Math.cos(angle(p.yaw)), Math.sin(angle(p.yaw))];
          // From the nib, which is a little to the right of the eye
          const from = new THREE.Vector3(p.x / M + c * 0.55 - s * 0.14, eyeOf(p) / M - 0.12, p.y / M + s * 0.55 + c * 0.14);
          for (const end of e.ends) {
            this.ink.spray(from, new THREE.Vector3(end.x / M, end.z / M, end.y / M), end.axis);
            if (end.on >= 0) this.doodles[end.on].inked();
          }
          this.bits.burst(from.x, from.y, from.z, 9, 1.8, 0.035, ['#23306e', '#3f55b5'], 0.5);
          if (e.who === eyes) this.shake = Math.max(this.shake, 0.8);
          break;
        }
        case 'burst': {
          const me = w.players[eyes];
          const close = me ? Math.max(0, 1 - Math.hypot(me.x - e.x, me.y - e.y) / M / 7) : 0;
          if (e.kind === DUSTER) { this.bits.cloud(...at!, ['#ffffff', '#f3f1ea', '#ffe9ee', '#e6f3ff'], 3.7); this.bits.burst(...at!, 80, 6, 0.05, ['#ffffff', '#ffd9e0', '#d8ecff', '#fff3b8'], 1.8); this.shake = Math.max(this.shake, close); }
          else if (e.kind === FLASK) { this.bits.cloud(...at!, ['#8fdc4f', '#b7ef7c', '#6cc93a', '#e3ffb8'], 3.4); this.bits.burst(...at!, 46, 6, 0.06, ['#6fd03a', '#b7ef7c'], 1.6); this.bits.burst(...at!, 26, 7, 0.05, ['#e2f6f8', '#ffffff'], 1.3); this.shake = Math.max(this.shake, close); }
          break;
        }
        case 'cough': {
          this.doodles[e.who].coughed();
          if (e.who === eyes) { this.shake = Math.min(1, this.shake + 0.8); break; }
          this.noises.say(['KOFF!', 'HACK!', 'AHEM!'][(e.who + w.tick) % 3], '#7f8fa0', e.x / M, 1.5, e.y / M);
          this.bits.puff(e.x / M, 1.3, e.y / M, '#ffffff', 0.3, 0.5);
          break;
        }
        case 'reward': { const p = w.players[e.who]; this.bits.burst(p.x / M, 1.9, p.y / M, 30, 2.6, 0.07, ['#ffc933', '#ffffff', '#ff8a3d'], 1.3); break; }
        case 'bat': this.bits.burst(...at!, 10, 2.4, 0.04, ['#ffe58a', '#ffffff'], 0.5); break;
        case 'hit':
          if (e.who !== eyes) this.bits.burst(...at!, e.head ? 14 : 7, 2, 0.06, ['#fffdf7', this.shirt(e.who)], 0.8);
          if (e.who !== e.by) {
            const from = w.players[e.by]; const to = w.players[e.who];
            this.doodles[e.who].ouch(to.x - from.x, to.y - from.y, this.calm ? 0.3 : Math.min(1.25, 0.55 + e.damage / 60), e.how === RULER, e.head || e.damage >= 30);
            if (e.by === eyes || eyes < 0) this.noises.pop(...at!, e.how, e.head, to.out > 0);
          }
          if (e.who === eyes) this.shake = Math.min(1, this.shake + 0.5);
          break;
        case 'shielded': this.bits.burst(...at!, 5, 1.4, 0.04, ['#ffffff'], 0.4); break;
        case 'out': this.bits.burst(...at!, 34, 3.4, 0.1, ['#fffdf7', this.shirt(e.who), '#fffdf7'], 1.5); break;
        case 'back': this.bits.burst(...at!, 14, 2, 0.07, ['#fffdf7', this.shirt(e.who)], 0.7); break;
        case 'lunch': this.bits.burst(...at!, 16, 2, 0.05, ['#55a86b', '#e8573f', '#ffffff'], 0.8); break;
      }
    }
  }

  /** The teacher deals with everyone at the front of the room. */
  private drawAfter(w: World, { scores, at }: { scores: number[]; at: number }, seconds: number) {
    if (this.haunt) this.haunt.root.visible = false;
    const c = this.camera;
    this.air.forEach((a) => this.scene.remove(a.mesh)); this.air.clear();
    this.lunch.visible = false; this.smoke.hide(); this.noises.clear();
    // Once it is over, the page is on the left of a wide screen and the class on the right
    const [width, height] = [this.canvas.clientWidth, this.canvas.clientHeight];
    if (width > 860 && at === Infinity) c.setViewOffset(width, height, -width * 0.17, 0, width, height); else c.clearViewOffset();
    this.ending.show(scores, at, this.doodles, ROOMS[w.room].size.width / 2, c, seconds, this.time);
    c.updateProjectionMatrix();
    this.bits.move(seconds, c.position);
    this.renderer.clear();
    this.renderer.render(this.scene, c);
  }

  /**
   * `eyes` is the player to look through, or -1 for the menu's view of the whole room.
   * `look` is your live mouse direction, so turning never waits for the next step.
   * `seconds` is how far the match moves, which is not `real` time in a pause or a fast replay.
   */
  draw(w: World, before: Moment, part: number, eyes: number, look: { yaw: number; pitch: number } | null, seconds: number, slide: { x: number; y: number; yaw: number }[] | undefined, real: number) {
    this.goTo(w.room);
    this.pace(real);
    this.time += seconds;
    this.room.move?.(this.time, this.calm);
    if (this.after) { this.drawAfter(w, this.after, seconds); return; }
    this.ending.hide();
    const poses = w.players.map((p, i): Pose => {
      const a = before.players[i];
      const jumped = !a || Math.abs(a.x - p.x) + Math.abs(a.y - p.y) > M;
      return jumped ? { x: p.x, y: p.y, yaw: p.yaw, pitch: p.pitch, eye: eyeOf(p) } : {
        x: mix(a.x, p.x, part), y: mix(a.y, p.y, part), yaw: mixAngle(a.yaw, p.yaw, part), pitch: mix(a.pitch, p.pitch, part), eye: mix(a.eye, eyeOf(p), part),
      };
    });
    slide?.forEach((s, i) => { poses[i].x += s.x; poses[i].y += s.y; poses[i].yaw += s.yaw; });
    this.doodles.forEach((d, i) => {
      const p = w.players[i];
      if (p) d.show(p, kindOf(w, p.slot), poses[i].x / M, poses[i].y / M, poses[i].yaw, poses[i].pitch, seconds, i === eyes, this.time, this.camera.position);
      else d.root.visible = false;
    });

    if (this.haunt) {
      const g = this.ghost;
      const x = g ? mix(g.before.x, g.now.x, part) / M : 0;
      const z = g ? mix(g.before.y, g.now.y, part) / M : 0;
      // At first it stands exactly where you stand, and you do not want to look at it from inside
      const apart = Math.hypot(x - this.camera.position.x, z - this.camera.position.z) > 0.9;
      if (g && apart) this.haunt.show(g.now, 0, x, z, mixAngle(g.before.yaw, g.now.yaw, part), mix(g.before.pitch, g.now.pitch, part), seconds, false, this.time, this.camera.position);
      else this.haunt.root.visible = false;
    }

    const seen = new Set<number>();
    for (const f of w.flying) {
      const key = keyOf(f);
      seen.add(key);
      let a = this.air.get(key);
      if (!a) { a = { mesh: flying(f.kind), kind: f.kind }; this.air.set(key, a); this.scene.add(a.mesh); }
      const [x0, y0, z0] = before.flying.get(key) ?? [f.x - f.vx, f.y - f.vy, f.z - f.vz];
      const m = a.mesh;
      const age = SUPPLIES[f.kind].life - f.life + part;
      // It leaves from the eye, so slide it out from the throwing hand for the first moments.
      const early = f.loose ? 0 : Math.max(0, 1 - age / 9);
      const yaw = Math.atan2(f.vy, f.vx);
      m.position.set(mix(x0, f.x, part) / M - Math.sin(yaw) * 0.2 * early, mix(z0, f.z, part) / M - 0.13 * early, mix(y0, f.y, part) / M + Math.cos(yaw) * 0.2 * early);
      m.visible = age > 0.5;
      m.lookAt(m.position.x - f.vx, m.position.y - f.vz, m.position.z - f.vy);
      if (f.kind !== PENCIL) { m.rotateX(-this.time * 13); m.rotateZ(this.time * 7); }
      // The big ones leave a trail, so you have a moment to run
      if ((f.kind === DUSTER || f.kind === FLASK) && age > 4 && Math.random() < seconds * 40) this.bits.burst(m.position.x, m.position.y, m.position.z, 2, 0.4, 0.045, f.kind === DUSTER ? ['#ffffff', '#e9edf0'] : ['#8fdc4f', '#d6ff9e'], 0.8);
    }
    for (const [id, a] of this.air) if (!seen.has(id)) { this.scene.remove(a.mesh); this.air.delete(id); }

    this.lunch.visible = w.lunch >= 0;
    if (w.lunch >= 0) { const s = ROOMS[w.room].lunch[w.lunch]; this.lunch.position.set(s.x / M, 0.5 + Math.sin(this.time * 2.6) * 0.06, s.y / M); this.lunch.rotation.y = this.time * 1.4; }
    const left = Math.max(0, w.ends - w.tick) / TICKS;
    this.room.minuteHand.rotation.z = (left / 3600) * Math.PI * 2;
    this.room.secondHand.rotation.z = (Math.ceil(left) / 60) * Math.PI * 2;
    this.bits.move(seconds, this.camera.position);
    this.ink.move(seconds);
    this.smoke.show(w, this.time, this.camera.position);

    const c = this.camera;
    const me = w.players[eyes];
    if (!me) {
      const t = this.time * 0.1;
      c.fov = 58;
      const { width: W, depth: D, height: H } = ROOMS[w.room].size;
      c.position.set(W * (0.5 + Math.cos(t) * 0.366), H * 0.83, D * (0.515 + Math.sin(t) * 0.354));
      c.lookAt(W * (0.5 - Math.cos(t) * 0.083), 0.5, D * (0.515 - Math.sin(t) * 0.092));
      const width = this.canvas.clientWidth; const height = this.canvas.clientHeight;
      if (width > 860) c.setViewOffset(width, height, -width * 0.17, 0, width, height); else c.clearViewOffset();
    } else {
      const pose = poses[eyes];
      const yaw = look && me.out === 0 ? look.yaw : pose.yaw;
      const pitch = look && me.out === 0 ? look.pitch : pose.pitch;
      const now = seconds > 0 ? Math.min(1.2, Math.hypot(pose.x - this.last.x, pose.y - this.last.y) / M / seconds / 4.6) : 0;
      this.walking += (now - this.walking) * (1 - Math.exp(-seconds * 10));
      const speed = this.walking;
      this.step += Math.min(1.2, speed) * seconds * 9;
      this.shake = Math.max(0, this.shake - seconds * 4);
      const jolt = this.calm ? 0 : this.shake * 0.03;
      const bob = this.calm ? 0 : Math.min(1, speed) * 0.018;
      const down = me.out > 0 ? Math.min(1, (RULES.outTicks - me.out) / 18) : 0;
      if (c.view) c.clearViewOffset();
      // A tall phone needs a taller view to see enough to the sides, and a very wide one needs less.
      c.fov = c.aspect < 1 ? Math.min(100, (Math.atan(0.65 / c.aspect) * 360) / Math.PI) : c.aspect > 1.9 ? 62 : 72;
      c.position.set(pose.x / M, mix(pose.eye / M, 0.22, down) + (0.5 - 0.5 * Math.cos(this.step * 2)) * bob, pose.y / M);
      c.rotation.set(angle(pitch) * (1 - down) + down * 0.25 + (Math.random() - 0.5) * jolt, -angle(yaw) - Math.PI / 2, down * 0.7 + (Math.random() - 0.5) * jolt);
      if (me.out === 0) {
        this.hands.wear(this.cast[eyes]?.look ?? 0);
        const turnX = angle(((((yaw - this.last.yaw) % TURN) + TURN * 1.5) % TURN) - TURN / 2);
        const shaving = this.hands.show(me, kindOf(w, me.slot), seconds, turnX, angle(pitch - this.last.pitch), Math.min(1.2, speed), this.calm);
        if (shaving && Math.random() < seconds * 26) {
          const ahead = new THREE.Vector3(0, -0.12, -0.45).applyEuler(c.rotation).add(c.position);
          this.bits.burst(ahead.x, ahead.y, ahead.z, 2, 0.5, 0.022, ['#f1cd98', '#f7b92b'], 1.1);
        }
      }
      this.last = { x: pose.x, y: pose.y, yaw, pitch };
    }
    c.updateProjectionMatrix();
    this.noises.move(seconds, c.position);
    this.renderer.clear();
    this.renderer.render(this.scene, c);
    if (me && me.out === 0) { this.renderer.clearDepth(); this.renderer.render(this.hands.scene, this.hands.camera); }
  }
}
