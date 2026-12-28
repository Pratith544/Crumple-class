import * as THREE from 'three';
import { DUSTER, ERASER, FLASK, PAPER, PEN, PENCIL, RULES, SUPPLIES, type Kind, type Player } from '../sim/world';
import { ball, duster, eraser, flask, fountainPen, linedPaper, pencil, ruler, sharpener } from './items';
import { SHIRTS, crayon, INK, plainPaper } from './papers';

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** Your own hands. They are drawn in a scene of their own, so they never poke through a wall. */
export class Hands {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  private right = new THREE.Group();
  private left = new THREE.Group();
  private things = [pencil(), ball(), eraser(), fountainPen(), duster(), flask()];
  private stick = ruler();
  private helper = sharpener();
  private sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.2, 4, 4), linedPaper());
  private sleeves: THREE.MeshLambertMaterial[] = [];
  private raise = 0;
  private slot = -1;
  private throwing = 0;
  private sway = { x: 0, y: 0 };
  private step = 0;
  private time = 0;
  private who = -1;

  constructor() {
    this.scene.add(new THREE.HemisphereLight('#fdfbff', '#f3dcc0', 2.7));
    const sun = new THREE.DirectionalLight('#ffe9b8', 1.6); sun.position.set(-2, 3, 1.5); this.scene.add(sun);
    this.right.add(this.hand(1)); this.left.add(this.hand(-1));
    this.things.forEach((t) => this.right.add(t));
    this.things[PENCIL].position.set(0, 0.052, -0.06); this.things[PENCIL].rotation.x = 0.12;
    this.things[PAPER].position.set(0, 0.066, -0.03); this.things[PAPER].scale.setScalar(0.56);
    this.things[ERASER].position.set(0, 0.056, -0.04); this.things[PEN].position.set(0, 0.07, -0.1); this.things[PEN].scale.setScalar(1.25); this.things[PEN].rotation.set(0.2, 0.12, 0);
    this.things[DUSTER].position.set(0, 0.07, -0.04); this.things[DUSTER].rotation.set(0.25, 0.5, 0); this.things[FLASK].position.set(0, 0.105, -0.04);
    this.stick.position.set(0, 0.045, -0.02); this.right.add(this.stick);
    this.helper.position.set(0, 0.055, -0.04); this.helper.rotation.y = Math.PI; this.left.add(this.helper);
    this.sheet.position.set(0, 0.1, -0.04); this.sheet.rotation.x = -0.5; this.right.add(this.sheet);
    this.right.scale.setScalar(0.78); this.left.scale.setScalar(0.78);
    this.scene.add(this.right, this.left);
  }

  /** A folded paper hand and a sleeve. */
  private hand(side: number) {
    const g = new THREE.Group();
    const paper = new THREE.MeshLambertMaterial({ map: plainPaper() });
    const sleeve = new THREE.MeshLambertMaterial(); this.sleeves.push(sleeve);
    const line = new THREE.LineBasicMaterial({ color: INK });
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, tilt = 0) => {
      const shape = new THREE.BoxGeometry(w, h, d); const b = new THREE.Mesh(shape, m); b.position.set(x, y, z); b.rotation.y = tilt;
      b.add(new THREE.LineSegments(new THREE.EdgesGeometry(shape), line)); g.add(b);
    };
    box(0.09, 0.04, 0.1, paper, 0, 0.01, 0); box(0.028, 0.03, 0.06, paper, -side * 0.052, 0.036, -0.02, side * 0.5);
    for (let i = 0; i < 3; i++) box(0.026, 0.034, 0.05, paper, side * (0.032 - i * 0.03), 0.038, -0.058);
    box(0.12, 0.09, 0.34, sleeve, 0, -0.01, 0.21);
    return g;
  }

  wear(who: number) {
    if (who === this.who) return;
    this.who = who;
    const map = crayon(SHIRTS[who], who % 2 === 1);
    this.sleeves.forEach((s) => { s.map = map; s.needsUpdate = true; });
  }

  threw() { this.throwing = 1; }

  /** Returns true while pencil shavings should be falling. */
  show(p: Player, kind: Kind, seconds: number, turnX: number, turnY: number, speed: number, calm: boolean): boolean {
    const supply = SUPPLIES[kind];
    if (p.slot !== this.slot) { this.slot = p.slot; this.raise = 0; }
    this.raise = Math.min(1, this.raise + seconds * 5);
    this.throwing = Math.max(0, this.throwing - seconds * (p.slot === PENCIL ? 7 : 4));
    this.step += seconds * speed * 9;
    this.time += seconds;
    const settle = Math.exp(-seconds * 9);
    this.sway.x = Math.max(-0.05, Math.min(0.05, this.sway.x * settle + turnX * 0.02));
    this.sway.y = Math.max(-0.05, Math.min(0.05, this.sway.y * settle + turnY * 0.02));
    const bob = calm ? 0 : Math.min(1, speed);

    const reloading = p.reload[p.slot] > 0 ? 1 - p.reload[p.slot] / supply.reload : -1;
    const swinging = p.swing > 0 ? 1 - p.swing / RULES.ruler.active : -1;
    this.stick.visible = swinging >= 0;
    this.things.forEach((t, i) => { t.visible = i === kind && swinging < 0 && (p.ammo[p.slot] > 0 || i === PENCIL || i === PEN) && (reloading < 0 || i === PENCIL || i === PEN); });
    this.sheet.visible = this.helper.visible = false;

    const r = this.right;
    r.position.set(Math.min(0.155, this.camera.aspect * 0.144) - this.sway.x + Math.sin(this.step) * 0.006 * bob, -0.135 + this.sway.y - (0.5 + 0.5 * Math.cos(this.step * 2)) * 0.008 * bob - (1 - ease(this.raise)) * 0.25, -0.42);
    r.rotation.set(0.1, 0.16, 0);
    const l = this.left;
    l.position.set(-0.3, -0.5, -0.42); l.rotation.set(0.1, -0.3, 0);

    if (kind === FLASK && !calm) this.things[FLASK].rotation.z = Math.sin(this.time * 5) * 0.09;
    const k = this.throwing;
    if (k > 0) {
      if (p.slot === PENCIL) { r.position.z += k * 0.035; r.rotation.x += k * 0.16; }
      else if (p.slot === PEN) { const kick = k * k; r.position.z += kick * 0.13; r.position.y += kick * 0.03; r.rotation.x += kick * 0.55; }
      else { const t = 1 - k; const reach = Math.sin(clamp(t * 2.2) * Math.PI); r.position.z -= reach * 0.17; r.position.x -= reach * 0.1; r.position.y += reach * 0.07; r.rotation.x -= reach * 0.9; }
    }
    const pump = this.things[PEN].getObjectByName('pump')!;
    pump.position.z = -0.045;
    const tip = this.things[PENCIL].getObjectByName('tip')!;
    tip.scale.setScalar(0.35 + 0.65 * (reloading >= 0 ? ease(reloading) : p.ammo[PENCIL] / SUPPLIES[PENCIL].amount));
    this.things[PENCIL].rotation.z = 0;

    if (swinging >= 0) {
      const t = ease(swinging);
      r.position.set(0.34 - t * 0.62, -0.1 + Math.sin(t * Math.PI) * 0.06, -0.4);
      r.rotation.set(0.25, -0.9 + t * 2.1, 0.5);
      return false;
    }
    if (reloading < 0) return false;

    const inn = ease(clamp(reloading * 6)) * ease(clamp((1 - reloading) * 6));
    if (p.slot === PENCIL) {
      // The other hand brings the sharpener, and the pencil twists inside it.
      this.helper.visible = true;
      r.position.lerp(new THREE.Vector3(0.12, -0.12, -0.36), inn); r.rotation.y = 0.16 + inn * 1.15;
      l.position.lerp(new THREE.Vector3(-0.1, -0.13, -0.4), inn); l.rotation.set(0.1, -0.3 - inn * 1.1, 0);
      const twist = Math.sin(reloading * 34);
      this.things[PENCIL].rotation.z = twist * 1.1 * inn; r.rotation.z = twist * 0.22 * inn;
      return reloading > 0.15 && reloading < 0.85;
    }
    if (p.slot === PEN) {
      // The other hand pulls the pump back and pushes it home: chk-chk
      const pull = ease(clamp((reloading - 0.3) / 0.22)) * (1 - ease(clamp((reloading - 0.6) / 0.2)));
      pump.position.z += pull * 0.085;
      r.position.lerp(new THREE.Vector3(0.1, -0.13, -0.36 + pull * 0.03), inn); r.rotation.x += pull * 0.12; r.rotation.y = 0.16 + inn * 0.2;
      l.position.lerp(new THREE.Vector3(0.03, -0.18, -0.5 + pull * 0.085), inn); l.rotation.set(0.35, -0.5, 0.35 * inn);
      return false;
    }
    if (p.slot === PAPER) {
      this.sheet.visible = reloading < 0.62;
      const squash = ease(clamp((reloading - 0.25) / 0.4));
      this.sheet.scale.set(1 - squash * 0.75, 1 - squash * 0.75, 1);
      this.things[PAPER].visible = reloading > 0.4; this.things[PAPER].scale.setScalar(0.56 * (1.35 - 0.35 * clamp((reloading - 0.4) / 0.5)));
      const rub = Math.sin(reloading * 42) * 0.014 * inn;
      r.position.lerp(new THREE.Vector3(0.07 + rub, -0.13, -0.36), inn); l.position.lerp(new THREE.Vector3(-0.07 - rub, -0.11, -0.36), inn); l.rotation.y = -0.5; l.rotation.z = -0.9 * inn;
      return false;
    }
    r.position.y -= inn * 0.24;
    return false;
  }
}
