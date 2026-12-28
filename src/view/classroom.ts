import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAB, type Room, type Thing } from '../sim/room';
import { labDecor } from './lab';
import * as papers from './papers';

/** Collects many small shapes and joins the ones that share a material, so the whole room draws quickly. */
export class Batch {
  private groups = new Map<THREE.Material, { shapes: THREE.BufferGeometry[]; shadow: boolean }>();
  private matrix = new THREE.Matrix4();

  shape(material: THREE.Material, geometry: THREE.BufferGeometry, x: number, y: number, z: number, turn = new THREE.Euler(), shadow = true) {
    this.matrix.makeRotationFromEuler(turn).setPosition(x, y, z);
    const flat = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(this.matrix);
    const group = this.groups.get(material) ?? { shapes: [], shadow };
    group.shapes.push(flat);
    this.groups.set(material, group);
  }

  /** A box given by its middle, in x (along the blackboard), y (up) and z (away from it). */
  box(material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, turnY = 0, shadow = true) {
    this.shape(material, new THREE.BoxGeometry(w, h, d), x, y, z, new THREE.Euler(0, turnY, 0), shadow);
  }

  finish(scene: THREE.Object3D) {
    for (const [material, { shapes, shadow }] of this.groups) {
      const mesh = new THREE.Mesh(mergeGeometries(shapes)!, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      scene.add(mesh);
      shapes.forEach((s) => s.dispose());
    }
  }
}

export const flat = (colour: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color: colour, ...extra });

/** A room ready to be shown. `move` runs whatever moves in it. */
export interface Stage { root: THREE.Group; minuteHand: THREE.Object3D; secondHand: THREE.Object3D; sun: THREE.DirectionalLight; move?: (time: number, calm: boolean) => void }

export type Picture = (texture: THREE.Texture, w: number, h: number, x: number, y: number, z: number, turn: number) => void;

export function buildRoom(room: Room): Stage {
  const scene = new THREE.Group();
  const R = room.size;
  const isLab = room === LAB;
  const b = new Batch();
  const m = {
    wall: isLab ? flat('#d5ece6', { emissive: '#101c1a' }) : flat('#fbdc80', { emissive: '#2a2008' }), lower: isLab ? flat('#f08a4b') : flat('#58a5cf'), trim: flat('#fffaf0'), oak: flat('#b87a3d'), top: new THREE.MeshLambertMaterial({ map: papers.wood() }),
    metal: flat('#8e9aa3'), dark: flat('#4a525c'), red: flat('#e8573f'), blue: flat('#3f8fd0'), yellow: flat('#f2b632'), green: flat('#55a86b'),
    paper: flat('#fffdf7'), ceiling: new THREE.MeshBasicMaterial({ color: '#fbf4e2' }), lamp: new THREE.MeshBasicMaterial({ color: '#ffffff' }), door: flat('#d9643a'), cork: flat('#cf9d62'),
  };
  const paints = [m.red, m.blue, m.yellow, m.green];

  // Floor and ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R.width, R.depth), new THREE.MeshLambertMaterial({ map: isLab ? papers.tiles(R.width, R.depth) : papers.floor() }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(R.width / 2, 0, R.depth / 2);
  floor.receiveShadow = true;
  scene.add(floor);
  b.box(m.ceiling, R.width, 0.1, R.depth, R.width / 2, R.height + 0.05, R.depth / 2);
  const seam = new THREE.MeshBasicMaterial({ color: '#e6dcc2' });
  for (let x = 1; x < R.width; x += 1.6) b.box(seam, 0.03, 0.01, R.depth, x, R.height - 0.004, R.depth / 2, 0, false);
  for (let z = 1; z < R.depth; z += 1.6) b.box(seam, R.width, 0.01, 0.03, R.width / 2, R.height - 0.004, z, 0, false);
  for (const x of [0.22, 0.5, 0.78].map((k) => k * R.width)) for (const z of [0.26, 0.51, 0.75].map((k) => k * R.depth)) b.box(m.lamp, 1.5, 0.06, 0.3, x, R.height - 0.03, z, 0, false);

  // Three solid walls: painted below, yellow above
  const wall = (w: number, d: number, x: number, z: number) => {
    b.box(m.lower, w, 1, d, x, 0.5, z);
    b.box(m.wall, w, R.height - 1, d, x, 1 + (R.height - 1) / 2, z);
  };
  wall(R.width + 0.4, 0.2, R.width / 2, -0.1);
  wall(R.width + 0.4, 0.2, R.width / 2, R.depth + 0.1);
  wall(0.2, R.depth, R.width + 0.1, R.depth / 2);
  b.box(m.trim, R.width, 0.07, 0.03, R.width / 2, 1, 0.015);
  b.box(m.trim, R.width, 0.07, 0.03, R.width / 2, 1, R.depth - 0.015);
  b.box(m.trim, 0.03, 0.07, R.depth, R.width - 0.015, 1, R.depth / 2);

  // The window wall is built around its openings, so real sunlight falls through them.
  const windows: [number, number][] = isLab ? [[2.2, 5.6], [6.3, 9.7], [10.4, 13.8]] : [[2.9, 5.6], [6.3, 9.0], [9.7, 12.4]];
  b.box(m.lower, 0.2, 0.95, R.depth, -0.1, 0.475, R.depth / 2);
  b.box(m.wall, 0.2, R.height - 3, R.depth, -0.1, 3 + (R.height - 3) / 2, R.depth / 2);
  let from = 0;
  for (const [a, z] of [...windows, [R.depth, R.depth] as [number, number]]) {
    if (a > from) b.box(m.wall, 0.2, 2.05, a - from, -0.1, 1.975, (a + from) / 2);
    from = z;
  }
  for (const [a, z] of windows) {
    b.box(m.trim, 0.34, 0.07, z - a + 0.2, -0.03, 0.96, (a + z) / 2);
    b.box(m.trim, 0.1, 0.07, z - a, -0.1, 2.97, (a + z) / 2);
    for (const at of [a + 0.035, (a + z) / 2, z - 0.035]) b.box(m.trim, 0.1, 2.05, 0.07, -0.1, 1.975, at);
    b.box(m.trim, 0.08, 0.05, z - a, -0.1, 2.2, (a + z) / 2);
    // Pot plants on the sill
    b.shape(m.door, new THREE.CylinderGeometry(0.1, 0.075, 0.17, 10), 0.03, 1.08, a + 0.5);
    for (let i = 0; i < 7; i++) b.shape(m.green, new THREE.ConeGeometry(0.035, 0.3, 5), 0.03 + Math.cos(i) * 0.05, 1.28, a + 0.5 + Math.sin(i) * 0.05, new THREE.Euler(Math.sin(i) * 0.6, 0, -Math.cos(i) * 0.6));
  }

  let move: Stage['move'];
  const picture: Picture = (texture, w, h, x, y, z, turn) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: texture }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  if (isLab) move = labDecor({ scene, b, m, paints, picture, size: R });
  else {
    picture(papers.blackboard(), 7.2, 2.0, 9, 1.95, 0.045, 0);
    b.box(m.oak, 7.4, 0.1, 0.08, 9, 3.0, 0.04); b.box(m.oak, 7.4, 0.1, 0.16, 9, 0.9, 0.08);
    b.box(m.oak, 0.1, 2.2, 0.08, 5.35, 1.95, 0.04); b.box(m.oak, 0.1, 2.2, 0.08, 12.65, 1.95, 0.04);
    [m.paper, m.yellow, m.red, m.paper].forEach((k, i) => b.shape(k, new THREE.CylinderGeometry(0.014, 0.014, 0.1, 6), 7 + i * 0.22, 0.97, 0.12, new THREE.Euler(0, i, Math.PI / 2)));
    b.box(m.dark, 0.32, 0.07, 0.11, 10.8, 0.98, 0.12);
    picture(papers.alphabet(), 7.2, 0.4, 9, 3.32, 0.03, 0);
    picture(papers.poster(0), 0.95, 1.25, 3.4, 2.2, 0.03, 0.02);
    picture(papers.poster(4), 0.95, 1.25, 14.7, 2.2, 0.03, 0);

    // The right wall: a door and a noticeboard
    b.box(m.trim, 0.1, 2.5, 1.35, R.width - 0.03, 1.25, 3.0);
    b.box(m.door, 0.1, 2.35, 1.15, R.width - 0.06, 1.175, 3.0);
    b.shape(m.metal, new THREE.SphereGeometry(0.06, 10, 8), R.width - 0.15, 1.1, 3.45);
    b.box(m.lamp, 0.03, 0.5, 0.5, R.width - 0.11, 1.8, 3.0, 0, false);
    b.box(m.oak, 0.05, 1.55, 4.6, R.width - 0.02, 2.05, 7.9);
    b.box(m.cork, 0.06, 1.42, 4.46, R.width - 0.03, 2.05, 7.9);
    [2, 1, 3, 0].forEach((p, i) => picture(papers.poster(p), 0.8, 1.05, R.width - 0.07, 2.05 + (i % 2) * 0.06, 6.3 + i * 1.07, -Math.PI / 2));

    // The back wall
    picture(papers.poster(3), 0.95, 1.25, 4.6, 2.2, R.depth - 0.03, Math.PI);
    picture(papers.poster(1), 0.95, 1.25, 13.4, 2.2, R.depth - 0.03, Math.PI);
    picture(papers.poster(2), 0.95, 1.25, 14.7, 2.15, R.depth - 0.03, Math.PI);
    for (let i = 0; i < 6; i++) { b.box(m.dark, 0.04, 0.1, 0.12, 1.2 + i * 0.35, 1.6, R.depth - 0.06); if (i % 2) b.box(paints[i % 4], 0.24, 0.62, 0.12, 1.2 + i * 0.35, 1.26, R.depth - 0.1); }
  }

  // The clock's hands move with the match
  const clock = new THREE.Group();
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32), new THREE.MeshLambertMaterial({ map: papers.clockFace() }));
  const hand = (w: number, h: number, colour: string) => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.01), new THREE.MeshBasicMaterial({ color: colour })); s.position.y = h / 2 - 0.03; g.add(s); g.position.z = 0.02; return g; };
  const hour = hand(0.035, 0.18, papers.INK);
  const minuteHand = hand(0.026, 0.26, papers.INK);
  const secondHand = hand(0.012, 0.28, '#e2452f');
  clock.add(dial, hour, minuteHand, secondHand);
  if (isLab) clock.position.set(18.4, 3.4, 0.03); else clock.position.set(13.75, 3.05, 0.03);
  scene.add(clock);

  room.things.forEach((t, i) => furnish(b, m, paints, t, i));
  b.finish(scene);

  // Outside
  const grass = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial({ color: '#8fcf74' }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(-20, -1.2, 6); scene.add(grass);
  const leaf = flat('#5fae58'); const bark = flat('#8a5a35');
  for (const [x, z, s] of [[-8, 3, 1.5], [-11, 8.5, 2], [-7.5, 12.5, 1.2], [-14, -1, 2.2]]) {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), leaf); crown.position.set(x, 1.6 + s * 0.6, z); scene.add(crown);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 3, 7), bark); trunk.position.set(x, 0, z); scene.add(trunk);
  }

  scene.add(new THREE.HemisphereLight('#ffffff', '#f3dcc0', 2.75));
  const fill = new THREE.DirectionalLight('#fff3dc', 0.5);
  fill.position.set(R.width * 0.8, 8, R.depth); fill.target.position.set(R.width / 2, 0, R.depth / 2);
  scene.add(fill, fill.target);
  const sun = new THREE.DirectionalLight('#ffe9b8', 2.5);
  sun.position.set(-8, 9.6, 2.6);
  sun.target.position.set(isLab ? 11 : 8, 0, isLab ? 9 : 7.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, isLab ? { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 42 } : { left: -11, right: 11, top: 11, bottom: -9, near: 1, far: 32 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  return { root: scene, minuteHand, secondHand, sun, move };
}

export type Paints = Record<'top' | 'oak' | 'metal' | 'dark' | 'paper' | 'red' | 'blue' | 'yellow' | 'green' | 'trim', THREE.Material>;

function furnish(b: Batch, m: Paints, paints: THREE.Material[], t: Thing, i: number) {
  const x = t.x + t.w / 2;
  const z = t.y + t.d / 2;
  const colour = paints[i % 4];
  const table = (base: number, tint: THREE.Material) => {
    const h = 0.78;
    b.box(m.top, t.w, 0.05, t.d, x, base + h - 0.025, z);
    b.box(m.oak, t.w - 0.02, 0.02, t.d - 0.02, x, base + h - 0.06, z);
    b.box(tint, t.w - 0.1, 0.52, t.d - 0.1, x, base + h - 0.33, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(m.dark, 0.05, h - 0.05, 0.05, x + sx * (t.w / 2 - 0.05), base + (h - 0.05) / 2, z + sz * (t.d / 2 - 0.05));
  };
  const book = (bx: number, y: number, bz: number, turn: number, k: number) => {
    b.box(paints[k % 4], 0.24, 0.045, 0.32, bx, y + 0.023, bz, turn); b.box(m.paper, 0.225, 0.03, 0.325, bx + 0.012, y + 0.023, bz, turn);
  };
  switch (t.kind) {
    case 'desk':
      table(0, colour);
      book(x - t.w * 0.25, t.h, z, i * 0.7, i + 1);
      if (i % 2) book(x - t.w * 0.25, t.h + 0.045, z, i * 1.3, i + 2);
      b.shape(paints[(i + 2) % 4], new THREE.CylinderGeometry(0.045, 0.04, 0.11, 10), x + t.w * 0.3, t.h + 0.055, z - t.d * 0.2);
      for (let k = 0; k < 3; k++) b.shape(paints[(i + k) % 4], new THREE.CylinderGeometry(0.007, 0.007, 0.17, 5), x + t.w * 0.3 + k * 0.014 - 0.014, t.h + 0.13, z - t.d * 0.2, new THREE.Euler(k * 0.2 - 0.2, 0, k * 0.24 - 0.24));
      break;
    case 'stack': table(0, colour); table(0.78, paints[(i + 1) % 4]); break;
    case 'teacher':
      b.box(m.top, t.w, 0.06, t.d, x, t.h - 0.03, z); b.box(m.oak, t.w - 0.12, t.h - 0.06, t.d - 0.12, x, (t.h - 0.06) / 2, z);
      for (let k = 0; k < 5; k++) book(x - 0.7, t.h + k * 0.045, z, k * 0.25, k);
      b.shape(m.red, new THREE.SphereGeometry(0.06, 12, 10), x + 0.1, t.h + 0.055, z - 0.1); b.shape(m.green, new THREE.ConeGeometry(0.025, 0.05, 4), x + 0.12, t.h + 0.13, z - 0.1);
      b.shape(m.blue, new THREE.SphereGeometry(0.17, 18, 14), x + 0.75, t.h + 0.27, z); b.shape(m.green, new THREE.SphereGeometry(0.173, 6, 4, 0.4, 1.6, 0.7, 1), x + 0.75, t.h + 0.27, z);
      b.shape(m.metal, new THREE.TorusGeometry(0.2, 0.012, 6, 24, Math.PI), x + 0.75, t.h + 0.27, z, new THREE.Euler(0, 0, -1.2)); b.shape(m.dark, new THREE.CylinderGeometry(0.1, 0.12, 0.04, 14), x + 0.75, t.h + 0.03, z);
      break;
    case 'shelf': {
      b.box(m.oak, t.w, t.h, 0.04, x, t.h / 2, z);
      for (const side of [-1, 1]) b.box(m.oak, 0.05, t.h, t.d, x + side * (t.w / 2 - 0.025), t.h / 2, z);
      for (let level = 0; level <= 4; level++) {
        const y = 0.06 + (level * (t.h - 0.1)) / 4;
        b.box(m.oak, t.w, 0.05, t.d, x, y, z);
        if (level < 4) for (const side of [-1, 1]) for (let k = 0; k < 16; k++) {
          if ((k * 7 + level * 5 + i) % 9 === 0) continue;
          const h = 0.24 + ((k * 13 + level * 7) % 7) * 0.02;
          b.box(k % 5 === 4 ? m.paper : paints[(k * 3 + level + i) % 4], 0.075, h, 0.15, x - t.w / 2 + 0.16 + k * 0.105, y + 0.025 + h / 2, z + side * 0.12);
        }
      }
      break;
    }
    case 'locker':
      for (let k = 0; k < 8; k++) {
        const lx = t.x + (k + 0.5) * (t.w / 8);
        b.box(paints[k % 4], t.w / 8 - 0.02, t.h, t.d, lx, t.h / 2, z);
        for (let s = 0; s < 3; s++) b.box(m.dark, 0.3, 0.018, 0.01, lx, t.h - 0.2 - s * 0.05, t.y - 0.003);
        b.box(m.metal, 0.03, 0.12, 0.03, lx + 0.2, t.h / 2, t.y - 0.012);
      }
      for (let k = 0; k < 3; k++) b.box(m.oak, 0.5, 0.3, 0.4, t.x + 0.7 + k * 1.6, t.h + 0.15, z, k * 0.3);
      break;
    case 'stool':
      b.shape(colour, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 18), x, t.h - 0.025, z);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; b.shape(m.metal, new THREE.CylinderGeometry(0.014, 0.014, t.h, 6), x + Math.cos(a) * 0.14, t.h / 2 - 0.02, z + Math.sin(a) * 0.14); }
      break;
    case 'bench': {
      // A lab bench: black top, sink at one end, glassware along it
      const along = t.w >= t.d;
      b.box(m.dark, t.w, 0.06, t.d, x, t.h - 0.03, z); b.box(colour, t.w - 0.14, t.h - 0.16, t.d - 0.14, x, (t.h - 0.16) / 2 + 0.08, z); b.box(m.dark, t.w - 0.2, 0.08, t.d - 0.2, x, 0.04, z);
      const at = (k: number, side: number): [number, number] => (along ? [t.x + k * t.w, z + side] : [x + side, t.y + k * t.d]);
      for (let k = 0; k < 4; k++) for (const side of [-1, 1]) { const [hx, hz] = at(0.14 + k * 0.24, side * ((along ? t.d : t.w) / 2 - 0.06)); b.box(m.metal, along ? 0.16 : 0.03, 0.03, along ? 0.03 : 0.16, hx, t.h * 0.7, hz); }
      const [sx, sz] = at(0.12, 0);
      b.box(m.metal, 0.4, 0.02, 0.4, sx, t.h + 0.005, sz); b.shape(m.metal, new THREE.TorusGeometry(0.09, 0.018, 6, 12, Math.PI), sx, t.h + 0.2, sz); b.box(m.metal, 0.035, 0.2, 0.035, sx - 0.09, t.h + 0.1, sz);
      for (let k = 0; k < 3; k++) {
        const [gx, gz] = at(0.36 + k * 0.2, ((k + i) % 2 ? 1 : -1) * 0.12);
        const liquid = paints[(i + k) % 4];
        if ((k + i) % 3 === 0) { b.shape(liquid, new THREE.ConeGeometry(0.1, 0.17, 12), gx, t.h + 0.085, gz); b.shape(m.trim, new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), gx, t.h + 0.2, gz); } // flask
        else if ((k + i) % 3 === 1) { b.shape(liquid, new THREE.CylinderGeometry(0.075, 0.075, 0.12, 12), gx, t.h + 0.06, gz); b.shape(m.trim, new THREE.TorusGeometry(0.077, 0.008, 5, 14), gx, t.h + 0.17, gz, new THREE.Euler(Math.PI / 2, 0, 0)); } // beaker
        else { b.box(m.oak, 0.3, 0.03, 0.08, gx, t.h + 0.11, gz); for (let q = -1; q < 2; q++) b.shape(paints[(i + q + 4) % 4], new THREE.CylinderGeometry(0.018, 0.018, 0.17, 7), gx + q * 0.09, t.h + 0.1, gz); } // test tubes
      }
      break;
    }
    case 'vent':
      b.box(m.trim, t.w, t.h, t.d, x, t.h / 2, z); b.box(m.dark, t.w - 0.24, 0.9, 0.02, x, 1.42, t.y + t.d + 0.005); b.box(m.metal, t.w - 0.1, 0.05, 0.12, x, 0.92, t.y + t.d);
      b.shape(m.green, new THREE.SphereGeometry(0.13, 12, 10), x - 0.3, 1.12, t.y + t.d - 0.02); b.box(m.yellow, 0.34, 0.3, 0.02, x + 0.45, 0.5, t.y + t.d + 0.01); b.box(m.metal, 0.4, 2, 0.4, x, t.h + 1, z);
      break;
    case 'jars':
      b.box(m.oak, t.w, t.h, 0.04, x, t.h / 2, z); for (const side of [-1, 1]) b.box(m.oak, 0.05, t.h, t.d, x + side * (t.w / 2 - 0.025), t.h / 2, z);
      for (let level = 0; level <= 4; level++) {
        const y = 0.06 + (level * (t.h - 0.1)) / 4; b.box(m.oak, t.w, 0.05, t.d, x, y, z);
        if (level < 4) for (const side of [-1, 1]) for (let k = 0; k < 7; k++) { const jx = t.x + 0.2 + k * 0.25; b.shape(paints[(k * 3 + level + i) % 4], new THREE.CylinderGeometry(0.075, 0.075, 0.2, 9), jx, y + 0.13, z + side * 0.12); b.shape(m.trim, new THREE.CylinderGeometry(0.08, 0.08, 0.05, 9), jx, y + 0.25, z + side * 0.12); }
      }
      break;
    case 'crate':
      b.box(m.oak, t.w, 0.7, t.d, x, 0.35, z); b.box(colour, t.w - 0.1, 0.5, t.d * 0.6, x, 0.95, z); b.box(m.trim, t.w + 0.01, 0.1, 0.3, x, 0.4, z);
      break;
    case 'skeleton': {
      // Mr Bones, who is taught on
      const bone = m.trim; const y = 0.16;
      b.shape(m.dark, new THREE.CylinderGeometry(0.22, 0.25, 0.06, 14), x, 0.03, z); b.box(m.metal, 0.03, 1.2, 0.03, x, 0.65, z - 0.1);
      for (const side of [-1, 1]) {
        b.box(bone, 0.05, 0.62, 0.05, x + side * 0.09, y + 0.34, z); b.box(bone, 0.08, 0.04, 0.17, x + side * 0.09, y + 0.02, z + 0.05);
        b.shape(bone, new THREE.BoxGeometry(0.04, 0.32, 0.04), x + side * 0.24, y + 0.97, z, new THREE.Euler(0, 0, side * 0.25)); b.shape(bone, new THREE.BoxGeometry(0.035, 0.3, 0.035), x + side * 0.27, y + 0.69, z + 0.05, new THREE.Euler(-0.4, 0, -side * 0.1));
        b.box(m.dark, 0.06, 0.07, 0.02, x + side * 0.055, y + 1.42, z + 0.125);
      }
      b.box(bone, 0.26, 0.11, 0.13, x, y + 0.7, z); b.box(bone, 0.045, 0.5, 0.045, x, y + 0.98, z);
      for (let k = 0; k < 4; k++) b.box(bone, 0.3 - Math.abs(k - 1) * 0.04, 0.035, 0.17, x, y + 0.9 + k * 0.085, z);
      b.box(bone, 0.26, 0.24, 0.24, x, y + 1.41, z); b.box(bone, 0.17, 0.07, 0.18, x, y + 1.27, z + 0.02); b.box(m.dark, 0.13, 0.018, 0.02, x, y + 1.3, z + 0.125);
      break;
    }
    case 'volcano': {
      // Somebody's homework. The lava that moves is in lab.ts.
      b.box(m.top, t.w, 0.06, t.d, x, 0.52, z); b.box(m.oak, t.w - 0.3, 0.5, t.d - 0.3, x, 0.25, z);
      b.shape(m.green, new THREE.CylinderGeometry(0.84, 0.88, 0.08, 18), x, 0.59, z); b.shape(m.oak, new THREE.CylinderGeometry(0.2, 0.78, 0.85, 14), x, 1.05, z);
      for (let k = 0; k < 6; k++) { const a = k * 1.05; b.shape(m.red, new THREE.BoxGeometry(0.1, 0.5 + (k % 3) * 0.14, 0.05), x + Math.cos(a) * 0.4, 1.17 - (k % 3) * 0.05, z + Math.sin(a) * 0.4, new THREE.Euler(0, -a + Math.PI / 2, 0).set(Math.sin(a) * 0.6, -a + Math.PI / 2, 0)); }
      break;
    }
    case 'cabinet':
      b.box(m.top, t.w, 0.05, t.d, x, t.h - 0.025, z); b.box(m.trim, t.w - 0.04, t.h - 0.05, t.d - 0.04, x, (t.h - 0.05) / 2, z);
      for (const k of [-1, 1]) { b.box(colour, t.w - 0.02, t.h - 0.2, t.d / 2 - 0.08, x, t.h / 2 - 0.02, z + (k * t.d) / 4); }
      book(x, t.h, z - 0.4, 0.3, i); book(x, t.h + 0.045, z - 0.4, 0.8, i + 1);
      b.shape(m.yellow, new THREE.CylinderGeometry(0.1, 0.08, 0.2, 12), x, t.h + 0.1, z + 0.4);
      break;
  }
}
