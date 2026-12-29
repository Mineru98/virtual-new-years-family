/** 제주의 물건: 돌하르방, 방사탑, 정낭, 불턱, 태왁 걸이, 귤 가판대, 밭담, 귤나무, 동백, 야자수, 바람개비(풍력발전기) */
import { M, P, at, lerp, mat, noise, paint, random, smooth, worn } from '../village/lib.mjs';
import { text } from '../village/letters.mjs';
import * as F from '../village/fittings.mjs';
import { taewak } from './houses.mjs';
import { lump, stoneGeometry, straw, wall } from './stone.mjs';

/** 벙거지를 쓰고 배 위에 두 손을 얹은 돌 할아버지. 구멍이 많은 현무암이라 결이 거칠다. */
function hareubang(b) {
  const stone = lump(21, 1.35), dark = lump(21, 0.7);
  b.box(lump(3, 1.1), 0, 0, 0, 1.0, 0.24, 0.86, { bevel: 0.05, skip: 'y' });
  const s = [1, 1, 0.82];
  b.lathe(stone, 0, 0.22, 0, [[0.33, 0], [0.37, 0.12], [0.39, 0.4], [0.37, 0.72], [0.31, 0.9], [0.24, 0.96]], 12, { s, crease: 2 });
  b.lathe(stone, 0, 1.14, 0.01, [[0.2, 0], [0.285, 0.1], [0.3, 0.27], [0.28, 0.44], [0.24, 0.5]], 12, { s: [1, 1, 0.92], crease: 2 });
  b.lathe(stone, 0, 1.56, 0, [[0.27, 0.0], [0.37, 0.02], [0.36, 0.09], [0.27, 0.13], [0.25, 0.26], [0.17, 0.35], [0, 0.38]], 12, { s: [1, 1, 0.94], crease: 1.2 });
  for (const q of [-1, 1]) {
    // 왕방울 눈과 귀
    b.put(stoneGeometry(0.088, 0.088, 0.06, 2, 8), stone, q * 0.115, 1.43, 0.235); b.lathe(dark, q * 0.115, 1.43, 0.285, [[0.045, 0], [0, 0.012]], 8, { rx: Math.PI / 2 });
    b.box(stone, q * 0.29, 1.3, 0, 0.05, 0.24, 0.12, { bevel: 0.02 });
    // 어깨에서 내려와 배 위에 얹은 팔
    b.tube(stone, [[q * 0.33, 1.02, 0], [q * 0.41, 0.86, 0.06], [q * 0.36, 0.72, 0.2]], 0.085, { seg: 6 });
  }
  b.tube(stone, [[0.36, 0.74, 0.2], [0.2, 0.86, 0.31], [-0.06, 0.88, 0.35]], 0.072, { seg: 6, caps: 'e' }); b.tube(stone, [[-0.36, 0.7, 0.2], [-0.2, 0.62, 0.31], [0.08, 0.6, 0.35]], 0.072, { seg: 6, caps: 'e' });
  for (const [x, y, d] of [[-0.12, 0.88, -1], [0.14, 0.6, 1]]) for (let i = 0; i < 4; i++) b.tube(stone, [[x, y + 0.055 - i * 0.036, 0.36], [x + d * 0.1, y + 0.05 - i * 0.034, 0.345]], 0.018, { seg: 4, caps: 'e' });
  b.put(stoneGeometry(0.07, 0.13, 0.08, 6, 7), stone, 0, 1.36, 0.28);
  b.box(dark, 0, 1.2, 0.262, 0.16, 0.018, 0.02, { skip: 'z' });
}

/** 마을의 액운을 막으려고 쌓은 돌탑. 꼭대기에 돌 하나를 세운다. */
function bangsatap(b) {
  const rand = random(5), stone = [lump(31, 1.1), lump(33, 0.85), lump(35, 1.3)];
  b.lathe(lump(30, 0.55), 0, 0, 0, [[1.42, 0], [1.24, 0.9], [0.98, 1.9], [0.82, 2.35], [0, 2.4]], 10, {});
  for (let j = 0; j < 8; j++) {
    const y = 0.14 + j * 0.3, r = lerp(1.44, 0.84, j / 7.5), n = Math.round((r * 6.28) / 0.46);
    for (let i = 0; i < n; i++) { const a = ((i + (j % 2) * 0.5 + rand() * 0.2) / n) * 6.283; b.put(stoneGeometry(0.25 + rand() * 0.05, 0.16 + rand() * 0.03, 0.16, i * 3 + j * 17, 5), stone[(i + j) % 3], Math.sin(a) * r, y + rand() * 0.04, Math.cos(a) * r, { ry: a }); }
  }
  for (let i = 0; i < 6; i++) b.put(stoneGeometry(0.3, 0.13, 0.25, i + 50, 5), stone[i % 3], Math.sin(i * 1.05) * 0.45, 2.43, Math.cos(i * 1.05) * 0.45, { ry: i });
  b.put(stoneGeometry(0.16, 0.42, 0.14, 9, 7), stone[2], 0, 2.82, 0); b.put(stoneGeometry(0.14, 0.13, 0.13, 12, 7), stone[2], 0, 3.24, 0);
}

/** 대문 대신 걸쳐 두는 나무 세 개. 모두 내려 두면 집에 사람이 있다는 뜻이다. */
function jeongnang(b) {
  const stone = lump(41, 1.15);
  for (const s of [-1, 1]) { b.box(stone, s * 1.5, 0, 0, 0.3, 1.22, 0.42, { bevel: 0.05, skip: 'y', maxEdge: 0.7 }); for (const y of [0.32, 0.62, 0.92]) b.lathe(M.black, s * 1.5 - s * 0.152, y, 0, [[0.075, 0], [0, 0.004]], 8, { rz: s * Math.PI / 2 }); }
  // 한쪽 끝만 걸치고 바닥에 내려 둔다.
  b.tube(M.woodGrey, [[-1.55, 0.32, 0], [1.3, 0.07, 0.26]], 0.055, { seg: 6, caps: 'se' }); b.tube(M.woodGrey, [[-1.55, 0.62, 0], [1.42, 0.07, 0.42]], 0.055, { seg: 6, caps: 'se' }); b.tube(M.woodGrey, [[-1.3, 0.06, 0.62], [1.6, 0.06, 0.6]], 0.055, { seg: 6, caps: 'se' });
}

/** 해녀들이 옷을 갈아입고 불을 쬐던 둥근 돌담 */
export const BULTEOK = { r: 2.5, h: 1.25, open: 0.62 };
function bulteok(b) {
  const { r, h, open } = BULTEOK, n = 13;
  for (let i = 0; i < n; i++) { const a = open + ((6.283 - open * 2) * (i + 0.5)) / n, l = ((6.283 - open * 2) * r) / n + 0.1; b.in(at(Math.sin(a) * r, 0, Math.cos(a) * r, a), () => wall(b, l, h, 0.5, i + 2, { cols: 3, rows: 4 })); }
  const stone = lump(9, 0.9);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; b.put(stoneGeometry(0.15, 0.12, 0.13, i, 5), stone, Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.5); }
  b.cyl(mat('#3a332d', 1), 0, 0.02, 0, 0.42, 0.04, { seg: 10 }); for (let i = 0; i < 5; i++) b.tube(mat(i % 2 ? '#241c18' : '#5a4232', 0.95), [[Math.sin(i * 1.3) * 0.34, 0.05, Math.cos(i * 1.3) * 0.34], [Math.sin(i * 1.3 + 2.7) * 0.12, 0.24, Math.cos(i * 1.3 + 2.7) * 0.12]], 0.04, { seg: 5, caps: 'se' });
  for (const a of [1.6, 2.6, 3.7, 4.7]) b.box(lump(6, 1.25), Math.sin(a) * 1.55, 0, Math.cos(a) * 1.55, 0.7, 0.3, 0.36, { ry: a, bevel: 0.05, skip: 'y' });
}

/** 말리려고 걸어 둔 태왁과 망사리 */
function taewakRack(b) {
  for (const s of [-1, 1]) { for (const q of [-1, 1]) b.tube(M.woodGrey, [[s * 1.35, 0, q * 0.32], [s * 1.3, 1.72, 0]], 0.035, { seg: 5 }); }
  b.tube(M.wood, [[-1.5, 1.68, 0], [1.5, 1.68, 0]], 0.035, { seg: 5, caps: 'se' });
  for (let i = 0; i < 5; i++) taewak(b, -1.05 + i * 0.52, 1.36 - (i % 2) * 0.07, 0.02, 0.17 + (i % 3) * 0.015);
}

/** 길가의 무인 귤 가판대 */
function tangerineStand(b) {
  for (const x of [-0.95, 0.95]) for (const z of [-0.38, 0.38]) b.box(M.wood, x, 0, z, 0.07, z < 0 ? 1.95 : 0.72, 0.07, { skip: 'y' });
  b.box(M.planks, 0, 0.7, 0, 2.0, 0.05, 0.86, { bevel: 0.01 }); b.box(M.planks, 0, 0.3, 0, 1.86, 0.04, 0.72, {});
  b.box(straw, 0, 1.98, 0.05, 2.3, 0.09, 1.2, { rx: 0.2, bevel: 0.03 }); for (const x of [-0.95, 0.95]) b.tube(M.wood, [[x, 0.72, 0.38], [x, 1.86, 0.55]], 0.03, { seg: 4 });
  for (const x of [-0.62, 0, 0.62]) F.crate(b, x, 0.75, 0.05, '#d8a92f', { ry: x * 0.08, h: 0.22, fill: F.fruit('#e8852a', 18, 0.05) });
  F.crate(b, -0.45, 0.34, 0, '#d8a92f', { fill: F.fruit('#e8852a', 12, 0.05) }); F.crate(b, 0.35, 0.34, 0, '#7f8a86', {});
  b.box(paint('#f3ecd9', 0.6), 0, 1.22, -0.33, 1.1, 0.42, 0.03, { bevel: 0.01 }); text(b, '제주 귤', mat('#c8571c', 0.5, P.paint, { emissive: 0.08 }), 0, 1.31, -0.31, 0.25, { depth: 0.012, weight: 0.15, gap: 0.2, seg: 9 });
}

const batdam = (seed) => (b) => wall(b, 2.04, 1.02, 0.4, seed, { cols: 5, rows: 3 });

// ---------------------------------------------------------------- 나무
const leafy = (a, c) => mat((x, y, z, nx, ny) => { const k = 0.62 + 0.75 * noise(x * 7, y * 7, z * 7) + 0.16 * ny, t = noise(x * 2.1 + 4, y * 2, z * 2.1); return a.map((v, i) => lerp(v, c[i], t) * k); }, 0.62, P.leaf);
/** 잎 뭉치의 겉. 울퉁불퉁한 겉면에서 방향 d에 있는 점 */
const skin = ([x, y, z, r], seed, d) => { const k = 0.74 + 0.5 * noise(d[0] * 2.6 + seed * 3, d[1] * 2.6 + 7, d[2] * 2.6 + 7); return [x + d[0] * r * k, y + d[1] * r * 0.86 * k, z + d[2] * r * k]; };
const toward = (a, e) => [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
const clump = (b, m, lump, seed, seg = 8) => b.patch(m, (u, v) => skin(lump, seed, toward(u * 6.2832, (v - 0.5) * Math.PI)), seg, Math.max(3, Math.round(seg * 0.6)));
/** 잎 뭉치의 바깥쪽 겉에만 열매나 꽃을 단다. */
function hang(lumps, seeds, count, rand, put) {
  for (let i = 0; i < count; i++) {
    const k = i % lumps.length, d = toward(i * 2.4 + rand() * 0.5, -0.55 + rand() * 1.35), p = skin(lumps[k], seeds + k, d);
    if (lumps.some(([x, y, z, r], n) => n !== k && Math.hypot(p[0] - x, (p[1] - y) / 0.86, p[2] - z) < r * 0.92)) continue;
    put(p, d);
  }
}
const dot = (b, m, x, y, z, r, seg) => b.lathe(m, x, y - r, z, [[0, 0], [r * 0.95, r * 0.7], [r * 0.95, r * 1.35], [0, r * 2]], seg, { crease: 3 });

/** 겨울에도 푸른 잎 사이로 귤이 주렁주렁 달린 나무 */
function tangerine(b) {
  const m = leafy([0.045, 0.095, 0.028], [0.07, 0.14, 0.035]), fruit = mat('#ee8322', 0.48, P.none, { bakeAO: false }), rand = random(3);
  if (b.far) {
    b.far = 0;
    const one = [0, 1.12, 0, 1.12];
    clump(b, m, one, 1, 6); hang([one], 1, 13, rand, ([x, y, z]) => dot(b, fruit, x, y, z, 0.1, 3)); return;
  }
  b.tube(M.woodDark, [[0, 0, 0], [0.04, 0.35, 0.02], [0.02, 0.8, 0]], 0.07, { seg: 5 });
  const lumps = [[0, 1.38, 0, 0.78], [0.52, 1.02, 0.2, 0.66], [-0.45, 1.05, 0.32, 0.66], [-0.2, 1.0, -0.52, 0.66], [0.38, 1.08, -0.42, 0.6]];
  lumps.forEach((one, i) => clump(b, m, one, i + 1, 8));
  hang(lumps, 1, 60, rand, ([x, y, z]) => dot(b, fruit, x, y, z, 0.066, 5));
}
/** 꽃송이가 통째로 떨어지는 제주의 겨울 동백 */
function camellia(b) {
  const m = leafy([0.028, 0.062, 0.026], [0.045, 0.09, 0.03]), petal = mat('#c51f35', 0.6, P.none, { bakeAO: false }), heart = mat('#f0b93a', 0.6, P.none, { bakeAO: false }), rand = random(8);
  if (b.far) {
    b.far = 0;
    const one = [0, 1.75, 0, 1.3];
    clump(b, m, one, 4, 6); b.tube(M.woodDark, [[0, 0, 0], [0, 0.9, 0]], 0.08, { seg: 3 }); hang([one], 4, 14, rand, ([x, y, z]) => dot(b, petal, x, y, z, 0.1, 3)); return;
  }
  b.tube(M.woodDark, [[0, 0, 0], [0.05, 0.6, 0.03], [0, 1.4, 0]], 0.085, { seg: 5 });
  const lumps = [[0, 2.25, 0, 0.82], [0.5, 1.7, 0.25, 0.8], [-0.52, 1.65, 0.25, 0.78], [-0.05, 1.6, -0.55, 0.8], [0, 1.25, 0.2, 0.72]];
  lumps.forEach((one, i) => clump(b, m, one, i + 11, 8));
  hang(lumps, 11, 40, rand, ([x, y, z], n) => {
    for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.4; dot(b, petal, x + n[2] * Math.cos(a) * 0.052, y + Math.sin(a) * 0.052, z - n[0] * Math.cos(a) * 0.052, 0.054, 4); }
    dot(b, heart, x + n[0] * 0.045, y + n[1] * 0.04, z + n[2] * 0.045, 0.028, 3);
  });
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.5 + rand() * 0.9; b.lathe(petal, Math.sin(a) * r, 0.01, Math.cos(a) * r, [[0.075, 0], [0.05, 0.03], [0, 0.02]], 5); }
}
/** 바닷가 길의 워싱턴야자 */
function palm(b) {
  const bark = mat(worn('#7c6c58', { dirt: 0.2, blotch: 0.22, scale: 4 }), 0.95, P.rope), m = mat((x, y, z) => { const k = 0.7 + 0.5 * noise(x * 3, y * 3, z * 3); return [0.09 * k, 0.15 * k, 0.05 * k]; }, 0.7, P.leaf), old = mat('#7d6a45', 0.95, P.rope), far = b.far > 0;
  b.far = 0;
  const lean = (y) => 0.3 * Math.sin((y / 7.4) * 1.5);
  b.tube(bark, [0, 0.4, 2.4, 4.8, 7.2].map((y) => [lean(y), y, 0]), (t) => 0.23 - 0.09 * t ** 0.6, { seg: far ? 4 : 7 });
  const x0 = lean(7.2), n = far ? 8 : 17, rand = random(12);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, up = lerp(1.15, -0.55, i / n), l = 1.75 + rand() * 0.5, c = Math.cos(a), s = Math.sin(a);
    // 부채처럼 펴진 잎: 끝이 갈라져 처진다.
    b.patch(i > n * 0.8 ? old : m, (u, v) => { const w = (u - 0.5) * 2, r = l * v, drop = 0.62 * v * v * (1.1 - up * 0.5), out = r * Math.cos(up), wide = 0.62 * Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.62) * l * 0.62 * w, droop = Math.abs(w) * 0.28 * v; return [x0 + s * out + c * wide, 7.2 + r * Math.sin(up) - drop - droop, c * out - s * wide]; }, far ? 2 : 4, far ? 2 : 4, { double: true });
  }
  if (!far) b.lathe(old, x0, 6.25, 0, [[0.16, 0], [0.34, 0.45], [0.2, 1.0]], 8, { crease: 2 });
}

/** 바람개비. 날개는 바람에 따라 따로 돌린다. */
export const TURBINE = { hub: 38, out: 3.1, blade: 20 };
const shell = mat('#dfe2e2', 0.45, P.paint);
function turbine(b) {
  const { hub, out } = TURBINE, far = b.far > 0;
  b.far = 0;
  b.lathe(shell, 0, -1, 0, [[1.5, 0], [1.42, 6], [1.0, hub - 6], [0.86, hub - 1]], far ? 6 : 14, { crease: 2 });
  b.box(shell, 0, hub - 1, -0.6, 1.9, 2.1, 5.4, { bevel: far ? 0 : 0.35 });
  b.lathe(shell, 0, hub, out - 1.0, [[1.0, 0], [0.95, 0.7], [0.55, 1.35], [0, 1.6]], far ? 6 : 12, { rx: Math.PI / 2, crease: 2 });
  if (!far) { b.box(paint('#6f7f83'), 0, -0.2, 1.36, 0.9, 2.3, 0.2, { bevel: 0.03 }); b.lathe(M.concrete, 0, -0.6, 0, [[2.6, 0], [2.6, 0.7], [0, 0.72]], 14); }
}
function rotor(b) {
  const { blade } = TURBINE, n = b.far ? 3 : 7;
  b.far = 0;
  for (let k = 0; k < 3; k++) b.in(at(0, 0, 0, 0, 1, 1, 1, 0, (k * Math.PI * 2) / 3), () => {
    // 뿌리는 두툼하고 끝으로 갈수록 가늘고 비틀린다.
    const f = (side) => (u, v) => { const y = 0.6 + (blade - 0.6) * v, c = (v < 0.16 ? lerp(0.5, 1.15, smooth(0, 0.16, v)) : lerp(1.15, 0.2, (v - 0.16) / 0.84)) * 1.15, twist = 0.32 * (1 - v), w = (u - 0.32) * c, t = side * 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.3 + 0.02)) * lerp(1, 0.2, v); return [w * Math.cos(twist) - t * Math.sin(twist), y, w * Math.sin(twist) + t * Math.cos(twist)]; };
    b.patch(shell, f(1), 2, n, {}); b.patch(shell, f(-1), 2, n, { flip: true });
  });
}

export const THINGS = { hareubang, bangsatap, jeongnang, bulteok, 'taewak-rack': taewakRack, 'tangerine-stand': tangerineStand };
/** 자세한 모습과 멀리서 쓰는 모습을 함께 만드는 심은 것들 */
export const PLANTS = { 'batdam-a': batdam(3), 'batdam-b': batdam(8), tangerine, camellia, palm, turbine, rotor };
