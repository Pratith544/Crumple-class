import * as THREE from 'three';

/** One for each look. */
export const SHIRTS = ['#e2452f', '#2b7fd4', '#2f9e5b', '#8a4fc0', '#ef7f1a', '#12a39a'];
const HAIR = ['#7a4a24', '#2f2a35', '#e09a2c', '#b8442f', '#3a2418', '#6f7f8f'];
/** Name tags: real people are one colour and bots another, whatever they are wearing. */
export const TEAM = { person: { fill: '#ffc933', text: '#2b2d42' }, bot: { fill: '#5546c8', text: '#ffffff' } };
export const INK = '#2b2d42';
const HAND = '"Schoolbell", "Comic Sans MS", cursive';

type Ctx = CanvasRenderingContext2D;

export function paint(width: number, height: number, draw: (c: Ctx, rand: () => number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  let n = width * 31 + height * 17 + 7;
  draw(canvas.getContext('2d')!, () => (n = (n * 16807) % 2147483647) / 2147483647);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function floor() {
  const t = paint(1024, 1024, (c, r) => {
    const tones = ['#d9a566', '#cf9857', '#e0b072', '#c98f4f', '#d5a05f'];
    for (let row = 0; row < 8; row++)
      for (let i = -1; i < 3; i++) {
        const x = i * 512 + ((row * 197) % 512);
        c.fillStyle = tones[Math.floor(r() * 5)];
        c.fillRect(x, row * 128, 512, 128);
        c.strokeStyle = 'rgba(120,70,25,.16)';
        c.lineWidth = 3;
        for (let k = 0; k < 6; k++) { const y = row * 128 + 12 + r() * 104; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 170, y + r() * 16 - 8, x + 340, y + r() * 16 - 8, x + 512, y); c.stroke(); }
        c.strokeStyle = 'rgba(95,52,18,.55)';
        c.lineWidth = 4;
        c.strokeRect(x, row * 128, 512, 128);
      }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(18 / 3.2, 13 / 3.2);
  return t;
}

export const wood = () => paint(256, 256, (c, r) => {
  c.fillStyle = '#e6b877'; c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    c.strokeStyle = `rgba(140,85,35,${0.1 + r() * 0.16})`; c.lineWidth = 1 + r() * 3;
    const y = r() * 256; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(80, y + r() * 24 - 12, 170, y + r() * 24 - 12, 256, y); c.stroke();
  }
});

export const blackboard = () => paint(2048, 640, (c, r) => {
  c.fillStyle = '#2c5a49'; c.fillRect(0, 0, 2048, 640);
  for (let i = 0; i < 46; i++) {
    c.strokeStyle = `rgba(255,255,255,${r() * 0.045})`; c.lineWidth = 30 + r() * 60;
    const x = r() * 2048; const y = r() * 640; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 200, y + r() * 120 - 60, x + 420, y + r() * 90 - 45); c.stroke();
  }
  c.fillStyle = c.strokeStyle = '#f7f7ee';
  c.font = `120px ${HAND}`; c.fillText('NO THROWING THINGS!', 90, 180);
  c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(92, 212); c.quadraticCurveTo(620, 196, 1260, 216); c.stroke();
  c.font = `66px ${HAND}`; c.fillStyle = '#ffe58a'; c.fillText('Back in 3 minutes. Be good.', 100, 320);
  c.fillStyle = '#ffd0d8'; c.fillText('Homework: tidy ALL of this', 100, 560);
  c.fillStyle = '#d6efff'; c.fillText('7 x 8 = 54?', 100, 440); c.strokeStyle = '#ff9d8a'; c.beginPath(); c.arc(330, 420, 70, 0, 7); c.stroke();
  // The teacher, as drawn by someone in the back row.
  c.strokeStyle = '#f7f7ee'; c.lineWidth = 10;
  c.beginPath(); c.arc(1660, 250, 110, 0, 7); c.stroke();
  c.beginPath(); c.arc(1620, 235, 34, 0, 7); c.arc(1702, 235, 34, 0, 7); c.stroke();
  c.beginPath(); c.moveTo(1610, 318); c.quadraticCurveTo(1660, 280, 1712, 318); c.stroke();
  c.beginPath(); c.moveTo(1660, 360); c.lineTo(1660, 520); c.moveTo(1550, 430); c.lineTo(1780, 400); c.moveTo(1660, 520); c.lineTo(1600, 620); c.moveTo(1660, 520); c.lineTo(1722, 620); c.stroke();
  c.beginPath(); c.moveTo(1780, 400); c.lineTo(1930, 250); c.stroke();
  for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(1570 + i * 30, 158); c.lineTo(1556 + i * 36, 108 + (i % 2) * 22); c.stroke(); }
});

const POSTERS: ((c: Ctx) => void)[] = [
  (c) => { // the water cycle, roughly
    c.fillStyle = '#bfe6f7'; c.fillRect(0, 0, 320, 420); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(80, 90, 42, 0, 7); c.fill();
    c.fillStyle = '#fff'; for (const [x, y] of [[190, 100], [225, 90], [255, 105]]) { c.beginPath(); c.arc(x, y, 30, 0, 7); c.fill(); }
    c.fillStyle = '#4a9ed1'; c.fillRect(0, 300, 320, 120); c.fillStyle = '#5aa868'; c.beginPath(); c.moveTo(150, 300); c.lineTo(250, 170); c.lineTo(320, 300); c.fill();
    c.fillStyle = INK; c.font = `38px ${HAND}`; c.fillText('Rain: how?', 60, 370);
  },
  (c) => { // times table with one honest mistake
    c.fillStyle = '#fff7d6'; c.fillRect(0, 0, 320, 420); c.fillStyle = '#e2452f'; c.font = `44px ${HAND}`; c.fillText('Times table', 42, 58);
    c.fillStyle = INK; c.font = `30px ${HAND}`; for (let i = 1; i <= 9; i++) c.fillText(`3 x ${i} = ${i === 7 ? '22' : 3 * i}`, 92, 70 + i * 36);
  },
  (c) => { // a dinosaur
    c.fillStyle = '#d9f0c9'; c.fillRect(0, 0, 320, 420); c.fillStyle = '#4d9a5d'; c.beginPath(); c.ellipse(165, 230, 86, 52, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(225, 210); c.quadraticCurveTo(285, 150, 262, 82); c.lineTo(232, 90); c.quadraticCurveTo(240, 150, 190, 190); c.fill(); c.beginPath(); c.ellipse(268, 84, 30, 18, 0.2, 0, 7); c.fill();
    c.beginPath(); c.moveTo(90, 215); c.quadraticCurveTo(20, 220, 14, 280); c.lineTo(100, 255); c.fill(); for (const x of [115, 145, 190, 215]) c.fillRect(x, 260, 18, 58);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(274, 80, 6, 0, 7); c.fill(); c.fillStyle = INK; c.font = `40px ${HAND}`; c.fillText('My dog', 104, 378);
  },
  (c) => { // reading poster
    c.fillStyle = '#f26d5b'; c.fillRect(0, 0, 320, 420); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(160, 170); c.lineTo(52, 142); c.lineTo(52, 270); c.lineTo(160, 300); c.lineTo(268, 270); c.lineTo(268, 142); c.fill();
    c.strokeStyle = '#c94634'; c.lineWidth = 4; c.beginPath(); c.moveTo(160, 170); c.lineTo(160, 300); for (let i = 0; i < 4; i++) { c.moveTo(70, 172 + i * 24); c.lineTo(145, 192 + i * 24); c.moveTo(250, 172 + i * 24); c.lineTo(175, 192 + i * 24); } c.stroke();
    c.fillStyle = '#fff'; c.font = `46px ${HAND}`; c.fillText('Read more', 66, 96); c.font = `34px ${HAND}`; c.fillText('throw less', 92, 368);
  },
  (c) => { // the planets
    c.fillStyle = '#26315f'; c.fillRect(0, 0, 320, 420); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(0, 210, 78, 0, 7); c.fill();
    [['#c9a27a', 10, 105], ['#e6b36a', 15, 145], ['#5fb0e5', 16, 188], ['#e2694a', 12, 226], ['#e0b088', 30, 280]].forEach(([k, r, x], i) => { c.fillStyle = k as string; c.beginPath(); c.arc(x as number, 210 + Math.sin(i * 2) * 60, r as number, 0, 7); c.fill(); });
    c.fillStyle = '#fff'; c.font = `44px ${HAND}`; c.fillText('Space!', 104, 70); for (let i = 0; i < 30; i++) c.fillRect((i * 97) % 320, (i * 61) % 420, 3, 3);
  },
];
export const poster = (i: number) => paint(320, 420, (c) => {
  POSTERS[i % POSTERS.length](c);
  c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(125, 0, 70, 20);
});
export const POSTER_COUNT = POSTERS.length;

export const alphabet = () => paint(2048, 128, (c) => {
  const tones = ['#e2452f', '#f2a81d', '#2f9e5b', '#2b7fd4', '#8a4fc0'];
  for (let i = 0; i < 26; i++) {
    c.fillStyle = '#fff'; c.fillRect(i * 78.7 + 4, 6, 71, 116); c.fillStyle = tones[i % 5]; c.fillRect(i * 78.7 + 4, 6, 71, 10);
    c.font = `62px ${HAND}`; c.textAlign = 'center'; c.fillText(String.fromCharCode(65 + i), i * 78.7 + 39, 88);
  }
});

export const clockFace = () => paint(256, 256, (c) => {
  c.fillStyle = '#e2452f'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 108, 0, 7); c.fill();
  c.fillStyle = INK; c.font = `34px ${HAND}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) c.fillText(String(i), 128 + Math.sin((i * Math.PI) / 6) * 84, 130 - Math.cos((i * Math.PI) / 6) * 84);
});

/** Lined paper, coloured in with crayon. */
export const crayon = (colour: string, stripes: boolean) => paint(256, 256, (c, r) => {
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = colour; c.lineWidth = 13; c.lineCap = 'round'; c.globalAlpha = 0.86;
  for (let i = -6; i < 30; i++) { c.beginPath(); c.moveTo(i * 13 + r() * 6, -8); c.lineTo(i * 13 - 62 + r() * 6, 264); c.stroke(); }
  c.globalAlpha = 1;
  if (stripes) { c.fillStyle = '#fffdf7'; c.fillRect(0, 88, 256, 26); c.fillRect(0, 150, 256, 26); }
  c.strokeStyle = INK; c.lineWidth = 7; c.strokeRect(2, 2, 252, 252);
});

export const plainPaper = () => paint(256, 256, (c) => {
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#bcd8ee'; c.lineWidth = 3;
  for (let y = 34; y < 256; y += 28) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); }
  c.strokeStyle = '#f0a5a0'; c.beginPath(); c.moveTo(44, 0); c.lineTo(44, 256); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 7; c.strokeRect(2, 2, 252, 252);
});

export const hair = (who: number) => paint(128, 128, (c, r) => {
  const tone = HAIR[who];
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 128, 128); c.strokeStyle = tone; c.lineWidth = 9;
  for (let i = 0; i < 34; i++) { const x = r() * 128; c.beginPath(); c.moveTo(x, -5); c.lineTo(x + r() * 26 - 13, 133); c.stroke(); }
});

/** Each doodle's face, drawn with a marker. The sore one is shown for a moment after a hit. */
export const face = (who: number, sore = false) => paint(256, 256, (c, r) => {
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 256, 256);
  const tone = HAIR[who];
  c.strokeStyle = tone; c.lineWidth = 11; c.lineCap = 'round';
  for (let i = 0; i < 24; i++) { const x = i * 11; c.beginPath(); c.moveTo(x, -4); c.lineTo(x + r() * 16 - 8, 34 + r() * 26); c.stroke(); }
  const dot = (x: number, y: number, size: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, size, 0, 7); c.fill(); };
  const line = (width: number, ...p: number[]) => { c.lineWidth = width; c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(p[2], p[3], p[4], p[5]); c.stroke(); };
  dot(62, 168, 22, 'rgba(240,120,110,.45)'); dot(194, 168, 22, 'rgba(240,120,110,.45)');
  c.strokeStyle = INK;
  if (sore) {
    // One eye squeezed shut, one knocked silly, and a wobbly mouth.
    const [shut, silly] = who % 2 ? [176, 82] : [82, 176];
    const inward = shut < 128 ? 1 : -1;
    line(12, shut - 22 * inward, 100, shut, 112, shut + 20 * inward, 122); line(12, shut + 20 * inward, 122, shut, 132, shut - 22 * inward, 144);
    dot(silly, 122, 31, '#fff'); c.lineWidth = 7; c.beginPath();
    for (let a = 0; a < 15; a += 0.3) c.lineTo(silly + Math.cos(a) * a * 1.9, 122 + Math.sin(a) * a * 1.9);
    c.stroke();
    c.lineWidth = 11; c.beginPath(); for (let i = 0; i <= 40; i++) c.lineTo(80 + i * 2.4, 196 + Math.sin(i * 0.75) * 11); c.stroke();
    c.fillStyle = '#6cb8e8'; c.beginPath(); c.moveTo(218, 84); c.quadraticCurveTo(238, 122, 218, 126); c.quadraticCurveTo(198, 122, 218, 84); c.fill();
  } else if (who === 0) {
    dot(88, 120, 13, INK); dot(168, 120, 13, INK); dot(92, 115, 4, '#fff'); dot(172, 115, 4, '#fff');
    c.fillStyle = INK; c.beginPath(); c.arc(128, 172, 36, 0, Math.PI); c.fill(); c.fillStyle = '#fff'; c.fillRect(100, 172, 56, 11);
    for (const [x, y] of [[54, 146], [70, 142], [186, 142], [202, 146]]) dot(x, y, 3.5, '#a9643a');
  } else if (who === 1) {
    c.lineWidth = 9; c.beginPath(); c.arc(84, 124, 32, 0, 7); c.stroke(); c.beginPath(); c.arc(172, 124, 32, 0, 7); c.stroke(); line(9, 116, 122, 128, 114, 140, 122);
    dot(90, 126, 9, INK); dot(166, 126, 9, INK); line(10, 98, 196, 128, 186, 158, 200);
  } else if (who === 2) {
    line(11, 70, 122, 86, 104, 102, 122); line(11, 154, 122, 170, 104, 186, 122);
    line(10, 88, 176, 128, 204, 168, 176); c.fillStyle = '#ef6f7f'; c.beginPath(); c.ellipse(140, 202, 17, 23, 0, 0, 7); c.fill(); line(5, 140, 192, 141, 200, 140, 214);
  } else if (who === 4) {
    // Big round eyes looking up, and a gap in the teeth
    dot(86, 122, 25, '#fff'); dot(170, 122, 25, '#fff'); c.lineWidth = 6; for (const x of [86, 170]) { c.beginPath(); c.arc(x, 122, 25, 0, 7); c.stroke(); } dot(92, 113, 11, INK); dot(176, 113, 11, INK);
    line(8, 62, 88, 86, 78, 108, 90); line(8, 148, 90, 170, 78, 194, 88);
    c.fillStyle = INK; c.beginPath(); c.moveTo(84, 172); c.quadraticCurveTo(128, 232, 172, 172); c.fill(); c.fillStyle = '#fff'; c.fillRect(104, 173, 18, 15); c.fillRect(134, 173, 18, 15);
  } else if (who === 5) {
    // Half asleep, with a moustache drawn on in pen
    c.fillStyle = '#e6eef3'; for (const x of [86, 170]) { c.beginPath(); c.arc(x, 124, 24, 0, Math.PI); c.fill(); c.lineWidth = 9; c.beginPath(); c.moveTo(x - 28, 124); c.lineTo(x + 28, 124); c.stroke(); dot(x, 134, 8, INK); }
    c.lineWidth = 11; c.beginPath(); c.moveTo(128, 172); c.bezierCurveTo(108, 156, 84, 172, 74, 186); c.moveTo(128, 172); c.bezierCurveTo(148, 156, 172, 172, 182, 186); c.stroke();
    line(8, 110, 208, 128, 202, 148, 210);
  } else {
    dot(88, 128, 12, INK); dot(168, 128, 17, INK); dot(173, 122, 5, '#fff'); line(12, 64, 100, 86, 104, 108, 114); line(12, 148, 92, 170, 76, 196, 88);
    line(10, 96, 188, 132, 200, 164, 176); for (let i = 0; i < 12; i++) { c.globalAlpha = 0.25; dot(58 + r() * 30, 178 + r() * 24, 9, INK); } c.globalAlpha = 1;
  }
  c.strokeStyle = INK; c.lineWidth = 7; c.strokeRect(2, 2, 252, 252);
});

/** A comic-book noise on a spiky paper cut-out. */
export const noise = (text: string, colour: string) => paint(512, 320, (c) => {
  const spikes = 13;
  const star = (grow: number) => {
    c.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2; const out = (i % 2 ? 0.7 : 0.94 + (i % 3) * 0.03) + grow;
      c.lineTo(256 + Math.cos(a) * 246 * out, 160 + Math.sin(a) * 152 * out);
    }
    c.closePath();
  };
  c.lineJoin = 'round';
  star(0); c.fillStyle = '#fffdf7'; c.fill(); c.lineWidth = 9; c.strokeStyle = INK; c.stroke();
  star(-0.1); c.fillStyle = colour; c.fill();
  c.translate(256, 166); c.rotate(-0.09); c.textAlign = 'center'; c.textBaseline = 'middle';
  let size = 118; c.font = `${size}px ${HAND}`;
  while (c.measureText(text).width > 330) c.font = `${--size}px ${HAND}`;
  c.lineWidth = 16; c.strokeStyle = INK; c.strokeText(text, 0, 0); c.fillStyle = '#fff'; c.fillText(text, 0, 0);
});

/** The name above someone's head, on a tag in their team's colour, with their health under it. */
export function nameTag(name: string, bot: boolean) {
  const { fill, text } = bot ? TEAM.bot : TEAM.person;
  let shown = -1;
  const draw = (c: Ctx, hp: number) => {
    c.clearRect(0, 0, 512, 160);
    c.textBaseline = 'middle'; c.textAlign = 'left'; c.lineJoin = 'round';
    let size = 62; c.font = `${size}px ${HAND}`;
    const icon = bot ? 62 : 0;
    while (c.measureText(name).width > 440 - icon && size > 20) c.font = `${--size}px ${HAND}`;
    const wide = c.measureText(name).width + icon + 48;
    const left = 256 - wide / 2;
    c.fillStyle = fill; c.strokeStyle = '#fffdf7'; c.lineWidth = 8;
    c.beginPath(); c.roundRect(left, 8, wide, 82, 24); c.fill(); c.stroke();
    if (bot) {
      // A small robot, so that the colour is not the only sign
      const x = left + 48; c.strokeStyle = text; c.fillStyle = text; c.lineWidth = 5;
      c.beginPath(); c.roundRect(x - 21, 38, 42, 34, 8); c.moveTo(x, 38); c.lineTo(x, 26); c.stroke();
      c.beginPath(); c.arc(x, 23, 5, 0, 7); c.arc(x - 9, 53, 5, 0, 7); c.arc(x + 9, 53, 5, 0, 7); c.fill();
    }
    c.fillStyle = text; c.fillText(name, left + 24 + icon, 52);
    c.fillStyle = INK; c.beginPath(); c.roundRect(106, 104, 300, 42, 14); c.fill();
    c.fillStyle = '#fffdf7'; c.beginPath(); c.roundRect(113, 111, 286, 28, 8); c.fill();
    if (hp > 0) { c.fillStyle = hp > 60 ? '#2f9e5b' : hp > 30 ? '#ef9a1a' : '#d23822'; c.beginPath(); c.roundRect(113, 111, Math.max(12, 286 * hp / 100), 28, 8); c.fill(); }
  };
  const map = paint(512, 160, (c) => draw(c, 100));
  map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  return { map, health(hp: number) { if (hp === shown) return; shown = hp; draw((map.image as HTMLCanvasElement).getContext('2d')!, hp); map.needsUpdate = true; } };
}

const drawn = new Map<number, string>();
/** A look's face as a picture for the screens. */
export function portrait(look: number): string {
  if (!drawn.has(look)) drawn.set(look, (face(look).image as HTMLCanvasElement).toDataURL());
  return drawn.get(look)!;
}
