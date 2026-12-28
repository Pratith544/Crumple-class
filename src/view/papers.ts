import * as THREE from 'three';

/** One for each look. */
export const SHIRTS = ['#e2452f', '#2b7fd4', '#2f9e5b', '#8a4fc0', '#ef7f1a', '#12a39a', '#dd4f97', '#86ad28', '#7a5236', '#3f4a78'];
const HAIR = ['#7a4a24', '#2f2a35', '#e09a2c', '#b8442f', '#3a2418', '#6f7f8f', '#edc33f', '#27233a', '#5a2f1b', '#c8794a'];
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

/** The lab's floor: big shiny squares. */
export function tiles(width: number, depth: number) {
  const t = paint(512, 512, (c, r) => {
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
      c.fillStyle = (x + y) % 2 ? '#c4ddd6' : '#f4efe0'; c.fillRect(x * 128, y * 128, 128, 128);
      for (let k = 0; k < 14; k++) { c.fillStyle = `rgba(70,110,110,${0.04 + r() * 0.07})`; c.fillRect(x * 128 + r() * 122, y * 128 + r() * 122, 3 + r() * 5, 3 + r() * 4); }
      c.strokeStyle = 'rgba(60,90,90,.22)'; c.lineWidth = 3; c.strokeRect(x * 128, y * 128, 128, 128);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(width / 4, depth / 4);
  return t;
}

/** A whiteboard, left as the last lesson ended. */
export const labBoard = () => paint(2048, 640, (c) => {
  c.fillStyle = '#fbfdfd'; c.fillRect(0, 0, 2048, 640);
  c.fillStyle = '#d23822'; c.font = `112px ${HAND}`; c.fillText('Do NOT touch the volcano', 80, 150);
  c.fillStyle = '#2b7fd4'; c.font = `62px ${HAND}`; c.fillText('Today: why does paper fly?', 90, 260);
  c.fillStyle = '#2f9e5b'; c.fillText('Tomorrow: who cleans this up?', 90, 350);
  c.fillStyle = INK; c.fillText('paper + anger = science', 90, 540);
  c.strokeStyle = INK; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
  // How a paper ball travels, with a very surprised target
  c.beginPath(); c.moveTo(1180, 560); c.lineTo(1960, 560); c.moveTo(1180, 560); c.lineTo(1180, 250); c.stroke();
  c.setLineDash([16, 20]); c.beginPath(); c.moveTo(1200, 520); c.quadraticCurveTo(1520, 130, 1810, 440); c.stroke(); c.setLineDash([]);
  c.beginPath(); c.arc(1510, 306, 26, 0, 7); c.moveTo(1494, 292); c.lineTo(1526, 318); c.moveTo(1520, 288); c.lineTo(1500, 326); c.stroke();
  c.beginPath(); c.arc(1850, 450, 46, 0, 7); c.moveTo(1850, 496); c.lineTo(1850, 556); c.stroke(); c.beginPath(); c.arc(1834, 442, 6, 0, 7); c.arc(1866, 442, 6, 0, 7); c.arc(1850, 470, 11, 0, 7); c.stroke();
  c.font = `46px ${HAND}`; c.fillText('ow?', 1900, 400);
});

/** A periodic table with elements that matter here. */
export const periodic = () => paint(1024, 640, (c) => {
  const tones = ['#f7c6bb', '#fbe08d', '#bfe3c6', '#bcdcf4', '#dccbf0'];
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 1024, 640); c.fillStyle = INK; c.font = `52px ${HAND}`; c.fillText('The elements (of a paper fight)', 170, 62);
  const own = ['Pa', 'Pe', 'Er', 'Ru', 'Gl', 'Sn', 'Ow', 'Ha', 'Lu', 'Oo', 'Cr', 'Um', 'Pl', 'E', 'Bo', 'Nk', 'Ti', 'Ny'];
  let n = 0;
  for (let row = 0; row < 7; row++) for (let col = 0; col < 14; col++) {
    if ((row === 0 && col > 0 && col < 13) || (row < 3 && row > 0 && col > 1 && col < 9)) continue;
    const x = 32 + col * 69; const y = 90 + row * 76;
    c.fillStyle = tones[(col * 2 + Math.floor(row / 2)) % 5]; c.fillRect(x, y, 65, 72); c.strokeStyle = INK; c.lineWidth = 2; c.strokeRect(x, y, 65, 72);
    c.fillStyle = INK; c.font = `36px ${HAND}`; c.textAlign = 'center'; c.fillText(own[n % own.length], x + 33, y + 52); c.font = `16px ${HAND}`; c.textAlign = 'left'; c.fillText(String(++n), x + 5, y + 18);
  }
});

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
export const face = (who: number, sore = false, crying = false) => paint(256, 256, (c, r) => {
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 256, 256);
  const tone = HAIR[who];
  c.strokeStyle = tone; c.lineWidth = 11; c.lineCap = 'round';
  for (let i = 0; i < 24; i++) { const x = i * 11; c.beginPath(); c.moveTo(x, -4); c.lineTo(x + r() * 16 - 8, 34 + r() * 26); c.stroke(); }
  const dot = (x: number, y: number, size: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, size, 0, 7); c.fill(); };
  const line = (width: number, ...p: number[]) => { c.lineWidth = width; c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(p[2], p[3], p[4], p[5]); c.stroke(); };
  dot(62, 168, 22, 'rgba(240,120,110,.45)'); dot(194, 168, 22, 'rgba(240,120,110,.45)');
  c.strokeStyle = INK;
  if (crying) {
    // Eyes squeezed shut, streams of tears, and a very big mouth
    c.fillStyle = '#7cc4ee'; for (const x of [82, 174]) { c.beginPath(); c.roundRect(x - 17, 122, 34, 128, 12); c.fill(); }
    line(12, 54, 122, 82, 98, 110, 122); line(12, 146, 122, 174, 98, 202, 122); line(9, 60, 78, 84, 70, 106, 88); line(9, 150, 88, 172, 70, 196, 78);
    c.fillStyle = '#7d1d1d'; c.beginPath(); c.ellipse(128, 198, 27, 34, 0, 0, 7); c.fill(); c.lineWidth = 7; c.stroke(); c.fillStyle = '#ef6f7f'; c.beginPath(); c.ellipse(128, 217, 17, 12, 0, 0, 7); c.fill();
  } else if (sore) {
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
  } else if (who === 6) {
    // Heart-shaped sunglasses
    c.fillStyle = '#d8345f'; for (const x of [84, 172]) { c.beginPath(); c.moveTo(x, 156); c.bezierCurveTo(x - 62, 112, x - 34, 78, x, 104); c.bezierCurveTo(x + 34, 78, x + 62, 112, x, 156); c.fill(); c.lineWidth = 5; c.stroke(); }
    line(7, 116, 118, 128, 110, 140, 118); line(10, 100, 188, 134, 214, 168, 182); dot(74, 112, 6, '#ffd0dc'); dot(162, 112, 6, '#ffd0dc');
  } else if (who === 7) {
    // Wide awake, with braces
    dot(88, 122, 12, INK); dot(168, 122, 12, INK); line(10, 64, 92, 88, 76, 110, 90); line(10, 146, 90, 168, 76, 192, 92);
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(82, 168, 92, 36, 14); c.fill(); c.lineWidth = 6; c.stroke(); c.strokeStyle = '#7f98a8'; c.lineWidth = 5; c.beginPath(); c.moveTo(88, 186); c.lineTo(168, 186); c.stroke(); for (let x = 98; x < 170; x += 15) { c.strokeRect(x - 4, 181, 8, 10); } c.strokeStyle = INK;
  } else if (who === 8) {
    // An eyepatch, for no medical reason
    c.fillStyle = INK; c.beginPath(); c.ellipse(170, 122, 34, 28, 0, 0, 7); c.fill(); line(8, 0, 66, 90, 84, 146, 108); line(8, 196, 108, 230, 96, 256, 78);
    dot(86, 124, 13, INK); dot(90, 119, 4, '#fff'); line(12, 60, 98, 84, 88, 108, 104); line(11, 92, 190, 130, 208, 172, 178); c.fillStyle = '#ffc933'; c.fillRect(140, 190, 16, 13);
  } else if (who === 9) {
    // Face paint: a cat
    for (const x of [86, 170]) { c.fillStyle = '#8fd06a'; c.beginPath(); c.ellipse(x, 122, 24, 20, 0, 0, 7); c.fill(); c.lineWidth = 5; c.stroke(); c.fillStyle = INK; c.beginPath(); c.ellipse(x, 122, 6, 17, 0, 0, 7); c.fill(); }
    c.fillStyle = '#ef6f7f'; c.beginPath(); c.moveTo(114, 158); c.lineTo(142, 158); c.lineTo(128, 174); c.fill(); line(8, 128, 174, 124, 200, 98, 192); line(8, 128, 174, 132, 200, 158, 192);
    for (const dy of [0, 16]) { line(5, 70, 166 + dy, 40, 160 + dy, 12, 164 + dy * 1.6); line(5, 186, 166 + dy, 216, 160 + dy, 244, 164 + dy * 1.6); }
  } else {
    dot(88, 128, 12, INK); dot(168, 128, 17, INK); dot(173, 122, 5, '#fff'); line(12, 64, 100, 86, 104, 108, 114); line(12, 148, 92, 170, 76, 196, 88);
    line(10, 96, 188, 132, 200, 164, 176); for (let i = 0; i < 12; i++) { c.globalAlpha = 0.25; dot(58 + r() * 30, 178 + r() * 24, 9, INK); } c.globalAlpha = 1;
  }
  c.strokeStyle = INK; c.lineWidth = 7; c.strokeRect(2, 2, 252, 252);
});

/** A splat of ink. */
export const splat = () => paint(256, 256, (c, r) => {
  c.clearRect(0, 0, 256, 256); c.fillStyle = '#23306e';
  c.beginPath(); for (let i = 0; i <= 44; i++) { const a = (i / 44) * Math.PI * 2; const far = 56 + (i % 4 === 0 ? 20 + r() * 34 : r() * 10); c.lineTo(128 + Math.cos(a) * far, 128 + Math.sin(a) * far); } c.fill();
  for (let i = 0; i < 13; i++) { const a = r() * 7; const far = 82 + r() * 38; c.beginPath(); c.arc(128 + Math.cos(a) * far, 128 + Math.sin(a) * far, 3 + r() * 9, 0, 7); c.fill(); }
  c.fillStyle = 'rgba(150,170,255,.55)'; c.beginPath(); c.ellipse(108, 100, 15, 8, -0.6, 0, 7); c.fill();
});

/** What the middle of the class takes home. */
export const slip = () => paint(192, 256, (c) => {
  c.fillStyle = '#ffd94a'; c.fillRect(0, 0, 192, 256); c.strokeStyle = INK; c.lineWidth = 8; c.strokeRect(4, 4, 184, 248);
  c.fillStyle = '#d23822'; c.textAlign = 'center'; c.font = `44px ${HAND}`; c.fillText('LAST', 96, 62); c.font = `36px ${HAND}`; c.fillText('WARNING', 96, 108);
  c.font = `96px ${HAND}`; c.fillText('!', 96, 222);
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
  let shown = NaN;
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
    if (hp < 0) return; // after the match there is no health to show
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
