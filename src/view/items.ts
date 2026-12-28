import * as THREE from 'three';
import { ERASER, PAPER, PENCIL } from '../sim/world';
import { flat } from './classroom';
import { INK, plainPaper } from './papers';

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const s = new THREE.Mesh(g, m); s.position.set(x, y, z); s.castShadow = true; return s; };

/** A sphere pushed about at random, like scrunched paper. */
export function crumpled(radius: number, detail = 2, seed = 3): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = Math.sin(v.x * 91 / radius * 0.1 + seed) * Math.cos(v.y * 83 / radius * 0.1 + seed * 2) + Math.sin(v.z * 97 / radius * 0.1 + seed * 5);
    v.multiplyScalar(1 + k * 0.13);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export const materials = {
  paper: new THREE.MeshLambertMaterial({ color: '#fffef9', flatShading: true }),
  lined: null as THREE.Material | null,
  yellow: flat('#f7b92b'), wood: flat('#f1cd98'), lead: flat(INK), pink: flat('#ef8f9b'), blue: flat('#3f8fd0'),
  steel: flat('#b9c4cc'), blade: flat('#eef3f6'), ruler: flat('#f6cf4d'), green: flat('#55a86b'), red: flat('#e8573f'), white: flat('#ffffff'),
};
export const linedPaper = () => (materials.lined ??= new THREE.MeshLambertMaterial({ map: plainPaper(), side: THREE.DoubleSide }));

const ballShape = crumpled(0.09);

/** Things as you hold them. The front points along -z. */
export function pencil() {
  const g = new THREE.Group();
  const stick = (r: number, l: number, m: THREE.Material, z: number) => { const s = mesh(new THREE.CylinderGeometry(r, r, l, 6), m, 0, 0, z); s.rotation.x = Math.PI / 2; g.add(s); return s; };
  stick(0.013, 0.19, materials.yellow, 0.03);
  stick(0.0135, 0.022, materials.steel, 0.135);
  stick(0.012, 0.022, materials.pink, 0.156);
  const tip = new THREE.Group();
  const cone = mesh(new THREE.ConeGeometry(0.013, 0.045, 6), materials.wood, 0, 0, -0.0225); cone.rotation.x = -Math.PI / 2;
  const lead = mesh(new THREE.ConeGeometry(0.005, 0.018, 6), materials.lead, 0, 0, -0.037); lead.rotation.x = -Math.PI / 2;
  tip.add(cone, lead); tip.position.z = -0.065; tip.name = 'tip';
  g.add(tip);
  return g;
}

export function eraser() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.062, 0.03, 0.055), materials.pink, 0, 0, -0.03), mesh(new THREE.BoxGeometry(0.066, 0.034, 0.075), materials.blue, 0, 0, 0.03), mesh(new THREE.BoxGeometry(0.0665, 0.0345, 0.012), materials.white, 0, 0, 0.012));
  return g;
}

export function sharpener() {
  const g = new THREE.Group();
  const s = new THREE.Shape([[-0.034, -0.02], [0.034, -0.02], [0.026, 0.02], [-0.026, 0.02]].map(([x, y]) => new THREE.Vector2(x, y)));
  g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.055, bevelEnabled: false }).translate(0, 0, -0.0275), materials.red));
  const blade = mesh(new THREE.BoxGeometry(0.03, 0.004, 0.05), materials.blade, 0.004, 0.022, 0); blade.rotation.z = -0.12;
  const screw = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8), materials.steel, 0.004, 0.026, 0);
  const hole = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.0565, 12), materials.lead, -0.006, -0.002, 0); hole.rotation.x = Math.PI / 2;
  g.add(blade, screw, hole);
  return g;
}

export function ruler() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.052, 0.007, 0.5), materials.ruler, 0, 0, -0.25));
  for (let i = 0; i < 29; i++) { const long = i % 5 === 0; g.add(mesh(new THREE.BoxGeometry(long ? 0.026 : 0.014, 0.0076, 0.0022), materials.lead, long ? -0.013 : -0.019, 0.0004, -0.02 - i * 0.0165)); }
  return g;
}

export const ball = () => mesh(ballShape, materials.paper);

export function supply(kind: number): THREE.Object3D {
  if (kind === PENCIL) return pencil();
  if (kind === PAPER) { const b = ball(); b.scale.setScalar(0.72); return b; }
  return kind === ERASER ? eraser() : sharpener();
}

/** Things in the air. A pencil sends only its lead. */
export function flying(kind: number): THREE.Object3D {
  if (kind === PENCIL) { const s = mesh(new THREE.ConeGeometry(0.013, 0.13, 6), materials.lead); s.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(s); return g; }
  const o = kind === PAPER ? ball() : kind === ERASER ? eraser() : sharpener();
  if (kind !== PAPER) o.scale.setScalar(1.7);
  return o;
}

export function lunchbox() {
  const g = new THREE.Group();
  const handle = mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 14, Math.PI), materials.white, 0, 0.13, 0);
  g.add(mesh(new THREE.BoxGeometry(0.38, 0.25, 0.16), materials.red), mesh(new THREE.BoxGeometry(0.386, 0.03, 0.166), materials.white), handle);
  const apple = mesh(new THREE.SphereGeometry(0.05, 10, 8), materials.green, 0, 0.02, 0.09); g.add(apple);
  return g;
}
