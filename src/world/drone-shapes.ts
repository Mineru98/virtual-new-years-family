import { write } from './drone-letters';
import { arc, blend, curve, Pen, ramp, type Point, type Point3 } from './drone-pen';

/** 셰이더가 그림을 움직이는 방법. drone-show.ts의 act와 같은 순서이다. */
export const MOVE = { still: 0, spin: 1, sway: 2, flap: 3, leap: 4, beam: 5, bloom: 6, kite: 7, walk: 8, clock: 9, rise: 10, beat: 11, launch: 12, burst: 13, swing: 14 } as const;

export interface Formation {
  /** 음악과 자막이 참고하는 이름 */
  name: string;
  /** 드론이 이 그림으로 움직이기 시작하는 때와, 다 모일 때까지 걸리는 시간(초) */
  at: number;
  travel: number;
  move: keyof typeof MOVE;
  /** 움직임의 세기 */
  power?: number;
  /** 속이 찬 물체의 앞뒤 반지름(m). 뒤쪽 드론을 어둡게 해서 앞면이 또렷하게 보인다. */
  solid?: number;
  draw: (pen: Pen) => void;
}

const TAU = Math.PI * 2;
const WHITE = '#fff4e2';
const GOLD = '#ffb83d';
const ICE = '#9fd4ff';

const oval = (rx: number, ry: number, rz: number, cx = 0, cy = 0, cz = 0) => (x: number, y: number, z: number): Point3 => [cx + x * rx, cy + y * ry, cz + z * rz];

const letters = (pen: Pen, text: string, size: number, y: number, rows: number, width: number, color: (x: number, y: number) => string, options: { gap?: number; z?: number; q?: number } = {}) => {
  pen.place(0, y);
  for (const stroke of write(text, size)) pen.stroke(stroke, width, rows, { gap: options.gap ?? 0.8, z: options.z, q: options.q ?? 0.1, color });
  pen.place(0, 0);
};

/** 바다 위 바지선에 줄지어 앉은 드론 */
function barge(pen: Pen): void {
  for (let row = 0; row < 24; row++) pen.line([[-26, -0.02 * row, row * 1.1 - 12], [26, -0.02 * row, row * 1.1 - 12]], { gap: 1.05, color: '#ffd9a0', q: 0.3 });
}

function globe(pen: Pen): void {
  pen.solid(4 * Math.PI * 25 * 25, oval(25, 25, 25), { color: (x, y) => ramp(['#3f7bff', '#7ad0ff', '#fff1d0', '#ffb35c', '#ff6f8a'], (y + x * 0.35 + 34) / 68), q: 0.25 });
}

/** 광안대교. 빛의 물결이 다리를 따라 흐른다. */
function bridge(pen: Pen): void {
  const color = (x: number) => ramp(['#7ee6ff', '#6a8dff', '#c07bff', '#ff8fc0', '#ffc873'], (x + 44) / 88);
  const tower = 21;
  const top = 21;
  const deck = -5;
  for (const z of [-2.4, 2.4]) {
    pen.line([[-44, deck], [44, deck]], { gap: 0.75, color, z, q: 0.95 });
    pen.line([[-44, deck - 2.6], [44, deck - 2.6]], { gap: 1.2, color, z, q: 0.95 });
    for (const side of [-1, 1]) {
      pen.line([[side * tower, -17], [side * tower, top + 1.5]], { gap: 0.62, color: WHITE, z });
      pen.line(Array.from({ length: 14 }, (_, i) => [side * (tower + (i / 13) * 23), top - (top - deck) * (1 - (1 - i / 13) ** 1.7)] as const), { gap: 0.8, color, z, q: 0.95 });
    }
    pen.line(Array.from({ length: 33 }, (_, i) => [(i / 32 - 0.5) * tower * 2, deck + 2.2 + (top - deck - 2.2) * (i / 16 - 1) ** 2] as const), { gap: 0.7, color, z, q: 0.95 });
    for (let x = -tower + 3.5; x < tower; x += 3.5) pen.line([[x, deck], [x, deck + 2.2 + (top - deck - 2.2) * (x / tower) ** 2]], { gap: 1.5, color, z, q: 0.95 });
  }
  for (const side of [-1, 1]) for (const y of [-4, 8, 18]) pen.line([[side * tower, y, -2.4], [side * tower, y, 2.4]], { gap: 0.8, color: WHITE });
  waves(pen, -20, 2);
}

/** 그림 아래에서 출렁이는 물결 몇 줄. m이 2인 드론이 물결이다. */
function waves(pen: Pen, y: number, rows: number, colors: readonly string[] = ['#2c6bd8', '#4aa6ff', '#2c6bd8'], half = 42): void {
  for (let row = 0; row < rows; row++) {
    pen.line([[-half + row * 5, y - row * 3.2], [half - row * 5, y - row * 3.2]], { gap: 1.35, color: (x) => ramp(colors, (x + half) / (2 * half)), m: 2 + row * 0.13, q: 0.5 });
  }
}

/** 날개를 펄럭이는 갈매기. m의 정수 부분은 몇 번째 새인지, 소수 부분은 몸통에서 날개 끝까지의 비율이다. */
function gulls(pen: Pen): void {
  const birds: [number, number, number, number][] = [[-3, -3, 0, 1], [26, 14, -8, 0.55], [-27, 16, -6, 0.6], [-30, -16, 4, 0.42], [27, -15, 6, 0.46]];
  birds.forEach(([x, y, z, size], bird) => {
    pen.place(x, y, z, size);
    for (const side of [-1, 1]) {
      const reach = (px: number) => bird + Math.min(0.97, Math.abs(px) / 27);
      const color = (px: number) => ramp([WHITE, '#eef6ff', '#bcdcff', '#5f86d8'], Math.abs(px) / 27);
      // 앞쪽 가장자리에서 시작해 뒤로 갈수록 짧아지는 깃털 줄. 끝은 모두 앞쪽 가장자리에 모인다.
      for (let row = 0; row < 5; row++) {
        const end = 27 - row * 2.9;
        const feather = curve([[0.5 * side, 2.2 - row * 1.25], [side * 8, 6.8 - row * 1.3], [side * (16 - row), 5.6 - row * 0.75], [side * end, 1 + (27 - end) * 0.46]], false, 9);
        pen.line(feather, { gap: 0.62, color, m: reach, q: 0.08 });
      }
    }
    const body = curve([[0, 5.4], [1.9, 3], [2.1, 0], [1.4, -4], [2.6, -7.6], [0, -6.6], [-2.6, -7.6], [-1.4, -4], [-2.1, 0], [-1.9, 3]], true, 6);
    pen.fill(body, { gap: 0.95, color: WHITE, m: bird }, 0.1);
    pen.line([[-0.5, 5.6], [0, 7.3], [0.5, 5.6]], { gap: 0.5, color: '#ff9a2e', m: bird });
  });
  pen.place(0, 0);
}

/** 물 위로 뛰어오르는 고래. m이 0이면 고래, 1이면 물보라, 2부터는 물결이다. */
function whale(pen: Pen): void {
  pen.place(0, 6);
  const back = curve([[-27, 4], [-22, 9.5], [-12, 12.5], [0, 11.5], [12, 7.5], [21, 3.2], [26, 3.5]], false, 8);
  const belly = curve([[26, 3.5], [20, -0.5], [10, -4], [-2, -7], [-14, -7.6], [-23, -4], [-27, 4]], false, 8);
  const body = [...back, ...belly];
  const skin = (x: number, y: number) => ramp(['#e9f6ff', '#6cc4ff', '#2f7cff', '#3a55e0'], (y + 8 + x * 0.05) / 19);
  pen.fill(body, { gap: 1.35, color: skin, q: 0.15 }, 0.55);
  pen.line(body, { gap: 0.66, color: (_x, y) => (y < -1 ? '#e9f6ff' : '#8fd2ff') }, true);
  // 배의 주름과 입
  for (let i = 0; i < 4; i++) pen.line(curve([[-24 + i * 1.6, -1.6 - i * 1.3], [-14, -4 - i * 0.95], [-4 + i, -4.4 - i * 0.7]], false, 6), { gap: 0.85, color: '#f4fbff' });
  pen.line(curve([[-26.6, 2.2], [-20, 1.5], [-15, 3.2]], false, 6), { gap: 0.6, color: '#f4fbff' });
  pen.circle(-13.4, 4.9, 0.95, { gap: 0.55, color: '#fff2c4' });
  const tail = curve([[24, 2.8], [30, 7], [33.5, 14], [28.6, 11.6], [26, 8.4], [21.5, 11.8], [17.8, 13], [20.6, 7]], true, 7);
  pen.fill(tail, { gap: 1.3, color: '#4d8dff' }).line(tail, { gap: 0.7, color: '#8fd2ff' }, true);
  const fin = curve([[-9, -4], [-5, -11.5], [2.5, -15], [0.5, -9.5], [-1, -5.4]], true, 7);
  pen.fill(fin, { gap: 1.3, color: '#3f7cf4' }).line(fin, { gap: 0.7, color: '#8fd2ff' }, true);
  // 숨구멍에서 뿜는 물
  for (const lean of [-1, -0.45, 0.45, 1]) pen.line(curve([[-12, 13.6], [-12 + lean * 2, 18.5], [-12 + lean * 6, 20], [-12 + lean * 7.6, 16]], false, 7), { gap: 0.95, color: ICE, q: 0.9, m: 0.5 });
  pen.place(0, 0);
  waves(pen, -20, 3);
  for (const side of [-1, 1]) for (const [r, h] of [[7, 5.5], [11, 8], [15, 5.6]]) pen.line(arc(side * 13, -20, r * 0.5, side > 0 ? 0.1 : Math.PI - 0.1, Math.PI / 2, 12, h / (r * 0.5)), { gap: 1.1, color: ICE, q: 0.9, m: 1 });
}

/** 등대. m이 1인 드론은 돌아가는 불빛이다. */
function lighthouse(pen: Pen): void {
  const floor = -22;
  const radius = (y: number) => 7.2 - ((y - floor) / 38) * 3.2;
  for (let i = 0; i < 25; i++) {
    const y = floor + 2 + i * 1.5;
    const r = radius(y);
    const band = Math.floor(i / 4) % 2 === 0;
    pen.line(Array.from({ length: 33 }, (_, k) => [Math.cos((k / 32) * TAU) * r, y, Math.sin((k / 32) * TAU) * r] as const), { gap: 1.25, color: band ? '#ff4a3d' : WHITE }, false);
  }
  const ringAt = (y: number, r: number, color: string, gap = 0.8) => pen.line(Array.from({ length: 41 }, (_, k) => [Math.cos((k / 40) * TAU) * r, y, Math.sin((k / 40) * TAU) * r] as const), { gap, color });
  ringAt(16.6, 6.2, WHITE);
  ringAt(17.8, 6.2, WHITE, 1.1);
  for (let k = 0; k < 8; k++) pen.line([[Math.cos((k / 8) * TAU) * 3.4, 17, Math.sin((k / 8) * TAU) * 3.4], [Math.cos((k / 8) * TAU) * 3.4, 22.4, Math.sin((k / 8) * TAU) * 3.4]], { gap: 0.8, color: '#ffe2a0' });
  for (const [y, r] of [[22.6, 4.4], [23.8, 3.4], [25, 2.2], [26, 0.9]] as const) ringAt(y, r, '#ff4a3d', 0.9);
  // 네 방향으로 뻗는 불빛. 멀어질수록 퍼진다.
  for (const side of [-1, 1]) {
    for (let i = 1; i < 25; i++) {
      const x = side * (4 + i * 1.65);
      const spread = 0.6 + i * 0.2;
      for (let k = -2; k <= 2; k++) pen.dot(x, 19.8 + (k / 2) * spread, 0, { color: blend('#fff0b8', '#b87a20', i / 25), m: 1, q: 0.2 });
    }
  }
  const rock = curve([[-19, floor - 4], [-15, floor + 1], [-9, floor + 0.5], [-5, floor + 3], [4, floor + 2.6], [10, floor + 0.2], [16, floor + 1.4], [20, floor - 4]], false, 6);
  pen.line(rock, { gap: 0.8, color: '#8b8fb8' }).line(rock.map(([x, y]) => [x * 0.82, y - 2.2] as const), { gap: 1.1, color: '#5d628c' });
  waves(pen, floor - 6, 2, ['#2c6bd8', '#7cc8ff', '#2c6bd8'], 38);
}

/** 동백꽃. m은 피어날 때 벌어지는 차례이다. */
function camellia(pen: Pen): void {
  const layers: [number, number, number, number][] = [[5, 25, 0, 0.95], [5, 18.5, 0.63, 0.55], [4, 12, 0.2, 0.25]];
  for (const [count, reach, turn, m] of layers) {
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const lift = (d: number) => 9 * (1 - m) + (d / reach) ** 2 * 5 * m;
      const spot = (d: number, w: number): Point3 => [c * d - s * w, s * d + c * w, lift(d) - (w * w) / reach];
      const wide = (reach * 6.3) / (count * 2.1);
      const edge = Array.from({ length: 25 }, (_, k) => {
        const t = k / 24;
        const bend = Math.sin(t * Math.PI) ** 0.62;
        const d = reach * (0.3 + 0.7 * bend) * (1 - 0.05 * Math.cos((t - 0.5) * 9));
        return spot(d, (t - 0.5) * 2 * wide * (0.42 + 0.58 * bend));
      });
      pen.line(edge, { gap: 0.72, color: '#ffb0b4', m });
      for (const inner of [0.82, 0.62]) pen.line(edge.map(([x, y, z]) => [x * inner, y * inner, z * inner + 1] as const), { gap: 1.15, color: ramp(['#ff2f45', '#ff5a68'], inner), m, q: 0.15 });
    }
  }
  for (const [r, z, color] of [[2.2, 12, '#ffd34d'], [4.2, 11, '#ffc02e'], [5.8, 9.5, '#fff0b0']] as const) pen.line(Array.from({ length: 25 }, (_, k) => [Math.cos((k / 24) * TAU) * r, Math.sin((k / 24) * TAU) * r, z] as const), { gap: 0.95, color, q: 0.4 });
  for (const [a, size] of [[-0.5, 1], [Math.PI + 0.45, 1], [-1.9, 0.8]] as const) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const leaf = curve([[20, 0], [27, 5.4], [36, 4], [42, 0], [36, -4], [27, -5.4]], true, 7).map(([d, w]) => [(c * d - s * w) * size, (s * d + c * w) * size, -4] as const);
    pen.line(leaf, { gap: 0.85, color: '#3fcf7a' }, true).line([[c * 22 * size, s * 22 * size, -4], [c * 40 * size, s * 40 * size, -4]], { gap: 1.1, color: '#9bf0b4' });
  }
}

/** 방패연. m은 꼬리에서 몸통과 떨어진 정도이다. */
function kite(pen: Pen): void {
  pen.place(-4, 7);
  const w = 13;
  const h = 16.5;
  const paper: Point[] = [[-w, -h], [w, -h], [w, h], [-w, h]];
  pen.line(paper, { gap: 0.6, color: WHITE }, true);
  pen.circle(0, 0, 5.2, { gap: 0.55, color: WHITE });
  pen.circle(0, 0, 6.6, { gap: 0.62, color: '#ffd45e' });
  const area = (from: number, to: number, a: string, b: string) => {
    for (let y = from; y <= to; y += 1.16) {
      for (let x = -w + 1.2; x <= w - 1.1; x += 1.18) if (Math.hypot(x, y) > 7.7) pen.dot(x, y, 0, { color: x < 0 ? a : b, q: 0.1 });
    }
  };
  area(9, h - 1.2, '#ff3b48', '#2d63ff');
  area(-h + 1.4, -9, '#2d63ff', '#ff3b48');
  for (const side of [-1, 1]) for (const dy of [-6, -2, 2, 6]) pen.line([[side * 8.6, dy], [side * (w - 1.2), dy]], { gap: 0.9, color: '#ffd45e' });
  for (const side of [-1, 1]) {
    const tail = curve([[side * w, -h], [side * (w + 2), -h - 8], [side * (w - 1), -h - 16], [side * (w + 3), -h - 24]], false, 8);
    const m = (_x: number, y: number) => Math.min(1, (-h - y) / 24);
    pen.stroke(tail, 1.5, 3, { gap: 0.95, color: (_x, y) => ramp(['#ff3b48', '#ffd45e', '#2fc27a', '#2d63ff'], (-h - y) / 24), m, q: 0.3 });
  }
  pen.line(curve([[0, 0], [10, -14], [22, -27], [44, -37]], false, 9), { gap: 1.25, color: '#cfe0ff', m: 0.02 });
  pen.place(0, 0);
}

/** 손을 맞잡은 가족. m의 정수 부분은 몇 번째 사람인지이다. */
function family(pen: Pen): void {
  const people: [number, number, 'robe' | 'skirt', string, string, string][] = [
    [-32, 1.02, 'robe', '#5aa2ff', '#dfe9ff', '#c8ccd8'],
    [-16.5, 0.95, 'skirt', '#ffd9e6', '#b06bff', '#d9d9e4'],
    [-2.6, 0.62, 'skirt', '#ffe066', '#ff4d6d', '#8a5a3c'],
    [11.6, 1.08, 'skirt', '#8ef0c0', '#ff5a5f', '#8a5a3c'],
    [27.4, 1.18, 'robe', '#ffb347', '#6f8cff', '#8a5a3c'],
  ];
  const floor = -21;
  people.forEach(([x, size, wear, top, low, hair], i) => {
    pen.place(x, floor, 0, size);
    const m = i;
    pen.circle(0, 27.6, 4.6, { gap: 0.66, color: '#ffe2c4', m });
    pen.line(arc(0, 28.2, 5.4, 0.15, Math.PI - 0.15, 18), { gap: 0.7, color: hair, m });
    if (wear === 'skirt') pen.circle(i === 2 ? -5.6 : 0, i === 2 ? 30 : 34.6, 1.5, { gap: 0.8, color: hair, m });
    for (const side of [-1, 1]) pen.dot(side * 1.6, 28, 0, { color: '#ff9a5a', m });
    pen.line(arc(0, 27, 2, Math.PI * 1.2, Math.PI * 1.8, 8), { gap: 0.65, color: '#ff7a6a', m });
    const jacket = curve([[-3.2, 22.4], [-5.6, 19.4], [-5.4, 14.4], [0, 13.6], [5.4, 14.4], [5.6, 19.4], [3.2, 22.4]], true, 5);
    pen.fill(jacket, { gap: 1.25, color: top, m }).line(jacket, { gap: 0.72, color: top, m }, true);
    pen.line([[-2.4, 22.2], [0.8, 17.6], [2.2, 13.2]], { gap: 0.62, color: WHITE, m }).line([[2.6, 22.2], [0.8, 17.6]], { gap: 0.62, color: WHITE, m });
    const skirt = wear === 'skirt' ? curve([[-4.8, 13.4], [-8.6, 7], [-9.6, 0.4], [0, -0.6], [9.6, 0.4], [8.6, 7], [4.8, 13.4]], true, 6) : curve([[-5, 13.4], [-6.4, 6], [-5.2, 0], [-1.4, 0], [0, 8], [1.4, 0], [5.2, 0], [6.4, 6], [5, 13.4]], true, 5);
    pen.fill(skirt, { gap: 1.35, color: low, m }).line(skirt, { gap: 0.72, color: blend(low, '#ffffff', 0.35), m }, true);
  });
  pen.place(0, floor);
  // 이웃한 사람의 손을 잇는 소매
  for (let i = 0; i < people.length - 1; i++) {
    const [x0, s0, , a] = people[i];
    const [x1, s1, , b] = people[i + 1];
    const y0 = 20 * s0;
    const y1 = 20 * s1;
    const middle: Point = [(x0 + x1) / 2, Math.min(y0, y1) * 0.62];
    pen.stroke(curve([[x0 + 5 * s0, y0], [x0 + 6.6 * s0, y0 * 0.82], middle], false, 6), 1.1, 2, { gap: 0.8, color: a, m: i + 0.5 });
    pen.stroke(curve([middle, [x1 - 6.6 * s1, y1 * 0.82], [x1 - 5 * s1, y1]], false, 6), 1.1, 2, { gap: 0.8, color: b, m: i + 0.5 });
  }
  pen.place(0, 0);
}

function farewell(pen: Pen): void {
  letters(pen, '2026', 27, 11, 3, 1.7, (x, y) => ramp(['#4f7dff', '#8fd0ff', '#ffffff'], (y + 13 + x * 0.12) / 28), { gap: 0.7, q: 0.35 });
  letters(pen, '고마웠어요', 12.5, -19, 2, 0.75, () => '#ffd9a0', { gap: 0.72 });
}

/** 청사초롱 셋. m은 매달린 줄에서 떨어진 정도이다. */
function lanterns(pen: Pen): void {
  for (const [x, y, size, phase] of [[0, 1, 1, 0], [-29, 4, 0.62, 1], [29, 4, 0.62, 2]] as const) {
    pen.place(x, y, 0, size);
    const around = (py: number, r: number, color: string, gap: number, q = 0) => pen.line(Array.from({ length: 33 }, (_, k) => [Math.cos((k / 32) * TAU) * r, py, Math.sin((k / 32) * TAU) * r] as const), { gap, color, m: phase + 0.4, q });
    for (let i = 0; i <= 17; i++) {
      const t = i / 17;
      const r = 9.6 + Math.sin(t * Math.PI) * 2.6;
      around(-13 + t * 26, r, t > 0.5 ? ramp(['#ff5a4a', '#ff2438'], (t - 0.5) * 2) : ramp(['#2a5cff', '#58a0ff'], t * 2), 1.35, 0.1);
    }
    for (const py of [-14.4, 14.4]) for (const r of [10, 8]) around(py + Math.sign(py) * (10 - r) * 0.5, r, GOLD, 0.8);
    pen.line([[0, 17], [0, 24]], { gap: 0.8, color: GOLD, m: phase + 0.2 });
    pen.line([[0, -7], [0, 7]], { gap: 0.5, color: '#ffe6a8', m: phase + 0.4 });
    for (const dx of [-1.6, 0, 1.6]) pen.line([[dx * 0.4, -16], [dx, -25]], { gap: 0.85, color: '#ff5a4a', m: phase + 0.6 });
  }
  pen.place(0, 0);
}

/** 자정으로 다가가는 시계. m이 1이면 분침, 2이면 시침이다. */
function clock(pen: Pen): void {
  for (const r of [27, 25.4]) pen.circle(0, 0, r, { gap: 0.66, color: r > 26 ? GOLD : '#ffe6b0', q: 0.3 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const long = i % 3 === 0;
    pen.stroke([[Math.sin(a) * 23, Math.cos(a) * 23], [Math.sin(a) * (long ? 18.6 : 21), Math.cos(a) * (long ? 18.6 : 21)]], long ? 1.4 : 0.1, long ? 3 : 1, { gap: 0.66, color: WHITE });
  }
  for (let i = 0; i < 60; i++) if (i % 5) pen.dot(Math.sin((i / 60) * TAU) * 23, Math.cos((i / 60) * TAU) * 23, 0, { color: '#8fb4ff' });
  pen.stroke([[0, -3], [0, 19.5]], 1.3, 3, { gap: 0.62, color: '#ffffff', m: 1 });
  pen.stroke([[0, -2], [0, 12.5]], 1.9, 4, { gap: 0.62, color: '#ffb0a0', m: 2 });
  pen.circle(0, 0, 1.7, { gap: 0.6, color: GOLD });
  for (let i = 0; i < 90; i++) {
    const a = i * 2.399963;
    const r = 31 + ((i * 37) % 13);
    pen.dot(Math.cos(a) * r, Math.sin(a) * r * 0.82, 0, { color: '#7fa0ff', q: 1 });
  }
}

const countdown = (left: number, from = 10) => (pen: Pen): void => {
  const warm = ramp(['#ff4a4a', '#ff9a3d', '#ffe27a', '#ffffff'], Math.min(9, left - 1) / 9);
  for (const r of [28.5, 30]) pen.circle(0, 0, r, { gap: 0.8, color: (x, y) => ((Math.atan2(x, y) + TAU) % TAU < (left / from) * TAU ? warm : '#2a3f8a') });
  letters(pen, String(left), left >= 10 ? 35 : 40, 0, 6, 4.2, () => warm, { gap: 0.8 });
};

function burst(pen: Pen): void {
  pen.solid(4 * Math.PI * 36 * 36, oval(36, 34, 36), { color: (x, y) => ramp(['#ff5a5a', '#ffb347', '#fff6d8', '#8fd0ff'], (y + 34 + x * 0.3) / 80), q: 0.8 });
}

function newYear(pen: Pen): void {
  const gold = (x: number, y: number) => ramp(['#ff7a2e', '#ffb93f', '#fff3c0'], (y + 14 + x * 0.08) / 28);
  for (const z of [-1.5, 1.5]) letters(pen, '2027', 27.5, 2, 3, 2.3, z > 0 ? gold : () => '#ff8a30', { gap: 0.95, z, q: 0.4 });
  stars(pen, 46, 26, 110);
}

/** 그림 둘레에서 반짝이는 별 */
function stars(pen: Pen, rx: number, ry: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963;
    const r = 0.94 + ((i * 53) % 29) / 100;
    pen.dot(Math.cos(a) * rx * r, Math.sin(a) * ry * r + 1, 0, { color: i % 3 ? '#ffe9b8' : '#9fc4ff', q: 1 });
  }
}

function greeting(pen: Pen): void {
  const color = (x: number, y: number) => ramp(['#ffb347', '#fff0cc', '#ffffff'], (y + 8 + Math.abs(x) * 0.05) / 16);
  letters(pen, '새해 복 많이', 13, 10, 3, 1.05, color, { gap: 0.76, q: 0.3 });
  letters(pen, '받으세요', 13, -9.5, 3, 1.05, color, { gap: 0.76, q: 0.3 });
  const line = (y: number) => pen.line(curve([[-40, y], [-20, y + 1.6], [0, y], [20, y - 1.6], [40, y]], false, 8), { gap: 1.3, color: '#ff6f6f', q: 0.6 });
  line(21);
  line(-20.5);
}

/** 정미년의 붉은 양. 몸은 옆을 보고 얼굴은 바닷가 사람들을 돌아본다. */
function sheep(pen: Pen): void {
  const face = { x: 15, y: 9.5, z: 10 };
  const clear = (x: number, y: number, z: number) => z > -4 && ((x - face.x) / 8.6) ** 2 + ((y - face.y + 0.6) / 9.4) ** 2 < 1;
  pen.solid(2500, (x, y, z) => {
    const curl = 1 + 0.06 * Math.sin(x * 9 + 1) * Math.sin(y * 8) * Math.cos(z * 9);
    const p: Point3 = [x * 20 * curl - 5, y * 13.4 * curl, z * 11.4 * curl];
    return clear(...p) ? null : p;
  }, { gap: 1.5, color: (x, y) => ramp(['#c01628', '#ff3038', '#ff5a44', '#ff9068'], (y + 14 + x * 0.12) / 28), q: 0.15 });
  // 양털의 소용돌이
  for (const side of [-1, 1]) {
    for (const [cx, cy, r] of [[-15, 4.6, 4.6], [-5.4, 7, 4.2], [-10.4, -4, 4.2], [0.4, -4.4, 4]] as const) {
      const swirl = Array.from({ length: 24 }, (_, k): Point3 => {
        const a = k * 0.42 + cx;
        const rr = r * (1 - k / 28);
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        return [x, y, side * 12 * Math.sqrt(Math.max(0.08, 1 - ((x + 5) / 20.6) ** 2 - (y / 14) ** 2))];
      });
      pen.line(swirl, { gap: 0.72, color: '#ffd9b4' });
    }
  }
  // 얼굴: 밝은 테두리 안에 웃는 눈과 코, 발그레한 볼
  const { x: fx, y: fy, z: fz } = face;
  const head = curve([[0, 7.4], [4.6, 5.6], [5.4, 0.4], [3.6, -5], [0, -7], [-3.6, -5], [-5.4, 0.4], [-4.6, 5.6]], true, 7);
  pen.place(fx, fy, fz);
  pen.line(head, { gap: 0.52, color: '#fff0da' }, true).line(head.map(([x, y]) => [x * 0.86, y * 0.86] as const), { gap: 0.8, color: '#ffcf9e' }, true);
  for (const side of [-1, 1]) {
    pen.line(arc(side * 2.2, 0.3, 1.1, 0.25, Math.PI - 0.25, 8), { gap: 0.42, color: '#ffffff', z: 0.6 });
    for (const [dx, dy] of [[0, 0], [0.75, 0], [0.38, -0.6]] as const) pen.dot(side * (2.9 + dx * 0.6), -2 + dy, 0.6, { color: '#ff4f6e' });
    pen.line(curve([[0, -3.4], [side * 0.9, -4.2], [side * 2, -3.7]], false, 5), { gap: 0.42, color: '#ff8a70', z: 0.8 });
    // 뿔은 귀 옆에서 한 바퀴 감는다.
    for (const [shift, color, gap] of [[0, GOLD, 0.5], [1, '#ffe39a', 0.56]] as const) {
      const horn = Array.from({ length: 26 }, (_, k): Point => {
        const a = 2.3 - k * 0.27;
        const r = (5 - k * 0.15) * (1 - shift * 0.2);
        return [side * (8 - Math.cos(a) * r), 3 + Math.sin(a) * r];
      });
      pen.line(horn, { gap, color, z: -0.6 });
    }
    const ear = curve([[side * 4.8, 1], [side * 7.4, -1], [side * 9.4, -4], [side * 6.4, -3.4]], true, 5);
    pen.line(ear, { gap: 0.62, color: '#ff8f7a', z: -0.4 }, true);
  }
  // 이마의 양털
  for (const [cx, cy, r] of [[0, 8, 2.6], [-3.2, 7.2, 2], [3.2, 7.2, 2]] as const) for (const k of [1, 0.5]) pen.circle(cx, cy, r * k, { gap: 0.6, color: k > 0.9 ? '#ff5044' : '#ffd9b4', z: 0.8 });
  pen.place(0, 0);
  for (const side of [-1, 1]) for (const x of [-17, 4]) {
    for (const dx of [-1, 0, 1]) pen.line([[x + dx, -10.5, side * 5.4], [x + dx, -19.4, side * 5.4]], { gap: 0.78, color: (_x, y) => (y < -17.6 ? GOLD : '#ffe6cc') });
  }
  pen.solid(80, oval(2.8, 3, 2.6, -26, 4, 0), { gap: 0.95, color: '#ffb08a' });
  // 발밑의 풀밭
  for (const r of [25, 29]) pen.line(Array.from({ length: 57 }, (_, k) => [Math.cos((k / 56) * TAU) * r - 3, -20.8, Math.sin((k / 56) * TAU) * r * 0.8] as const), { gap: 1.5, color: '#42d487', q: 0.5 });
}

/** 복주머니. 앞뒤에 福 대신 한글 '복'을 수놓았다. */
function pouch(pen: Pen): void {
  const profile = (t: number): [number, number] => {
    const y = -20 + t * 30;
    const r = 19.5 * Math.sin(Math.min(1, t * 1.06 + 0.02) * Math.PI) ** 0.58 * (1 - t * 0.38) + 1.4;
    return [y, r];
  };
  for (let i = 0; i <= 19; i++) {
    const [y, r] = profile(i / 19);
    const color = ramp(['#b8142c', '#ff2f42', '#ff5e52'], i / 19);
    pen.line(Array.from({ length: 49 }, (_, k) => [Math.cos((k / 48) * TAU) * r, y, Math.sin((k / 48) * TAU) * r * 0.72] as const), { gap: 1.55, color, q: 0.12 });
  }
  // 오므린 주둥이와 끈
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * TAU;
    pen.line([[Math.cos(a) * 5, 10.6, Math.sin(a) * 3.6], [Math.cos(a) * 9.4, 18.6 + (k % 2) * 1.3, Math.sin(a) * 6.8]], { gap: 1.05, color: '#ff6a5a' });
  }
  for (const y of [10, 11.1]) pen.line(Array.from({ length: 33 }, (_, k) => [Math.cos((k / 32) * TAU) * 5.8, y, Math.sin((k / 32) * TAU) * 4.4] as const), { gap: 0.6, color: GOLD });
  for (const side of [-1, 1]) {
    pen.line(curve([[side * 5.6, 10.4], [side * 13, 13.5], [side * 15.5, 8], [side * 9, 8.6]], false, 8).map(([x, y]) => [x, y, 5] as const), { gap: 0.62, color: GOLD });
    pen.line(curve([[side * 5, 10], [side * 17, 4], [side * 21.5, -7]], false, 8).map(([x, y]) => [x, y, 6] as const), { gap: 0.7, color: GOLD });
    for (const dx of [-1.2, 0, 1.2]) pen.line([[side * 21.5 + dx * 0.4, -7, 6], [side * 21.5 + dx, -13, 6]], { gap: 0.75, color: '#ff5e52' });
  }
  for (const z of [-1, 1]) for (const stroke of write('복', 15)) pen.line(stroke.map(([x, y]) => [x * z, y - 5.4, z * (13.6 - (x * x) / 24)] as const), { gap: 0.52, color: '#ffe9a8' });
  stars(pen, 38, 25, 70);
}

/** 바다에서 떠오르는 해. m이 1인 드론은 해, 2부터는 물결이다. */
function sunrise(pen: Pen): void {
  for (const r of [17, 15.6, 13.6, 11.4, 9.2, 7, 4.8, 2.6, 0.6]) pen.circle(0, 0, r, { gap: r > 15 ? 0.7 : 1.15, color: (_x, y) => ramp(['#ff2e2e', '#ff6a2a', '#ffb53d', '#ffe48a'], (y + 17) / 34), m: 1, q: 0.1 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const long = i % 2 === 0;
    pen.line([[Math.cos(a) * 20.5, Math.sin(a) * 20.5], [Math.cos(a) * (long ? 29 : 25), Math.sin(a) * (long ? 29 : 25)]], { gap: 0.9, color: ramp(['#ffd45e', '#ff7a3a'], long ? 0.2 : 0.8), m: 1, q: 0.6 });
  }
  waves(pen, -11, 5, ['#2456c8', '#5fb8ff', '#ffb35a', '#ffe0a0', '#ffb35a', '#5fb8ff', '#2456c8'], 43);
}

function heart(pen: Pen): void {
  const shape = (k: number, z: number) => Array.from({ length: 73 }, (_, i): Point3 => {
    const t = (i / 72) * TAU;
    return [16 * Math.sin(t) ** 3 * 1.62 * k, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 1.62 * k + 2, z];
  });
  const color = (k: number) => (_x: number, y: number) => blend(ramp(['#ff1f4a', '#ff4f74', '#ffa3b0'], (y + 26) / 48), '#ffffff', k > 0.99 ? 0.25 : 0);
  for (const [k, z] of [[1, 0], [0.93, 3], [0.93, -3], [0.8, 5], [0.8, -5], [0.62, 6.4], [0.42, 7.2], [0.22, 7.4]] as const) pen.line(shape(k, z), { gap: k > 0.99 ? 0.6 : 1.05, color: color(k), q: 0.15 });
  stars(pen, 40, 27, 80);
}

/** 한 편의 드론쇼. 시각은 쇼가 시작하고 지난 초이고, 150초에 새해가 된다. */
export const program: readonly Formation[] = [
  { name: '바지선', at: -20, travel: 0.1, move: 'launch', draw: barge },
  { name: '떠오르는 빛', at: 2.5, travel: 8, move: 'spin', power: 0.35, solid: 25, draw: globe },
  { name: '광안대교', at: 14, travel: 4.6, move: 'sway', power: 0.34, draw: bridge },
  { name: '갈매기', at: 27.5, travel: 4.2, move: 'flap', draw: gulls },
  { name: '고래', at: 39.5, travel: 4.2, move: 'leap', draw: whale },
  { name: '등대', at: 52, travel: 4.2, move: 'beam', solid: 5, draw: lighthouse },
  { name: '동백꽃', at: 63.5, travel: 4, move: 'bloom', draw: camellia },
  { name: '방패연', at: 75.5, travel: 4.2, move: 'kite', draw: kite },
  { name: '가족', at: 87.5, travel: 4.6, move: 'walk', draw: family },
  { name: '2026 고마웠어요', at: 101, travel: 4.4, move: 'still', draw: farewell },
  { name: '청사초롱', at: 114, travel: 4.2, move: 'swing', solid: 9, draw: lanterns },
  { name: '시계', at: 126, travel: 4, move: 'clock', draw: clock },
  ...Array.from({ length: 10 }, (_, i): Formation => ({ name: String(10 - i), at: 140 + i, travel: 0.42, move: 'still', draw: countdown(10 - i) })),
  { name: '새해 0시', at: 150, travel: 1.1, move: 'burst', draw: burst },
  { name: '2027', at: 151.5, travel: 2.8, move: 'sway', power: 0.42, draw: newYear },
  { name: '새해 복 많이 받으세요', at: 166, travel: 4.2, move: 'still', draw: greeting },
  { name: '붉은 양', at: 183, travel: 4.4, move: 'sway', power: 0.62, solid: 12, draw: sheep },
  { name: '복주머니', at: 198.5, travel: 3.8, move: 'sway', power: 0.7, solid: 14, draw: pouch },
  { name: '첫 해', at: 208.5, travel: 3.8, move: 'rise', draw: sunrise },
  { name: '하트', at: 219, travel: 3.4, move: 'beat', draw: heart },
  { name: '착륙', at: 227.5, travel: 7.5, move: 'launch', draw: barge },
];

// 새해 카운트다운 행사

/** 다른 그림을 작게 줄여서 한쪽에 놓는다. 드론의 간격은 그대로이다. */
function small(pen: Pen, draw: (pen: Pen) => void, size: number, x: number, y: number, z = 0): void {
  const inner = new Pen(pen.loose / size);
  draw(inner);
  for (const dot of inner.dots) pen.dots.push({ ...dot, x: dot.x * size + x, y: dot.y * size + y, z: dot.z * size + z });
}

/** 하늘에 떠 있는 시계. 4:00처럼 남은 시간을 보여 준다. */
const minutes = (left: number) => (pen: Pen): void => {
  const color = (x: number, y: number) => ramp(['#ff7a2e', '#ffc04a', '#fff3c8'], (y + 15 + x * 0.1) / 30);
  const text = `${left} 00`;
  letters(pen, text, 28, 1, 5, 3.4, color, { gap: 0.85 });
  const strokes = write(text, 28);
  const first = write(String(left), 28).length;
  const edge = (list: readonly (readonly Point[])[], pick: (...values: number[]) => number) => pick(...list.flat().map(([x]) => x));
  const middle = (edge(strokes.slice(0, first), Math.max) + edge(strokes.slice(first), Math.min)) / 2;
  for (const y of [-4.6, 6.6]) for (const r of [2, 1.2, 0.4]) pen.circle(middle, y, r, { gap: 0.7, color });
  for (const y of [-21, 23]) pen.line([[-36, y], [36, y]], { gap: 1.1, color: '#ff5a4a', q: 0.95 });
  stars(pen, 47, 28, 90);
};

/** 붉은 해 안에 서 있는 양 */
function sunSheep(pen: Pen): void {
  small(pen, sheep, 0.84, 0, -0.5);
  for (const r of [27, 28.6]) pen.circle(0, 0, r, { gap: 0.7, color: (_x, y) => ramp(['#ff2030', '#ff5a2a', '#ffb53d'], (y + 28) / 56), z: 3 });
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    pen.line([[Math.cos(a) * 31, Math.sin(a) * 31], [Math.cos(a) * (i % 2 ? 35 : 39), Math.sin(a) * (i % 2 ? 35 : 39)]], { gap: 0.95, color: i % 2 ? '#ff6a3a' : '#ffd45e', z: 3, q: 0.6 });
  }
}

/** 붉은 양과 2027 */
function yearSheep(pen: Pen): void {
  small(pen, sheep, 0.74, 1, 8.5);
  const gold = (x: number, y: number) => ramp(['#ff8a2e', '#ffc93f', '#fff3c0'], (y + 8 + x * 0.08) / 16);
  pen.place(0, 0);
  letters(pen, '2027', 15.5, -19.5, 3, 1.7, gold, { gap: 0.8, z: 4, q: 0.3 });
  stars(pen, 44, 29, 90);
}

/** 나란히 선 양 가족 */
function flock(pen: Pen): void {
  small(pen, sheep, 0.66, -17, 3.4);
  small(pen, sheep, 0.5, 14, 0.1);
  small(pen, sheep, 0.34, 34.5, -3.2);
  for (const [x, y, size] of [[-2, 24, 0.13], [22, 18, 0.1], [36, 12, 0.08]] as const) small(pen, heart, size, x, y, 4);
  waves(pen, -17, 2, ['#1f9a5a', '#7be08a', '#1f9a5a'], 46);
}

/** 60초부터 5초씩, 15초부터 1초씩 하늘에서 센다. */
const lasts = [60, 55, 50, 45, 40, 35, 30, 25, 20, ...Array.from({ length: 15 }, (_, i) => 15 - i)];

/**
 * 새해 카운트다운 행사의 드론쇼. 시각은 새해 0시를 0으로 하는 초이다. 사람들이 모일 때부터 드론이 남은 시간을 그리고,
 * 0시에는 하늘에서 터진 뒤 붉은 양이 떠오른다. 곡은 -150초에 시작하고 0초와 64초, 128초에 새해 대목이 온다.
 */
export const gala: readonly Formation[] = [
  { name: '모이는 빛', at: -400, travel: 0.1, move: 'spin', power: 0.35, solid: 25, draw: globe },
  { name: '빛', at: -284, travel: 1, move: 'spin', power: 0.35, solid: 25, draw: globe },
  { name: '청사초롱', at: -272, travel: 4.4, move: 'swing', solid: 9, draw: lanterns },
  { name: '복주머니', at: -258, travel: 4, move: 'sway', power: 0.7, solid: 14, draw: pouch },
  { name: '4:00', at: -244, travel: 3.6, move: 'still', draw: minutes(4) },
  { name: '2026 고마웠어요', at: -232, travel: 4.4, move: 'still', draw: farewell },
  { name: '방패연', at: -216, travel: 4.2, move: 'kite', draw: kite },
  { name: '동백꽃', at: -201, travel: 4, move: 'bloom', draw: camellia },
  { name: '3:00', at: -184, travel: 3.6, move: 'still', draw: minutes(3) },
  { name: '등대', at: -172, travel: 4.2, move: 'beam', solid: 5, draw: lighthouse },
  { name: '떠오르는 빛', at: -153, travel: 5, move: 'spin', power: 0.35, solid: 25, draw: globe },
  { name: '광안대교', at: -138, travel: 4.6, move: 'sway', power: 0.34, draw: bridge },
  { name: '2:00', at: -124, travel: 3.6, move: 'still', draw: minutes(2) },
  { name: '고래', at: -112, travel: 4.2, move: 'leap', draw: whale },
  { name: '갈매기', at: -99, travel: 4.2, move: 'flap', draw: gulls },
  { name: '가족', at: -86.5, travel: 4.6, move: 'walk', draw: family },
  { name: '시계', at: -73, travel: 4, move: 'clock', draw: clock },
  ...lasts.map((left): Formation => ({ name: String(left), at: -left - (left > 15 ? 0.7 : 0), travel: left > 15 ? 1.3 : 0.42, move: 'still', draw: countdown(left, left > 10 ? 60 : 10) })),
  { name: '새해 0시', at: 0, travel: 0.9, move: 'burst', draw: burst },
  { name: '2027', at: 1.6, travel: 2.4, move: 'sway', power: 0.42, draw: newYear },
  { name: '붉은 양', at: 11, travel: 4.2, move: 'sway', power: 0.5, solid: 12, draw: sheep },
  { name: '해 속의 양', at: 37, travel: 3.8, move: 'sway', power: 0.36, draw: sunSheep },
  { name: '새해 복 많이 받으세요', at: 52, travel: 4, move: 'still', draw: greeting },
  { name: '두 번째 축포', at: 64, travel: 1.2, move: 'burst', draw: burst },
  { name: '붉은 양의 해 2027', at: 65.6, travel: 3, move: 'sway', power: 0.36, draw: yearSheep },
  { name: '양 가족', at: 84, travel: 4.2, move: 'sway', power: 0.3, draw: flock },
  { name: '복', at: 100, travel: 3.8, move: 'sway', power: 0.7, solid: 14, draw: pouch },
  { name: '하트', at: 114, travel: 3.4, move: 'beat', draw: heart },
  { name: '세 번째 축포', at: 128, travel: 1.2, move: 'burst', draw: burst },
  { name: '다시 붉은 양', at: 129.6, travel: 3.4, move: 'sway', power: 0.62, solid: 12, draw: sheep },
  { name: '첫 해', at: 150, travel: 3.8, move: 'rise', draw: sunrise },
  { name: '인사', at: 165, travel: 4, move: 'still', draw: greeting },
  { name: '마지막 양', at: 182, travel: 3.6, move: 'sway', power: 0.36, draw: yearSheep },
];

/** 행사의 드론이 켜지고 꺼지는 때(초) */
export const GALA_LIT = [-284, 203] as const;
