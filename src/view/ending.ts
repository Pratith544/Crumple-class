import * as THREE from 'three';
import { fatesOf, scenesOf, type Fate, type Scene } from '../game/fates';
import { TURN } from '../sim/maths';
import { createWorld, PAPER, type Player } from '../sim/world';
import type { Bits } from './bits';
import { flat } from './classroom';
import type { Doodle } from './doodle';
import { Teacher } from './teacher';

const BOOKS = 55;
const TINTS = ['#e8573f', '#3f8fd0', '#f2b632', '#55a86b', '#8a4fc0', '#ef7f1a'];

/** After the bell: the teacher comes back and deals with everyone, at the front of the room. */
export class Ending {
  private teacher = new Teacher();
  private covers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.38, 0.08, 0.28), flat('#ffffff'), BOOKS * 10);
  private pages = new THREE.InstancedMesh(new THREE.BoxGeometry(0.385, 0.05, 0.285), flat('#fffdf7'), BOOKS * 10);
  private still: Player = { ...createWorld(1, 1).players[0], shield: 0, hp: -1, yaw: TURN / 4 };
  private stage: Scene | null = null;
  private o = new THREE.Object3D();
  private look = new THREE.Vector3();
  private landed = 0;
  /** How hard the floor shook just now, from 0 to 1. */
  thud = 0;

  constructor(scene: THREE.Scene, private bits: Bits, private calm: boolean) {
    for (let i = 0; i < BOOKS * 10; i++) this.covers.setColorAt(i, new THREE.Color(TINTS[(i * 7) % 6]));
    for (const m of [this.covers, this.pages]) { m.frustumCulled = false; m.castShadow = true; }
    this.teacher.root.visible = this.covers.visible = this.pages.visible = false;
    scene.add(this.teacher.root, this.covers, this.pages);
  }

  hide() { this.teacher.root.visible = this.covers.visible = this.pages.visible = false; this.stage = null; this.landed = 0; }

  /** Shows the moment `at` seconds after the match. Past the last scene, everyone stays as they ended up. */
  show(scores: number[], at: number, doodles: Doodle[], middle: number, camera: THREE.PerspectiveCamera, seconds: number, time: number) {
    const scenes = scenesOf(scores);
    const fates = fatesOf(scores);
    const now = scenes.find((s) => at < s.to) ?? null;
    if (now?.kind !== this.stage?.kind || now === null) { this.landed = now ? 0 : 1; }
    const fresh = now !== null && now.kind !== this.stage?.kind;
    this.stage = now;
    const who = now?.who ?? scenes[0].who;
    const t = now ? at - now.from : 9;
    const tall = camera.aspect < 1;
    const spots = this.places(who.length, middle, tall);

    doodles.forEach((d, i) => {
      const n = who.indexOf(i);
      if (n < 0) { d.root.visible = false; return; }
      const { x, z } = spots[n];
      d.show(this.still, PAPER, x, z, TURN / 4, 0, seconds, false, time, camera.position);
      d.act(now?.kind === 'angry' ? 'scared' : fates[i], this.calm ? 0.6 : time + i * 0.37, t);
      d.tagged(who.length < 2 ? 1 : who.length > 4 || tall ? 0 : 0.62, n % 2 ? 0.2 : 0);
    });

    // The avalanche: books drop one after the other and pile up to the winner's chin
    const buried = who.map((i, n) => ({ i, n })).filter(({ i }) => fates[i] === 'homework' && !(now?.kind === 'angry'));
    this.covers.visible = this.pages.visible = buried.length > 0;
    let count = 0;
    let down = 0;
    for (const { n } of buried) for (let k = 0; k < BOOKS; k++) {
      const layer = Math.floor(k / 5);
      const a = (k % 5) * ((Math.PI * 2) / 5) + layer * 0.63;
      const far = 0.42 - layer * 0.012 + ((k * 3) % 4) * 0.015;
      const rest = 0.05 + layer * 0.098;
      const fall = Math.max(0, t - 0.75 - k * 0.03);
      const y = Math.max(rest, 3.4 - 9 * fall * fall);
      if (y === rest) down++;
      this.o.position.set(spots[n].x + Math.cos(a) * far, y, spots[n].z + Math.sin(a) * far);
      this.o.rotation.set(y > rest ? k + fall * 5 : (k % 3) * 0.05 - 0.05, -a + Math.PI / 2 + ((k * 5) % 7) * 0.09, y > rest ? k * 2 : (k % 4) * 0.05 - 0.07);
      this.o.scale.setScalar(fall > 0 ? 1 : 0);
      this.o.updateMatrix();
      this.covers.setMatrixAt(count, this.o.matrix);
      this.o.translateX(0.012); this.o.updateMatrix();
      this.pages.setMatrixAt(count++, this.o.matrix);
    }
    this.covers.count = this.pages.count = count;
    this.covers.instanceMatrix.needsUpdate = this.pages.instanceMatrix.needsUpdate = true;
    const share = count ? down / count : 0;
    this.thud = Math.max(0, this.thud - seconds * 3);
    if (now?.kind === 'homework' && share > this.landed + 0.12) {
      this.landed = share; this.thud = 1;
      for (const { n } of buried.slice(0, 3)) this.bits.burst(spots[n].x, 0.5 + share * 0.5, spots[n].z + 0.3, 10, 2.4, 0.13, ['#fffdf7', '#e9f2fb'], 1.6);
    }
    if (fresh && now.kind === 'star') for (const s of spots) this.bits.burst(s.x, 2.1, s.z, 70, 2.6, 0.07, ['#ffc933', '#e8573f', '#3f8fd0', '#55a86b', '#ffffff'], 2.6);

    const two = who.length > (tall ? 3 : 5);
    const { root } = this.teacher;
    root.visible = true;
    const left = spots.reduce((least, s) => Math.min(least, s.x), middle + 9);
    // Stamps in from the side at the start
    root.position.set(left - 1.15 - (now?.kind === 'angry' ? Math.max(0, 1 - t * 1.8) * 3 : 0), 0, two ? 3.5 : 3.35);
    root.rotation.y = now?.kind === 'angry' ? 0.75 : 0.95;
    this.teacher.act(now?.kind ?? 'star', this.calm ? 0.5 : now ? t : time, this.calm);

    // Everyone in the picture, on wide and tall screens alike. From further back, look over the furniture.
    const right = spots.reduce((most, s) => Math.max(most, s.x), 0);
    const width = right - left + 2.6;
    const wide = width > 2.7 || now === null;
    camera.fov = tall ? 74 : wide ? 50 : 58;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const room = now === null && !tall ? 0.66 : 1; // the page covers the rest
    const far = wide ? Math.min(tall ? 6.8 : 7, Math.max(4.6, width / 2 / (half * camera.aspect * room))) : tall ? 2.85 : 2.75;
    const push = now && !this.calm ? Math.min(1, t / 3) * 0.14 : 0;
    const jolt = this.calm ? 0 : this.thud * 0.025;
    const centre = (left + right) / 2 - (tall && !wide ? 0.4 : 0.5);
    camera.position.set(centre + (Math.random() - 0.5) * jolt, wide ? 2.05 + far * 0.1 : 1.5, 3.4 + far - push);
    this.look.set(centre, (wide ? (tall ? 0.6 : 0.72) : 0.82) + (Math.random() - 0.5) * jolt, 3.3);
    camera.lookAt(this.look);
  }

  /** Where this many stand: one row, or two when it gets crowded. */
  private places(count: number, middle: number, tall: boolean) {
    const rows = count > (tall ? 3 : 5) ? 2 : 1;
    const front = Math.ceil(count / rows);
    return Array.from({ length: count }, (_, i) => {
      const back = i >= front;
      const n = back ? i - front : i;
      const of = back ? count - front : front;
      const gap = tall ? 0.78 : rows > 1 ? 0.92 : 1.02;
      return { x: middle + 0.5 + (n - (of - 1) / 2) * gap + (back && of === front ? gap / 2 : 0), z: back ? 2.85 : rows > 1 ? 3.75 : 3.45 };
    });
  }
}
export type Act = Fate | 'scared';
