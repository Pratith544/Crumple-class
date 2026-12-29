import * as THREE from 'three';
import { M, TURN } from '../sim/maths';
import { heightOf, RULES, type Kind, type Player } from '../sim/world';
import { flat } from './classroom';
import { inkMaterial } from './ink';
import { crumpled, materials, ruler, supply } from './items';
import { crayon, face, hair, INK, nameTag, plainPaper, SHIRTS, slip } from './papers';
import type { Member } from '../game/cast';
import type { Act } from './ending';

const outline = new THREE.LineBasicMaterial({ color: INK });
const angle = (a: number) => (a / TURN) * Math.PI * 2;

export function paperBox(w: number, h: number, d: number, m: THREE.Material | THREE.Material[]) {
  const g = new THREE.BoxGeometry(w, h, d);
  const box = new THREE.Mesh(g, m);
  box.castShadow = true;
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(g), outline);
  lines.name = 'outline';
  box.add(lines);
  return box;
}

const FLINCH = 0.55;
const ICE = new THREE.Color('#a8deff');
const starShape = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const r = i % 2 ? 0.032 : 0.07; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false });
})();

/** A classmate folded out of paper. It faces +z, and everything it does is read from the world. */
export class Doodle {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private legs: THREE.Object3D[] = [];
  private arms: THREE.Object3D[] = [];
  private head: THREE.Object3D;
  private held = new THREE.Group();
  private stick = ruler();
  private kind = -1;
  /** Smoothed: how fast they walk (0 to 1), and which way compared with where they look. */
  private pace = 0;
  private way = 0;
  private crumple: THREE.Mesh;
  private tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  private label!: ReturnType<typeof nameTag>;
  /** Tips the whole body away from a hit, whichever way it is facing. */
  private lean = new THREE.Group();
  private stars = new THREE.Group();
  private skin: THREE.MeshLambertMaterial;
  private faces: { calm: THREE.Texture; sore: THREE.Texture; cry?: THREE.Texture };
  private props: Partial<Record<Act, THREE.Object3D[]>> = {};
  private tears: THREE.Mesh[] = [];
  private cough = 0;
  /** Seconds until the ink on them has dried and gone. */
  private wet = 0;
  private spots: THREE.Mesh[] = [];
  private look: number;
  private flinch = 0;
  private dizzy = 0;
  private blow = { axis: new THREE.Vector3(1, 0, 0), strength: 0, squash: 0 };
  private stride = 0;
  private throwing = 0;
  private last = { x: 0, y: 0 };
  private outlines: THREE.Object3D[] = [];

  /** In a crowd, small details are left out sooner, so that phones and older PCs keep up. */
  constructor(member: Member, private crowd: boolean) {
    const who = (this.look = member.look);
    const shirt = new THREE.MeshLambertMaterial({ map: crayon(SHIRTS[who], who % 2 === 1) });
    const paper = new THREE.MeshLambertMaterial({ map: plainPaper() });
    const trousers = new THREE.MeshLambertMaterial({ map: crayon(['#4b5a8c', '#7d6148', '#56606e', '#3f6f8f', '#55704a', '#8c4b5a', '#5b6fa8', '#6a5a7c', '#3c4a4f', '#a8664a'][who], false) });
    const mane = new THREE.MeshLambertMaterial({ map: hair(who) });
    this.faces = { calm: face(who), sore: face(who, true) };
    const skin = (this.skin = new THREE.MeshLambertMaterial({ map: this.faces.calm }));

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
    for (const [to, size, x, y, z] of [[this.head, 0.3, 0.07, 0.27, 0.197], [this.body, 0.36, -0.06, 0.8, 0.136], [this.head, 0.32, 0, 0.25, -0.197], [this.body, 0.36, 0.05, 0.85, -0.136]] as [THREE.Object3D, number, number, number, number][]) {
      const spot = new THREE.Mesh(new THREE.PlaneGeometry(size, size), inkMaterial()); spot.position.set(x, y, z); spot.rotation.z = x * 20; spot.visible = false; to.add(spot); this.spots.push(spot);
    }
    // The character's own right hand is on the -x side.
    this.held.position.set(0, -0.44, 0.06); this.arms[0].add(this.held);
    this.stick.scale.setScalar(1.7); this.stick.rotation.y = Math.PI; this.stick.position.set(0, -0.4, 0); this.stick.visible = false; this.arms[0].add(this.stick);
    this.body.add(...this.legs, ...this.arms, torso, this.head);

    this.crumple = new THREE.Mesh(crumpled(0.24, 2, who + 2), materials.paper);
    this.crumple.castShadow = true;
    this.crumple.add(new THREE.Mesh(crumpled(0.236, 2, who + 9), new THREE.MeshLambertMaterial({ color: SHIRTS[who], flatShading: true })));
    this.tag.center.set(0.5, 0);
    this.call(member);
    for (let i = 0; i < 4; i++) {
      const star = new THREE.Mesh(starShape, flat(i % 2 ? '#ffffff' : '#ffc933', { emissive: '#554400' }));
      star.position.set(Math.cos((i * Math.PI) / 2) * 0.36, 0, Math.sin((i * Math.PI) / 2) * 0.36);
      this.stars.add(star);
    }
    this.body.traverse((o) => { 
      if (o.name === 'outline') this.outlines.push(o);
      if (crowd && o instanceof THREE.Mesh && o.castShadow) { o.geometry.computeBoundingSphere(); o.castShadow = o.geometry.boundingSphere!.radius > 0.25; }
    });
    this.body.rotation.order = 'YXZ';
    this.legs.forEach((l) => { l.rotation.order = 'YXZ'; });
    this.lean.add(this.body);
    this.root.add(this.lean, this.stars, this.crumple, this.tag);
  }

  /** Puts this name on their tag. */
  call(member: Member) {
    this.label?.map.dispose();
    this.label = nameTag(member.name, member.bot);
    this.tag.material.map = this.label.map;
    this.tag.material.needsUpdate = true;
  }

  dispose() {
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshLambertMaterial[]) if (m.map && m !== inkMaterial()) m.map.dispose();
    });
    Object.values(this.faces).forEach((f) => f.dispose());
    this.label.map.dispose();
    this.tag.material.dispose();
  }

  private addHair(who: number, m: THREE.Material) {
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => { const b = paperBox(w, h, d, m); b.position.set(x, y, z); b.rotation.z = tilt; this.head.add(b); };
    if (who === 0) { add(0.1, 0.14, 0.06, 0.05, 0.5, 0.08, -0.35); add(0.1, 0.11, 0.06, -0.06, 0.49, 0.04, 0.3); }
    if (who === 1) for (let i = 0; i < 4; i++) add(0.07, 0.15, 0.07, -0.16 + i * 0.105, 0.5, 0, 0.45 - i * 0.3);
    if (who === 2) { const cap = flat('#f2b632'); const top = paperBox(0.5, 0.13, 0.42, cap); top.position.y = 0.48; const brim = paperBox(0.42, 0.03, 0.2, cap); brim.position.set(0, 0.43, 0.29); this.head.add(top, brim); }
    if (who === 3) { add(0.12, 0.3, 0.12, 0.3, 0.2, -0.05, 0.3); add(0.12, 0.3, 0.12, -0.3, 0.2, -0.05, -0.3); }
    if (who === 4) for (let i = 0; i < 9; i++) add(0.15, 0.13, 0.15, -0.17 + (i % 3) * 0.17, 0.5 + (i % 2) * 0.05, -0.12 + Math.floor(i / 3) * 0.13, i * 0.5); // curls
    if (who === 6) for (const side of [-1, 1]) { const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), m); bun.castShadow = true; bun.position.set(side * 0.19, 0.54, -0.04); this.head.add(bun); }
    if (who === 7) { // a bobble hat
      const wool = flat('#2b7fd4'); const hat = paperBox(0.5, 0.2, 0.42, wool); hat.position.y = 0.5; const rim = paperBox(0.53, 0.08, 0.45, flat('#ffffff')); rim.position.y = 0.42;
      const bobble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), flat('#ffffff')); bobble.position.y = 0.66; this.head.add(hat, rim, bobble);
    }
    if (who === 8) { // a pirate's headscarf
      const cloth = flat('#c5304a'); const scarf = paperBox(0.5, 0.14, 0.42, cloth); scarf.position.y = 0.45; this.head.add(scarf);
      for (const tilt of [0.3, 0.8]) { const end = paperBox(0.08, 0.24, 0.03, cloth); end.position.set(0.28, 0.32, -0.12); end.rotation.z = tilt; this.head.add(end); }
    }
    if (who === 9) for (const side of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), m); ear.castShadow = true; ear.position.set(side * 0.15, 0.55, 0.02); ear.rotation.set(0, Math.PI / 4, -side * 0.12); this.head.add(ear); }
    if (who === 5) { // a paper crown
      const gold = flat('#ffc933');
      const band = paperBox(0.5, 0.09, 0.42, gold); band.position.y = 0.47; this.head.add(band);
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) { const point = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 4), gold); point.position.set(-0.18 + i * 0.12, 0.58, side * 0.19); this.head.add(point); }
    }
  }

  /** Makes this one see-through, with no name, nothing in its hands and no shadow: what you really did, next to what you do now. */
  haunt() {
    this.haunting = true;
    const seen = new Map<THREE.Material, THREE.Material>();
    const pale = (m: THREE.Material) => {
      let copy = seen.get(m);
      if (!copy) { copy = m === this.skin ? m : m.clone(); copy.transparent = true; copy.opacity = 0.62; copy.depthWrite = false; if (copy instanceof THREE.MeshLambertMaterial) { copy.color.lerp(ICE, 0.65); copy.emissive.set('#3f86b8'); } seen.set(m, copy); }
      return copy;
    };
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
      o.castShadow = false;
      o.material = Array.isArray(o.material) ? o.material.map(pale) : pale(o.material as THREE.Material);
    });
  }
  private haunting = false;

  /** The match has jumped to another moment, so nothing hurts any more. */
  recover() { this.flinch = this.dizzy = this.wet = this.cough = this.throwing = 0; }
  threw() { this.throwing = 0.24; }
  inked() { this.wet = 5; }
  coughed() { this.cough = 0.7; }
  /** After the match: makes the name tag smaller, higher or, at 0, hides it. */
  tagged(size: number, up: number) { this.tag.visible = size > 0; this.tag.scale.multiplyScalar(size); this.tag.position.y += up; }

  /** What this classmate carries or wears for their part in the ending. Made when first needed. */
  private dress(part: Act): THREE.Object3D[] {
    const made: THREE.Object3D[] = [];
    const add = (to: THREE.Object3D, o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); to.add(o); made.push(o); return o; };
    if (part === 'chicken') {
      const red = flat('#e2452f'); const cream = flat('#fff6d8'); const beak = flat('#f59a1a');
      for (const [z, h] of [[0.16, 0.24], [0.03, 0.34], [-0.1, 0.24]]) { const tip = add(this.head, new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), red), 0, 0.5 + h / 2, z); tip.scale.set(0.6, h * 5.5, 0.75); }
      const nose = add(this.head, new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), beak), 0, 0.22, 0.29); nose.rotation.x = Math.PI / 2;
      add(this.head, paperBox(0.06, 0.1, 0.03, red), 0, 0.1, 0.23);
      this.arms.forEach((arm, i) => { for (let k = 0; k < 3; k++) { const f = add(arm, paperBox(0.05, 0.4 - k * 0.06, 0.15, cream), (i ? 1 : -1) * 0.09, -0.2 - k * 0.02, -0.1 - k * 0.1); f.rotation.x = 0.35 + k * 0.25; } });
      for (let k = -1; k < 2; k++) { const f = add(this.body, paperBox(0.13, 0.42, 0.04, k ? cream : flat('#ffd94a')), k * 0.11, 0.86, -0.27); f.rotation.set(-0.6, 0, -k * 0.35); }
      add(this.body, paperBox(0.5, 0.4, 0.32, cream), 0, 0.76, 0);
      const wet = new THREE.MeshLambertMaterial({ color: '#5fb4ea', emissive: '#1c4a68' });
      for (let k = 0; k < 14; k++) { const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), wet); this.head.add(drop); made.push(drop); this.tears.push(drop); }
    } else if (part === 'warning') {
      add(this.body, paperBox(0.3, 0.4, 0.015, new THREE.MeshLambertMaterial({ map: slip() })), 0, 0.84, 0.36);
    } else if (part === 'star') {
      const gold = flat('#ffc933', { emissive: '#6b4a00' });
      const badge = add(this.body, new THREE.Mesh(starShape, gold), 0, 0.84, 0.15); badge.scale.setScalar(2.6);
      const crown = add(this.root, new THREE.Mesh(starShape, gold), 0, 2.0, 0); crown.scale.setScalar(3.4); crown.name = 'big';
      for (const side of [-1, 1]) { const ribbon = add(this.body, paperBox(0.07, 0.22, 0.012, flat('#e2452f')), side * 0.05, 0.62, 0.14); ribbon.rotation.z = side * 0.25; }
    }
    return made;
  }

  /** Plays a part after the match. Call it after `show`. `t` is seconds since the scene began. */
  act(part: Act, time: number, t: number) {
    (this.props[part] ??= this.dress(part)).forEach((o) => { o.visible = true; });
    this.held.visible = this.stick.visible = false;
    this.tag.position.y = 1.86;
    const [right, left] = this.arms;
    const shiver = Math.sin(time * 38) * 0.012;
    if (part === 'scared') {
      this.body.position.x = shiver; right.rotation.set(-2.5, 0, 0.5); left.rotation.set(-2.5, 0, -0.5); this.body.scale.y *= 0.95; this.skin.map = this.faces.sore;
    } else if (part === 'homework') {
      // Looks up, then only the head is left
      this.head.rotation.x = t < 0.9 ? -0.45 : 0.1; this.skin.map = t < 0.75 ? this.faces.calm : this.faces.sore;
      right.rotation.set(-0.2, 0, 0); left.rotation.set(-0.2, 0, 0); this.head.rotation.z = Math.sin(time * 3) * 0.1; this.stars.visible = t > 1.2; this.stars.position.y = 1.82;
    } else if (part === 'chicken') {
      this.faces.cry ??= face(this.look, false, true);
      this.skin.map = this.faces.cry;
      const bob = Math.abs(Math.sin(time * 5));
      this.body.position.y = -0.3 + bob * 0.09;
      this.legs.forEach((l, i) => { const side = i ? 1 : -1; l.rotation.set(-1.05 - bob * 0.12, side * 0.75, 0); });
      const flap = 0.75 + Math.sin(time * 10) * 0.5;
      right.rotation.set(0.35, 0, -flap); left.rotation.set(0.35, 0, flap);
      this.head.rotation.set(-0.12 + Math.sin(time * 10) * 0.1, Math.sin(time * 2.4) * 0.25, 0);
      this.tag.position.y = 1.62;
      this.tears.forEach((d, i) => {
        const k = (time * 1.3 + i / this.tears.length) % 1; const side = i % 2 ? 1 : -1;
        d.position.set(side * (0.15 + k * 0.5), 0.28 + k * 0.55 - k * k * 1.5, 0.22 + k * 0.16); d.scale.setScalar(1.3 - k * 0.6);
      });
    } else if (part === 'warning') {
      right.rotation.set(-1.15, 0, 0.3); left.rotation.set(-1.15, 0, -0.3); this.head.rotation.x = 0.28; this.body.position.x = shiver * 0.6;
    } else {
      const hop = Math.abs(Math.sin(time * 5)) * 0.1;
      this.body.position.y = hop; right.rotation.set(-2.9, 0, -0.35); left.rotation.set(-2.9, 0, 0.35);
      const big = this.props.star!.find((o) => o.name === 'big')!; big.rotation.y = time * 2.2; big.position.y = 2.32 + hop;
      big.scale.setScalar(3.4 * Math.min(1, t * 3));
    }
  }

  /** Knocked by something travelling along (x, z). `flattened` squashes them like an accordion, for the ruler. */
  ouch(x: number, z: number, strength: number, flattened: boolean, seesStars: boolean) {
    const far = Math.hypot(x, z) || 1;
    this.blow = { axis: new THREE.Vector3(z / far, 0, -x / far), strength, squash: flattened ? 0.55 : 0.16 * strength };
    this.flinch = FLINCH;
    if (seesStars) this.dizzy = 1.3;
  }

  show(p: Player, kind: Kind, x: number, z: number, yaw: number, pitch: number, seconds: number, hidden: boolean, time: number, seenFrom: THREE.Vector3) {
    this.root.position.set(x, 0, z);
    this.root.visible = !hidden;
    this.body.position.x = 0;
    for (const worn of Object.values(this.props)) for (const o of worn) o.visible = false;
    const gone = p.out > 0 ? (RULES.outTicks - p.out) / 60 : -1;
    // Out: scrunch up, then drop and roll as a ball. Back again: pop open.
    const folding = gone < 0 ? 0 : Math.min(1, gone / 0.22);
    const fresh = p.out === 0 && p.shield > 0 ? Math.min(1, (RULES.shieldTicks - p.shield) / 18) : 1;
    const pop = fresh < 1 ? Math.sin(fresh * Math.PI * 0.72) * 1.2 : 1;
    this.body.visible = folding < 1 && (p.shield === 0 || fresh < 1 || Math.floor(p.shield / 7) % 2 === 0);
    const tall = heightOf(p) / RULES.height;
    this.body.scale.set((1 - folding * 0.8) * pop, tall * (1 - folding * 0.75) * pop, (1 - folding * 0.8) * pop);
    // A hit: thrown back fast, then a springy wobble until they are upright again.
    if (p.out > 0) this.flinch = this.dizzy = 0;
    this.flinch = Math.max(0, this.flinch - seconds);
    this.dizzy = Math.max(0, this.dizzy - seconds);
    const since = this.flinch > 0 ? 1 - this.flinch / FLINCH : 1;
    const spring = since < 1 ? Math.min(1, since * 14) * Math.exp(-since * 3) * Math.cos((since - 0.07) * 11) : 0;
    this.cough = p.out > 0 ? 0 : Math.max(0, this.cough - seconds);
    const sore = this.flinch > 0 || this.dizzy > 0 || p.cough > 0;
    this.lean.quaternion.setFromAxisAngle(this.blow.axis, spring * 0.5 * this.blow.strength);
    this.lean.scale.set(1 + spring * this.blow.squash * 0.6, 1 - spring * this.blow.squash, 1 + spring * this.blow.squash * 0.6);
    const map = sore ? this.faces.sore : this.faces.calm;
    if (this.skin.map !== map) this.skin.map = map;
    this.wet = p.out > 0 ? 0 : Math.max(0, this.wet - seconds);
    for (const s of this.spots) { s.visible = this.wet > 0; s.scale.setScalar(Math.min(1, this.wet)); }
    this.stars.visible = this.dizzy > 0;
    this.stars.position.y = heightOf(p) / M + 0.1 + Math.sin(time * 9) * 0.02;
    this.stars.rotation.y = time * 6;
    this.stars.children.forEach((s) => { s.rotation.y = -time * 2; s.scale.setScalar(Math.min(1, this.dizzy * 4)); });
    this.body.position.y = folding * 0.4;
    this.body.rotation.y = Math.PI / 2 - angle(yaw) + folding * 5;
    this.crumple.visible = gone > 0.14;
    if (this.crumple.visible) {
      const t = gone - 0.14;
      this.crumple.position.set(Math.sin(p.x) * Math.min(0.5, t * 0.8), Math.max(0.2, 0.75 - 4.9 * t * t + (t > 0.35 ? Math.abs(Math.sin((t - 0.35) * 9)) * 0.22 * Math.exp(-(t - 0.35) * 5) : 0)), 0);
      this.crumple.rotation.set(Math.min(t, 1) * 5, 0, Math.min(t, 1) * 3);
    }
    this.tag.visible = p.out === 0;
    this.tag.position.y = heightOf(p) / M + 0.22;
    this.label.health(p.hp);
    // Tags shrink less with distance than people do, so you can still read them across the room.
    const far = Math.hypot(seenFrom.x - x, seenFrom.z - z);
    // Pencil outlines are too thin to see from far away, and leaving them out saves work with ten people in the room.
    const near = far < (this.crowd ? 5.5 : 9);
    if (this.outlines[0].visible !== near) for (const o of this.outlines) o.visible = near;
    const size = 0.55 + 0.17 * far;
    this.tag.scale.set(size, size * (160 / 512), 1);

    const [dx, dz] = [x - this.last.x, z - this.last.y];
    const moved = Math.hypot(dx, dz);
    this.last = { x, y: z };
    if (seconds > 0 && moved < 1) {
      const soon = 1 - Math.exp(-seconds * 12);
      this.pace += (Math.min(1, moved / seconds / 4) - this.pace) * soon;
      if (moved / seconds > 0.4) {
        // Their legs point the way they walk, even sideways, while they keep looking at you.
        const turn = Math.atan2(dz, dx) - angle(yaw) - this.way;
        this.way += Math.atan2(Math.sin(turn), Math.cos(turn)) * soon;
      }
    }
    const back = Math.cos(this.way) < -0.2;
    const hips = Math.atan2(Math.sin(this.way + (back ? Math.PI : 0)), Math.cos(this.way + (back ? Math.PI : 0)));
    this.stride += (moved < 1 ? moved * 3.4 : 0) * (back ? -1 : 1);
    const swing = Math.sin(this.stride) * 0.8 * this.pace;
    this.legs[0].rotation.set(swing, -hips, 0); this.legs[1].rotation.set(-swing, -hips, 0);
    // A soft bounce with every step, and a slight lean into the walk
    this.body.position.y += (0.5 - 0.5 * Math.cos(this.stride * 2)) * 0.045 * this.pace;
    this.body.rotation.x = Math.cos(this.way) * 0.07 * this.pace;
    this.body.rotation.z = Math.sin(this.way) * 0.07 * this.pace;
    this.throwing = Math.max(0, this.throwing - seconds);
    const lift = -angle(pitch);
    const thrown = this.throwing > 0 ? Math.sin((this.throwing / 0.24) * Math.PI) : 0;
    this.arms[0].rotation.x = -1.1 + lift - thrown * 1.5;
    this.arms[0].rotation.z = 0;
    this.arms[1].rotation.x = -swing * 0.8 - 0.15;
    this.stick.visible = p.swing > 0; this.held.visible = !this.stick.visible;
    if (p.swing > 0) { const t = 1 - p.swing / RULES.ruler.active; this.arms[0].rotation.x = -1.5; this.arms[0].rotation.z = -1.3 + t * 2.4; }
    this.head.rotation.x = Math.max(-0.6, Math.min(0.6, lift));
    this.head.rotation.y = 0;
    this.head.rotation.z = Math.sin(time * 2 + p.x) * 0.04 + spring * 0.55 * this.blow.strength + (this.dizzy > 0 ? Math.sin(time * 8) * 0.12 : 0);
    if (spring !== 0 && p.swing === 0) { const fling = Math.abs(spring) * 1.7 * this.blow.strength; this.arms[1].rotation.x -= fling; this.arms[1].rotation.z = fling * 0.6; if (this.throwing === 0) this.arms[0].rotation.z = -fling * 0.5; } else this.arms[1].rotation.z = 0;
    if (p.cough > 0) {
      // Bent over, hand to the mouth, with a jerk for each cough
      const jerk = this.cough > 0 ? Math.abs(Math.sin((0.7 - this.cough) * 13)) : 0;
      this.body.rotation.x += 0.2 + jerk * 0.22;
      this.head.rotation.x += 0.15 + jerk * 0.3;
      this.arms[1].rotation.set(-2.15, 0, -0.55);
    }
    if (kind !== this.kind) { this.kind = kind; this.held.clear(); const s = supply(kind); s.scale.multiplyScalar(1.9); s.rotation.y = Math.PI; this.held.add(s); }
    if (this.haunting) this.held.visible = this.stick.visible = this.tag.visible = false;
  }
}
