/** 산책로의 물건들: 가로등, 벤치, 화단, 야자수, 현수기, 안내판, 자전거, 꽃문. 앞쪽이 +z이고 원점은 바닥 가운데이다. */
import { LED, M, P, TAU, at, brass, bronze, card, circle, clamp, cloth, digits, drapeOn, flat, glow, granite, graniteDark, lerp, mat, noise, paint, plank, quad, random, rounded, slab, soil, timber, timberDark, washed, white, words, worn } from './parts.mjs';
import { bulbs } from './decks.mjs';

/** 갈매기 날개처럼 두 팔을 편 가로등. 팔은 산책로(-z)와 바다(+z) 쪽으로 뻗는다. */
export const LAMP = { height: 4.35, reach: 1.02 };
function lamp(b) {
  const { height: h, reach: r } = LAMP;
  if (b.far) {
    // 멀리서는 가는 기둥과 두 팔, 등의 밝은 점만 남긴다.
    b.cyl(bronze, 0, 0, 0, 0.09, h, { r1: 0.036, seg: 5 }); b.box(granite, 0, 0, 0, 0.42, 0.14, 0.42, { skip: 'y' });
    for (const s of [-1, 1]) { const q = s * r * (s > 0 ? 1 : 0.86); b.tube(bronze, [[0, h - 0.4, 0], [0, h + 0.06, q * 0.2], [0, h + 0.18, q * 0.5], [0, h + 0.02, q]], 0.03, { seg: 4 }); b.lathe(bronze, 0, h - 0.03, q, [[0.2, 0], [0.21, 0.03], [0, 0.11]], 6); b.lathe(glow('#ffd29a', 1), 0, h - 0.09, q, [[0, 0], [0.18, 0.06]], 6); }
    return;
  }
  b.lathe(granite, 0, 0, 0, [[0.26, 0], [0.26, 0.1], [0.23, 0.14], [0, 0.14]], b.far ? 6 : 14, { crease: 0.6 });
  b.lathe(bronze, 0, 0.14, 0, [[0.115, 0], [0.115, 0.05], [0.085, 0.1], [0.08, 0.72], [0.09, 0.74], [0.09, 0.78], [0.062, 0.84], [0.04, h - 0.3]], b.far ? 5 : 10, { crease: 0.6 });
  if (!b.far) { b.lathe(brass, 0, 0.88, 0, [[0.092, 0], [0.095, 0.015], [0.092, 0.03]], 10); b.box(bronze, 0, 0.36, 0.083, 0.07, 0.26, 0.012, { skip: 'z' }); }
  for (const s of [-1, 1]) {
    const k = s > 0 ? 1 : 0.86, y0 = h - 0.75, wing = [[0, y0, 0], [0, h - 0.22, s * 0.05], [0, h + 0.1, s * 0.22], [0, h + 0.2, s * 0.5 * k], [0, h + 0.16, s * 0.8 * k], [0, h + 0.04, s * r * k]];
    b.tube(bronze, wing, (t) => lerp(0.036, 0.02, t), { seg: b.far ? 3 : 7, caps: 'e' });
    if (!b.far) b.tube(brass, [[0, y0 + 0.3, s * 0.045], [0, h - 0.16, s * 0.3], [0, h + 0.1, s * 0.56 * k]], 0.01, { seg: 4 });
    // 등갓은 조개처럼 납작하고 아래에 따뜻한 등이 있다.
    b.in(at(0, h - 0.02, s * r * k), () => {
      b.lathe(bronze, 0, 0, 0, [[0.2, -0.02], [0.215, 0], [0.19, 0.035], [0.09, 0.075], [0.035, 0.09], [0, 0.1]], b.far ? 6 : 12, { crease: 0.7 });
      b.lathe(glow('#ffd29a', 1), 0, -0.075, 0, [[0, 0], [0.12, 0.018], [0.18, 0.058]], b.far ? 6 : 12);
    });
  }
}

/** 등받이가 물결처럼 휜 벤치. 앉는 면은 0.43 m */
function bench(b) {
  const w = 1.84, back = [[0.045, 0.52], [0.075, 0.655], [0.1, 0.79]];
  for (const s of [-1, 1]) {
    b.in(at(s * (w / 2 - 0.24), 0, 0), () => {
      b.tube(bronze, [[0, 0, 0.2], [0, 0.2, 0.17], [0, 0.385, 0.19], [0, 0.39, -0.12], [0, 0.45, -0.24], [0, 0.84, -0.33]], 0.02, { seg: 5, caps: 'e' });
      b.tube(bronze, [[0, 0, -0.27], [0, 0.22, -0.22], [0, 0.38, -0.13]], 0.02, { seg: 5 });
      for (const z of [0.2, -0.27]) b.box(bronze, 0, 0, z, 0.07, 0.014, 0.1, { skip: 'y' });
    });
  }
  for (let i = 0; i < 5; i++) plank(b, 200 + i, 0, 0.43 - 0.008 * Math.sin((i / 4) * Math.PI), 0.195 - i * 0.083, w, 0.074, { thick: 0.032, skip: 'y', light: 1.12 });
  for (const [z, y] of back) b.box(timber(210 + Math.round(y * 9), { light: 1.12 }), 0, y - 0.05, -0.24 - z + 0.03, w, 0.105, 0.028, { bevel: 0.008, rx: -0.2 });
}

/** 바다를 보는 낮은 화강석 걸상 */
function block(b) {
  b.put(prism(rounded(1.5, 0.5, 0.16, 5), 0.34), granite, 0, 0.05, 0); slab(b, graniteDark, rounded(1.38, 0.4, 0.13, 4), 0, 0.05);
}
const prism = (points, h) => { const f = []; const n = points.length; f.push(points.map(([x, z]) => [x, h, z]).reverse()); points.forEach((p, i) => { const q = points[(i + 1) % n]; f.push([[q[0], 0, q[1]], [p[0], 0, p[1]], [p[0], h, p[1]], [q[0], h, q[1]]]); }); return flat(f); };

function bin(b) {
  for (const [s, hex] of [[-1, '#7d8a72'], [1, '#c2a36a']]) {
    const x = s * 0.24;
    slabAt(b, bronze, rounded(0.42, 0.42, 0.06, 3), x, 0.03, 0, 0.8);
    for (let i = 0; i < 5; i++) for (const z of [-1, 1]) b.box(timber(220 + i), x - 0.15 + i * 0.075, 0.08, z * 0.215, 0.062, 0.62, 0.014, { skip: z > 0 ? 'zy' : 'Zy' });
    slabAt(b, paint(hex, 0.5), rounded(0.46, 0.46, 0.07, 3), x, 0.83, 0, 0.05);
    b.lathe(M.black, x, 0.882, 0, [[0.115, 0], [0, 0.001]], 9); b.lathe(M.steel, x, 0.88, 0, [[0.13, 0], [0.13, 0.012], [0.11, 0.012]], 9);
  }
}
const slabAt = (b, m, points, x, y, z, h) => b.in(at(x, 0, z), () => slab(b, m, points, y, h));

/** 돌 말뚝. 위쪽에 가는 등이 둘러 있다. */
function bollard(b) {
  b.lathe(granite, 0, 0, 0, [[0.13, 0], [0.12, 0.52]], b.far ? 6 : 10); b.lathe(LED, 0, 0.52, 0, [[0.108, 0], [0.108, 0.028]], b.far ? 6 : 10);
  b.lathe(granite, 0, 0.548, 0, [[0.12, 0], [0.122, 0.05], [0.09, 0.1], [0, 0.115]], b.far ? 6 : 10, { crease: 0.9 });
}

/** 꽃 한 송이. 반지름은 1이고 다섯 장의 꽃잎이 오목하게 열린다. */
function blossom(b, petals, heart) {
  b.put(flat(Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * TAU, c = a + TAU / 5, m = (a + c) / 2, p = (r, t, y) => [Math.sin(t) * r, y, Math.cos(t) * r]; return [p(0, 0, 0), p(0.72, a, 0.26), p(1.02, m, 0.5), p(0.72, c, 0.26)]; })), petals);
  b.lathe(heart, 0, 0.02, 0, [[0.3, 0.1], [0, 0.42]], 5);
}
/** 겨울에 피는 동백 한 그루. 잎 카드 위에 붉은 꽃을 얹는다. */
function camellia(b, x, y, z, size, seed, { flowers = 11, white: pale = false } = {}) {
  const r = random(seed * 91 + 7), n = b.far ? 3 : 5;
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + seed; card(b, 'sprig', { x: x + Math.sin(a) * 0.08 * size, y: y - 0.05, z: z + Math.cos(a) * 0.08 * size, w: 1.12 * size, h: 0.92 * size, ry: a, lean: 0.42, rows: b.far ? 1 : 2, tint: [0.62, 0.78, 0.6], dark: 0.35 }); }
  for (let i = 0; i < (b.far ? 1 : 3); i++) card(b, 'sprig', { x, y: y - 0.04, z, w: 0.95 * size, h: 1.06 * size, ry: (i / 3) * Math.PI + seed, tint: [0.7, 0.86, 0.66], dark: 0.3, rows: 1 });
  const petals = mat(pale ? '#e9dfd6' : '#b3242e', 0.62, P.none, { emissive: 0.05, bakeAO: false }), heart = mat('#e0a93a', 0.6, P.none, { emissive: 0.08, bakeAO: false });
  for (let i = 0; i < (b.far ? Math.round(flowers * 0.6) : flowers); i++) {
    const a = r() * TAU, up = 0.22 + 0.72 * Math.sqrt(r()), out = Math.sqrt(1 - (up - 0.35) ** 2 * 1.4) * 0.46 * size, s = (0.058 + 0.022 * r()) * (b.far ? 1.35 : 1);
    b.in(at(x + Math.sin(a) * out, y + up * 0.88 * size, z + Math.cos(a) * out, a, s, s, s, 0.95 - up * 0.7), () => {
      if (b.far) { b.put(flat([circle(1, 5).map(([p, q]) => [p, 0.2, -q])]), petals); return; }
      blossom(b, petals, heart);
    });
  }
}
/** 억새와 마른 풀 */
function silver(b, x, y, z, h, seed) {
  const n = b.far ? 2 : 3;
  for (let i = 0; i < n; i++) card(b, 'silvergrass', { x, y, z, w: h * 0.6, h: h * lerp(0.92, 1.06, noise(seed, i, 3)), ry: (i / n) * Math.PI + seed, lean: 0.1, rows: b.far ? 1 : 2, flip: i % 2 === 1, dark: 0.6 });
  if (!b.far) for (let i = 0; i < 3; i++) card(b, 'grass-a', { x, y, z, w: h * 0.55, h: h * 0.44, ry: (i / 3) * TAU + seed, lean: 0.5, rows: 1, dark: 0.55 });
}
const tuft = (b, x, y, z, h, seed, tint = [1, 1, 1]) => { for (let i = 0; i < (b.far ? 1 : 3); i++) card(b, i % 2 ? 'grass-b' : 'grass-a', { x, y, z, w: h * 1.15, h, ry: (i / 3) * Math.PI + seed, rows: 1, tint, dark: 0.5 }); };

/** 낮은 화단. 모서리가 둥근 화강석 테두리 안에 동백과 억새를 심고, 테두리 밑에 가는 등을 둘렀다. */
const planter = (kind) => (b) => {
  const w = 3.9, d = 1.24, h = 0.4, outer = rounded(w, d, 0.42, b.far ? 2 : 5), inner = rounded(w - 0.3, d - 0.3, 0.28, b.far ? 2 : 5), n = outer.length;
  const wall = (loop, y0, y1, m, out = 1) => b.put(flat(loop.map((p, i) => { const q = loop[(i + 1) % n], f = [[q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]]; return out > 0 ? f : f.reverse(); })), m);
  const shrink = (k) => outer.map(([x, z]) => [x * (1 - k / (w / 2)), z * (1 - k / (d / 2))]);
  wall(shrink(0.05), 0, 0.06, washed(graniteDark, 0.55)); if (!b.far) wall(shrink(0.02), 0.052, 0.066, LED);
  wall(outer, 0.07, h - 0.03, granite);
  const lip = shrink(0.03);
  b.put(flat(outer.map((p, i) => { const j = (i + 1) % n; return [[outer[j][0], h - 0.03, outer[j][1]], [p[0], h - 0.03, p[1]], [lip[i][0], h, lip[i][1]], [lip[j][0], h, lip[j][1]]]; })), granite);
  b.put(flat(lip.map((p, i) => { const j = (i + 1) % n; return [[lip[j][0], h, lip[j][1]], [p[0], h, p[1]], [inner[i][0], h, inner[i][1]], [inner[j][0], h, inner[j][1]]]; })), granite);
  wall(inner, h - 0.1, h, granite, -1);
  b.put(flat([inner.map(([x, z]) => [x, h - 0.09, z]).reverse()]), soil);
  const y = h - 0.1;
  if (kind === 0) { camellia(b, -0.75, y, 0.02, 0.98, 1); camellia(b, 0.95, y, -0.04, 0.86, 2, { white: true, flowers: 8 }); silver(b, 0.1, y, -0.1, 1.35, 3); tuft(b, -1.5, y, 0.1, 0.4, 1); tuft(b, 1.55, y, 0.08, 0.42, 2); tuft(b, 0.35, y, 0.3, 0.36, 4); }
  if (kind === 1) { silver(b, -1.15, y, 0, 1.55, 5); silver(b, -0.35, y, -0.08, 1.4, 6); camellia(b, 0.75, y, 0, 1.05, 7, { flowers: 13 }); tuft(b, 1.5, y, 0, 0.44, 5); tuft(b, 0.1, y, 0.26, 0.38, 6); tuft(b, -1.6, y, 0.15, 0.36, 8); }
  if (kind === 2) { for (const [x, s, k] of [[-1.25, 0.8, 9], [-0.4, 0.92, 10], [0.45, 0.82, 11], [1.28, 0.88, 12]]) camellia(b, x, y, noise(k, 1, 1) * 0.1 - 0.05, s, k, { flowers: 8, white: k === 11 }); }
};

/** 나무 둘레의 둥근 걸상. 가운데에 소나무나 야자수가 선다. */
function treeSeat(b) {
  const r0 = 0.72, r1 = 1.2, seg = b.far ? 8 : 18, y = 0.43;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, c = ((i + 1) / seg) * TAU - (b.far ? 0 : 0.012);
    const p = (r, t, h) => [Math.sin(t) * r, h, Math.cos(t) * r];
    b.put(flat([[p(r1, a, y), p(r1, c, y), p(r0, c, y), p(r0, a, y)], [p(r1, a, y - 0.05), p(r1, c, y - 0.05), p(r1, c, y), p(r1, a, y)]]), timber(230 + i, { light: 1.12 }));
  }
  b.lathe(granite, 0, 0, 0, [[1.08, 0], [1.08, 0.38]], seg); b.lathe(washed(graniteDark, 0.5), 0, 0, 0, [[1.085, 0.02], [1.085, 0.1]], seg);
  if (!b.far) b.lathe(LED, 0, 0.355, 0, [[1.09, 0], [1.09, 0.014]], seg);
  b.lathe(granite, 0, 0, 0, [[0.72, 0.43], [0.7, 0.3]], seg); b.lathe(soil, 0, 0.32, 0, [[0.72, 0], [0.3, 0.05], [0, 0.07]], seg);
  if (!b.far) for (let i = 0; i < 7; i++) tuft(b, Math.sin(i * 0.9) * 0.48, 0.33, Math.cos(i * 0.9) * 0.48, 0.3, i);
}

/** 부채 모양 잎의 워싱턴야자. 겨울이라 줄기 아래를 짚으로 감쌌다. */
const palm = (seed) => (b) => {
  const r = random(seed * 17 + 3), h = 5.1 + seed * 0.55, bend = 0.35 * (seed % 2 ? 1 : -1), y0 = 0.25;
  const spine = (t) => [bend * t * t, y0 + (h - y0) * t, 0.12 * Math.sin(t * 2.6)];
  const bark = mat((x, y, z) => { const k = (0.72 + 0.5 * noise(x * 5, y * 4.5, z * 5)) * (0.78 + 0.22 * Math.sin(y * 14.96)); return [0.2 * k, 0.15 * k, 0.108 * k]; }, 0.95, P.leaf);
  const rows = b.far ? 3 : 17;
  b.tube(washed(bark, (x, y) => 0.5 * clamp(1 - (y - 0.8) / 3.4) ** 1.6), Array.from({ length: rows + 1 }, (_, i) => spine(i / rows)), (t) => (lerp(0.2, 0.115, t) + 0.05 * Math.max(0, 1 - t * 9)) * (b.far ? 1 : 1 + 0.07 * (Math.round(t * rows) % 2)), { seg: b.far ? 5 : 8 });
  const straw = mat((x, y, z) => { const k = 0.62 + 0.75 * noise(Math.atan2(x, z) * 13, y * 0.8, 2); return [0.4 * k, 0.29 * k, 0.14 * k]; }, 0.95, P.leaf);
  b.lathe(washed(straw, (x, y) => 0.2 * clamp(1 - (y - 0.8) / 3) ** 1.6), 0, 0.3, 0, [[0.24, 0], [0.225, 0.5], [0.215, 1.15], [0.255, 1.22]], b.far ? 6 : 20, { crease: 0.9 });
  for (const y of [0.5, 0.95, 1.38]) b.lathe(mat('#6d4f2c', 0.95, P.rope), y * 0.02 * bend, y, 0, [[0.236, 0], [0.246, 0.02], [0.236, 0.04]], b.far ? 6 : 12, { crease: 2 });
  const top = spine(1), n = b.far ? 12 : 30;
  // 마른 잎이 치마처럼 늘어진 아래쪽부터 곧게 선 위쪽까지
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), a = i * 2.39996 + seed, dry = t < 0.14, tilt = lerp(dry ? 2.5 : 2.02, 0.16, t ** 0.92) + (r() - 0.5) * 0.24, stem = lerp(0.62, 1.12, r()) * (dry ? 0.6 : 1) * lerp(1, 0.72, t), size = lerp(0.86, 1.12, r()) * (dry ? 0.75 : 1);
    const dir = [Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt)], from = [top[0], top[1] - 0.16 + 0.26 * t, top[2]], to = from.map((v, k) => v + dir[k] * stem);
    if (!b.far) b.tube(mat(dry ? '#7a6238' : '#66713a', 0.7), [from, to], 0.013, { seg: 3 });
    const green = dry ? [0.72, 0.6, 0.42] : [lerp(0.32, 0.46, r()), lerp(0.6, 0.76, r()), lerp(0.26, 0.38, r())];
    // 부채 잎은 자루 끝에서 아래로 처진다.
    b.in(at(...to, a, 1, 1, 1, Math.min(2.8, tilt + 0.25)), () => card(b, i % 3 ? 'grass-b' : 'grass-a', { y: -0.14, w: size * 1.45, h: size, lean: 0.42, rows: b.far ? 1 : 3, tint: green, dark: 0.55, flip: i % 2 === 0, up: 0.2, bend: 1 }));
  }
};

/** 세로로 거는 현수기. 글은 앞뒤에 모두 있다. */
const BANNERS = [
  { ground: '#ece4d2', ink: '#1f2f52', accent: '#c23b2e', lines: ['새해 복 많이', '받으세요'] },
  { ground: '#22335c', ink: '#f0e2bd', accent: '#d9973c', title: '2027', lines: ['광안리', '해맞이'] },
  { ground: '#b5372c', ink: '#f4e6c8', accent: '#e3b04b', title: '2027', lines: ['새해가', '밝았어요'] },
];
const banner = (kind) => (b) => {
  const { ground, ink, accent, lines, title } = BANNERS[kind], w = 0.74, h = 2.1, y0 = 1.55, x0 = 0.1;
  b.lathe(granite, 0, 0, 0, [[0.17, 0], [0.17, 0.08], [0.13, 0.12], [0, 0.12]], b.far ? 5 : 12, { crease: 0.6 });
  b.cyl(bronze, 0, 0.12, 0, 0.042, 3.72, { r1: 0.032, seg: b.far ? 4 : 8 });
  b.lathe(brass, 0, 3.84, 0, [[0.03, 0], [0.055, 0.05], [0.045, 0.1], [0, 0.14]], b.far ? 4 : 9, { crease: 2 });
  for (const y of [y0 - 0.02, y0 + h + 0.02]) b.tube(bronze, [[0, y, 0], [x0 + w + 0.03, y, 0]], 0.014, { seg: b.far ? 3 : 5, caps: 'e' });
  // 바람을 살짝 안은 천. x는 기둥에서 바깥쪽, y는 천의 아래에서 잰 높이이다.
  const wave = (x, y) => 0.05 * Math.sin((x / w) * 2.6) * Math.sin((y / h) * Math.PI);
  const nx = b.far ? 1 : 5, ny = b.far ? 2 : 7, base = cloth(ground), low = cloth(accent);
  b.in(at(x0, y0, 0), () => {
    for (const s of [1, -1]) {
      b.patch({ ...base, emissive: 0.06 }, (u, v) => [u * w, v * h, wave(u * w, v * h) + s * 0.002], nx, ny, { flip: s < 0 });
      const front = (g, m, x, y, dz = 0.016) => b.put(drapeOn(shift(g, s * x, y), (X, Y) => s * wave(s * X, Y) + dz), m, 0, 0, 0, { ry: s < 0 ? Math.PI : 0 });
      const cx = w / 2, inkM = { ...cloth(ink, 0.02), emissive: 0.1 }, redM = { ...low, emissive: 0.1 };
      // 아래쪽의 물결 세 겹과 떠오르는 해
      const swell = (y, a, p, t) => { const f = []; const m = b.far ? 4 : 10; for (let i = 0; i < m; i++) { const u = (i / m) * w, q = ((i + 1) / m) * w, F = (x) => y + a * Math.sin((x / w) * TAU + p); f.push([[u - cx, F(u) - t, 0], [q - cx, F(q) - t, 0], [q - cx, F(q), 0], [u - cx, F(u), 0]]); } return flat(f); };
      front(flat([circle(0.17, b.far ? 8 : 16, 0, 0.42).map(([x, y]) => [x, y, 0])]), redM, cx, 0, 0.012);
      front(swell(0.36, 0.035, 0.4, 0.12), inkM, cx, 0, 0.018); front(swell(0.21, 0.03, 1.6, 0.05), inkM, cx, 0, 0.018); front(swell(0.12, 0.025, 2.8, 0.028), inkM, cx, 0, 0.018);
      if (b.far) { b.put(quad([-0.09, 0.8, 0], [0.09, 0.8, 0], [0.09, h - 0.2, 0], [-0.09, h - 0.2, 0]), { ...inkM, emissive: 0.05 }, cx, 0, s * 0.03, { ry: s < 0 ? Math.PI : 0 }); continue; }
      const topY = h - 0.13;
      if (title) front(digits(title, 0.235), redM, cx, topY - 0.24);
      const start = title ? topY - 0.36 : topY, size = title ? 0.225 : 0.205;
      lines.forEach((text, i) => front(words(text, size, { vertical: true, weight: 0.13, gap: 0.1, space: 0.3, seg: 8 }), inkM, cx + (0.5 - i) * size * 1.28 * s * s, start));
    }
  });
};
const shift = (g, x, y) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) + x); p.setY(i, p.getY(i) + y); } return g; };

/** 산책로 안내판. 우리가 만든 지도를 그려 넣었다. */
function mapSign(b) {
  const W = 1.7, H = 1.05, y0 = 0.72, tilt = -0.16;
  for (const s of [-1, 1]) { b.box(timberDark, s * 0.72, 0, -0.12, 0.11, 1.95, 0.11, { bevel: 0.012, skip: 'y' }); slabAt(b, granite, rounded(0.26, 0.26, 0.05, 3), s * 0.72, 0, -0.12, 0.07); }
  // 작은 기와지붕
  for (const s of [-1, 1]) b.in(at(0, 2.03, -0.02, s > 0 ? 0 : Math.PI, 1, 1, 1, 0.5), () => b.box({ ...M.concreteDark, color: worn('#4a5157', { dirt: 0 }), pattern: P.rooftile }, 0, -0.03, 0.2, W + 0.34, 0.045, 0.46, { bevel: 0.01 }));
  b.box(timberDark, 0, 1.86, -0.05, W + 0.1, 0.09, 0.09, { bevel: 0.01 }); b.lathe(LED, 0, 1.83, 0.12, [[0, 0], [0.04, 0.02], [0.04, 0.05]], 8);
  b.in(at(0, y0, 0.09, 0, 1, 1, 1, tilt), () => {
    b.box(timber(240), 0, 0, 0, W, H, 0.06, { bevel: 0.012 });
    const paper = washed(mat('#ece3cd', 0.7), 0.35), z = 0.031, X = (x) => x * (W / 2 - 0.07), Y = (y) => 0.05 + y * (H - 0.1), face = (points, m, k = 0) => b.put(flat([points.map(([x, y]) => [X(x), Y(y), z + 0.001 * k])]), m);
    const night = (hex) => washed(mat(hex, 0.7), 0.3);
    face([[-1, 0], [1, 0], [1, 1], [-1, 1]], paper);
    // 북쪽이 왼쪽인 그림지도: 아래가 도시, 위가 바다
    const bay = (o) => Array.from({ length: 11 }, (_, i) => { const u = -1 + i / 5; return [u, 0.3 + o + 0.16 * Math.abs(u) ** 2.2]; });
    const band = (lo, hi, m, k) => { const a = bay(lo), c = bay(hi); b.put(flat(a.slice(1).map((p, i) => [[X(a[i][0]), Y(Math.min(1, a[i][1])), z + 0.001 * k], [X(p[0]), Y(Math.min(1, p[1])), z + 0.001 * k], [X(c[i + 1][0]), Y(Math.min(1, c[i + 1][1])), z + 0.001 * k], [X(c[i][0]), Y(Math.min(1, c[i][1])), z + 0.001 * k]])), m); };
    band(0.13, 0.9, night('#5d8fa3'), 1); band(0.04, 0.13, night('#e0c48d'), 2); band(-0.01, 0.04, night('#a98a68'), 2); band(-0.06, -0.035, night('#6b6a68'), 2);
    face([[-0.86, 0.845], [0.86, 0.845], [0.86, 0.87], [-0.86, 0.87]], night('#f2f0ea'), 3);
    for (const u of [-0.32, 0.32]) face([[u - 0.018, 0.79], [u + 0.018, 0.79], [u + 0.018, 0.96], [u - 0.018, 0.96]], night('#f2f0ea'), 3);
    for (let i = 0; i < 18; i++) { const u = -0.94 + i * 0.11, q = 0.03 + 0.05 * noise(i * 3.3, 1, 1); face([[u, 0.04], [u + 0.07, 0.04], [u + 0.07, 0.12 + q], [u, 0.12 + q]], night(['#c9b99a', '#b7a58b', '#d3c6aa'][i % 3]), 1); }
    for (const [u, v, hex] of [[0, 0.33, '#c23b2e'], [-0.28, 0.33, '#d08a3a'], [0.3, 0.33, '#3f7f8c'], [-0.86, 0.55, '#c23b2e'], [0.72, 0.62, '#4f7a4e'], [0.52, 0.17, '#8a5a8c']]) b.put(flat([circle(0.024, 9, X(u), Y(v)).map(([x, y]) => [x, y, z + 0.005])]), night(hex));
    b.put(words('광안리 산책로', 0.072, { seg: 5 }), night('#2b3a55'), X(0), Y(0.7) - 0.02, z + 0.004); b.put(words('광안대교', 0.045, { seg: 5 }), night('#eef2f2'), X(0.6), Y(0.9), z + 0.004);
    b.put(words('민락 어항', 0.038, { seg: 5 }), night('#2b3a55'), X(-0.8), Y(0.6), z + 0.004); b.put(words('이기대', 0.038, { seg: 5 }), night('#2b3a55'), X(0.79), Y(0.67), z + 0.004); b.put(words('여기', 0.036, { seg: 5 }), night('#c23b2e'), X(0.075), Y(0.335), z + 0.004);
  });
}

/** 자전거. 앞이 +x이고 바퀴 반지름 0.27 m */
function bike(b, x, z, hex, lean = 0.05) {
  const frame = paint(hex, 0.35, { metal: 0.2 }), rubber = M.rubber, R = 0.27, a = [-0.46, R], f = [0.46, R], seat = [-0.17, 0.66], head = [0.31, 0.7], bb = [-0.08, 0.26];
  b.in(at(x, 0, z, 0, 1, 1, 1, lean), () => {
    for (const [cx, cy] of [a, f]) {
      b.tube(rubber, circle(R - 0.018, 12, cx, cy).map(([p, q]) => [p, q, 0]), 0.018, { seg: 3, closed: true });
      for (let i = 0; i < 4; i++) { const t = (i / 4) * Math.PI + 0.3; b.tube(M.steel, [[cx + Math.cos(t) * (R - 0.03), cy + Math.sin(t) * (R - 0.03), 0], [cx - Math.cos(t) * (R - 0.03), cy - Math.sin(t) * (R - 0.03), 0]], 0.0028, { seg: 3 }); }
    }
    const p3 = ([p, q], k = 0) => [p, q, k];
    for (const [p, q, r] of [[bb, seat, 0.015], [seat, head, 0.013], [bb, head, 0.017], [bb, a, 0.01], [seat, a, 0.009], [head, f, 0.012]]) b.tube(frame, [p3(p), p3(q)], r, { seg: 5 });
    b.tube(M.steel, [p3(seat), [-0.2, 0.78, 0]], 0.011, { seg: 4 }); b.box(mat('#5a3a28', 0.6), -0.21, 0.78, 0, 0.22, 0.045, 0.11, { bevel: 0.02 });
    b.tube(M.steel, [p3(head), [0.28, 0.85, 0]], 0.011, { seg: 4 }); b.tube(M.steel, [[0.2, 0.9, -0.22], [0.28, 0.86, -0.1], [0.28, 0.86, 0.1], [0.2, 0.9, 0.22]], 0.01, { seg: 4, caps: 'se' });
    b.lathe(M.steel, -0.08, 0.26, 0.02, [[0.07, 0], [0.07, 0.008], [0, 0.008]], 9, { rx: Math.PI / 2 });
    // 등나무 바구니
    const wicker = mat(worn('#a5814f', { dirt: 0, blotch: 0.25, scale: 9 }), 0.9, P.rope);
    b.box(wicker, 0.46, 0.62, 0, 0.24, 0.2, 0.3, { bevel: 0.02, skip: 'Y' }); b.box(mat('#2b2119', 1), 0.46, 0.79, 0, 0.21, 0.004, 0.27, { skip: 'xXyzZ' });
    b.tube(M.steel, [[-0.08, 0.26, -0.03], [-0.02, 0.02, -0.16]], 0.008, { seg: 3 });
  });
}
function bikeRack(b) {
  slab(b, graniteDark, rounded(2.7, 0.5, 0.1, 3), 0, 0.035);
  for (let i = 0; i < 5; i++) { const x = -1.1 + i * 0.55; b.tube(M.steel, [[x, 0.02, -0.18], [x, 0.62, -0.16], [x, 0.74, 0], [x, 0.62, 0.16], [x, 0.02, 0.18]], 0.02, { seg: 6 }); }
  b.in(at(-0.82, 0, 0.12, Math.PI / 2), () => bike(b, 0, 0, '#5f9aa0', 0.06)); b.in(at(0.28, 0, 0.1, Math.PI / 2 + 0.06), () => bike(b, 0, 0, '#d9a24a', -0.05));
}

/** 모래 묻은 발을 씻는 수도 */
function footWash(b) {
  slab(b, graniteDark, rounded(1.5, 1.1, 0.12, 4), 0, 0.05); slab(b, granite, rounded(1.5, 0.12, 0.04, 2).map(([x, z]) => [x, z - 0.49]), 0.05, 0.05);
  for (let i = 0; i < 9; i++) b.box(M.black, -0.44 + i * 0.11, 0.051, 0.12, 0.025, 0.002, 0.5, { skip: 'xXyzZ' });
  b.box(granite, 0, 0.05, -0.28, 0.34, 0.92, 0.22, { bevel: 0.03, skip: 'y' });
  b.box(paint('#4f7f8c', 0.5), 0, 0.72, -0.165, 0.22, 0.16, 0.01, { bevel: 0.004, skip: 'z' }); for (const [x, r] of [[-0.05, 0.032], [0.045, 0.026]]) { b.put(flat([circle(r, 9, x, 0.79).map(([p, q]) => [p, q * 1.0, -0.153])]), mat('#e8ece8', 0.5)); }
  for (const x of [-0.09, 0.09]) { b.tube(M.steel, [[x, 0.5, -0.18], [x, 0.51, -0.05], [x, 0.46, -0.02]], 0.014, { seg: 6, caps: 'e' }); b.lathe(M.steel, x, 0.53, -0.12, [[0.03, 0], [0.03, 0.012], [0.008, 0.02], [0.008, 0.04]], 7); }
  b.box(M.steel, 0.55, 0.05, -0.3, 0.03, 0.75, 0.03, { skip: 'y' }); b.box(M.steel, 0.55, 0.78, -0.24, 0.05, 0.03, 0.2, {});
}

/** 바다를 지켜보는 흰 의자 */
function watchChair(b) {
  const y = 1.72, w = 0.62;
  if (b.far) { for (const s of [-1, 1]) for (const z of [-0.6, 0.6]) b.tube(white, [[s * 0.52, 0, z], [s * 0.36, y + (z < 0 ? 0.72 : 0), z * 0.48]], 0.045, { seg: 3 }); b.box(white, 0, y, 0, 0.72, 0.05, 0.6, {}); b.box(white, 0, y + 0.2, -0.29, 0.72, 0.52, 0.03, {}); b.tube(M.whitePaint, [[0.42, 0.2, -0.3], [0.42, 3.1, -0.36]], 0.025, { seg: 3 }); b.cyl(cloth('#c9573f'), 0.42, 2.05, -0.345, 0.08, 0.95, { r1: 0.03, seg: 4 }); return; }
  for (const s of [-1, 1]) {
    b.box(white, s * (w / 2 + 0.1), 0, 0, 0.075, y + 0.5, 0.075, { rx: 0.0, bevel: 0.01, skip: 'y' });
    b.tube(white, [[s * (w / 2 + 0.24), 0, 0.62], [s * (w / 2 + 0.04), y, 0.3]], 0.04, { seg: 4 }); b.tube(white, [[s * (w / 2 + 0.24), 0, -0.62], [s * (w / 2 + 0.04), y + 0.72, -0.28]], 0.04, { seg: 4 });
    b.box(white, s * (w / 2 + 0.07), y + 0.26, 0.05, 0.09, 0.04, 0.62, { bevel: 0.01 });
  }
  for (let i = 0; i < 5; i++) b.box(white, 0, 0.3 + i * 0.29, 0.56 - i * 0.055, w + 0.34 - i * 0.07, 0.045, 0.09, {});
  for (let i = 0; i < 4; i++) b.box(white, 0, y, 0.24 - i * 0.14, w + 0.1, 0.035, 0.125, {});
  for (let i = 0; i < 4; i++) b.box(white, 0, y + 0.18 + i * 0.15, -0.27 - i * 0.012, w + 0.1, 0.12, 0.025, {});
  b.in(at(0, y + 0.3, -0.31), () => { for (const [r, m] of [[0.2, '#c8452f'], [0.12, '#ece6d8']]) b.put(flat([circle(r, 16).map(([x, z]) => [-x, z + 0.12, -0.012 - (0.2 - r) * 0.02])]), paint(m, 0.5)); });
  // 접어 둔 파라솔
  b.tube(M.whitePaint, [[0.42, 0.2, -0.3], [0.42, 3.1, -0.36]], 0.018, { seg: 5, caps: 'e' }); b.lathe(cloth('#c9573f'), 0.42, 2.05, -0.345, [[0.03, 0], [0.085, 0.12], [0.075, 0.6], [0.02, 0.98]], 8, { crease: 2 });
}

/** 모랫길 앞의 꽃문. 솔가지와 동백, 금빛 매듭으로 꾸민다. */
export const ARCH = { w: 3.1, h: 2.95 };
function arch(b) {
  const { w, h } = ARCH, r = random(5), curve = (a) => [-Math.cos(a) * (w / 2), h * Math.max(0, Math.sin(a)) ** 0.52, 0];
  // 다리와 지붕에 꽃과 가지가 고르게 놓이도록 길이로 나눈다.
  const dense = Array.from({ length: 241 }, (_, i) => curve((i / 240) * Math.PI)), length = [0]; for (let i = 1; i < dense.length; i++) length.push(length[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const spine = (t) => { const l = clamp(t) * length.at(-1); let i = 1; while (i < 240 && length[i] < l) i++; const k = (l - length[i - 1]) / (length[i] - length[i - 1]); return dense[i].map((v, j) => lerp(dense[i - 1][j], v, k)); };
  for (const z of [-0.17, 0.17]) b.tube(white, Array.from({ length: b.far ? 10 : 21 }, (_, i, a = b.far ? 9 : 20) => { const p = spine(i / a); return [p[0], p[1], z]; }), 0.032, { seg: b.far ? 3 : 5 });
  if (!b.far) for (let i = 1; i < 12; i++) { const p = spine(i / 12); b.tube(white, [[p[0], p[1], -0.17], [p[0], p[1], 0.17]], 0.016, { seg: 4 }); }
  const n = b.far ? 9 : 28;
  for (let i = 0; i < n; i++) {
    const t = lerp(0.1, 0.9, i / (n - 1)), p = spine(t), side = i % 2 ? 1 : -1;
    b.in(at(p[0], p[1], side * 0.1, side > 0 ? 0 : Math.PI, 1, 1, 1, 0, 0), () => card(b, ['needle-a', 'needle-c', 'needle-b'][i % 3], { x: 0, y: -0.24, z: 0.1, w: 0.66 * (b.far ? 1.7 : 1), h: 0.46 * (b.far ? 1.5 : 1), ry: (r() - 0.5) * 0.9, lean: 0.28, tint: [0.92, 1, 0.92], dark: 0.55, flip: i % 3 === 0 }));
  }
  const red = mat('#b3242e', 0.6, P.none, { emissive: 0.06, bakeAO: false }), cream = mat('#ece2d2', 0.6, P.none, { emissive: 0.06, bakeAO: false }), heart = mat('#e0a93a', 0.6, P.none, { emissive: 0.1, bakeAO: false });
  for (let i = 0; i < (b.far ? 14 : 34); i++) {
    const t = lerp(0.12, 0.88, (i + r()) / (b.far ? 14 : 34)), p = spine(t), side = i % 2 ? 1 : -1, s = 0.07 + 0.035 * r();
    b.in(at(p[0] + (r() - 0.5) * 0.36, p[1] + (r() - 0.5) * 0.3, side * (0.27 + 0.08 * r()), side > 0 ? 0 : Math.PI, s, s, s, Math.PI / 2 - 0.2), () => {
      if (b.far) { b.put(flat([circle(1.2, 5).map(([x, y]) => [x, 0, -y])]), i % 4 ? red : cream); return; }
      blossom(b, i % 4 ? red : cream, heart);
    });
  }
  if (b.far) return;
  // 가운데의 금빛 매듭과 술, 감아 올린 전구
  const gold = mat('#c9953f', 0.4, P.none, { metal: 0.45, emissive: 0.08 });
  b.in(at(0, h - 0.22, 0.36), () => { for (const s of [-1, 1]) b.tube(gold, circle(0.13, 12, s * 0.13, 0).map(([x, y]) => [x, y * 0.8, 0]), 0.018, { seg: 5, closed: true }); b.lathe(gold, 0, -0.04, 0, [[0, 0], [0.05, 0.03], [0.05, 0.07], [0, 0.1]], 8); for (const s of [-1, 1]) b.tube(red, [[0, -0.02, 0], [s * 0.05, -0.26, 0.01], [s * 0.07, -0.5, 0]], (t) => lerp(0.012, 0.028, t), { seg: 5, caps: 'e' }); });
  const m = glow('#ffcf8a', 1);
  for (const s of [-1, 1]) {
    // 두 기둥을 감고 올라가는 전구 줄
    const wind = (t) => { const p = spine(t), a = t * 58 + s; return [p[0] + Math.cos(a) * 0.055, p[1] + Math.sin(a) * 0.03, s * 0.17 + Math.sin(a) * 0.055]; };
    for (let i = 0; i < 16; i++) { const [x, y, z] = wind(lerp(0.03, 0.97, (i + (s > 0 ? 0.5 : 0)) / 16)); b.lathe(m, x, y - 0.02, z, [[0, 0], [0.021, 0.018], [0, 0.042]], 5, { crease: 2 }); }
  }
}

/** 윷놀이 자리 위의 전구 지붕. 네 기둥 사이에 전구 줄을 엮는다. */
export const CANOPY = { w: 7.4, d: 5.2, h: 3.1 };
function canopy(b) {
  const { w, d, h } = CANOPY, top = (x, z) => [x * w / 2, h - 0.08, z * d / 2];
  for (const x of [-1, 1]) for (const z of [-1, 1]) { b.cyl(timberDark, x * w / 2, 0.1, z * d / 2, 0.062, h - 0.1, { r1: 0.05, seg: b.far ? 4 : 8 }); b.lathe(granite, x * w / 2, 0, z * d / 2, [[0.2, 0], [0.18, 0.24], [0, 0.26]], b.far ? 5 : 12, { crease: 0.6 }); b.lathe(brass, x * w / 2, h, z * d / 2, [[0.055, 0], [0.06, 0.05], [0, 0.09]], 8); }
  const lines = [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1], [-1, -1, 1, 1], [-1, 1, 1, -1]];
  for (const [x0, z0, x1, z1] of lines) bulbs(b, top(x0, z0), top(x1, z1), 0.42, b.far ? 5 : 8);
}

export const STREET = {
  lamp, bench, block, bin, bollard, 'planter-0': planter(0), 'planter-1': planter(1), 'planter-2': planter(2), 'tree-seat': treeSeat, 'palm-0': palm(0), 'palm-1': palm(1),
  'banner-0': banner(0), 'banner-1': banner(1), 'banner-2': banner(2), 'map-sign': mapSign, 'bike-rack': bikeRack, 'foot-wash': footWash, 'watch-chair': watchChair, arch, canopy,
};
