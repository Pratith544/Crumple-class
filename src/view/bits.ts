import * as THREE from 'three';
import { M } from '../sim/maths';
import { CLASSROOM, type Room } from '../sim/room';
import { crumpled, materials } from './items';

const SHOWN = 420;
const LITTER = 110;
const LEADS = 90;

/** The highest surface under a point: a desk top or the floor. */
function ground(room: Room, x: number, y: number, z: number) {
  let top = 0;
  for (const b of room.boxes) if (x * M > b.x0 && x * M < b.x1 && z * M > b.y0 && z * M < b.y1 && y >= b.h / M - 0.06) top = Math.max(top, b.h / M);
  return top;
}

interface Bit { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; spin: number; age: number; life: number; size: number }
interface Scrap { p: THREE.Vector3; v: THREE.Vector3; turn: number; resting: boolean }

/** Paper scraps, shavings and the mess that builds up on the floor. Only for show. */
export class Bits {
  room = CLASSROOM;
  private bits: Bit[] = [];
  private mesh: THREE.InstancedMesh;
  private litter: THREE.InstancedMesh;
  private leads: THREE.InstancedMesh;
  private scraps: Scrap[] = [];
  private nextScrap = 0;
  private nextLead = 0;
  private puffs: { mesh: THREE.Mesh; age: number; life: number; size: number; drift: THREE.Vector3 }[] = [];
  private next = 0;
  private o = new THREE.Object3D();
  private puffShape = new THREE.IcosahedronGeometry(1, 2);

  constructor(private scene: THREE.Scene, private calm: boolean) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.62), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), SHOWN);
    this.litter = new THREE.InstancedMesh(crumpled(0.085), materials.paper, LITTER);
    this.leads = new THREE.InstancedMesh(new THREE.ConeGeometry(0.011, 0.09, 5), materials.lead, LEADS);
    this.litter.castShadow = true;
    for (const m of [this.mesh, this.litter, this.leads]) { m.frustumCulled = false; scene.add(m); }
    this.clear();
  }

  clear() {
    this.bits = []; this.scraps = []; this.nextScrap = this.nextLead = this.next = 0;
    this.o.scale.setScalar(0); this.o.updateMatrix();
    for (const m of [this.mesh, this.litter, this.leads]) { for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.o.matrix); m.instanceMatrix.needsUpdate = true; }
    this.puffs.forEach((p) => this.scene.remove(p.mesh)); this.puffs = [];
  }

  burst(x: number, y: number, z: number, count: number, speed: number, size: number, colours: string[], life = 0.9) {
    const n = this.calm ? Math.ceil(count / 3) : count;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 1.6 - 0.4;
      const v = speed * (0.35 + Math.random() * 0.65);
      const at = this.next++ % SHOWN;
      this.bits[at] = {
        p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(Math.cos(a) * v, up * v, Math.sin(a) * v), r: new THREE.Euler(a, a * 2, 0),
        spin: Math.random() * 16 - 8, age: 0, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8),
      };
      this.mesh.setColorAt(at, new THREE.Color(colours[i % colours.length]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  puff(x: number, y: number, z: number, colour: string, size = 2, life = 0.45, drift = new THREE.Vector3()) {
    const mesh = new THREE.Mesh(this.puffShape, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.5, depthWrite: false }));
    mesh.position.set(x, y, z); this.scene.add(mesh); this.puffs.push({ mesh, age: 0, life, size, drift });
  }

  /** A big cloud made of several puffs that hangs in the air for a moment. */
  cloud(x: number, y: number, z: number, colours: string[], wide: number) {
    const count = this.calm ? 6 : 26;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4;
      const far = Math.sqrt((i + 0.5) / count) * wide * 0.62;
      const up = 0.15 + ((i * 7) % 5) * 0.28 * (1 - far / wide);
      this.puff(x + Math.cos(a) * far * 0.25, Math.max(0.25, y), z + Math.sin(a) * far * 0.25, colours[i % colours.length], 0.5 + ((i * 5) % 7) * 0.075, 0.95 + ((i * 3) % 5) * 0.16, new THREE.Vector3(Math.cos(a) * far, up, Math.sin(a) * far));
    }
  }

  /** A paper ball that has hit something: it drops, rolls a little and stays there. */
  drop(x: number, y: number, z: number, awayX: number, awayZ: number) {
    this.scraps[this.nextScrap++ % LITTER] = { p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(awayX + Math.random() * 0.8 - 0.4, 0.6, awayZ + Math.random() * 0.8 - 0.4), turn: Math.random() * 6, resting: false };
  }

  /** A pencil lead stuck where it hit. */
  stick(x: number, y: number, z: number, direction: THREE.Vector3) {
    const o = this.o; o.position.set(x, y, z); o.scale.setScalar(1);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    o.updateMatrix(); this.leads.setMatrixAt(this.nextLead++ % LEADS, o.matrix); this.leads.instanceMatrix.needsUpdate = true;
  }

  move(seconds: number, eye: THREE.Vector3) {
    const o = this.o;
    this.bits.forEach((b, i) => {
      if (b.age > b.life) return;
      b.age += seconds;
      b.v.multiplyScalar(Math.exp(-2.6 * seconds)); b.v.y -= 5 * seconds; b.p.addScaledVector(b.v, seconds);
      const low = ground(this.room, b.p.x, b.p.y + 0.05, b.p.z) + 0.012;
      if (b.p.y < low) { b.p.y = low; b.v.set(0, 0, 0); b.spin = 0; b.r.x = Math.PI / 2; }
      b.r.y += b.spin * seconds; b.r.x += b.spin * 0.7 * seconds;
      o.position.copy(b.p); o.rotation.copy(b.r);
      o.scale.setScalar(b.age > b.life ? 0 : b.size * Math.min(1, (b.life - b.age) * 5)); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;

    let moved = false;
    this.scraps.forEach((s, i) => {
      if (s.resting) return;
      moved = true;
      s.v.y -= 9 * seconds; s.p.addScaledVector(s.v, seconds);
      s.p.x = Math.max(0.1, Math.min(this.room.size.width - 0.1, s.p.x)); s.p.z = Math.max(0.1, Math.min(this.room.size.depth - 0.1, s.p.z));
      const low = ground(this.room, s.p.x, s.p.y, s.p.z) + 0.075;
      if (s.p.y < low) { s.p.y = low; s.v.y = Math.abs(s.v.y) * 0.3; s.v.x *= 0.6; s.v.z *= 0.6; s.resting = s.v.length() < 0.25; }
      s.turn += Math.hypot(s.v.x, s.v.z) * seconds * 8;
      o.position.copy(s.p); o.rotation.set(s.turn, s.turn * 0.6, 0); o.scale.setScalar(1); o.updateMatrix(); this.litter.setMatrixAt(i, o.matrix);
    });
    if (moved) this.litter.instanceMatrix.needsUpdate = true;

    this.puffs = this.puffs.filter((p) => {
      p.age += seconds;
      const t = p.age / p.life;
      p.mesh.scale.setScalar(p.size * (0.15 + (1 - (1 - Math.min(1, t)) ** 4) * 0.85));
      p.mesh.position.addScaledVector(p.drift, seconds * Math.exp(-p.age * 4.5) * 3.4);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.min(0.72, 1.3 * (1 - t))) * Math.min(1, Math.max(0, (p.mesh.position.distanceTo(eye) - p.size * 0.8) / 1.1)); // see-through right in front of you
      if (t < 1) return true;
      this.scene.remove(p.mesh); (p.mesh.material as THREE.Material).dispose();
      return false;
    });
  }
}
