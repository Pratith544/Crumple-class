import { M } from '../sim/maths';
import type { Scene } from './fates';
import type { GameEvent } from '../sim/step';
import { DUSTER, ERASER, FLASK, PAPER, PEN, PENCIL, RULER } from '../sim/world';

/** Classroom noises made on the spot, so there are no audio files to load. */
export class Sound {
  on = true;
  private a: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private ear = { x: 0, y: 0 };

  /** Browsers only allow sound after a click or key press. */
  async wake() {
    try { this.a ??= new AudioContext(); await this.a.resume(); } catch { /* no sound now, but the next tap tries again */ }
  }

  /** The bell for the start of a match. Turning the sound on can take a moment, so it waits for that, but not until it would be odd. */
  start() {
    const asked = performance.now();
    void this.wake().then(() => setTimeout(() => { if (performance.now() - asked < 3000) this.bell(); }, 60));
  }

  /** A phone call, or another app, can stop our sound. Call this now and then to get it back. */
  revive() { if (this.a && this.a.state !== 'running' && this.a.state !== 'closed') void this.a.resume().catch(() => {}); }

  private get ready() { return this.on && this.a?.state === 'running'; }

  play(events: GameEvent[], eyes: number, players: { x: number; y: number }[]) {
    if (!this.ready) return;
    this.ear = players[eyes] ?? this.ear;
    for (const e of events) {
      const spot = 'x' in e ? e : 'who' in e ? players[e.who] : this.ear;
      const near = Math.max(0.08, 1 - Math.hypot(spot.x - this.ear.x, spot.y - this.ear.y) / M / 13);
      const mine = 'who' in e && e.who === eyes;
      const v = mine ? 1 : near * 0.7;
      switch (e.type) {
        case 'throw':
          if (e.kind === PEN) { this.tone(170, 42, 0.26, 0.4 * v, 'sine'); this.hiss(0.2, 0.34 * v, 1300, 260); this.hiss(0.22, 0.14 * v, 3200, 900, 0.07); this.tone(420, 130, 0.12, 0.12 * v, 'triangle', 0.05); }
          else if (e.kind === PENCIL) this.tone(1500, 520, 0.05, 0.09 * v, 'triangle');
          else this.hiss(0.16, 0.13 * v, 700, 2200);
          break;
        case 'reload':
          if (e.kind === PENCIL) for (let i = 0; i < 6; i++) this.hiss(0.12, 0.09 * v, 2600, 1500, 0.2 + i * 0.17);
          else if (e.kind === PEN) for (const [at, f] of [[0.36, 900], [0.68, 1300]]) { this.hiss(0.09, 0.26 * v, f, f * 2.2, at); this.tone(f * 0.35, f * 0.2, 0.05, 0.16 * v, 'square', at + 0.07); }
          else if (e.kind === PAPER) for (let i = 0; i < 9; i++) this.hiss(0.05, (0.08 + Math.random() * 0.08) * v, 3000 + Math.random() * 2500, 2200, 0.08 + i * 0.085);
          else for (let i = 0; i < 4; i++) this.tone(420 + Math.random() * 500, 300, 0.04, 0.05 * v, 'square', 0.1 + i * 0.2);
          break;
        case 'swing': this.hiss(0.15, 0.13 * v, 500, 2600); break;
        case 'land': if (e.kind === PAPER) this.hiss(0.09, 0.11 * v, 1800, 900); else if (e.kind === PENCIL) this.tone(900, 420, 0.03, 0.06 * v, 'square'); break;
        case 'bounce': if (e.kind === ERASER) this.tone(170, 420, 0.13, 0.17 * v, 'sine'); else this.tone(1900, 1300, 0.05, 0.05 * v, 'triangle'); break;
        case 'burst':
          if (e.kind === DUSTER) { this.tone(130, 38, 0.45, 0.42 * v, 'sine'); this.hiss(0.9, 0.34 * v, 1500, 300); this.hiss(0.16, 0.3 * v, 4200, 2200, 0.75); this.tone(900, 380, 0.13, 0.09 * v, 'triangle', 0.77); break; } // and somebody sneezes
          if (e.kind === FLASK) { for (let i = 0; i < 5; i++) this.tone(2400 + Math.random() * 2600, 1800, 0.12, 0.08 * v, 'triangle', i * 0.02); this.tone(160, 45, 0.4, 0.36 * v, 'sine'); for (let i = 0; i < 9; i++) this.tone(260 + Math.random() * 300, 700, 0.07, 0.09 * v, 'sine', 0.12 + i * 0.07); break; }
          break;
        case 'bat': this.twang(0.24 * v); break;
        case 'hit':
          if (e.how === RULER) this.twang(0.3 * v);
          this.tone(e.head ? 760 : 420, e.head ? 300 : 190, 0.1, (e.by === eyes || mine ? 0.2 : 0.09) * v, 'sine');
          // A squeaky toy, only for hits you land
          if (e.by === eyes && e.who !== eyes) { this.tone(620, 1500, 0.07, 0.1, 'triangle', 0.02); this.tone(1500, 560, 0.11, 0.1, 'triangle', 0.09); }
          break;
        case 'out':
          for (let i = 0; i < 7; i++) this.hiss(0.07, 0.2 * v, 2200 + Math.random() * 2500, 1200, i * 0.045);
          if (e.by === eyes && e.who !== eyes) { this.tone(660, 660, 0.09, 0.11, 'triangle', 0.06); this.tone(990, 990, 0.16, 0.11, 'triangle', 0.15); }
          if (mine) this.tone(300, 90, 0.6, 0.15, 'triangle');
          break;
        case 'cough': { const deep = 150 + (e.who * 53) % 130; for (const at of [0, 0.2]) { this.hiss(0.11, 0.24 * v, 900, 500, at); this.tone(deep * 1.5, deep, 0.11, 0.14 * v, 'sawtooth', at); } break; }
        case 'reward': if (mine) [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, i === 3 ? 0.35 : 0.1, 0.12, 'triangle', 0.25 + i * 0.09)); else this.tone(392, 370, 0.25, 0.05, 'triangle', 0.2); break;
        case 'back': this.tone(240, 720, 0.16, 0.08 * v, 'sine'); break;
        case 'lunch': this.hiss(0.09, 0.2 * v, 2400, 1200); this.tone(520, 1040, 0.18, 0.1 * v, 'sine', 0.08); break;
        case 'over': this.bell(1.6); break;
      }
    }
  }

  /** Drums and a rising call, louder and higher the closer you are to a reward. */
  cheer(count: number) {
    if (!this.ready || count < 3 || count > 4) return;
    for (let i = 0; i < count - 1; i++) { this.tone(120, 48, 0.16, 0.26, 'sine', 0.12 + i * 0.11); this.hiss(0.05, 0.1, 1800, 700, 0.12 + i * 0.11); }
    const at = 0.12 + (count - 1) * 0.11;
    for (const f of count === 4 ? [440, 554, 659, 880] : [392, 494, 587]) this.tone(f * 0.94, f, 0.42, 0.05, 'sawtooth', at);
    this.hiss(0.35, 0.09, 900, 5200, at);
  }

  /** What each scene after the match sounds like. */
  scene(kind: Scene['kind']) {
    if (!this.ready) return;
    // The teacher's voice, as heard by someone who is not listening
    const grumble = (at: number, words: number, high = 1) => { for (let i = 0; i < words; i++) this.tone((210 + ((i * 37) % 5) * 26) * high, (170 + ((i * 53) % 4) * 30) * high, 0.13, 0.07, 'sawtooth', at + i * 0.15); };
    if (kind === 'angry') { this.tone(110, 40, 0.3, 0.4, 'sine'); this.hiss(0.18, 0.3, 700, 200); for (let i = 0; i < 4; i++) this.tone(90, 45, 0.1, 0.28, 'sine', 0.3 + i * 0.17); grumble(0.95, 8, 1.35); }
    if (kind === 'homework') { grumble(0, 5, 1.2); this.tone(1500, 300, 0.7, 0.08, 'sine', 0.65); for (let i = 0; i < 12; i++) { this.tone(130 - i * 4, 50, 0.12, 0.26, 'sine', 1.35 + i * 0.1); this.hiss(0.06, 0.13, 1600, 600, 1.35 + i * 0.1); } }
    if (kind === 'chicken') for (let i = 0; i < 6; i++) { const at = 0.2 + i * 0.5; this.tone(520, 760, 0.07, 0.1, 'sawtooth', at); this.tone(700, 480, 0.09, 0.1, 'sawtooth', at + 0.1); if (i % 2) this.tone(980, 520, 0.32, 0.11, 'triangle', at + 0.22); }
    if (kind === 'warning') { this.tone(2100, 2300, 0.14, 0.1, 'square'); this.tone(2100, 2300, 0.3, 0.1, 'square', 0.2); grumble(0.65, 7); }
    if (kind === 'star') { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, f, i === 5 ? 0.5 : 0.12, 0.12, 'triangle', i * 0.13)); for (let i = 0; i < 26; i++) this.hiss(0.03, 0.09, 1500 + (i % 5) * 300, 1100, 0.7 + i * 0.07); }
  }

  /** Counts down to a second try. At 0 it starts. */
  tick(count: number) { if (this.ready) this.tone(count > 0 ? 440 : 880, count > 0 ? 440 : 880, count > 0 ? 0.09 : 0.3, 0.14, 'triangle'); }

  /** The school bell, for the start and the end. */
  bell(length = 0.9) {
    if (!this.ready) return;
    const a = this.a!;
    const gain = a.createGain();
    const wobble = a.createOscillator();
    const depth = a.createGain();
    gain.gain.setValueAtTime(0.055, a.currentTime);
    gain.gain.setValueAtTime(0.055, a.currentTime + length * 0.7);
    gain.gain.linearRampToValueAtTime(0, a.currentTime + length);
    wobble.type = 'square'; wobble.frequency.value = 19; depth.gain.value = 0.045;
    wobble.connect(depth).connect(gain.gain);
    for (const f of [1180, 1487, 2210]) { const o = a.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(gain); o.start(); o.stop(a.currentTime + length); }
    gain.connect(a.destination); wobble.start(); wobble.stop(a.currentTime + length);
  }

  private twang(volume: number) {
    this.tone(150, 132, 0.4, volume, 'sawtooth'); this.tone(310, 262, 0.28, volume * 0.5, 'square'); this.hiss(0.05, volume, 1800, 800);
  }

  private fade(length: number, volume: number, wait: number) {
    const a = this.a!; const g = a.createGain(); const t = a.currentTime + wait;
    g.gain.setValueAtTime(Math.max(0.0002, volume), t); g.gain.exponentialRampToValueAtTime(0.0001, t + length); g.connect(a.destination);
    return g;
  }

  private tone(from: number, to: number, length: number, volume: number, type: OscillatorType, wait = 0) {
    const a = this.a!; const o = a.createOscillator(); const t = a.currentTime + wait;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    o.connect(this.fade(length, volume, wait)); o.start(t); o.stop(t + length);
  }

  private hiss(length: number, volume: number, from: number, to: number, wait = 0) {
    const a = this.a!; const t = a.currentTime + wait;
    if (!this.noise) { this.noise = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = a.createBufferSource(); const f = a.createBiquadFilter();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
    s.connect(f).connect(this.fade(length, volume * 1.6, wait)); s.start(t, Math.random() * 0.4); s.stop(t + length);
  }
}
