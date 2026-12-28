import * as THREE from 'three';
import type { Scene } from '../game/fates';
import { flat } from './classroom';
import { paperBox } from './doodle';
import { INK, paint } from './papers';

const face = (cross: boolean) => paint(256, 256, (c) => {
  c.fillStyle = cross ? '#ffd9cf' : '#fffdf7'; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = INK; c.fillStyle = INK; c.lineCap = 'round';
  // Glasses on the end of the nose
  c.fillStyle = '#eaf6ff'; c.lineWidth = 10;
  for (const x of [78, 178]) { c.beginPath(); c.arc(x, 118, 36, 0, 7); c.fill(); c.stroke(); }
  c.beginPath(); c.moveTo(114, 116); c.lineTo(142, 116); c.stroke();
  c.fillStyle = INK;
  if (cross) {
    for (const [x, side] of [[78, 1], [178, -1]]) { c.beginPath(); c.arc(x + side * 6, 122, 11, 0, 7); c.fill(); c.lineWidth = 17; c.beginPath(); c.moveTo(x - side * 42, 58); c.lineTo(x + side * 34, 88); c.stroke(); }
    c.fillStyle = '#7d1d1d'; c.beginPath(); c.roundRect(72, 178, 112, 54, 18); c.fill(); c.lineWidth = 8; c.stroke();
    c.fillStyle = '#fff'; c.fillRect(82, 182, 92, 13); c.fillRect(88, 218, 80, 10);
    c.strokeStyle = '#d23822'; c.lineWidth = 8; c.beginPath(); c.moveTo(214, 26); c.lineTo(222, 46); c.lineTo(244, 48); c.moveTo(232, 20); c.lineTo(236, 34); c.lineTo(250, 34); c.stroke();
  } else {
    c.lineWidth = 11;
    for (const x of [78, 178]) { c.beginPath(); c.arc(x, 128, 17, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(x, 78, 26, Math.PI * 1.2, Math.PI * 1.8); c.stroke(); }
    c.fillStyle = '#ef8f9b'; c.globalAlpha = 0.5; for (const x of [42, 214]) { c.beginPath(); c.arc(x, 172, 19, 0, 7); c.fill(); } c.globalAlpha = 1;
    c.beginPath(); c.arc(128, 178, 36, 0.15, Math.PI - 0.15); c.stroke();
  }
  c.strokeStyle = INK; c.lineWidth = 7; c.strokeRect(2, 2, 252, 252);
});

/** The teacher: also made of paper, but taller, and not amused. */
export class Teacher {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private faces = { cross: face(true), happy: face(false) };
  private skin = new THREE.MeshLambertMaterial({ map: this.faces.cross });

  constructor() {
    const wool = flat('#7a3b69'); const tweed = flat('#4a525c'); const grey = flat('#c9ccd4'); const paper = flat('#fffdf7'); const red = flat('#d23822');
    const add = (to: THREE.Object3D, m: THREE.Material | THREE.Material[], w: number, h: number, d: number, x: number, y: number, z: number) => { const b = paperBox(w, h, d, m); b.position.set(x, y, z); to.add(b); return b; };
    for (const side of [-1, 1]) add(this.body, flat(INK), 0.17, 0.12, 0.3, side * 0.12, 0.06, 0.05);
    add(this.body, tweed, 0.5, 0.72, 0.3, 0, 0.48, 0);
    add(this.body, wool, 0.56, 0.6, 0.32, 0, 1.14, 0);
    add(this.body, paper, 0.16, 0.3, 0.02, 0, 1.28, 0.165);
    add(this.body, red, 0.12, 0.08, 0.05, 0, 1.38, 0.18);
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      add(arm, wool, 0.14, 0.4, 0.15, 0, -0.18, 0); add(arm, paper, 0.11, 0.16, 0.12, 0, -0.44, 0);
      arm.position.set(side * 0.36, 1.38, 0); arm.rotation.order = 'ZXY'; this.body.add(arm); this.arms.push(arm);
    }
    // A very large marking pen
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 8), red); pen.position.set(0, -0.5, 0.14); pen.rotation.x = 1.2; pen.castShadow = true; this.arms[0].add(pen);
    add(this.head, [grey, grey, grey, paper, this.skin, grey], 0.5, 0.5, 0.42, 0, 0.26, 0);
    for (const x of [-0.17, 0, 0.17]) add(this.head, grey, 0.2, 0.1, 0.46, x, 0.53, 0);
    const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), grey); bun.position.set(0, 0.68, -0.05); bun.castShadow = true;
    this.head.add(bun); this.head.position.y = 1.46;
    this.body.add(this.head); this.root.add(this.body);
  }

  /** `t` is seconds since this scene began. */
  act(kind: Scene['kind'], t: number, calm: boolean) {
    const beat = calm ? 0 : 1;
    const [pen, free] = this.arms;
    const happy = kind === 'star';
    this.skin.map = happy ? this.faces.happy : this.faces.cross;
    this.body.position.y = 0; this.body.rotation.set(0, 0, 0); this.head.rotation.set(0, 0, 0);
    pen.rotation.set(-0.3, 0, 0); free.rotation.set(-0.2, 0, 0);
    if (kind === 'angry') {
      // Stamps in, then shakes both fists at the class
      this.body.position.y = Math.abs(Math.sin(t * 9)) * 0.1 * beat;
      pen.rotation.set(-2.5 + Math.sin(t * 22) * 0.2 * beat, 0, -0.3); free.rotation.set(-2.5 - Math.sin(t * 22) * 0.2 * beat, 0, 0.3);
      this.head.rotation.z = Math.sin(t * 26) * 0.05 * beat;
    } else if (kind === 'homework') {
      const up = Math.min(1, t * 3) * (t < 0.9 ? 1 : Math.max(0.35, 1 - (t - 0.9) * 5));
      pen.rotation.x = -0.3 - up * 2.5; free.rotation.set(-0.6, 0, 0.5); this.head.rotation.x = 0.12;
    } else if (kind === 'chicken') {
      pen.rotation.x = -1.35; free.rotation.set(-0.7, 0, 0.55); this.head.rotation.z = Math.sin(t * 5) * 0.09 * beat; this.body.rotation.x = 0.08;
    } else if (kind === 'warning') {
      free.rotation.set(-2.1, 0, 0.1 + Math.sin(t * 13) * 0.4 * beat); this.head.rotation.x = 0.1;
    } else {
      const clap = Math.sin(t * 14) * 0.18 * beat;
      pen.rotation.set(-1.5, 0, 0.35 + clap); free.rotation.set(-1.5, 0, -0.35 - clap); this.body.position.y = Math.abs(Math.sin(t * 7)) * 0.05 * beat; this.head.rotation.z = Math.sin(t * 7) * 0.08 * beat;
    }
  }
}
