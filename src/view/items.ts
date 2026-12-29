import * as THREE from 'three';
import { DUSTER, ERASER, FLASK, PAPER, PENCIL } from '../sim/world';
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
  felt: flat('#59606b'), chalk: flat('#dfe3e6'), slime: flat('#6fd03a', { emissive: '#2c6a10' }), bubble: flat('#d6ff9e', { emissive: '#4f8a1e' }),
  ink: flat('#23306e', { emissive: '#0a1030' }), barrel: flat('#2c3f8f'), gold: flat('#f3bd3a', { emissive: '#3a2600' }),
  glass: new THREE.MeshLambertMaterial({ color: '#cfeef2', transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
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

/** A fountain pen of the pump-action kind. The part called `pump` slides. */
export function fountainPen() {
  const g = new THREE.Group();
  const tube = (r0: number, r1: number, l: number, m: THREE.Material, z: number, y = 0, to: THREE.Object3D = g) => { const s = mesh(new THREE.CylinderGeometry(r0, r1, l, 12), m, 0, y, z); s.rotation.x = Math.PI / 2; to.add(s); return s; };
  tube(0.0155, 0.0165, 0.17, materials.barrel, 0.035); tube(0.018, 0.018, 0.012, materials.gold, -0.052); tube(0.0178, 0.0178, 0.008, materials.gold, 0.09);
  tube(0.0165, 0.011, 0.045, materials.barrel, 0.142); tube(0.0155, 0.0115, 0.055, materials.lead, -0.085).rotation.x = -Math.PI / 2;
  // The nib: broad and flat, with a slit and a drop of ink at its point
  const outline = new THREE.Shape(); outline.moveTo(-0.013, 0); outline.quadraticCurveTo(-0.034, 0.045, 0, 0.12); outline.quadraticCurveTo(0.034, 0.045, 0.013, 0);
  const nib = mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.005, bevelEnabled: false }).rotateX(-Math.PI / 2), materials.gold, 0, 0.004, -0.1); nib.rotation.x = -0.05;
  const slit = mesh(new THREE.BoxGeometry(0.0022, 0.0066, 0.075), materials.lead, 0, 0.0075, -0.172); const hole = mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0072, 10), materials.lead, 0, 0.0068, -0.135);
  const drop = mesh(new THREE.SphereGeometry(0.009, 8, 6), materials.ink, 0, 0.004, -0.222);
  // An ink tube below, and the sleeve that pumps it
  tube(0.008, 0.008, 0.15, materials.ink, -0.01, -0.026);
  const pump = new THREE.Group(); pump.name = 'pump';
  tube(0.0165, 0.0165, 0.07, materials.red, 0, -0.028, pump);
  for (const z of [-0.024, 0, 0.024]) tube(0.0178, 0.0178, 0.006, materials.white, z, -0.028, pump);
  pump.position.z = -0.045;
  g.add(nib, slit, hole, drop, pump);
  return g;
}

/** A blackboard duster, full of chalk. */
export function duster() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.075, 0.022, 0.15), materials.wood, 0, 0.022, 0), mesh(new THREE.BoxGeometry(0.03, 0.02, 0.11), materials.red, 0, 0.042, 0));
  for (let i = 0; i < 5; i++) g.add(mesh(new THREE.BoxGeometry(0.075, 0.026, 0.024), i % 2 ? materials.felt : materials.chalk, 0, -0.002, -0.056 + i * 0.028));
  return g;
}

/** A conical flask of something green that should not be shaken. */
export function flask() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.034, 0.066, 0.07, 14), materials.slime, 0, -0.012, 0), mesh(new THREE.CylinderGeometry(0.02, 0.07, 0.115, 14, 1, true), materials.glass, 0, 0.01, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 12, 1, true), materials.glass, 0, 0.09, 0), mesh(new THREE.TorusGeometry(0.021, 0.004, 6, 14).rotateX(Math.PI / 2), materials.white, 0, 0.115, 0), mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.025, 10), materials.wood, 0, 0.122, 0));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.SphereGeometry(0.007 + (i % 2) * 0.004, 7, 6), materials.bubble, Math.cos(i * 2) * 0.03, 0.01 + i * 0.006, Math.sin(i * 2) * 0.03));
  return g;
}

export function ruler() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.052, 0.007, 0.5), materials.ruler, 0, 0, -0.25));
  for (let i = 0; i < 29; i++) { const long = i % 5 === 0; g.add(mesh(new THREE.BoxGeometry(long ? 0.026 : 0.014, 0.0076, 0.0022), materials.lead, long ? -0.013 : -0.019, 0.0004, -0.02 - i * 0.0165)); }
  return g;
}

export const ball = () => mesh(ballShape, materials.paper);

/**
 * Thousands of things are thrown in a match. Each kind is made once, and after that everyone gets a copy that shares its shapes.
 * New shapes every time would fill up the memory of the graphics card.
 */
function copies(make: (kind: number) => THREE.Object3D) {
  const made = new Map<number, THREE.Object3D>();
  return (kind: number) => { if (!made.has(kind)) made.set(kind, make(kind)); return made.get(kind)!.clone(); };
}

export const supply = copies((kind) => {
  if (kind === PENCIL) return pencil();
  if (kind === PAPER) { const b = ball(); b.scale.setScalar(0.72); return b; }
  return kind === ERASER ? eraser() : kind === DUSTER ? duster() : kind === FLASK ? flask() : fountainPen();
});

/** Things in the air. A pencil sends only its lead. */
export const flying = copies((kind) => {
  if (kind === PENCIL) { const s = mesh(new THREE.ConeGeometry(0.013, 0.13, 6), materials.lead); s.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(s); return g; }
  const o = kind === PAPER ? ball() : supply(kind);
  if (kind !== PAPER) o.scale.setScalar(1.7);
  return o;
});

export function lunchbox() {
  const g = new THREE.Group();
  const handle = mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 14, Math.PI), materials.white, 0, 0.13, 0);
  g.add(mesh(new THREE.BoxGeometry(0.38, 0.25, 0.16), materials.red), mesh(new THREE.BoxGeometry(0.386, 0.03, 0.166), materials.white), handle);
  const apple = mesh(new THREE.SphereGeometry(0.05, 10, 8), materials.green, 0, 0.02, 0.09); g.add(apple);
  return g;
}
