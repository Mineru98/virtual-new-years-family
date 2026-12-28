/** 푸드트럭 옆의 작은 먹거리 수레: 어묵, 호떡, 군고구마. 손님이 서는 쪽이 +z이다. */
import { M, P, TAU, at, brass, bronze, circle, clamp, cloth, flat, glow, lerp, mat, noise, paint, quad, random, rounded, slab, timber, timberDark, washed, words, worn } from './parts.mjs';
import { bulbs } from './decks.mjs';

const steel = mat('#8f8c86', 0.36, P.none, { metal: 0.8 });
/** 전구 아래의 물건은 밤에 따뜻하게 빛난다. */
const warm = (m, k = 0.3) => washed(m, k);

/** 바퀴 달린 수레와 천막 지붕, 등, 글씨. w x d는 상판의 크기이다. */
function cart(b, { roof, stripe, name, wood = 0 }) {
  const w = 2.5, d = 1.2, top = 0.86, y1 = 2.18;
  // 몸체: 널을 세로로 댄 앞판과 옆판
  if (b.far) b.box(warm(timber(wood), 0.2), 0, 0.2, 0, w - 0.1, top - 0.24, d - 0.12, { skip: 'y' });
  else {
    b.box(M.dark, 0, 0.23, 0, w - 0.17, top - 0.29, d - 0.15, { skip: 'yYxX' });
    for (const s of [1, -1]) { const n = 13; for (let i = 0; i < n; i++) b.box(timber(wood + i, { light: 1.08 }), -w / 2 + 0.07 + ((w - 0.14) * (i + 0.5)) / n, 0.22, s * (d / 2 - 0.07), (w - 0.14) / n - 0.006, top - 0.27, 0.022, { skip: s > 0 ? 'zyYxX' : 'ZyYxX' }); }
    for (const s of [1, -1]) b.box(timber(wood + 50 + s, { light: 1.0 }), s * (w / 2 - 0.08), 0.22, 0, 0.022, top - 0.27, d - 0.16, { skip: s > 0 ? 'xyY' : 'XyY' });
    b.box(timberDark, 0, 0.18, d / 2 - 0.055, w - 0.1, 0.06, 0.03, { skip: 'z' }); b.box(brass, 0, 0.6, d / 2 - 0.052, w - 0.12, 0.014, 0.008, { skip: 'z' });
  }
  slab(b, warm(timber(wood + 40, { light: 1.2 }), 0.22), rounded(w + 0.1, d + 0.12, 0.06, b.far ? 1 : 3), top - 0.05, 0.05);
  // 살이 있는 나무 바퀴
  for (const x of [-0.78, 0.78]) for (const s of b.far ? [1] : [1, -1]) b.in(at(x, 0.3, s * (d / 2 + 0.03)), () => {
    if (b.far) { b.put(flat([circle(0.3, 8).map(([p, q]) => [p, q, 0.02])]), timberDark); return; }
    b.put(ringGeometry(0.3, 0.235, 0.05, 11), timberDark); b.lathe(brass, 0, 0, -0.005, [[0.055, 0], [0.055, 0.06], [0.03, 0.075], [0, 0.075]], 8, { rx: Math.PI / 2 });
    for (let i = 0; i < 4; i++) b.in(at(0, 0, 0, 0, 1, 1, 1, 0, (i * Math.PI) / 4), () => b.box(timberDark, 0, -0.25, 0.015, 0.03, 0.5, 0.025, { skip: 'yYz' }));
  });
  for (const x of [-1, 1]) { b.cyl(steel, x * (w / 2 - 0.12), 0, -d / 2 + 0.16, 0.022, 0.2, { seg: 5 }); }
  // 네 기둥과 줄무늬 천막
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(timberDark, x * (w / 2 - 0.06), top, z * (d / 2 - 0.06), 0.055, y1 - top, 0.055, { skip: 'yY' });
  const n = b.far ? 3 : 9, W = w + 0.34, D = d + 0.5, rise = 0.36, colors = [warm(cloth(roof), 0.1), warm(cloth(stripe), 0.1)], under = [warm(cloth(roof), 0.65), warm(cloth(stripe), 0.65)];
  for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const x0 = lerp(-W / 2, W / 2, i / n), x1 = lerp(-W / 2, W / 2, (i + 1) / n), m = i % 2, f = (u, v) => [lerp(x0, x1, u), y1 + rise * (1 - v) - 0.05 * Math.sin(v * Math.PI), s * (D / 2) * v];
    b.patch(colors[m], f, 1, b.far ? 1 : 2, { flip: s > 0, double: true, under: under[m] });
    // 물결 모양으로 늘어진 끝단
    const hang = b.far || s < 0 ? [[x0, 0], [x1, 0], [x1, -0.17], [x0, -0.17]] : [[x0, 0], [x1, 0], [x1, -0.12], ...[0.85, 0.65, 0.5, 0.35, 0.15].map((u) => [lerp(x0, x1, u), -0.12 - 0.075 * Math.sin(u * Math.PI)]), [x0, -0.12]];
    const points = hang.map(([x, y]) => [x, y1 + y + 0.004, s * (D / 2 + 0.002)]);
    b.put(flat(b.far ? [s > 0 ? [...points].reverse() : points] : [s > 0 ? [...points].reverse() : points, s > 0 ? points : [...points].reverse()]), colors[m]);
  }
  if (!b.far) for (const s of [1, -1]) b.put(flat([[[s * W / 2, y1, D / 2], [s * W / 2, y1, -D / 2], [s * W / 2, y1 + rise, 0]].map((v) => v), [[s * W / 2, y1, -D / 2], [s * W / 2, y1, D / 2], [s * W / 2, y1 + rise, 0]]]), colors[0]);
  // 이름판과 전구
  b.box(warm(timber(wood + 60, { light: 0.72 }), 0.25), 0, y1 - 0.06, D / 2 + 0.03, 1.36, 0.34, 0.035, { bevel: b.far ? 0 : 0.01 });
  const size = 0.24; b.put(words(name, size, { gap: 0.2, weight: 0.14 }), { ...mat('#ffe3ae', 0.6, P.none), emissive: 0.62, bakeAO: false }, 0, y1 - 0.01, D / 2 + 0.049);
  bulbs(b, [-W / 2 + 0.05, y1 - 0.06, D / 2 - 0.04], [W / 2 - 0.05, y1 - 0.06, D / 2 - 0.04], 0.1, b.far ? 4 : 7, { size: 0.044 });
  b.lathe(glow('#ffd9a2', 1), 0, y1 - 0.12, 0, [[0, 0], [0.07, 0.04], [0.07, 0.09], [0.03, 0.14]], b.far ? 5 : 9); b.lathe(bronze, 0, y1 - 0.02, 0, [[0.17, -0.03], [0.05, 0.06], [0, 0.09]], b.far ? 5 : 11);
  return { top, w, d, y1 };
}
function ringGeometry(r1, r0, t, seg) {
  const f = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, c = ((i + 1) / seg) * TAU, p = (r, q, z) => [Math.cos(q) * r, Math.sin(q) * r, z];
    f.push([p(r0, a, t), p(r1, a, t), p(r1, c, t), p(r0, c, t)], [p(r1, a, 0), p(r1, c, 0), p(r1, c, t), p(r1, a, t)], [p(r0, c, 0), p(r0, a, 0), p(r0, a, t), p(r0, c, t)]);
  }
  return flat(f);
}
const cup = (b, x, y, z, r = 0.035, h = 0.075, color = '#e8e0cf') => b.lathe(warm(mat(color, 0.6)), x, y, z, [[r * 0.72, 0], [r, h], [r * 0.8, h * 0.7], [0, h * 0.7]], 7, { crease: 0.6 });

function odeng(b) {
  const { top } = cart(b, { roof: '#b5372c', stripe: '#ece2cf', name: '어묵', wood: 300 });
  if (b.far) { b.box(warm(steel, 0.12), -0.4, top, 0.05, 1.05, 0.16, 0.6, { skip: 'y' }); return; }
  // 네모난 국물 통: 칸막이 사이에 꼬치가 꽂혀 있다.
  const broth = warm(mat('#8a5a2a', 0.12, P.none), 0.5), W = 1.1, D = 0.62, x0 = -0.42, h = 0.19;
  for (const s of [-1, 1]) { b.box(warm(steel, 0.12), x0, top, 0.06 + s * D / 2, W, h, 0.025, {}); b.box(warm(steel, 0.12), x0 + s * W / 2, top, 0.06, 0.025, h, D, {}); }
  b.put(quad([x0 - W / 2, top + h - 0.045, 0.06 + D / 2], [x0 + W / 2, top + h - 0.045, 0.06 + D / 2], [x0 + W / 2, top + h - 0.045, 0.06 - D / 2], [x0 - W / 2, top + h - 0.045, 0.06 - D / 2]), broth);
  for (const x of [x0 - 0.18, x0 + 0.18]) b.box(warm(steel, 0.12), x, top, 0.06, 0.012, h - 0.01, D, { skip: 'yzZ' });
  const cake = warm(mat((x, y, z) => { const k = 0.82 + 0.4 * noise(x * 30, y * 30, z * 30); return [0.62 * k, 0.41 * k, 0.19 * k]; }, 0.7), 0.4), stick = warm(mat('#c9a56b', 0.8)), r = random(8);
  for (let i = 0; i < 13; i++) {
    const x = x0 - 0.45 + (i % 5) * 0.225 + (r() - 0.5) * 0.05, z = 0.06 - 0.18 + Math.floor(i / 5) * 0.18, lean = (r() - 0.5) * 0.4, y = top + h - 0.06;
    b.in(at(x, y, z, r() * 3, 1, 1, 1, lean, 0.15), () => { b.cyl(stick, 0, -0.02, 0, 0.005, 0.3, { seg: 3 }); for (let k = 0; k < 3; k++) b.box(cake, 0.012 * (k % 2 ? 1 : -1), 0.0 + k * 0.032, 0, 0.075, 0.03, 0.028); });
  }
  // 무와 대파, 간장 종지, 종이컵 더미, 국자
  b.lathe(warm(mat('#e6dfc6', 0.5)), x0 + 0.36, top + h - 0.06, 0.2, [[0.06, 0], [0.06, 0.03], [0, 0.03]], 10);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4 - i; k++) cup(b, 0.42 + i * 0.1, top + k * 0.028, -0.2);
  for (let i = 0; i < 3; i++) cup(b, 0.36 + i * 0.13, top, 0.36);
  b.lathe(warm(mat('#33241c', 0.25)), 0.86, top, 0.26, [[0.05, 0], [0.085, 0.045], [0.075, 0.045], [0.06, 0.02], [0, 0.02]], 10, { crease: 0.7 });
  b.lathe(warm(mat('#7a8f5a', 0.6)), 0.95, top, -0.05, [[0.045, 0], [0.05, 0.16], [0.02, 0.2], [0.018, 0.25], [0, 0.25]], 8, { crease: 0.7 });
  b.lathe(warm(paint('#c9843a', 0.5)), 0.78, top, -0.16, [[0.045, 0], [0.05, 0.13], [0.02, 0.17], [0.018, 0.21], [0, 0.21]], 8, { crease: 0.7 });
  b.tube(steel, [[x0 + 0.5, top + h + 0.18, 0.3], [x0 + 0.4, top + h - 0.03, 0.2]], 0.008, { seg: 4 }); b.lathe(steel, x0 + 0.39, top + h - 0.07, 0.19, [[0, 0], [0.045, 0.02], [0.05, 0.045]], 8);
}

function hotteok(b) {
  const { top, d } = cart(b, { roof: '#c98a35', stripe: '#efe6d2', name: '호떡', wood: 330 });
  if (b.far) { b.box(warm(M.black), 0.25, top, 0.06, 1.1, 0.07, 0.7, { skip: 'y' }); return; }
  // 기름 두른 철판과 노릇한 호떡
  const plate = warm(mat('#2a2523', 0.25, P.metal, { metal: 0.5 }), 0.4), r = random(3);
  slab(b, plate, rounded(1.12, 0.74, 0.08, 4).map(([x, z]) => [x + 0.3, z + 0.05]), top + 0.05, 0.03); b.box(steel, 0.3, top, 0.05, 1.0, 0.05, 0.62, { skip: 'yY' });
  const bread = (k) => warm(mat((x, y, z, nx, ny) => { const t = clamp(0.35 + 0.8 * noise(x * 14 + k, y * 9, z * 14)); return [lerp(0.62, 0.42, t * k), lerp(0.42, 0.2, t * k), lerp(0.2, 0.065, t * k)]; }, 0.5), 0.45);
  for (let i = 0; i < 9; i++) { const x = -0.08 + (i % 4) * 0.25 + (r() - 0.5) * 0.04, z = -0.16 + Math.floor(i / 4) * 0.23, k = [0.4, 1, 0.8, 0.6][i % 4]; b.lathe(bread(k), x, top + 0.08, z, [[0.08, 0], [0.095, 0.014], [0.06, 0.032], [0, 0.03]], 9, { crease: 2 }); }
  b.lathe(steel, 0.68, top + 0.085, 0.27, [[0.085, 0], [0.085, 0.015], [0, 0.015]], 12); b.tube(timberDark, [[0.68, top + 0.1, 0.27], [0.74, top + 0.24, 0.36]], 0.014, { seg: 5, caps: 'e' });
  // 반죽 그릇, 흑설탕과 씨앗, 종이로 싼 호떡
  b.lathe(warm(steel, 0.12), -0.66, top, -0.06, [[0.13, 0], [0.2, 0.09], [0.215, 0.17], [0.2, 0.17], [0.18, 0.11]], 12, { crease: 0.7 }); b.lathe(warm(mat('#e9dfc6', 0.7)), -0.66, top + 0.1, -0.06, [[0.185, 0], [0.13, 0.055], [0, 0.075]], 12, { crease: 2 });
  for (const [x, z, hex] of [[-0.95, 0.24, '#5a3418'], [-0.72, 0.3, '#b98a4a']]) { b.lathe(warm(mat('#d8cdb8', 0.5)), x, top, z, [[0.05, 0], [0.09, 0.055], [0.08, 0.055], [0, 0.04]], 10, { crease: 0.7 }); b.lathe(warm(mat(hex, 0.9)), x, top + 0.04, z, [[0.075, 0], [0, 0.03]], 9); }
  for (let i = 0; i < 4; i++) b.in(at(-0.42 + i * 0.14, top + 0.1, d / 2 - 0.12, 0.2, 1, 1, 1, -0.35), () => { b.put(flat([[[-0.075, -0.1, 0], [0.075, -0.1, 0], [0.085, 0.04, 0], [-0.085, 0.04, 0]], [[0.075, -0.1, -0.012], [-0.075, -0.1, -0.012], [-0.085, 0.04, -0.012], [0.085, 0.04, -0.012]]]), warm(mat('#efe7d3', 0.8))); b.lathe(bread(0.8), 0, 0.03, -0.006, [[0.085, -0.012], [0.09, 0], [0.085, 0.012], [0, 0.014]], 12, { rx: Math.PI / 2 }); });
}

function goguma(b) {
  const { top } = cart(b, { roof: '#5b6b4a', stripe: '#e9e0c9', name: '군고구마', wood: 360 });
  // 장작을 때는 드럼통 화덕: 앞에 서랍 세 개, 뒤에 굴뚝
  const drum = mat(worn('#3a3431', { rust: 0.32, blotch: 0.2, dirt: 0, scale: 2 }), 0.7, P.metal, { metal: 0.3 });
  b.lathe(warm(drum, 0.25), 0.72, top, -0.02, b.far ? [[0.33, 0], [0.33, 0.64], [0, 0.7]] : [[0.34, 0], [0.34, 0.03], [0.32, 0.05], [0.32, 0.32], [0.335, 0.34], [0.32, 0.36], [0.32, 0.62], [0.34, 0.64], [0, 0.7]], b.far ? 7 : 14, { crease: 0.6 });
  b.tube(mat('#4a4644', 0.6, P.metal, { metal: 0.5 }), [[0.86, top + 0.66, -0.2], [0.86, top + 1.02, -0.35], [0.86, 2.5, -0.35]], 0.05, { seg: b.far ? 4 : 8 }); b.lathe(M.steel, 0.86, 2.5, -0.35, [[0.05, 0], [0.09, 0.03], [0, 0.1]], b.far ? 4 : 8);
  if (b.far) return;
  b.box(glow('#ff7a2e', 0.9), 0.72, top + 0.09, 0.293, 0.26, 0.09, 0.012, { skip: 'z' }); for (let i = 0; i < 5; i++) b.box(drum, 0.61 + i * 0.055, top + 0.08, 0.305, 0.014, 0.11, 0.01, { skip: 'z' });
  for (const [x, y] of [[-0.1, 0.42], [0.1, 0.42], [0, 0.53]]) b.in(at(0.72 + x, top + y, 0.27), () => { b.lathe(M.black, 0, 0, 0, [[0.055, 0], [0.055, 0.05], [0, 0.05]], 10, { rx: Math.PI / 2 }); b.lathe(steel, 0, 0, 0.05, [[0.03, 0], [0.012, 0.05], [0, 0.055]], 7, { rx: Math.PI / 2 }); });
  const skin = warm(mat((x, y, z) => { const k = 0.75 + 0.55 * noise(x * 20, y * 20, z * 20); return [0.3 * k, 0.09 * k, 0.085 * k]; }, 0.75), 0.4), flesh = warm(mat('#e8a03a', 0.6), 0.5), r = random(6);
  const potato = (x, y, z, ry, l = 0.17, open = false) => b.in(at(x, y, z, ry, 1, 1, 1, 0, (r() - 0.5) * 0.3), () => { b.put(prolate(l, 0.042), skin); if (open) b.put(prolate(l * 0.72, 0.034, 0.022), flesh); });
  // 바구니 가득 군고구마, 반으로 가른 것, 종이봉투와 저울
  const wicker = warm(mat(worn('#a57f4c', { dirt: 0, blotch: 0.3, scale: 12 }), 0.9, P.rope));
  b.lathe(wicker, -0.12, top, 0.1, [[0.2, 0], [0.27, 0.11], [0.285, 0.13], [0.255, 0.13], [0.22, 0.07]], 12, { crease: 0.8 });
  for (let i = 0; i < 8; i++) { const a = i * 2.4, q = 0.05 + (i % 3) * 0.055; potato(-0.12 + Math.cos(a) * q, top + 0.12 + (i > 5 ? 0.055 : 0), 0.1 + Math.sin(a) * q, a, 0.17 + 0.03 * r()); }
  for (let i = 0; i < 3; i++) potato(-0.7 + i * 0.16, top + 0.04, 0.3, 0.4 + i * 0.3, 0.17, true);
  const bag = warm(mat(worn('#b8925e', { dirt: 0, blotch: 0.1 }), 0.9, P.fabric));
  for (const [x, z, a] of [[-0.98, 0.02, 0.2], [-0.8, -0.18, -0.3]]) b.box(bag, x, top, z, 0.16, 0.24, 0.1, { bevel: 0.012, ry: a, skip: 'y' });
  for (let i = 0; i < 4; i++) b.cyl(mat('#5a4030', 0.9), -0.95 + i * 0.09, 0.3, -0.72, 0.035, 0.4, { seg: 6 });
}
/** 고구마처럼 양 끝이 뾰족한 덩어리 */
function prolate(l, r, lift = 0) {
  const f = [], n = 4, m = 5, p = (i, k) => { const t = i / n, a = (k / m) * TAU, q = r * Math.sin(Math.PI * clamp(0.06 + t * 0.88)) ** 0.7 * (1 + 0.12 * Math.sin(t * 7)); return [(t - 0.5) * l, lift + Math.cos(a) * q, Math.sin(a) * q]; };
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) f.push([p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k)]);
  return flat(f);
}

/** 수레 앞에 놓는 키 작은 탁자와 둥근 의자 두 개 */
function snackTable(b) {
  b.lathe(timber(390, { light: 1.15 }), 0, 0.6, 0, [[0.36, -0.035], [0.38, -0.02], [0.38, 0], [0, 0]], 14, { crease: 0.7 }); b.lathe(bronze, 0, 0, 0, [[0.22, 0], [0.2, 0.03], [0.035, 0.05], [0.03, 0.57]], 10, { crease: 0.6 });
  for (const [x, z] of [[-0.62, 0.12], [0.58, -0.2]]) { b.lathe(timber(395, { light: 1.1 }), x, 0.38, z, [[0.17, -0.04], [0.18, 0], [0, 0.006]], 11, { crease: 0.7 }); for (let i = 0; i < 3; i++) { const a = i * 2.094; b.tube(bronze, [[x + Math.cos(a) * 0.1, 0.35, z + Math.sin(a) * 0.1], [x + Math.cos(a) * 0.17, 0, z + Math.sin(a) * 0.17]], 0.012, { seg: 4 }); } }
  cup(b, 0.12, 0.6, 0.06); cup(b, -0.1, 0.6, -0.1); b.lathe(glow('#ffc98a', 0.9), 0, 0.6, 0, [[0.035, 0], [0.04, 0.07], [0.02, 0.08]], 8);
}

export const STALLS = { 'stall-odeng': odeng, 'stall-hotteok': hotteok, 'stall-goguma': goguma, 'snack-table': snackTable };
