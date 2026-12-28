import * as THREE from 'three';
import { RULER, RULES, type Kind } from '../sim/world';
import { noise } from './papers';

/** What each thing sounds like when it hits, in the order of the supplies, the two rewards and the ruler. */
const WORDS = [['POKE!', 'TIK!', 'YIP!'], ['PAF!', 'FWUMP!', 'POMF!'], ['BOING!', 'BLORP!', 'BOINK!'], ['SPLORT!', 'INKED!', 'SKWIRT!'], ['POOF!', 'CHALKED!', 'ACHOO!'], ['KABLOOP!', 'FIZZZ!', 'BLUB!'], ['THWACK!', 'SLAP!', 'SPLAT!']];
const ON_THE_HEAD = ['BONK!', 'DOINK!', 'OOF!'];
const TONES = ['#f2a81d', '#2b7fd4', '#e8628a', '#2c3f8f', '#5f86a8', '#5aa12c', '#8a4fc0'];

/** Comic-book words that jump out of the spot you hit. */
export class Noises {
  private made = new Map<string, THREE.Texture>();
  private shown: { sprite: THREE.Sprite; age: number; life: number; size: number; tilt: number }[] = [];
  private turn = 0;

  constructor(private scene: THREE.Scene, private calm: boolean) {}

  /** One word of any kind, such as a cough. */
  say(text: string, colour: string, x: number, y: number, z: number) { this.put(text, colour, x, y, z, 0.8, 0.75); }

  pop(x: number, y: number, z: number, how: number, head: boolean, out: boolean) {
    const words = out ? ['SCRUNCH!'] : head && how !== RULER && RULES.burst[how as Kind] === undefined ? ON_THE_HEAD : WORDS[how];
    const text = words[this.turn++ % words.length];
    this.put(text, out ? '#2f9e5b' : TONES[how], x, y, z, out ? 1.35 : how === 0 && !head ? 0.72 : 1, out ? 1.1 : 0.7);
  }

  private put(text: string, colour: string, x: number, y: number, z: number, size: number, life: number) {
    const key = text + colour;
    let map = this.made.get(key);
    if (!map) { map = noise(text, colour); this.made.set(key, map); }
    // Only the latest few, so quick pencil hits do not pile up over the person you are aiming at.
    while (this.shown.length > 2) this.remove(0);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }));
    const side = this.turn % 2 ? 1 : -1;
    sprite.position.set(x, y + 0.42, z);
    sprite.center.set(0.5 - side * 0.78, 0.3);
    sprite.renderOrder = 10;
    this.scene.add(sprite);
    this.shown.push({ sprite, age: 0, life, size, tilt: side * (0.08 + Math.random() * 0.14) });
  }

  clear() { while (this.shown.length) this.remove(0); }

  private remove(i: number) {
    const [gone] = this.shown.splice(i, 1);
    this.scene.remove(gone.sprite);
    gone.sprite.material.dispose();
  }

  move(seconds: number, camera: THREE.Vector3) {
    for (let i = this.shown.length - 1; i >= 0; i--) {
      const n = this.shown[i];
      n.age += seconds;
      if (n.age >= n.life) { this.remove(i); continue; }
      // Jumps out too big, then settles. Far away it is drawn larger, so it can still be read.
      const grow = this.calm ? 1 : n.age < 0.09 ? (n.age / 0.09) * 1.3 : 1 + 0.3 * Math.exp(-(n.age - 0.09) * 16);
      const size = n.size * grow * (0.24 + 0.105 * n.sprite.position.distanceTo(camera));
      n.sprite.scale.set(size * 1.6, size, 1);
      if (!this.calm) { n.sprite.position.y += seconds * 0.28; n.sprite.material.rotation = n.tilt + Math.sin(n.age * 34) * 0.12 * Math.exp(-n.age * 7); }
      n.sprite.material.opacity = Math.min(1, (n.life - n.age) * 7);
    }
  }
}
