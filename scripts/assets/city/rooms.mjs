/**
 * 가게 유리 너머로 보이는 실내. 안쪽 벽(6 x 3 m)과, 그보다 앞에 놓인 탁자나 화분, 수족관을 따로 그려서 시선에 따라 어긋나게 한다.
 * 위 두 줄은 안쪽 벽, 다음 두 줄은 앞쪽 물건, 마지막 두 줄은 앞쪽 물건의 가림이다.
 */
import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';

export const ROOMS = ['cafe', 'seafood', 'bakery', 'mart', 'diner', 'lobby', 'flower', 'lounge'];
const W = 256, H = 128, S = 4;

const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const pick = (r, list) => list[Math.floor(r() * list.length)];

/** m 단위로 그리는 도화지. 왼쪽 아래가 0, 0이다. */
function sheet() {
  const canvas = createCanvas(W * S, H * S), g = canvas.getContext('2d');
  const k = (W * S) / 6, q = (H * S) / 3;
  const api = {
    canvas, g, k,
    box(x, y, w, h, color) { g.fillStyle = color; g.fillRect(x * k, H * S - (y + h) * q, w * k, h * q); return api; },
    disc(x, y, r, color) { g.fillStyle = color; g.beginPath(); g.ellipse(x * k, H * S - y * q, r * k, r * q, 0, 0, 7); g.fill(); return api; },
    line(points, w, color) { g.strokeStyle = color; g.lineWidth = w * k; g.lineCap = g.lineJoin = 'round'; g.beginPath(); points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * k, H * S - y * q)); g.stroke(); return api; },
    glow(x, y, r, color, a = 1) {
      const c = g.createRadialGradient(x * k, H * S - y * q, 0, x * k, H * S - y * q, r * k);
      c.addColorStop(0, color); c.addColorStop(1, color.slice(0, 7) + '00');
      g.globalAlpha = a; g.globalCompositeOperation = 'lighter'; g.fillStyle = c; g.fillRect(0, 0, W * S, H * S); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      return api;
    },
    fade(top, bottom) { const c = g.createLinearGradient(0, 0, 0, H * S); c.addColorStop(0, top); c.addColorStop(1, bottom); g.fillStyle = c; g.fillRect(0, 0, W * S, H * S); return api; },
  };
  return api;
}

function shelf(s, x, y, w, r, colors, { h = 0.3, size = 0.13, board = '#6b4a2c' } = {}) {
  s.box(x, y - 0.035, w, 0.035, board);
  for (let at = x + 0.03; at < x + w - size; at += size * (0.9 + r() * 0.5)) s.box(at, y, size * (0.6 + r() * 0.3), h * (0.45 + r() * 0.5), pick(r, colors));
}
const table = (s, x, top, cloth, leg) => {
  s.box(x - 0.42, 0.72, 0.84, 0.05, top).box(x - 0.03, 0, 0.06, 0.72, leg).box(x - 0.22, 0, 0.44, 0.04, leg);
  if (cloth) s.box(x - 0.1, 0.77, 0.07, 0.13, cloth).box(x + 0.08, 0.77, 0.12, 0.05, '#f4efe4');
};
const chair = (s, x, side, color) => s.box(x - 0.2, 0.44, 0.4, 0.05, color).box(x - 0.2, 0, 0.035, 0.46, color).box(x + 0.165, 0, 0.035, 0.46, color).box(side < 0 ? x - 0.2 : x + 0.165, 0.44, 0.035, 0.46, color).box(side < 0 ? x - 0.2 : x + 0.05, 0.74, 0.15, 0.14, color);
const pendant = (s, x, y, color, bulb = '#fff2cf') => s.box(x - 0.008, y, 0.016, 3 - y, '#1c1713').line([[x - 0.16, y - 0.1], [x, y + 0.03], [x + 0.16, y - 0.1]], 0.05, color).box(x - 0.17, y - 0.13, 0.34, 0.05, bulb);
const person = (s, x, coat, hair, sit = true) => {
  const y = sit ? 0.42 : 0.72;
  return s.box(x - 0.17, y, 0.34, 0.5, coat).disc(x, y + 0.5, 0.17, coat).disc(x, y + 0.78, 0.15, '#c89a7a').disc(x, y + 0.84, 0.15, hair).box(x - 0.13, 0, 0.1, y, '#2c2a30').box(x + 0.03, 0, 0.1, y, '#2c2a30');
};
const plant = (s, x, r, h = 1.2) => {
  s.box(x - 0.16, 0, 0.32, 0.34, '#d9cfc0');
  for (let i = 0; i < 16; i++) {
    const a = (r() - 0.5) * 1.9, l = h * (0.5 + r() * 0.5);
    s.line([[x, 0.34], [x + Math.sin(a) * l * 0.4, 0.34 + l * 0.6], [x + Math.sin(a) * l * 0.75, 0.34 + Math.cos(a) * l]], 0.055, pick(r, ['#3d6b3a', '#54854a', '#2e5633']));
  }
};

const WARM = ['#e8c9a0', '#c98d5a', '#f3e6cf', '#8c5a34', '#f7f2e8', '#b5462f'];
const BRIGHT = ['#d6403a', '#f0b429', '#3a7fc4', '#4caf62', '#f4f4ee', '#e8772e', '#8a4fa8', '#7ec8d8'];

const back = {
  cafe(s, r) {
    s.fade('#d9b083', '#9a6b45').box(0, 0, 6, 1.02, '#5a3b25').box(0, 1.02, 6, 0.06, '#e8d2ae');
    s.box(2.4, 1.75, 2.1, 0.85, '#23201d');
    for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) s.box(2.55 + i * 0.66, 2.38 - k * 0.15, 0.3 + r() * 0.2, 0.045, '#d8d0c0');
    shelf(s, 0.2, 1.5, 1.9, r, WARM); shelf(s, 0.2, 2.0, 1.9, r, WARM); shelf(s, 4.7, 1.6, 1.2, r, WARM); shelf(s, 4.7, 2.1, 1.2, r, WARM);
    s.box(0.9, 1.08, 0.75, 0.42, '#b9bcc0').box(1.0, 1.16, 0.55, 0.1, '#3a3c40').box(3.2, 1.08, 1.2, 0.36, '#f3e3bd').box(3.25, 1.12, 1.1, 0.1, '#c98d5a');
    for (const x of [1, 2.6, 4.2, 5.4]) s.glow(x, 2.5, 1.3, '#ffd89a', 0.42);
  },
  seafood(s, r) {
    s.fade('#e9e6da', '#b9b2a2').box(0, 0, 6, 0.95, '#7a5a3a');
    for (let i = 0; i < 9; i++) s.box(0.3 + i * 0.62, 1.55, 0.4, 0.95, i % 3 === 1 ? '#f2d24a' : '#f7f4ea').box(0.38 + i * 0.62, 1.68, 0.05, 0.7, '#a02c24').box(0.52 + i * 0.62, 1.72, 0.05, 0.62, '#2a2a2a');
    s.box(4.3, 0.95, 1.5, 0.5, '#cfd6da').line([[0, 2.7], [6, 2.7]], 0.05, '#2f6f9a');
    for (const x of [1.5, 4.5]) s.glow(x, 2.8, 2.2, '#f6f4e8', 0.35);
  },
  bakery(s, r) {
    s.fade('#f1d9ae', '#c79a63');
    for (const y of [0.55, 1.05, 1.55, 2.05]) shelf(s, 0.25, y, 5.5, r, ['#c8813e', '#e0a75c', '#a55f2a', '#f0cf8e', '#d99448', '#8a4a20'], { h: 0.26, size: 0.24, board: '#f6ead2' });
    for (const x of [0.8, 2.3, 3.8, 5.3]) s.glow(x, 2.6, 1.2, '#ffe0a6', 0.5);
  },
  mart(s, r) {
    s.fade('#f4f6f4', '#cfd4d2');
    for (const y of [0.2, 0.62, 1.04, 1.46, 1.88]) shelf(s, 0.1, y, 4.1, r, BRIGHT, { h: 0.34, size: 0.12, board: '#e8ecec' });
    s.box(4.35, 0.1, 1.55, 2.2, '#dcebf0');
    for (const y of [0.3, 0.78, 1.26, 1.74]) shelf(s, 4.42, y, 1.4, r, BRIGHT, { h: 0.36, size: 0.1, board: '#a9bcc4' });
    s.box(0, 2.5, 6, 0.24, '#5fb8a0').glow(3, 2.9, 3.4, '#ffffff', 0.35);
  },
  diner(s, r) {
    s.fade('#e6c79a', '#a8794c').box(0, 0, 6, 1.1, '#8a5a34');
    for (let i = 0; i < 6; i++) s.box(0.4 + i * 0.95, 1.7, 0.7, 0.75, '#fbf6e6').box(0.5 + i * 0.95, 2.18, 0.5, 0.07, '#b0322a').box(0.5 + i * 0.95, 2.0, 0.42, 0.05, '#3a332c').box(0.5 + i * 0.95, 1.86, 0.46, 0.05, '#3a332c');
    s.box(2.2, 1.1, 1.9, 0.5, '#3f332a').box(2.3, 1.15, 0.5, 0.3, '#b9bcbe').box(3.0, 1.15, 0.6, 0.34, '#8d9092').glow(2.6, 1.7, 0.8, '#fff4e0', 0.5);
    for (const x of [1, 3, 5]) s.glow(x, 2.7, 1.5, '#ffcf8a', 0.45);
  },
  lobby(s, r) {
    s.fade('#c79c6b', '#7d583a');
    for (let x = 0; x < 6; x += 0.14) s.box(x, 0, 0.03, 3, r() > 0.5 ? '#6b4a30' : '#8a6340');
    s.box(1.6, 0, 2.8, 1.1, '#e8dfd0').box(1.5, 1.08, 3, 0.07, '#2d2722').box(2.2, 1.55, 1.6, 0.95, '#1f3a4d').glow(3, 2.0, 1.0, '#ffb878', 0.9);
    s.box(2.2, 1.7, 1.6, 0.05, '#0f2433');
    for (const x of [0.6, 5.4]) s.box(x - 0.1, 1.5, 0.2, 0.6, '#fff0cc').glow(x, 1.8, 1.2, '#ffcf8a', 0.7);
  },
  flower(s, r) {
    s.fade('#e9e2d6', '#b7ab98');
    for (let i = 0; i < 9; i++) s.box(0.3 + (i % 5) * 1.14, 1.75 + Math.floor(i / 5) * 0.62, 0.78, 0.5, '#4a3b30').box(0.36 + (i % 5) * 1.14, 1.8 + Math.floor(i / 5) * 0.62, 0.66, 0.4, pick(r, ['#e0a07a', '#8fb0c8', '#d9c28a', '#c9808a', '#7a9a80']));
    for (let i = 0; i < 90; i++) s.disc(r() * 6, 0.35 + r() * 0.85, 0.09, pick(r, ['#e46a7a', '#f3b6c0', '#f7e08a', '#ffffff', '#b978c8', '#5a8a50', '#4a7a44']));
    s.box(0, 0, 6, 0.36, '#6a5a48');
    for (const x of [1.2, 3, 4.8]) s.glow(x, 2.7, 1.5, '#fff0d8', 0.4);
  },
  lounge(s, r) {
    s.fade('#3a2a5a', '#1c1830');
    for (let i = 0; i < 7; i++) s.line([[0.3 + i * 0.85, 0.5], [0.7 + i * 0.85, 2.5]], 0.05, ['#ff5fa8', '#5fd0ff', '#ffb44a'][i % 3]);
    s.box(0.8, 0.9, 4.4, 0.08, '#e89ad0').glow(1.5, 1.6, 1.8, '#c04aa0', 0.7).glow(4.5, 1.6, 1.8, '#3a78d8', 0.7);
    for (let i = 0; i < 16; i++) s.box(1 + i * 0.26, 0.98, 0.08, 0.2 + r() * 0.16, pick(r, ['#ffd08a', '#8ae0ff', '#ffa0c8', '#c8ff9a']));
  },
};

const front = {
  cafe(s, r) { for (const [x, c] of [[1.1, 0], [3.1, 1], [5.0, 0]]) { chair(s, x - 0.62, -1, '#3a2a20'); chair(s, x + 0.62, 1, '#3a2a20'); if (c) person(s, x - 0.62, '#a84a3a', '#2a2020'); table(s, x, '#caa273', '#f4efe4', '#2a211b'); } person(s, 5.62, '#46618a', '#1f1a1a'); plant(s, 2.1, r); for (const x of [1.1, 3.1, 5.0]) pendant(s, x, 2.15, '#2a211b'); },
  seafood(s, r) {
    for (const [x, y] of [[0.15, 0.25], [1.75, 0.25], [0.15, 1.15], [1.75, 1.15]]) {
      s.box(x - 0.04, y - 0.06, 1.55, 0.88, '#6d777c').box(x, y, 1.47, 0.76, '#39b0cf').box(x, y + 0.5, 1.47, 0.24, '#7fe0ee');
      for (let i = 0; i < 6; i++) { const fx = x + 0.2 + r() * 1.0, fy = y + 0.12 + r() * 0.45, c = pick(r, ['#d8e2e6', '#e0906a', '#5a6a72', '#f0d6b0']); s.line([[fx, fy], [fx + 0.2, fy + 0.02]], 0.09, c).line([[fx + 0.2, fy + 0.02], [fx + 0.28, fy + 0.07]], 0.035, c); }
    }
    table(s, 4.3, '#b98a58', '#3f7a4a', '#4a3322'); chair(s, 3.7, -1, '#c0503a'); chair(s, 4.9, 1, '#c0503a'); person(s, 4.9, '#5a5f70', '#20201f');
  },
  bakery(s, r) { for (const x of [1.5, 4.3]) { s.box(x - 0.8, 0, 1.6, 0.8, '#8a623c').box(x - 0.86, 0.8, 1.72, 0.05, '#f2e2c2'); for (let i = 0; i < 9; i++) s.disc(x - 0.7 + i * 0.175, 0.92, 0.1, pick(r, ['#c8813e', '#e0a75c', '#a55f2a'])); } person(s, 2.95, '#f2efe8', '#3a2418', false); for (const x of [1.5, 2.9, 4.3]) pendant(s, x, 2.2, '#c8a060'); },
  mart(s, r) { for (const x of [0.4, 3.0]) { s.box(x, 0, 2.2, 0.06, '#9aa4a6'); for (const y of [0.1, 0.45, 0.8]) shelf(s, x, y, 2.2, r, BRIGHT, { h: 0.3, size: 0.13, board: '#d6dcdc' }); } person(s, 5.6, '#3f8a78', '#1c1c1c', false); },
  diner(s, r) { for (const [x, who] of [[1.2, 1], [3.4, 0], [5.2, 1]]) { if (who) { person(s, x - 0.6, pick(r, ['#6a7a90', '#c08a4a', '#7a4a5a']), '#1e1a18'); person(s, x + 0.6, pick(r, ['#c8c0b0', '#3a5a4a', '#a0483a']), '#4a4442'); } else { chair(s, x - 0.6, -1, '#5a3b22'); chair(s, x + 0.6, 1, '#5a3b22'); } table(s, x, '#d9b27a', '#a02c24', '#4a3322'); pendant(s, x, 2.05, '#a83a2a'); } },
  lobby(s, r) { s.box(0.5, 0.2, 1.7, 0.36, '#56707c').box(0.4, 0.2, 0.2, 0.62, '#4a626d').box(2.1, 0.2, 0.2, 0.62, '#4a626d').box(0.5, 0.5, 1.7, 0.4, '#5f7c89'); plant(s, 5.4, r, 1.6); s.line([[4.4, 0], [4.4, 1.6]], 0.03, '#2a2420').box(4.18, 1.55, 0.44, 0.34, '#fff0cc'); for (let i = 0; i < 12; i++) s.disc(2.6 + r() * 1.2, 2.15 + r() * 0.5, 0.055, '#fff2cf'); },
  flower(s, r) { for (const x of [0.6, 1.7, 3.6, 4.8, 5.6]) { s.box(x - 0.2, 0, 0.4, 0.42, pick(r, ['#8a949a', '#d9cfc0', '#b87a5a'])); for (let i = 0; i < 26; i++) s.disc(x + (r() - 0.5) * 0.7, 0.5 + r() * 0.62, 0.065, pick(r, ['#e46a7a', '#f7c0c8', '#f7e08a', '#ffffff', '#4a7a44', '#5a8a50', '#3d6b3a'])); } person(s, 2.6, '#7a9a80', '#2a1c16', false); },
  lounge(s) { for (const x of [0.9, 2.1, 3.3, 4.5]) s.box(x - 0.17, 0.78, 0.34, 0.07, '#c04a80').box(x - 0.02, 0, 0.04, 0.78, '#a0a4b0').box(x - 0.16, 0, 0.32, 0.04, '#a0a4b0'); person(s, 2.1, '#2f3a5a', '#141414', false); for (const x of [1.4, 3, 4.6]) pendant(s, x, 2.2, '#20182c', '#ffb0d8'); },
};

export async function buildRooms(folder) {
  const composites = [];
  for (const [k, name] of ROOMS.entries()) {
    const wall = sheet(), things = sheet();
    back[name](wall, seeded(77 + k * 13));
    front[name](things, seeded(177 + k * 31));
    const left = (k % 4) * W, row = Math.floor(k / 4) * H;
    const small = (canvas) => sharp(canvas.toBuffer('image/png')).resize(W, H, { kernel: 'cubic' });
    const { data } = await small(things.canvas).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) alpha[i] = data[i * 4 + 3];
    composites.push(
      { input: await small(wall.canvas).removeAlpha().png().toBuffer(), left, top: row },
      // 가림의 가장자리에 검은 테가 생기지 않도록 물건의 둘레를 비슷한 색으로 채운다.
      { input: await small(things.canvas).flatten({ background: '#5a4a3c' }).png().toBuffer(), left, top: 2 * H + row },
      { input: await sharp(alpha, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer(), left, top: 4 * H + row },
    );
  }
  const image = sharp({ create: { width: 4 * W, height: 6 * H, channels: 3, background: '#000' } }).composite(composites);
  return (await image.webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(`${folder}/city-room.webp`)).size;
}
