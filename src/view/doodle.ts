import * as THREE from 'three';
import { M, TURN } from '../sim/maths';
import { heightOf, RULES, type Player } from '../sim/world';
import { flat } from './classroom';
import { crumpled, materials, ruler, supply } from './items';
import { COLOURS, crayon, face, hair, INK, label, NAMES, plainPaper } from './papers';

const outline = new THREE.LineBasicMaterial({ color: INK });
const angle = (a: number) => (a / TURN) * Math.PI * 2;

function paperBox(w: number, h: number, d: number, m: THREE.Material | THREE.Material[]) {
  const g = new THREE.BoxGeometry(w, h, d);
  const box = new THREE.Mesh(g, m);
  box.castShadow = true;
  box.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), outline));
  return box;
}

/** A classmate folded out of paper. It faces +z, and everything it does is read from the world. */
export class Doodle {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private legs: THREE.Object3D[] = [];
  private arms: THREE.Object3D[] = [];
  private head: THREE.Object3D;
  private held = new THREE.Group();
  private stick = ruler();
  private slot = -1;
  private crumple: THREE.Mesh;
  private tag: THREE.Sprite;
  private stride = 0;
  private throwing = 0;
  private last = { x: 0, y: 0 };

  constructor(who: number) {
    const shirt = new THREE.MeshLambertMaterial({ map: crayon(COLOURS[who], who % 2 === 1) });
    const paper = new THREE.MeshLambertMaterial({ map: plainPaper() });
    const trousers = new THREE.MeshLambertMaterial({ map: crayon(['#4b5a8c', '#7d6148', '#56606e', '#3f6f8f'][who], false) });
    const mane = new THREE.MeshLambertMaterial({ map: hair(who) });
    const skin = new THREE.MeshLambertMaterial({ map: face(who) });

    for (const side of [-1, 1]) {
      const leg = new THREE.Group(); const shape = paperBox(0.15, 0.5, 0.16, trousers); shape.position.y = -0.25;
      const shoe = paperBox(0.16, 0.08, 0.24, flat(INK)); shoe.position.set(0, -0.48, 0.04);
      leg.add(shape, shoe); leg.position.set(side * 0.1, 0.52, 0); this.legs.push(leg);
      const arm = new THREE.Group(); const sleeve = paperBox(0.11, 0.26, 0.12, shirt); sleeve.position.y = -0.12;
      const hand = paperBox(0.09, 0.18, 0.1, paper); hand.position.y = -0.33;
      arm.add(sleeve, hand); arm.position.set(side * 0.28, 1.0, 0); this.arms.push(arm);
    }
    const torso = paperBox(0.44, 0.52, 0.26, shirt); torso.position.y = 0.78;
    this.head = new THREE.Group();
    // Box sides in order: right, left, top, bottom, front, back.
    const skull = paperBox(0.46, 0.44, 0.38, [mane, mane, mane, paper, skin, mane]); skull.position.y = 0.24;
    this.head.add(skull); this.head.position.y = 1.05;
    this.addHair(who, mane);
    // The character's own right hand is on the -x side.
    this.held.position.set(0, -0.44, 0.06); this.arms[0].add(this.held);
    this.stick.scale.setScalar(1.7); this.stick.rotation.y = Math.PI; this.stick.position.set(0, -0.4, 0); this.stick.visible = false; this.arms[0].add(this.stick);
    this.body.add(...this.legs, ...this.arms, torso, this.head);

    this.crumple = new THREE.Mesh(crumpled(0.24, 2, who + 2), materials.paper);
    this.crumple.castShadow = true;
    this.crumple.add(new THREE.Mesh(crumpled(0.236, 2, who + 9), new THREE.MeshLambertMaterial({ color: COLOURS[who], flatShading: true })));
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: label(NAMES[who], COLOURS[who]), transparent: true }));
    this.tag.scale.set(0.72, 0.18, 1);
    this.root.add(this.body, this.crumple, this.tag);
  }

  private addHair(who: number, m: THREE.Material) {
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => { const b = paperBox(w, h, d, m); b.position.set(x, y, z); b.rotation.z = tilt; this.head.add(b); };
    if (who === 0) { add(0.1, 0.14, 0.06, 0.05, 0.5, 0.08, -0.35); add(0.1, 0.11, 0.06, -0.06, 0.49, 0.04, 0.3); }
    if (who === 1) for (let i = 0; i < 4; i++) add(0.07, 0.15, 0.07, -0.16 + i * 0.105, 0.5, 0, 0.45 - i * 0.3);
    if (who === 2) { const cap = flat('#f2b632'); const top = paperBox(0.5, 0.13, 0.42, cap); top.position.y = 0.48; const brim = paperBox(0.42, 0.03, 0.2, cap); brim.position.set(0, 0.43, 0.29); this.head.add(top, brim); }
    if (who === 3) { add(0.12, 0.3, 0.12, 0.3, 0.2, -0.05, 0.3); add(0.12, 0.3, 0.12, -0.3, 0.2, -0.05, -0.3); }
  }

  threw() { this.throwing = 0.24; }

  show(p: Player, x: number, z: number, yaw: number, pitch: number, seconds: number, hidden: boolean, time: number) {
    this.root.position.set(x, 0, z);
    this.root.visible = !hidden;
    const gone = p.out > 0 ? (RULES.outTicks - p.out) / 60 : -1;
    // Out: scrunch up, then drop and roll as a ball. Back again: pop open.
    const folding = gone < 0 ? 0 : Math.min(1, gone / 0.22);
    const fresh = p.out === 0 && p.shield > 0 ? Math.min(1, (RULES.shieldTicks - p.shield) / 18) : 1;
    const pop = fresh < 1 ? Math.sin(fresh * Math.PI * 0.72) * 1.2 : 1;
    this.body.visible = folding < 1 && (p.shield === 0 || fresh < 1 || Math.floor(p.shield / 7) % 2 === 0);
    const tall = heightOf(p) / RULES.height;
    this.body.scale.set((1 - folding * 0.8) * pop, tall * (1 - folding * 0.75) * pop, (1 - folding * 0.8) * pop);
    this.body.position.y = folding * 0.4;
    this.body.rotation.y = Math.PI / 2 - angle(yaw) + folding * 5;
    this.crumple.visible = gone > 0.14;
    if (this.crumple.visible) {
      const t = gone - 0.14;
      this.crumple.position.set(Math.sin(p.x) * Math.min(0.5, t * 0.8), Math.max(0.2, 0.75 - 4.9 * t * t + (t > 0.35 ? Math.abs(Math.sin((t - 0.35) * 9)) * 0.22 * Math.exp(-(t - 0.35) * 5) : 0)), 0);
      this.crumple.rotation.set(Math.min(t, 1) * 5, 0, Math.min(t, 1) * 3);
    }
    this.tag.visible = p.out === 0;
    this.tag.position.y = heightOf(p) / M + 0.28;

    const moved = Math.hypot(x - this.last.x, z - this.last.y);
    this.last = { x, y: z };
    const walking = seconds > 0 ? Math.min(1, moved / seconds / 3) : 0;
    this.stride += moved < 1 ? moved * 3.4 : 0;
    const swing = Math.sin(this.stride) * 0.75 * walking;
    this.legs[0].rotation.x = swing; this.legs[1].rotation.x = -swing;
    this.throwing = Math.max(0, this.throwing - seconds);
    const lift = -angle(pitch);
    const thrown = this.throwing > 0 ? Math.sin((this.throwing / 0.24) * Math.PI) : 0;
    this.arms[0].rotation.x = -1.1 + lift - thrown * 1.5;
    this.arms[0].rotation.z = 0;
    this.arms[1].rotation.x = -swing * 0.8 - 0.15;
    this.stick.visible = p.swing > 0; this.held.visible = !this.stick.visible;
    if (p.swing > 0) { const t = 1 - p.swing / RULES.ruler.active; this.arms[0].rotation.x = -1.5; this.arms[0].rotation.z = -1.3 + t * 2.4; }
    this.head.rotation.x = Math.max(-0.6, Math.min(0.6, lift));
    this.head.rotation.z = Math.sin(time * 2 + p.x) * 0.04;
    if (p.slot !== this.slot) { this.slot = p.slot; this.held.clear(); const s = supply(p.slot); s.scale.multiplyScalar(1.9); s.rotation.y = Math.PI; this.held.add(s); }
  }
}
