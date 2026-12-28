import * as THREE from 'three';
import type { Batch, Paints, Picture, Stage } from './classroom';
import * as papers from './papers';

interface Parts { scene: THREE.Group; b: Batch; m: Paints & Record<'door' | 'cork' | 'lamp', THREE.Material>; paints: THREE.Material[]; picture: Picture; size: { width: number; depth: number; height: number } }

/** Everything on the walls and ceiling of the science lab, and the two things in it that move. */
export function labDecor({ scene, b, m, paints, picture, size: R }: Parts): Stage['move'] {
  const middle = R.width / 2;
  // Board wall
  picture(papers.labBoard(), 7.6, 2.3, middle, 2.15, 0.045, 0);
  b.box(m.metal, 7.8, 0.08, 0.08, middle, 3.34, 0.04); b.box(m.metal, 7.8, 0.08, 0.16, middle, 0.97, 0.08);
  for (const side of [-1, 1]) b.box(m.metal, 0.08, 2.42, 0.08, middle + side * 3.88, 2.15, 0.04);
  picture(papers.poster(4), 1.05, 1.38, 7.6, 2.5, 0.03, 0.02);
  picture(papers.poster(0), 1.05, 1.38, 19.9, 2.4, 0.03, 0);
  // Back wall: the elements, and an eyewash that nobody has ever used
  picture(papers.periodic(), 5.2, 3.2, middle, 2.5 + 0.05, R.depth - 0.03, Math.PI);
  picture(papers.poster(2), 1.05, 1.38, 4.4, 2.3, R.depth - 0.03, Math.PI);
  picture(papers.poster(1), 1.05, 1.38, 21.6, 2.3, R.depth - 0.03, Math.PI);
  // Right wall: door, posters and coats
  b.box(m.trim, 0.1, 2.5, 1.35, R.width - 0.03, 1.25, 3.4); b.box(m.door, 0.1, 2.35, 1.15, R.width - 0.06, 1.175, 3.4); b.box(m.lamp, 0.03, 0.5, 0.5, R.width - 0.11, 1.8, 3.4, 0, false);
  b.shape(m.metal, new THREE.SphereGeometry(0.06, 10, 8), R.width - 0.15, 1.1, 3.85);
  b.box(m.cork, 0.05, 1.6, 4.8, R.width - 0.02, 2.25, 10);
  [0, 3, 4, 2].forEach((p, i) => picture(papers.poster(p), 0.88, 1.15, R.width - 0.06, 2.25 + (i % 2) * 0.07, 8.35 + i * 1.1, -Math.PI / 2));
  for (let i = 0; i < 5; i++) { const z = 13.9 + i * 0.42; b.box(m.dark, 0.12, 0.05, 0.05, R.width - 0.06, 1.75, z); b.box(i % 2 ? m.trim : paints[i % 4], 0.14, 0.85, 0.3, R.width - 0.1, 1.3, z); }

  // The planets hang from the ceiling, and turn slowly
  const planets = new THREE.Group();
  const string = new THREE.LineBasicMaterial({ color: papers.INK });
  const colours = ['#c9a27a', '#e6b36a', '#4f9fdd', '#e2694a', '#dba77c', '#ecd08a', '#8fd4dc', '#5b7be0'];
  colours.forEach((colour, i) => {
    const size = [0.11, 0.16, 0.17, 0.13, 0.36, 0.3, 0.22, 0.21][i];
    const far = 1.0 + i * 0.52;
    const angle = i * 2.2;
    const [x, z, low] = [Math.cos(angle) * far, Math.sin(angle) * far * 0.8, 0.75 + (i % 3) * 0.2];
    const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 18, 14), new THREE.MeshLambertMaterial({ color: colour }));
    ball.position.set(x, -low, z);
    if (i === 5) { const ring = new THREE.Mesh(new THREE.RingGeometry(size * 1.3, size * 1.9, 28), new THREE.MeshLambertMaterial({ color: '#cfa860', side: THREE.DoubleSide })); ring.rotation.x = 1.2; ball.add(ring); }
    planets.add(ball, new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0, z), new THREE.Vector3(x, -low, z)]), string));
  });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), new THREE.MeshBasicMaterial({ color: '#ffc933' }));
  sun.position.y = -0.8;
  planets.add(sun);
  planets.position.set(middle, R.height, 8.3);
  scene.add(planets);

  // The volcano bubbles over
  const lava = new THREE.MeshBasicMaterial({ color: '#ff6a2b' });
  const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 14), lava);
  pool.position.set(middle, 1.49, 8.3);
  const blobs = Array.from({ length: 9 }, (_, i) => { const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + (i % 3) * 0.02, 0), i % 2 ? lava : new THREE.MeshBasicMaterial({ color: '#ffb52e' })); scene.add(blob); return blob; });
  scene.add(pool);
  const show = (time: number) => {
    planets.rotation.y = time * 0.05;
    blobs.forEach((blob, i) => {
      const t = (time * 0.9 + i / blobs.length) % 1;
      const a = i * 2.4 + Math.floor(time * 0.9 + i / blobs.length);
      blob.position.set(middle + Math.cos(a) * t * 0.55, 1.5 + 1.7 * t - 2.6 * t * t, 8.3 + Math.sin(a) * t * 0.55);
      blob.scale.setScalar(1 - t * 0.6);
    });
  };
  show(0.4);
  return (time, calm) => { if (!calm) show(time); };
}
