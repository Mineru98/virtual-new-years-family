import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type Texture } from 'three';
import { boards, treats, type Board, type BoardName } from './menu';

/** 실내에서 쓰는 작은 그림들. 한 장에 모아 처음 가게에 다가갈 때 그린다. 내려받는 것은 없다. */
const WIDTH = 1024;
const HEIGHT = 1632;

const cells = {
  menuCafe: [0, 0, 192, 128], menuDiner: [192, 0, 192, 128], menuSea: [384, 0, 192, 128], menuBread: [576, 0, 192, 128], tv: [768, 0, 256, 128],
  karaoke: [0, 128, 256, 128], folding: [256, 128, 256, 128], sunrise: [512, 128, 96, 128], bridge: [608, 128, 96, 128], year: [704, 128, 96, 128], calendar: [800, 128, 96, 128], ink: [896, 128, 128, 128],
  snacksA: [0, 256, 256, 64], snacksB: [256, 256, 256, 64], ramen: [512, 256, 256, 64], drinks: [768, 256, 256, 64],
  booksA: [0, 320, 256, 64], booksB: [256, 320, 256, 64], medicine: [512, 320, 256, 64], stationery: [768, 320, 256, 64],
  bread: [0, 384, 192, 96], cakes: [192, 384, 192, 96], tubs: [384, 384, 192, 96], glasses: [576, 384, 192, 96], bottles: [768, 384, 256, 96],
  flowersA: [0, 480, 128, 128], flowersB: [128, 480, 128, 128], leaves: [256, 480, 128, 128], fishA: [384, 480, 96, 48], fishB: [480, 480, 96, 48], fishC: [576, 480, 96, 48], dolls: [384, 528, 192, 80], photoA: [672, 480, 96, 64], photoB: [768, 480, 96, 64], photoC: [864, 480, 96, 64], open: [672, 544, 128, 64], price: [800, 544, 128, 64], clock: [960, 480, 64, 64],
  chalk: [0, 608, 256, 128], homes: [256, 608, 192, 128], arcade: [448, 608, 128, 128], washer: [576, 608, 128, 128], hair: [704, 608, 96, 128], eyes: [800, 608, 96, 128], cross: [896, 608, 128, 64], notice: [896, 672, 128, 64],
  quilt: [0, 736, 128, 128], cushion: [128, 736, 128, 128], rug: [256, 736, 256, 128], pearl: [512, 736, 192, 128], curtain: [704, 736, 128, 128], clothes: [832, 736, 192, 128],
  backdrop: [0, 864, 256, 160], soup: [256, 864, 96, 96], platter: [352, 864, 128, 96], sides: [480, 864, 128, 64], tteokbokki: [608, 864, 96, 96], tangerines: [704, 864, 96, 96], coffee: [800, 864, 48, 48], paper: [848, 864, 96, 96], net: [256, 960, 128, 64], buoy: [384, 960, 64, 64], fortune: [480, 928, 128, 96], score: [608, 960, 192, 64], tatami: [944, 864, 80, 80],
  menuIce: [0, 1024, 192, 128], menuSnack: [192, 1024, 192, 128], menuNoodle: [384, 1024, 192, 128], menuChicken: [576, 1024, 192, 128], menuSoup: [768, 1024, 192, 128],
  menuCod: [0, 1152, 192, 128], menuHangover: [192, 1152, 192, 128], menuKalguksu: [384, 1152, 192, 128], menuDumpling: [576, 1152, 192, 128], menuEel: [768, 1152, 192, 128],
  menuUdon: [0, 1280, 192, 128], menuMulhoe: [192, 1280, 192, 128], menuClam: [384, 1280, 192, 128], menuFish: [576, 1280, 192, 128], menuHaenyeo: [768, 1280, 192, 128], menuOrange: [0, 1504, 192, 128],
  noodles: [0, 1408, 96, 96], gimbap: [96, 1408, 96, 96], chicken: [192, 1408, 96, 96], stew: [288, 1408, 96, 96], udon: [384, 1408, 96, 96], dumplings: [480, 1408, 96, 96], eel: [576, 1408, 96, 96], mulhoe: [672, 1408, 96, 96], clams: [768, 1408, 96, 96], fish: [864, 1408, 96, 96],
} as const;

export type PictureName = keyof typeof cells;

/** 그림의 [u0, v0, u1, v1]. 이웃한 그림의 색이 번지지 않게 조금 안쪽을 읽는다. */
export function cellOf(name: PictureName): readonly [number, number, number, number] {
  const [x, y, w, h] = cells[name];
  return [(x + 1.5) / WIDTH, 1 - (y + h - 1.5) / HEIGHT, (x + w - 1.5) / WIDTH, 1 - (y + 1.5) / HEIGHT];
}

const FONT = "'Gowun Dodum', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

class Pen {
  private seed = 7;
  w = 0;
  h = 0;
  constructor(readonly g: CanvasRenderingContext2D) {}
  r(from = 0, to = 1): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return from + ((to - from) * this.seed) / 2147483647;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.r() * list.length)];
  }
  on(name: PictureName, draw: (w: number, h: number) => void): void {
    const [x, y, w, h] = cells[name];
    const { g } = this;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    this.w = w;
    this.h = h;
    draw(w, h);
    g.restore();
  }
  fill(color: string, x = 0, y = 0, w = this.w, h = this.h): void {
    this.g.fillStyle = color;
    this.g.fillRect(x, y, w, h);
  }
  fade(stops: readonly [number, string][], x = 0, y = 0, w = this.w, h = this.h): void {
    const f = this.g.createLinearGradient(0, y, 0, y + h);
    for (const [at, color] of stops) f.addColorStop(at, color);
    this.g.fillStyle = f;
    this.g.fillRect(x, y, w, h);
  }
  disc(x: number, y: number, rx: number, color: string, ry = rx, turn = 0): void {
    const { g } = this;
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, rx, ry, turn, 0, 7);
    g.fill();
  }
  line(points: readonly (readonly [number, number])[], width: number, color: string): void {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  shape(points: readonly (readonly [number, number])[], color: string): void {
    const { g } = this;
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  }
  text(words: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = ''): void {
    const { g } = this;
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(words, x, y);
  }
}

function list(p: Pen, { title, back, ink, warm, list: rows }: Board): void {
  p.fill(back);
  p.text(title, p.w / 2, 15, 15, warm, 'center', 'bold');
  p.fill(warm, 14, 26, p.w - 28, 1.5);
  // 적힌 것이 적으면 글자를 키워 판을 채운다.
  const step = 94 / rows.length;
  const size = Math.min(15.5, step * 0.74);
  rows.forEach((index, i) => {
    const { name, cost } = treats[index];
    const y = 31 + (i + 0.5) * step;
    p.text(name, 14, y, size, ink);
    p.text(cost, p.w - 14, y, size, ink, 'right');
  });
}

const BRIGHT = ['#d6403a', '#f0b429', '#3a7fc4', '#4caf62', '#f4f4ee', '#e8772e', '#8a4fa8', '#7ec8d8', '#e87fa2'];

/** 선반에 빽빽하게 놓인 물건의 앞면 */
function goods(p: Pen, back: string, kind: 'bag' | 'box' | 'bottle' | 'cup', colors = BRIGHT): void {
  p.fill(back);
  p.fade([[0, 'rgba(0,0,0,0.45)'], [0.5, 'rgba(0,0,0,0)']]);
  let x = 2;
  while (x < p.w - 8) {
    const color = p.pick(colors);
    const other = p.pick(colors);
    const count = 2 + Math.floor(p.r() * 3);
    const w = kind === 'bottle' ? p.r(9, 12) : kind === 'cup' ? p.r(17, 21) : p.r(15, 25);
    const h = kind === 'bottle' ? p.r(38, 52) : kind === 'cup' ? p.r(24, 28) : p.r(32, 52);
    for (let i = 0; i < count && x < p.w - 8; i++, x += w + 1.5) {
      const y = p.h - h - 2;
      if (kind === 'bottle') {
        p.fill(color, x, y + h * 0.28, w, h * 0.72);
        p.fill(color, x + w * 0.3, y, w * 0.4, h * 0.3);
        p.fill(other, x + w * 0.25, y - 2, w * 0.5, 5);
        p.fill('#f7f4ea', x, y + h * 0.48, w, h * 0.24);
      } else if (kind === 'cup') {
        p.shape([[x, y], [x + w, y], [x + w * 0.86, p.h - 2], [x + w * 0.14, p.h - 2]], color);
        p.fill('#f3efe2', x - 0.5, y, w + 1, 4);
        p.disc(x + w / 2, y + h * 0.55, w * 0.28, other);
      } else {
        p.fill(color, x, y, w, h);
        p.fill(other, x, y + h * 0.62, w, h * 0.2);
        p.disc(x + w / 2, y + h * 0.36, w * 0.3, '#fbf6e6', h * 0.14);
        if (kind === 'bag') p.fill('rgba(255,255,255,0.35)', x, y, w, 3);
      }
      p.fill('rgba(255,255,255,0.22)', x + 1.5, y + 3, 2, h - 6);
      p.fill('rgba(0,0,0,0.25)', x + w - 1, y, 2, h);
    }
    x += 1;
  }
}

function books(p: Pen, muted: boolean): void {
  p.fill('#2a1d13');
  const colors = muted ? ['#6b3b2e', '#33485c', '#7a6a48', '#40543f', '#8d7355', '#a89878', '#582f3e'] : ['#c8553d', '#2f6f8f', '#e3b04b', '#567d46', '#eee4cf', '#7d5a94', '#d98e73', '#3b3f58'];
  for (let x = 1; x < p.w - 4; ) {
    const w = p.r(5, 12);
    const h = p.r(40, 58);
    const color = p.pick(colors);
    p.fill(color, x, p.h - h, w, h);
    p.fill('rgba(255,255,255,0.5)', x + w * 0.25, p.h - h + 8, w * 0.5, p.r(8, 20));
    p.fill('rgba(0,0,0,0.3)', x + w - 1, p.h - h, 1.2, h);
    x += w + (p.r() < 0.06 ? 8 : 0.4);
  }
}

function seascape(p: Pen, bridge: boolean, sun = true): void {
  const { w, h } = p;
  const sea = h * 0.6;
  p.fade([[0, '#25305e'], [0.5, '#a65a6a'], [0.85, '#f7a45c'], [1, '#ffd58a']], 0, 0, w, sea);
  p.fade([[0, '#d98a5a'], [0.3, '#6a5578'], [1, '#222c50']], 0, sea, w, h - sea);
  if (sun) {
    p.disc(w * 0.5, sea - h * 0.04, h * 0.1, '#fff0c0');
    for (let i = 0; i < 9; i++) p.fill('rgba(255,226,160,0.75)', w * 0.5 - (12 - i) * w * 0.012, sea + 3 + i * h * 0.042, (12 - i) * w * 0.024, 1.6);
  }
  if (!bridge) return;
  const deck = sea - h * 0.08;
  p.fill('#2b2540', 0, deck, w, 2.4);
  for (const x of [w * 0.28, w * 0.72]) {
    p.fill('#2b2540', x - 1.8, deck - h * 0.28, 3.6, h * 0.36);
    p.line([[x, deck - h * 0.28], [x - w * 0.12, deck - h * 0.1], [x - w * 0.3, deck]], 1, '#2b2540');
    p.line([[x, deck - h * 0.28], [x + (x < w / 2 ? 1 : -1) * w * 0.12, deck - h * 0.09], [w / 2, deck - h * 0.04]], 1, '#2b2540');
  }
}

const person = (p: Pen, x: number, y: number, s: number, coat: string, hair = '#2b2220'): void => {
  p.disc(x, y + s * 1.5, s * 0.95, coat, s * 1.1);
  p.disc(x, y, s * 0.72, '#f0c8a4');
  p.g.save();
  p.g.beginPath();
  p.g.rect(x - s, y - s, s * 2, s * 0.85);
  p.g.clip();
  p.disc(x, y - s * 0.05, s * 0.8, hair);
  p.g.restore();
  p.disc(x - s * 0.25, y + s * 0.12, s * 0.07, '#2b2220');
  p.disc(x + s * 0.25, y + s * 0.12, s * 0.07, '#2b2220');
};

function flowers(p: Pen, colors: readonly string[]): void {
  const { w, h } = p;
  for (let i = 0; i < 26; i++) p.line([[w / 2 + p.r(-10, 10), h], [w * p.r(0.1, 0.9), h * p.r(0.25, 0.6)]], 2, p.pick(['#3f6b3b', '#527f45', '#2f5434']));
  for (let i = 0; i < 40; i++) p.disc(w * p.r(0.08, 0.92), h * p.r(0.25, 0.72), p.r(4, 9), p.pick(['#3f6b3b', '#527f45', '#6b9254']), p.r(2, 4), p.r(0, 3));
  for (let i = 0; i < 24; i++) {
    const x = w * p.r(0.12, 0.88);
    const y = h * p.r(0.1, 0.55);
    const color = p.pick(colors);
    const s = p.r(6, 10);
    for (let k = 0; k < 6; k++) p.disc(x + Math.cos(k * 1.05) * s * 0.6, y + Math.sin(k * 1.05) * s * 0.6, s * 0.52, color);
    p.disc(x, y, s * 0.32, '#f7e3a0');
  }
}

function fish(p: Pen, body: string, fin: string): void {
  const { w, h } = p;
  p.shape([[w * 0.72, h * 0.5], [w * 0.97, h * 0.14], [w * 0.9, h * 0.5], [w * 0.97, h * 0.86]], fin);
  p.shape([[w * 0.35, h * 0.28], [w * 0.6, h * 0.04], [w * 0.66, h * 0.34]], fin);
  p.disc(w * 0.42, h * 0.5, w * 0.36, body, h * 0.3);
  p.disc(w * 0.4, h * 0.62, w * 0.28, 'rgba(255,255,255,0.45)', h * 0.13);
  for (let i = 0; i < 4; i++) p.fill('rgba(0,0,0,0.16)', w * (0.3 + i * 0.1), h * 0.28, 3, h * 0.4);
  p.disc(w * 0.17, h * 0.44, 3.6, '#fdfbf0');
  p.disc(w * 0.165, h * 0.44, 2, '#161616');
}

function draw(g: CanvasRenderingContext2D): void {
  const p = new Pen(g);
  const { on } = p;
  const to = on.bind(p);
  for (const name of Object.keys(boards) as BoardName[]) to(name, () => list(p, boards[name]));
  to('tv', (w, h) => {
    p.fade([[0, '#101a45'], [1, '#4b3a6e']]);
    for (let i = 0; i < 40; i++) p.disc(p.r(0, w), p.r(0, h * 0.6), 0.8, '#ffffff');
    for (const [x, y, c] of [[50, 34, '#ffd36e'], [205, 28, '#ff8fa0'], [150, 46, '#8fd8ff']] as const) for (let k = 0; k < 18; k++) p.line([[x + Math.cos(k * 0.35) * 5, y + Math.sin(k * 0.35) * 5], [x + Math.cos(k * 0.35) * 20, y + Math.sin(k * 0.35) * 20]], 1.4, c);
    p.shape([[70, 100], [128, 62], [186, 100]], '#3a2622');
    p.fill('#7a3326', 84, 100, 88, 20);
    p.disc(128, 96, 13, '#c9a24a', 15);
    p.fill('#b3261e', 0, h - 22, w, 22);
    p.text('새해 특집  보신각 타종', w / 2, h - 11, 13, '#ffffff', 'center', 'bold');
    p.fill('#e8a52c', w - 40, 6, 34, 14);
    p.text('생방송', w - 23, 13, 9.5, '#ffffff', 'center', 'bold');
  });
  to('karaoke', (w, h) => {
    seascape(p, true);
    p.fill('rgba(10,10,40,0.35)');
    p.text('즐거운 새해 노래방', w / 2, 24, 17, '#fff3b0', 'center', 'bold');
    p.text('새해 복 많이 받으세요', w / 2, h - 44, 17, '#ffffff', 'center', 'bold');
    p.text('우리 가족 모두 건강하게', w / 2, h - 20, 14, '#8fe3ff', 'center', 'bold');
  });
  to('folding', (w, h) => {
    p.fill('#e9ddc2');
    for (let i = 0; i < 6; i++) {
      const x = (i * w) / 6;
      p.fill(i % 2 ? '#efe5cd' : '#e4d6b8', x + 2, 4, w / 6 - 4, h - 8);
      p.line([[x + 12, h - 14], [x + 16, 66], [x + 12 + p.r(4, 18), 34]], 2.4, '#4a3a2c');
      for (let k = 0; k < 13; k++) p.disc(x + p.r(8, 36), p.r(18, 70), 3.4, p.pick(i % 2 ? ['#c65b5f', '#e39a9a'] : ['#3f6a58', '#6d9474']));
      p.fill('#7a4a30', x, 0, 2, h);
      p.shape([[x + 5, h - 8], [x + 22, h - 30], [x + 38, h - 8]], '#8da0a0');
    }
    p.fill('#7a4a30', 0, 0, w, 4);
    p.fill('#7a4a30', 0, h - 5, w, 5);
  });
  to('sunrise', (w) => {
    seascape(p, false);
    p.text('첫 해', w / 2, 22, 21, '#fff6dc', 'center', 'bold');
  });
  to('bridge', (w, h) => {
    seascape(p, true, false);
    for (let i = 0; i < 40; i++) p.disc(p.r(0, w), p.r(0, h * 0.4), 1.1, p.pick(['#8fe0ff', '#ffb3d0', '#fff2a8']));
    p.text('광안리', w / 2, h - 16, 17, '#ffffff', 'center', 'bold');
  });
  to('year', (w, h) => {
    p.fill('#b8382e');
    p.disc(w / 2, h * 0.42, 31, '#f7d58c');
    p.text('2027', w / 2, h * 0.42, 22, '#8c241c', 'center', 'bold');
    p.text('새해 복', w / 2, h - 34, 15, '#fff1d6', 'center', 'bold');
    p.text('많이 받으세요', w / 2, h - 15, 12, '#fff1d6', 'center');
  });
  to('calendar', (w, h) => {
    p.fill('#faf6ea');
    g.save();
    g.beginPath();
    g.rect(0, 0, w, 52);
    g.clip();
    p.h = 52;
    seascape(p, true);
    p.h = h;
    g.restore();
    p.text('1월', 8, 62, 14, '#b3372c', 'left', 'bold');
    for (let i = 0; i < 31; i++) p.text(String(i + 1), 10 + ((i + 5) % 7) * 12.6, 76 + Math.floor((i + 5) / 7) * 9, 7, (i + 5) % 7 === 0 || i === 0 ? '#c23a2e' : '#40382f', 'center');
  });
  to('ink', (w, h) => {
    p.fill('#efe7d3');
    p.shape([[0, 88], [34, 38], [58, 78], [84, 28], [w, 92], [w, h], [0, h]], 'rgba(70,84,88,0.35)');
    p.shape([[0, 108], [40, 74], [70, 104], [104, 70], [w, 108], [w, h], [0, h]], 'rgba(48,60,64,0.5)');
    p.disc(98, 26, 9, '#cf5b45');
    p.line([[18, h], [24, 84], [16, 66]], 3, '#2e2a28');
    for (let i = 0; i < 14; i++) p.disc(18 + p.r(-13, 16), p.r(56, 78), 6, 'rgba(40,58,48,0.6)', 3);
    p.fill('#b3372c', w - 16, h - 18, 9, 9);
  });
  to('snacksA', () => goods(p, '#6b5a48', 'bag'));
  to('snacksB', () => goods(p, '#5c5148', 'box'));
  to('ramen', () => goods(p, '#6b5a48', 'cup', ['#c8322a', '#e8772e', '#f2c14b', '#ffffff', '#3b6f46']));
  to('drinks', () => goods(p, '#b8d3dc', 'bottle', ['#e8c33a', '#69b8d8', '#4f9f5a', '#e06a3a', '#f3efe2', '#d94f6a', '#7a4a30']));
  to('booksA', () => books(p, false));
  to('booksB', () => books(p, true));
  to('medicine', () => goods(p, '#dfe7e4', 'box', ['#ffffff', '#dff0ea', '#7fbfa6', '#4a90b8', '#f0c24a', '#e58a7a', '#ffffff']));
  to('stationery', () => goods(p, '#e4d9c4', 'box', ['#ffcf5a', '#7ec8d8', '#f28fa8', '#9ad08a', '#c8a4e0', '#ffffff', '#ff9b5a']));
  const tray = (back: string, item: (x: number, y: number) => void, columns: number, rows: number) => {
    p.fill(back);
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) item(((i + 0.5) * p.w) / columns + p.r(-1.5, 1.5), ((j + 0.6) * p.h) / rows);
  };
  to('bread', () =>
    tray('#d9c29a', (x, y) => {
      const kind = Math.floor(p.r() * 3);
      p.disc(x, y + 3, 15, 'rgba(60,34,14,0.4)', 9);
      p.disc(x, y, 14, '#b8732f', 9);
      p.disc(x - 1, y - 2, 11, kind === 1 ? '#e0a558' : '#cf8b43', 6.4);
      if (kind === 0) for (const k of [-6, 0, 6]) p.line([[x + k - 2, y - 6], [x + k + 2, y + 2]], 1.6, '#f2cf96');
      if (kind === 2) p.disc(x, y - 2, 4, '#5a2e1c', 2.6);
    }, 6, 4));
  to('cakes', () =>
    tray('#f1e6d8', (x, y) => {
      const [a, b] = p.pick([['#f7efe2', '#d94f4f'], ['#6b4028', '#f3e2c0'], ['#f4c9d0', '#ffffff'], ['#e8d08a', '#7aa05a']]);
      p.disc(x, y + 9, 19, 'rgba(60,40,30,0.25)', 5);
      p.fill(a, x - 16, y - 7, 32, 15);
      p.disc(x, y + 8, 16, a, 5);
      p.disc(x, y - 7, 16, '#fffaf0', 5);
      for (const k of [-9, 0, 9]) p.disc(x + k, y - 9, 3.2, b);
    }, 4, 2));
  to('tubs', () => {
    const flavours = ['#f6e7c8', '#e98ba0', '#7a4a32', '#a6d6a0', '#f2c260', '#9ec7e8', '#d9b3e0', '#f7f7f0'];
    tray('#cfd8dc', (x, y) => {
      const c = flavours[Math.floor(p.r() * flavours.length)];
      p.fill('#9aa7ad', x - 20, y - 18, 40, 38);
      p.disc(x, y, 17, c, 15);
      for (let k = 0; k < 5; k++) p.disc(x + p.r(-11, 11), y + p.r(-9, 9), 5.5, 'rgba(255,255,255,0.3)', 3, p.r(0, 3));
    }, 4, 2);
  });
  to('glasses', () =>
    tray('#f4f1ea', (x, y) => {
      const c = p.pick(['#2a2422', '#8a5a34', '#b3372c', '#3a5a78', '#c9a24a']);
      for (const k of [-7.5, 7.5]) {
        g.strokeStyle = c;
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(x + k, y, 6, 5, 0, 0, 7);
        g.stroke();
      }
      p.line([[x - 1.6, y], [x + 1.6, y]], 2, c);
      p.fill('#d9d2c4', x - 18, y + 9, 36, 2);
    }, 5, 4));
  to('bottles', (w, h) => {
    p.fill('#3a2a20');
    for (let x = 6; x < w - 8; x += 13) {
      const c = p.pick(['#6fa05a', '#8a3a2a', '#c99a3a', '#4a6a8a', '#e8e0d0', '#a85a7a']);
      const top = p.r(20, 38);
      p.fill(c, x, top + 18, 9, h - top - 20);
      p.fill(c, x + 3, top, 3.4, 20);
      p.fill('#f3ead6', x, top + 32, 9, 14);
      p.fill('rgba(255,255,255,0.4)', x + 1.4, top + 20, 1.4, h - top - 26);
    }
  });
  to('flowersA', () => flowers(p, ['#e0566a', '#f2a0b0', '#ffffff', '#f2c44e']));
  to('flowersB', () => flowers(p, ['#8a63b8', '#f3e3f0', '#f08a4a', '#fff2b8']));
  to('leaves', (w, h) => {
    for (let i = 0; i < 17; i++) {
      const a = (i / 16 - 0.5) * 2.5;
      const l = h * p.r(0.6, 0.95);
      const [x, y] = [w / 2 + Math.sin(a) * l * 0.6, h - Math.cos(a) * l];
      p.line([[w / 2, h], [w / 2 + Math.sin(a) * l * 0.2, h - l * 0.45], [x, y]], 1.6, '#3d5a34');
      for (let k = 2; k < 8; k++) {
        const t = k / 7;
        const q = [w / 2 + Math.sin(a) * l * 0.6 * t * t, h - Math.cos(a) * l * t];
        for (const side of [-1, 1]) p.disc(q[0] + side * 6 * (1.2 - t), q[1], 8.5 * (1.15 - t * 0.6), p.pick(['#3f6d3c', '#5a8a4c', '#2f5733', '#6f9c58']), 3.4, side * -0.7 + a);
      }
    }
  });
  to('fishA', () => fish(p, '#8c9aa0', '#5d6a72'));
  to('fishB', () => fish(p, '#d9764a', '#a8482e'));
  to('fishC', () => fish(p, '#6f8a7a', '#49604f'));
  to('dolls', (w, h) => {
    p.fill('#2f3a6a');
    for (let i = 0; i < 26; i++) {
      const [x, y] = [p.r(8, w - 8), h - 12 - p.r(0, 34)];
      const c = p.pick(['#e9c9a0', '#f2a6b8', '#fff4e0', '#9fd0e8', '#c69a6a', '#f4d35e', '#b9a4e0']);
      for (const k of [-6, 6]) p.disc(x + k, y - 8, 4, c);
      p.disc(x, y, 10, c);
      p.disc(x - 3.4, y - 1, 1.3, '#2a2020');
      p.disc(x + 3.4, y - 1, 1.3, '#2a2020');
      p.disc(x, y + 2.4, 1.5, '#c2574a');
    }
  });
  to('photoA', () => {
    seascape(p, false);
    ['#c0392f', '#2f6f8f', '#e3b04b', '#567d46'].forEach((c, i) => person(p, 21 + i * 18, 42 - (i % 2) * 5, 8, c));
  });
  to('photoB', () => {
    p.fade([[0, '#bcd8e8'], [1, '#e8e4d4']]);
    ['#7d5a94', '#d98e73'].forEach((c, i) => person(p, 36 + i * 24, 36, 11, c, i ? '#d8d4cc' : '#4a3a30'));
  });
  to('photoC', () => {
    p.fill('#6d2f2a');
    ['#f4c9d0', '#c9d8b8', '#e8d08a'].forEach((c, i) => person(p, 24 + i * 24, 38 - (i === 1 ? 6 : 0), 10, c));
  });
  to('open', (w, h) => {
    p.fill('#f7f0de');
    p.fill('#b3372c', 3, 3, w - 6, h - 6);
    p.text('영업 중', w / 2, h / 2 - 6, 22, '#fff4dc', 'center', 'bold');
    p.text('어서 오세요', w / 2, h / 2 + 16, 11, '#fff4dc', 'center');
  });
  to('price', (w, h) => {
    p.fill('#fffbe8');
    p.fill('#e03a2e', 0, 0, w, 18);
    p.text('새해맞이 덤', w / 2, 9.5, 12, '#ffffff', 'center', 'bold');
    p.text('1 + 1', w / 2, h / 2 + 10, 26, '#e03a2e', 'center', 'bold');
  });
  to('clock', (w, h) => {
    p.fill('#cfc6b4');
    p.disc(w / 2, h / 2, 30, '#4a3426');
    p.disc(w / 2, h / 2, 26, '#fbf6e8');
    for (let i = 0; i < 12; i++) p.disc(w / 2 + Math.sin((i * Math.PI) / 6) * 22, h / 2 + Math.cos((i * Math.PI) / 6) * 22, i % 3 ? 1 : 2, '#3a2c22');
    p.line([[w / 2, h / 2], [w / 2 - 5, h / 2 - 13]], 3, '#2a201a');
    p.line([[w / 2, h / 2], [w / 2 + 2, h / 2 - 20]], 2, '#2a201a');
  });
  to('chalk', (w, h) => {
    p.fill('#27493c');
    p.text('2027년 새해 계획', 18, 24, 18, '#f0f3e6', 'left', 'bold');
    ['1. 가족과 산책하기', '2. 하루에 한 번 칭찬하기', '3. 해돋이 보러 가기', '4. 할머니께 전화하기'].forEach((t, i) => p.text(t, 22, 50 + i * 19, 13, i === 2 ? '#f7dd8a' : '#e6ecdf'));
    p.disc(w - 46, 58, 17, 'rgba(247,210,120,0.85)');
    for (let i = 0; i < 10; i++) p.line([[w - 46 + Math.cos(i * 0.63) * 22, 58 + Math.sin(i * 0.63) * 22], [w - 46 + Math.cos(i * 0.63) * 29, 58 + Math.sin(i * 0.63) * 29]], 2, '#f7dd8a');
    p.fill('#8a5a34', 0, h - 6, w, 6);
  });
  to('homes', (w) => {
    p.fill('#e9e2d2');
    for (let i = 0; i < 8; i++) {
      const [x, y] = [8 + (i % 4) * 45, 8 + Math.floor(i / 4) * 60];
      p.fill('#ffffff', x, y, 40, 52);
      p.fill(p.pick(['#9fc4d8', '#d8c09f', '#b8d0a8']), x + 3, y + 3, 34, 20);
      p.shape([[x + 8, y + 14], [x + 20, y + 6], [x + 32, y + 14]], '#b3543c');
      p.text(p.pick(['바다 전망', '역 5분', '남향', '새로 고침']), x + 20, y + 33, 7.5, '#c23a2e', 'center', 'bold');
      p.fill('#8a8478', x + 5, y + 41, 30, 1.6);
      p.fill('#8a8478', x + 5, y + 46, 22, 1.6);
    }
    p.w = w;
  });
  to('arcade', (w, h) => {
    p.fade([[0, '#ff7aa8'], [1, '#7a5ae0']]);
    for (let i = 0; i < 26; i++) p.disc(p.r(0, w), p.r(0, h), p.r(2, 7), p.pick(['#ffe27a', '#8ff0ff', '#ffffff']));
    p.fill('rgba(60,30,110,0.72)', 8, 34, w - 16, 62);
    p.text('인형 뽑기', w / 2, h / 2 - 8, 23, '#ffffff', 'center', 'bold');
    p.text('한 번에 쏙', w / 2, h / 2 + 20, 14, '#fff3a8', 'center', 'bold');
  });
  to('washer', (w, h) => {
    p.fill('#e9ecec');
    p.fill('#c4cbcd', 0, 0, w, 20);
    for (const x of [14, 28]) p.disc(x, 10, 4, '#4a90b8');
    p.fill('#23303a', w - 48, 5, 40, 10);
    p.text('38:00', w - 28, 10.5, 9, '#7dfaa8', 'center', 'bold');
    p.disc(w / 2, h / 2 + 10, 44, '#aab4b8');
    p.disc(w / 2, h / 2 + 10, 37, '#1e2a34');
    for (let i = 0; i < 20; i++) p.disc(w / 2 + p.r(-22, 22), h / 2 + 22 + p.r(-10, 12), p.r(5, 10), p.pick(['#c65b5f', '#4a7a9a', '#f0e8d8', '#e3b04b']));
    p.disc(w / 2 - 14, h / 2 - 8, 9, 'rgba(255,255,255,0.35)', 15, 0.6);
  });
  to('hair', (w, h) => {
    p.fade([[0, '#f4dccb'], [1, '#e0a890']]);
    p.disc(w / 2, 58, 21, '#f3cdae', 26);
    p.disc(w / 2, 42, 27, '#4a2a20', 21);
    p.disc(w / 2 - 22, 70, 9, '#4a2a20', 28);
    p.disc(w / 2 + 22, 70, 9, '#4a2a20', 28);
    p.disc(w / 2, 62, 16, '#f3cdae', 19);
    p.text('새해 새 머리', w / 2, h - 13, 13, '#7a3426', 'center', 'bold');
  });
  to('eyes', (w) => {
    p.fill('#fbfaf4');
    ['ㄷ', 'ㄴ ㅁ', 'ㅂ ㅅ ㅇ', 'ㅊ ㅋ ㅌ ㅍ', 'ㅎ ㄱ ㄴ ㄷ ㄹ'].forEach((t, i) => p.text(t, w / 2, 20 + i * 23, 24 - i * 4, '#25221f', 'center', 'bold'));
  });
  to('cross', (w, h) => {
    p.fill('#f7fbf8');
    p.fill('#2f9a62', 24, 10, 14, 44);
    p.fill('#2f9a62', 9, 25, 44, 14);
    p.text('약', w - 38, h / 2 + 1, 38, '#2f9a62', 'center', 'bold');
  });
  to('notice', (w, h) => {
    p.fill('#a67c4e');
    for (let i = 0; i < 7; i++) p.fill(p.pick(['#fdf6dc', '#f7cfd2', '#cfe6f2', '#d8ecc8']), p.r(4, w - 34), p.r(4, h - 28), p.r(20, 30), p.r(18, 26));
  });
  to('quilt', (w, h) => {
    const colors = ['#c65b5f', '#e8b75a', '#4f8a86', '#e9dcc0', '#7a5a8a', '#e59a86'];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) p.fill(colors[(i * 3 + j * 5) % 6], i * 32, j * 32, 32, 32);
    for (let i = 0; i <= 4; i++) {
      p.fill('rgba(255,246,224,0.6)', i * 32 - 1, 0, 2, h);
      p.fill('rgba(255,246,224,0.6)', 0, i * 32 - 1, w, 2);
    }
  });
  to('cushion', (w, h) => {
    p.fill('#a83a44');
    p.fill('#e6bd68', 6, 6, w - 12, 4);
    p.fill('#e6bd68', 6, h - 10, w - 12, 4);
    p.fill('#e6bd68', 6, 6, 4, h - 12);
    p.fill('#e6bd68', w - 10, 6, 4, h - 12);
    for (let k = 0; k < 8; k++) p.disc(w / 2 + Math.cos(k * 0.785) * 18, h / 2 + Math.sin(k * 0.785) * 18, 9, '#e6bd68');
    p.disc(w / 2, h / 2, 9, '#fbeccb');
  });
  to('rug', (w, h) => {
    p.fill('#5e2a30');
    p.fill('#d8b98a', 8, 8, w - 16, h - 16);
    p.fill('#7a3438', 14, 14, w - 28, h - 28);
    for (let i = 0; i < 5; i++) {
      const x = 40 + i * 44;
      p.shape([[x, 34], [x + 18, h / 2], [x, h - 34], [x - 18, h / 2]], '#d8b98a');
      p.shape([[x, 46], [x + 10, h / 2], [x, h - 46], [x - 10, h / 2]], '#33485c');
    }
  });
  to('pearl', (_w, h) => {
    p.fill('#1c1413');
    for (let i = 0; i < 4; i++) {
      p.line([[i * 48 + 2, 4], [i * 48 + 46, 4], [i * 48 + 46, h - 4], [i * 48 + 2, h - 4], [i * 48 + 2, 4]], 1.4, '#a88a52');
      p.line([[i * 48 + 24, h - 12], [i * 48 + 18, 80], [i * 48 + 30, 44], [i * 48 + 22, 20]], 2, '#9fd0c0');
      for (let k = 0; k < 16; k++) p.disc(i * 48 + p.r(8, 40), p.r(14, h - 18), 3.4, p.pick(['#c8e6dc', '#e3c7e0', '#f4ecd0', '#9fc8dc']), 2.2, p.r(0, 3));
      p.disc(i * 48 + (i % 2 ? 6 : 42), h / 2, 3, '#d8b05a');
    }
  });
  to('curtain', (w, h) => {
    for (let x = 0; x < w; x++) p.fill(`hsl(32 34% ${62 + 16 * Math.sin(x * 0.42) + 4 * Math.sin(x * 1.3)}%)`, x, 0, 1.2, h);
    p.fill('rgba(120,70,50,0.35)', 0, h - 12, w, 3);
  });
  to('clothes', (w, h) => {
    p.fill('#d9d2c4');
    p.fill('#6d7276', 0, 8, w, 3);
    for (let x = 6; x < w - 14; x += p.r(12, 18)) {
      const c = p.pick(['#33485c', '#7a3438', '#c9b79c', '#4a5a4a', '#ece6d8', '#8a6a9a', '#25272a']);
      p.shape([[x + 6, 10], [x + 15, 24], [x + 14, h - p.r(8, 34)], [x, h - 14], [x - 1, 24]], c);
      p.fill('rgba(255,255,255,0.2)', x + 2, 26, 2, h - 60);
    }
  });
  to('backdrop', () => seascape(p, true));
  const bowl = (rim: string, broth: string, more: () => void) => {
    p.fill('#8a5f3c');
    p.disc(p.w / 2, p.h / 2, p.w * 0.47, rim);
    p.disc(p.w / 2, p.h / 2, p.w * 0.4, broth);
    more();
  };
  to('soup', () =>
    bowl('#2c2624', '#e9dcc0', () => {
      for (let i = 0; i < 9; i++) p.disc(48 + p.r(-24, 24), 48 + p.r(-24, 24), 8, '#d8a88c', 5, p.r(0, 3));
      for (let i = 0; i < 34; i++) p.disc(48 + p.r(-28, 28), 48 + p.r(-28, 28), 2, p.pick(['#5f9a4a', '#87b85f', '#c8382c']));
    }));
  /** 그릇 안의 아무 자리 */
  const inside = (r: number): [number, number] => [48 + p.r(-r, r), 48 + p.r(-r, r)];
  const strands = (n: number, color: string) => {
    for (let i = 0; i < n; i++) {
      const [r, a] = [p.r(5, 25), p.r(0, 6)];
      p.line(Array.from({ length: 7 }, (_, k) => [48 + Math.cos(a + k * 0.5) * r, 48 + Math.sin(a + k * 0.5) * r * 0.9] as const), 2.4, i % 3 ? color : '#c9a868');
    }
  };
  to('noodles', () =>
    bowl('#c9d2d4', '#b8874a', () => {
      strands(26, '#ecd9a4');
      for (let i = 0; i < 6; i++) p.disc(...inside(26), 5, 'rgba(235,246,250,0.75)', 4, p.r(0, 3));
      p.line([[34, 40], [58, 36]], 7, '#c8402c');
      for (let i = 0; i < 6; i++) p.line([[34 + i * 5, 58], [38 + i * 5, 68]], 2.4, '#8fbf5a');
      p.disc(60, 52, 9, '#fbf6ea', 7);
      p.disc(60, 52, 5, '#f2b632');
    }));
  to('udon', () =>
    bowl('#2f4a6c', '#d9a860', () => {
      strands(18, '#f7ecd0');
      for (let i = 0; i < 26; i++) p.disc(...inside(25), 2, p.pick(['#5f9a4a', '#87b85f']));
      p.disc(38, 40, 9, '#f4b8c0');
      p.disc(38, 40, 5, '#fff6f0');
      p.shape([[56, 50], [72, 54], [68, 68], [52, 64]], '#d99a45');
    }));
  to('stew', () =>
    bowl('#2c2624', '#a83a1c', () => {
      for (let i = 0; i < 6; i++) p.disc(...inside(22), 9, p.pick(['#e8dcc4', '#8a4a30']), 6, p.r(0, 3));
      for (let i = 0; i < 9; i++) p.line([inside(24), inside(24)], 2.6, p.pick(['#cfe0a8', '#f2ead0']));
      for (let i = 0; i < 24; i++) p.disc(...inside(26), 2, p.pick(['#5f9a4a', '#e05a2c']));
    }));
  to('mulhoe', () =>
    bowl('#dfe6e8', '#cc3f26', () => {
      for (let i = 0; i < 12; i++) p.line([inside(23), inside(23)], 3, p.pick(['#f5d9cc', '#f2b8a4', '#a8cf7a']));
      for (let i = 0; i < 6; i++) p.shape(((x, y) => [[x, y], [x + 9, y + 2], [x + 8, y + 10], [x - 1, y + 8]] as const)(...inside(22)), 'rgba(240,248,252,0.8)');
      for (let i = 0; i < 18; i++) p.disc(...inside(25), 1.5, '#f6ecd0');
    }));
  /** 상에 놓인 접시나 판 */
  const plate = (color: string, more: () => void) => {
    p.fill('#8a5f3c');
    p.disc(48, 48, 45, color);
    more();
  };
  to('gimbap', () =>
    plate('#f4f1ea', () => {
      for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
        const [x, y] = [24 + i * 16, 32 + j * 16];
        p.disc(x, y, 8.4, '#1f2a22');
        p.disc(x, y, 6.8, '#f8f5ea');
        p.disc(x - 1.6, y - 1, 2.2, '#f2c23a');
        p.disc(x + 1.8, y - 1, 2, '#e8772e');
        p.disc(x, y + 2, 2, '#4f8a4a');
      }
    }));
  to('chicken', () =>
    plate('#f4f1ea', () => {
      for (let i = 0; i < 15; i++) {
        const [x, y, a] = [...inside(23), p.r(0, 3)];
        const red = x > 50;
        p.disc(x, y + 1.5, 11, 'rgba(60,24,8,0.4)', 8, a);
        p.disc(x, y, 10.5, red ? '#a8321c' : '#c67d30', 7.5, a);
        for (let k = 0; k < 6; k++) p.disc(x + p.r(-6, 6), y + p.r(-5, 5), 1.7, red ? '#f0d9a8' : '#e3a552');
      }
    }));
  to('dumplings', () =>
    plate('#c99a5a', () => {
      p.disc(48, 48, 38, '#e2c48c');
      for (let i = 0; i < 8; i++) {
        const [x, y] = i ? [48 + Math.cos(i * 0.9) * 24, 48 + Math.sin(i * 0.9) * 24] : [48, 48];
        p.disc(x, y + 1.5, 11, 'rgba(90,60,20,0.35)');
        p.disc(x, y, 10.5, '#f8f0df');
        for (let k = 0; k < 7; k++) p.line([[x, y], [x + Math.cos(k * 0.9) * 7, y + Math.sin(k * 0.9) * 7]], 1.2, '#d9c9a8');
      }
    }));
  /** 숯불 위의 석쇠 */
  const grill = (more: () => void) =>
    plate('#5a5450', () => {
      p.disc(48, 48, 39, '#2a1814');
      for (let i = 0; i < 26; i++) p.disc(...inside(26), p.r(3, 6), p.pick(['#ff7a2c', '#c23a14', '#3a2620', '#5a2a1c']));
      for (let i = -4; i <= 4; i++) p.line([[48 + i * 8, 48 - Math.sqrt(1500 - i * i * 64)], [48 + i * 8, 48 + Math.sqrt(1500 - i * i * 64)]], 1.6, '#a8a29a');
      more();
    });
  to('eel', () =>
    grill(() => {
      for (let i = 0; i < 9; i++) {
        const [x, y, a] = [...inside(20), p.r(0, 3)];
        p.line([0, 1, 2, 3].map((k) => [x + Math.cos(a) * (k - 1.5) * 6, y + Math.sin(a) * (k - 1.5) * 6 + (k % 2 ? 3 : -3)] as const), 7, i % 2 ? '#a83a20' : '#c4552c');
      }
      for (let i = 0; i < 7; i++) p.line([inside(20), inside(20)], 2, '#7fa84f');
    }));
  to('clams', () =>
    grill(() => {
      for (const [x, y] of [[34, 32], [58, 30], [46, 48], [68, 50], [28, 54], [40, 68], [60, 67]]) {
        p.disc(x, y, 10.5, '#e6d6ba', 9);
        for (let k = -2; k <= 2; k++) p.line([[x, y + 7], [x + k * 4, y - 6]], 1, '#a88f6a');
        p.disc(x, y + 1, 6, '#f2a45c', 5);
      }
    }));
  to('fish', () => {
    p.fill('#8a5f3c');
    p.disc(48, 48, 45, '#dfe8ea', 31);
    p.shape([[76, 48], [90, 36], [88, 60]], '#6a5a44');
    p.disc(46, 48, 34, '#8a6a42', 14);
    p.disc(46, 44, 31, '#4f4a44', 8);
    for (let i = 0; i < 4; i++) p.line([[30 + i * 11, 39], [36 + i * 11, 57]], 2.2, '#e8cf9a');
    p.disc(19, 46, 2.4, '#f4f0e4');
    p.shape([[56, 66], [70, 62], [68, 72]], '#f7dc5a');
  });
  to('tteokbokki', () =>
    bowl('#e8f0e8', '#c23a22', () => {
      for (let i = 0; i < 14; i++) {
        const [x, y, a] = [48 + p.r(-24, 24), 48 + p.r(-24, 24), p.r(0, 3)];
        p.line([[x - Math.cos(a) * 8, y - Math.sin(a) * 8], [x + Math.cos(a) * 8, y + Math.sin(a) * 8]], 7, '#e8745a');
      }
      for (let i = 0; i < 5; i++) p.disc(48 + p.r(-22, 22), 48 + p.r(-22, 22), 7, '#f2d9a0', 5);
    }));
  to('platter', (w, h) => {
    p.fill('#8a5f3c');
    p.disc(w / 2, h / 2, 60, '#f4f6f4', 42);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) p.disc(24 + i * 10, 24 + j * 16, 7.5, j % 2 ? '#f7ede6' : '#f0a58c', 5, 0.5);
    for (let i = 0; i < 9; i++) p.disc(p.r(20, 108), p.r(16, 80), 4, '#5f9a4a', 2.4, p.r(0, 3));
    p.disc(w / 2, h / 2, 7, '#f7d95a');
  });
  to('sides', (w) => {
    p.fill('#8a5f3c');
    ['#c8382c', '#e8d8a0', '#5a7a3a', '#d98e4a'].forEach((c, i) => {
      p.disc(17 + (i * w) / 4, 32, 14.5, '#f4f1ea');
      p.disc(17 + (i * w) / 4, 32, 11, c);
      for (let k = 0; k < 7; k++) p.disc(17 + (i * w) / 4 + p.r(-7, 7), 32 + p.r(-7, 7), 2.6, 'rgba(255,240,200,0.5)');
    });
  });
  to('tangerines', (w, h) => {
    p.fill('#6b4226');
    p.disc(w / 2, h / 2, 44, '#a8733f');
    for (const [x, y] of [[30, 34], [52, 28], [68, 44], [28, 56], [48, 50], [64, 66], [44, 70]]) {
      p.disc(x, y + 2, 13, 'rgba(60,20,0,0.35)');
      p.disc(x, y, 12.5, '#f08a24');
      p.disc(x - 3, y - 4, 5, '#ffb458', 3);
      p.disc(x, y - 2, 1.6, '#4f7a34');
    }
  });
  to('coffee', () => {
    p.fill('#f7f2e6');
    p.disc(24, 24, 22, '#5a3420');
    p.disc(24, 26, 12, '#e8cfa6', 10);
    p.disc(18, 19, 7, '#e8cfa6');
    p.disc(30, 19, 7, '#e8cfa6');
  });
  to('paper', (w, h) => {
    p.fill('#f3edda');
    p.text('새해 신문', w / 2, 12, 13, '#2a2420', 'center', 'bold');
    p.fill('#d98a5a', 8, 24, 44, 28);
    for (let i = 0; i < 16; i++) p.fill('#8a8478', i < 7 ? 57 : 8, i < 7 ? 26 + i * 4 : 58 + (i - 7) * 4, i < 7 ? 32 : w - 16, 1.3);
    p.h = h;
  });
  to('net', (w, h) => {
    p.fill('#2f4a48');
    for (let i = -10; i < 26; i++) {
      p.line([[i * 8, 0], [i * 8 + h, h]], 1, '#7fa59a');
      p.line([[i * 8, h], [i * 8 + h, 0]], 1, '#7fa59a');
    }
    p.w = w;
  });
  to('buoy', () => {
    p.disc(32, 32, 30, '#e8e0d0');
    for (const a of [0, 1, 2, 3]) {
      g.strokeStyle = '#d0402e';
      g.lineWidth = 14;
      g.beginPath();
      g.arc(32, 32, 22, a * 1.571 + 0.35, a * 1.571 + 1.2);
      g.stroke();
    }
    g.globalCompositeOperation = 'destination-out';
    p.disc(32, 32, 14, '#000');
    g.globalCompositeOperation = 'source-over';
  });
  to('fortune', (w, h) => {
    p.fill('#b3372c');
    p.text('올해의', w / 2, 32, 19, '#ffe2a0', 'center', 'bold');
    p.text('덕담 한 쪽', w / 2, 62, 19, '#ffe2a0', 'center', 'bold');
    p.h = h;
  });
  to('score', (w, h) => {
    p.fade([[0, '#ff5a8a'], [1, '#7a3ae0']]);
    p.text('노래는 신나게', w / 2, h / 2, 23, '#fff6b0', 'center', 'bold');
  });
  to('tatami', (w, h) => {
    for (let y = 0; y < h; y += 3) p.fill(y % 6 ? '#c9b06a' : '#bfa55e', 0, y, w, 3);
  });
}

let made: Texture | null = null;

export function pictureAtlas(): Texture {
  if (made) return made;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  if (g) draw(g);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  return (made = texture);
}
