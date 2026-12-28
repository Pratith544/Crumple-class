import * as THREE from 'three';
import { splat } from './papers';

const DROPS = 72;
const SPLATS = 150;
const FAST = 45; // metres a second, only for show: in the rules the ink is there at once

let shared: THREE.MeshLambertMaterial | null = null;
/** For splats on walls, desks and classmates. */
export const inkMaterial = () => (shared ??= new THREE.MeshLambertMaterial({ map: splat(), transparent: true, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));

/** Ink from the fountain pen: blobs in the air, and splats where they land. Only for show. */
export class Ink {
  private drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.035, 0), new THREE.MeshLambertMaterial({ color: '#23306e', emissive: '#0a1030' }), DROPS);
  private splats = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), inkMaterial(), SPLATS);
  private flying: { from: THREE.Vector3; to: THREE.Vector3; gone: number; far: number; axis: number }[] = [];
  private next = 0;
  private o = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    for (const m of [this.drops, this.splats]) { m.frustumCulled = false; scene.add(m); }
    this.clear();
  }

  clear() {
    this.flying = []; this.next = 0;
    this.o.scale.setScalar(0); this.o.updateMatrix();
    for (const m of [this.drops, this.splats]) { for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.o.matrix); m.instanceMatrix.needsUpdate = true; }
  }

  spray(from: THREE.Vector3, to: THREE.Vector3, axis: number) {
    if (this.flying.length < DROPS) this.flying.push({ from: from.clone(), to, gone: 0, far: Math.max(0.01, from.distanceTo(to)), axis });
  }

  move(seconds: number) {
    const o = this.o;
    const before = this.flying.length;
    if (before === 0) return;
    this.flying = this.flying.filter((f) => {
      f.gone += seconds * FAST;
      if (f.gone < f.far) return true;
      if (f.axis >= 0) {
        const n = this.next++;
        o.position.copy(f.to); o.rotation.set(f.axis === 2 ? -Math.PI / 2 : 0, f.axis === 0 ? Math.PI / 2 : 0, 0); o.rotateZ(n * 2.4);
        o.scale.setScalar(0.2 + ((n * 7) % 5) * 0.045); o.updateMatrix();
        this.splats.setMatrixAt(n % SPLATS, o.matrix); this.splats.instanceMatrix.needsUpdate = true;
      }
      return false;
    });
    for (let i = 0; i < before; i++) {
      const f = this.flying[i];
      if (f) { o.position.lerpVectors(f.from, f.to, f.gone / f.far); o.lookAt(f.to); o.scale.set(1, 1, 3.5); } else o.scale.setScalar(0);
      o.updateMatrix(); this.drops.setMatrixAt(i, o.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }
}
