import * as THREE from 'three';
import { M } from '../sim/maths';
import { DUSTER, reachOf, RULES, type World } from '../sim/world';

// Fewer on phones, because every layer has to be drawn
const PUFFS = window.matchMedia('(pointer: coarse)').matches ? 14 : 20;

const blot = (hard: boolean) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (hard) { g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.86, 'rgba(255,255,255,.6)'); g.addColorStop(0.95, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
  else { g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.45, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
};

/** See-through smoke that hangs where a duster or a flask went off. The ring on the floor shows how far it reaches. */
export class Smoke {
  private soft = blot(false);
  private edge = blot(true);
  private clouds: { root: THREE.Group; air: THREE.SpriteMaterial; shade: THREE.SpriteMaterial; ring: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>; puffs: THREE.Sprite[] }[] = [];

  constructor(private scene: THREE.Scene, private calm: boolean) {}

  private make() {
    const root = new THREE.Group();
    const air = new THREE.SpriteMaterial({ map: this.soft, transparent: true, depthWrite: false });
    // A few darker puffs, or white smoke would vanish in front of a pale wall
    const shade = air.clone();
    const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: this.edge, transparent: true, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
    const puffs = Array.from({ length: PUFFS }, (_, i) => { const puff = new THREE.Sprite(i % 5 < 2 ? shade : air); puff.renderOrder = i % 5 < 2 ? 1 : 2; return puff; });
    root.add(ring, ...puffs);
    this.scene.add(root);
    const made = { root, air, shade, ring, puffs };
    this.clouds.push(made);
    return made;
  }

  hide() { this.clouds.forEach((c) => { c.root.visible = false; }); }

  show(w: World, time: number, eye: THREE.Vector3) {
    this.hide();
    w.clouds.forEach((c, n) => {
      const { root, air, shade, ring, puffs } = this.clouds[n] ?? this.make();
      const reach = Math.max(0.05, reachOf(w, c) / M);
      const fade = Math.min(1, c.left / 35);
      root.visible = true;
      root.position.set(c.x / M, 0, c.y / M);
      ring.scale.setScalar(reach);
      air.color.set(c.kind === DUSTER ? '#ffffff' : '#e4f8d4');
      shade.color.set(c.kind === DUSTER ? '#a9b9cc' : '#8fc56c');
      ring.material.color.set(c.kind === DUSTER ? '#ffffff' : '#c9f0a8');
      ring.material.opacity = 0.55 * fade;
      const inside = Math.hypot(eye.x - c.x / M, eye.z - c.y / M) < reach;
      air.opacity = (inside ? 0.24 : 0.7) * fade;
      shade.opacity = air.opacity * 0.8;
      const t = this.calm ? 0 : time;
      puffs.forEach((p, i) => {
        const a = i * 2.4 + t * (i % 2 ? 0.16 : -0.12);
        const far = Math.sqrt((i + 0.5) / PUFFS) * reach * 0.84;
        p.position.set(Math.cos(a) * far, 0.45 + ((i * 7) % 5) * 0.34 + Math.sin(t * 0.7 + i) * 0.1 + (1 - c.left / RULES.smoke.ticks) * 0.25, Math.sin(a) * far);
        const near = Math.hypot(eye.x - c.x / M - p.position.x, eye.y - p.position.y, eye.z - c.y / M - p.position.z);
        // Puffs right in front of your eyes would hide everything
        const size = reach * (0.62 + ((i * 5) % 4) * 0.09) * Math.min(1, Math.max(0, (near - 0.7) / 1.2));
        p.visible = size > 0.02;
        p.scale.set(size, size * 0.8, 1);
      });
    });
  }
}
