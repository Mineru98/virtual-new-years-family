/** 길가와 항구에 놓는 작은 물건. 앞쪽이 +Z이고 원점은 바닥 가운데이다. */
import { M, P, at, circle, clamp, fabric, glow, lerp, mat, noise, paint, plaster, plastic, prismGeometry, random, worn } from './lib.mjs';
import { text } from './letters.mjs';
import * as F from './fittings.mjs';

const pole = paint('#3f5355', 0.45, { metal: 0.35 });

/** 난간과 산책로에 어울리는 가로등. 등은 +Z쪽으로 뻗는다. */
export const LAMP_LIGHT = [0, 3.72, 0.72];
function lampPost(b) {
  b.box(M.concrete, 0, 0, 0, 0.42, 0.1, 0.42, { bevel: 0.03, skip: 'y' });
  b.lathe(pole, 0, 0.1, 0, [[0.13, 0], [0.13, 0.04], [0.095, 0.08], [0.09, 0.62], [0.105, 0.64], [0.105, 0.7], [0.058, 0.76], [0.042, 3.35]], 9, { crease: 0.6 });
  for (let i = 0; i < 4; i++) b.cyl(M.steel, Math.cos(i * 1.571 + 0.785) * 0.115, 0.13, Math.sin(i * 1.571 + 0.785) * 0.115, 0.014, 0.03, { seg: 5 });
  b.box(pole, 0, 0.32, 0.09, 0.08, 0.2, 0.012, { skip: 'z' });
  b.tube(pole, [[0, 3.4, 0], [0, 3.72, 0.04], [0, 3.94, 0.2], [0, 4.0, 0.45], [0, 3.95, 0.68]], (t) => lerp(0.04, 0.026, t), { seg: 7, caps: 'e' });
  b.tube(pole, [[0, 3.3, 0.02], [0, 3.55, 0.3], [0, 3.94, 0.4]], 0.014, { seg: 4 });
  b.lathe(pole, 0, 3.78, 0.72, [[0.25, 0], [0.235, 0.035], [0.12, 0.13], [0.045, 0.17], [0.04, 0.22], [0, 0.24]], 12, { crease: 0.8 });
  b.lathe(glow('#ffc27c', 1), 0, 3.66, 0.72, [[0, 0], [0.1, 0.03], [0.15, 0.09], [0.15, 0.125]], 10);
  b.lathe(mat('#e9d9ba', 0.6, P.none, { emissive: 0.45, bakeAO: false }), 0, 3.78, 0.72, [[0.13, 0.03], [0.245, 0.0]], 12);
  b.lathe(M.snow, 0, 3.78, 0.72, [[0.215, 0.05], [0.19, 0.095], [0.1, 0.17], [0.045, 0.185]], 10, { crease: 1.5 });
}

/** 전봇대. 전선은 x쪽으로 뻗은 완금의 애자에 걸린다. */
export const WIRE_POINTS = { 'wire-l': [-0.82, 7.4, 0.13], 'wire-r': [0.82, 7.4, 0.13], 'wire-m': [0, 7.4, 0.13], 'wire-c': [0.14, 5.5, 0.18] };
function utilityPole(b) {
  const body = mat(worn('#a59f95', { blotch: 0.12, scale: 0.6, dirtHeight: 1.2 }), 0.92, P.concrete), iron = M.zinc;
  b.cyl(body, 0, 0, 0, 0.17, 8.0, { r1: 0.1, seg: 10 });
  for (let i = 0; i < 6; i++) b.cyl(paint(i % 2 ? '#26282a' : '#bf9a35', 0.6), 0, 0.55 + i * 0.14, 0, 0.1705 - i * 0.0012, 0.14, { r1: 0.1693 - i * 0.0012, seg: 10, caps: '' });
  for (let i = 0; i < 9; i++) { const y = 2.5 + i * 0.42, s = i % 2 ? 1 : -1; b.tube(iron, [[0, y, 0], [s * 0.27, y, 0]], 0.011, { seg: 3 }); }
  const insulator = mat('#cfd0ca', 0.25);
  for (const [y, w] of [[7.25, 1.9], [6.55, 1.5]]) {
    b.box(iron, 0, y - 0.09, 0.13, w, 0.075, 0.075, { skip: '' });
    for (const s of [-1, 1]) b.tube(iron, [[s * w * 0.32, y - 0.06, 0.13], [0, y - 0.42, 0.12]], 0.014, { seg: 3 });
    for (const x of y > 7 ? [-0.82, 0, 0.82] : [-0.62, 0.62]) b.lathe(insulator, x, y - 0.015, 0.13, [[0.03, 0], [0.058, 0.03], [0.03, 0.06], [0.055, 0.09], [0.03, 0.12], [0, 0.17]], 7, { crease: 0.5 });
  }
  // 변압기
  const can = mat((x, y, z) => { const k = 0.82 + 0.25 * noise(x * 4, y * 2, z * 4); return [0.33 * k, 0.35 * k, 0.345 * k]; }, 0.5, P.paint, { metal: 0.2 });
  b.lathe(can, 0, 5.72, -0.42, [[0, 0], [0.2, 0.01], [0.215, 0.05], [0.215, 0.6], [0.23, 0.62], [0.2, 0.68], [0, 0.72]], 10, { crease: 0.8 });
  for (let i = 0; i < 5; i++) { const a = Math.PI + (i - 2) * 0.42; b.box(can, Math.sin(a) * 0.24, 5.82, -0.42 + Math.cos(a) * 0.24, 0.015, 0.42, 0.08, { ry: a, skip: 'z' }); }
  for (const x of [-0.09, 0.09]) b.lathe(insulator, x, 6.4, -0.42, [[0.03, 0], [0.042, 0.03], [0.02, 0.09], [0, 0.12]], 6);
  for (const y of [5.85, 6.2]) b.box(iron, 0, y, -0.16, 0.12, 0.05, 0.2, { skip: 'zZ' });
  for (const s of [-1, 1]) b.tube(M.black, [[s * 0.09, 6.5, -0.42], [s * 0.3, 6.8, -0.2], [s * 0.6, 6.68, 0.13]], 0.01, { seg: 3 });
  // 통신함과 내려오는 관
  b.box(mat('#8d9290', 0.55, P.paint), 0, 1.7, 0.24, 0.26, 0.4, 0.16, { bevel: 0.015 });
  b.tube(M.pvcGrey, [[0.1, 0.02, 0.14], [0.1, 1.72, 0.15], [0.1, 5.5, 0.1]], 0.024, { seg: 4 });
  for (let y = 0.4; y < 5.4; y += 1.25) b.lathe(M.steel, 0, y, 0, [[0.18 - y * 0.006, 0], [0.18 - y * 0.006, 0.03]], 8);
  b.lathe(M.black, 0.14, 5.45, 0.16, [[0.12, 0], [0.12, 0.05]], 9, { rx: Math.PI / 2 }); b.lathe(M.black, 0.14, 5.45, 0.16, [[0.1, 0.05], [0.1, 0]], 9, { rx: Math.PI / 2 });
  // 나무 표지
  b.box(paint('#d6d0c0', 0.6), 0, 2.35, 0.158, 0.18, 0.3, 0.01, { skip: 'z' }); b.box(paint('#3f7387', 0.6), 0, 2.56, 0.164, 0.15, 0.06, 0.006, { skip: 'z' });
}

function streetSign(b) {
  b.cyl(M.concrete, 0, 0, 0, 0.14, 0.06, { seg: 8 });
  b.cyl(M.steel, 0, 0.05, 0, 0.032, 2.45, { seg: 8 });
  b.lathe(M.steel, 0, 2.5, 0, [[0.04, 0], [0.03, 0.03], [0, 0.04]], 7);
  const face = paint('#2f5f7e', 0.4), white = mat('#e6e4da', 0.5);
  for (const s of [1, -1]) b.in(at(0, 0, 0, s > 0 ? 0 : Math.PI), () => {
    b.prism(white, 0, 2.2, 0.034, [[-0.56, -0.15], [0.5, -0.15], [0.64, 0], [0.5, 0.15], [-0.56, 0.15]].map(([x, y]) => [x * s, y]), 0.012, { sides: true });
    b.prism(face, 0, 2.2, 0.046, [[-0.54, -0.13], [0.49, -0.13], [0.61, 0], [0.49, 0.13], [-0.54, 0.13]].map(([x, y]) => [x * s, y]), 0.004, { sides: false });
    text(b, '해돋이길', white, -0.02 * s, 2.125, 0.0515, 0.16, { depth: 0.001, weight: 0.12, gap: 0.2, seg: 9 });
    b.box(mat('#7a5136', 0.5, P.paint), 0, 1.52, 0.034, 0.74, 0.34, 0.012, { bevel: 0.004, skip: 'z' });
    text(b, '해변', white, -0.12, 1.6, 0.0475, 0.17, { depth: 0.001, weight: 0.12, seg: 9 });
    for (let k = 0; k < 2; k++) b.prism(white, 0.2, 1.585 + k * 0.085, 0.047, Array.from({ length: 5 }, (_, i) => [-0.1 + i * 0.05, i % 2 ? 0.035 : 0]).concat(Array.from({ length: 5 }, (_, i) => [0.1 - i * 0.05, (i % 2 ? 0.035 : 0) + 0.03])), 0.001, { sides: false });
    b.prism(mat('#d98a4a', 0.5), 0.2, 1.76, 0.047, circle(0.055, 7, 0, 0, 0, Math.PI), 0.001, { sides: false });
  });
  for (const y of [2.12, 2.27, 1.6, 1.78]) b.box(M.steel, 0, y, 0, 0.09, 0.025, 0.08, { skip: 'zZ' });
}

/** 겨울 화단: 꽃양배추 */
function flowerBox(b) {
  const board = M.wood, w = 1.3, d = 0.42, h = 0.36;
  for (let k = 0; k < 2; k++) for (const s of [1, -1]) b.box(board, 0, 0.04 + k * 0.165, s * (d / 2 - 0.012), w, 0.155, 0.026, { bevel: 0.008 });
  for (const s of [1, -1]) b.box(board, s * (w / 2 - 0.02), 0.04, 0, 0.028, 0.32, d - 0.05, { skip: 'zZ' });
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(M.woodDark, x * (w / 2 - 0.02), 0, z * (d / 2 - 0.02), 0.07, h + 0.03, 0.07, { bevel: 0.008, skip: 'y' });
  b.box(M.soil, 0, h - 0.05, 0, w - 0.06, 0.01, d - 0.06, { skip: 'xXyzZ' });
  const rand = random(4);
  for (let i = 0; i < 7; i++) {
    const x = -0.51 + i * 0.17, z = i % 2 ? 0.075 : -0.075, r = 0.11 + rand() * 0.015, core = i % 3 === 0 ? [0.6, 0.55, 0.46] : [0.4, 0.13, 0.26], y = h - 0.045;
    const leaf = (c) => mat(ruffled(c), 0.85, P.leaf);
    // 겉잎과 속잎은 끝이 들쭉날쭉한 접시 모양이다.
    const frill = (m, y0, R, lift, turn, n = 11) => b.patch(m, (u, v) => { const a = u * 6.283185 + turn, wave = Math.round(u * n * 2) % 2 ? 0.84 : 1.08; return [x + Math.sin(a) * R * v * wave, y0 + lift * v * v * (wave > 1 ? 1.25 : 0.55), z + Math.cos(a) * R * v * wave]; }, n * 2, 1, { flip: true });
    frill(leaf([0.13, 0.2, 0.11]), y, r * 1.02, 0.05, i);
    frill(leaf(core), y + 0.022, r * 0.72, 0.045, i + 0.5, 8);
    b.lathe(leaf(core.map((v) => Math.min(1, v * 1.25))), x, y + 0.03, z, [[r * 0.36, 0], [r * 0.27, 0.03], [0, 0.04]], 6, { ry: i, crease: 2 });
  }
  b.snow(-0.35, h - 0.04, 0, 0.5, 0.34, { thick: 0.05, cover: 0.3, cell: 0.16, seed: 4, edge: 0.06, scale: 3 });
}
const ruffled = (c) => (x, y, z) => { const k = 0.8 + 0.5 * noise(x * 24, y * 24, z * 24); return c.map((v) => v * k); };

function parasolTable(b) {
  const canvas = ['#c9705a', '#ded8c8'].map(fabric), n = 8, R = 1.15, y0 = 1.72, y1 = 2.12;
  b.lathe(M.concrete, 0, 0, 0, [[0.27, 0], [0.27, 0.05], [0.2, 0.09], [0.04, 0.1]], 10);
  b.tube(M.whitePaint, [[0, 0.05, 0], [0, 2.2, 0]], 0.022, { seg: 6, caps: 'e' });
  b.lathe(mat('#e0ddd2', 0.45), 0, 0.63, 0, [[0.4, -0.03], [0.44, -0.02], [0.44, 0.0], [0.43, 0.012], [0.05, 0.008]], 14, { crease: 0.6 });
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; b.tube(M.whitePaint, [[Math.cos(a) * 0.12, 0.62, Math.sin(a) * 0.12], [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36]], 0.016, { seg: 4 }); }
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 6.28318, a1 = ((i + 1) / n) * 6.28318;
    const f = (u, v) => { const p = [Math.sin(a0) * R * v, Math.cos(a0) * R * v], q = [Math.sin(a1) * R * v, Math.cos(a1) * R * v], s = 0.035 * Math.sin(u * Math.PI) * v; return [lerp(p[0], q[0], u) * (1 - s), lerp(y1, y0, v) - s * 0.5 - 0.05 * Math.sin(v * Math.PI) * 0.6, lerp(p[1], q[1], u) * (1 - s)]; };
    b.patch(canvas[i % 2], f, 2, 2, { flip: false, double: true });
    const am = (a0 + a1) / 2, l = 2 * R * Math.sin(Math.PI / n);
    b.in(at(Math.sin(am) * R * Math.cos(Math.PI / n), y0, Math.cos(am) * R * Math.cos(Math.PI / n), am), () => b.prism(canvas[i % 2], 0, 0, 0, [[-l / 2, 0], [-l / 2, -0.1], [-l / 4, -0.15], [l / 4, -0.15], [l / 2, -0.1], [l / 2, 0]], 0.003, { sides: false, back: true }));
    b.tube(M.whitePaint, [[0, 1.55, 0], [Math.sin(a0) * R * 0.55, lerp(y1, y0, 0.55) - 0.04, Math.cos(a0) * R * 0.55]], 0.008, { seg: 3 });
  }
  b.lathe(M.whitePaint, 0, 2.12, 0, [[0.05, 0], [0.03, 0.05], [0.012, 0.1], [0, 0.11]], 6);
  F.stool(b, 0.72, 0.15, '#4a748c'); F.stool(b, -0.42, 0.62, '#a84b3c'); F.stool(b, -0.35, -0.66, '#4a748c');
  b.lathe(mat('#b8a06a', 0.4, P.none, { metal: 0.5 }), 0.12, 0.64, 0.14, [[0.07, 0], [0.09, 0.05], [0.08, 0.08], [0, 0.1]], 8); b.cyl(mat('#e8e4d8', 0.4), -0.15, 0.64, 0.16, 0.03, 0.06, { r1: 0.036, seg: 7 });
}

function crates(b) {
  const foam = mat('#d9dcd9', 0.85), lid = (x, y, z, ry) => b.in(at(x, y, z, ry), () => { b.box(foam, 0, 0, 0, 0.56, 0.2, 0.4, { bevel: 0.02, skip: 'y' }); b.box(foam, 0, 0.205, 0, 0.59, 0.05, 0.43, { bevel: 0.018 }); b.box(plastic('#5f8fa6'), 0.12, 0.0, 0, 0.045, 0.262, 0.437, { skip: 'y' }); });
  F.crate(b, -0.62, 0, 0, '#4d7a86', { ry: 0.05 }); F.crate(b, -0.62, 0.28, 0.01, '#4d7a86', { ry: -0.06 }); F.crate(b, -0.6, 0.56, 0, '#ab8f3d', { ry: 0.12, fill: (q, w, d, h) => q.box(mat('#c4d3da', 0.3, P.ice), 0, h - 0.07, 0, w - 0.05, 0.01, d - 0.05, { skip: 'xXyzZ' }) });
  F.crate(b, 0.02, 0, 0.06, '#a8553d', { ry: -0.12 });
  lid(0.0, 0.29, 0.05, 0.1); lid(0.68, 0, -0.03, -0.08); lid(0.69, 0.262, -0.02, 0.05); lid(0.64, 0.524, 0, -0.16);
  F.ropeCoil(b, 0.2, 0, 0.52, 0.17, 2); F.bucket(b, -0.3, 0.5, 0.17, 0.25, plastic('#c9672f'));
}

function netPile(b) {
  const net = mat((x, y, z) => { const k = 0.55 + 0.8 * noise(x * 6, y * 9, z * 6), t = noise(x * 1.6 + 3, 1, z * 1.6); return [lerp(0.055, 0.12, t) * k, lerp(0.17, 0.2, t) * k, lerp(0.15, 0.1, t) * k]; }, 0.95, P.fabric);
  const f = (u, v) => { const a = u * 6.283185, w = Math.min(1, v), r = lerp(1, 0.0, w), fold = (0.13 * Math.sin(a * 7 + w * 9) + 0.07 * Math.sin(a * 3 - w * 6)) * (1 - w * 0.6) + 0.2 * (noise(Math.cos(a) * 2 + 4, w * 3, Math.sin(a) * 2 + 4) - 0.5); const R = r * (1 + fold); return [Math.sin(a) * R * 1.05, 0.55 * smoothTop(w) * (0.78 + 0.42 * noise(Math.cos(a) * 1.8 + 2, w * 3, Math.sin(a) * 1.8 + 9)), Math.cos(a) * R * 0.78]; };
  b.patch(net, f, 21, 6, {});
  const line = Array.from({ length: 13 }, (_, i) => { const a = i * 0.78 + 0.3, w = 0.12 + i * 0.055, p = f((a / 6.283185) % 1, w); return [p[0] * 1.02, p[1] + 0.03, p[2] * 1.02]; });
  b.tube(mat('#b09a5e', 0.95, P.rope), line, 0.013, { seg: 3 });
  const color = ['#c9672f', '#d3a63c'];
  line.slice(0, -1).forEach((p, i) => { const q = line[i + 1], m = p.map((v, k) => (v + q[k]) / 2), l = Math.atan2(q[0] - p[0], q[2] - p[2]); b.lathe(mat(color[i % 2], 0.6), m[0], m[1] + 0.015, m[2], [[0.012, -0.075], [0.045, -0.035], [0.045, 0.035], [0.012, 0.075]], 6, { rx: Math.PI / 2, ry: l, crease: 2 }); });
  F.buoy(b, 0.95, 0.17, 0.5, 0.17, '#c9672f', { rz: 0.4 }); F.buoy(b, 1.12, 0.14, 0.2, 0.14, '#d8d2c2', { rz: 1 });
}
const smoothTop = (w) => Math.sin((Math.min(1, w * 1.25) * Math.PI) / 2) * (1 - 0.12 * Math.max(0, w - 0.8) * 5);

/** 오징어와 생선을 말리는 덕장 */
function dryingRack(b) {
  const w = 3.6, wood = M.woodGrey, rand = random(12);
  for (const x of [-w / 2, 0, w / 2]) { for (const s of [-1, 1]) b.tube(wood, [[x + 0.02 * s, 0, s * 0.62], [x, 1.85, -s * 0.06]], 0.032, { seg: 5, caps: 'e' }); b.tube(wood, [[x + 0.04, 0.75, -0.4], [x + 0.04, 0.75, 0.4]], 0.022, { seg: 4 }); }
  const bars = [[1.74, 0, 0.03], [1.3, 0.28, 0.024], [1.3, -0.28, 0.024]];
  for (const [y, z, r] of bars) b.tube(wood, [[-w / 2 - 0.2, y, z], [w / 2 + 0.2, y + 0.015, z]], r, { seg: 5, caps: 'se' });
  const squid = [[0, 0], [0.13, -0.09], [0.095, -0.1], [0.09, -0.36], [0.05, -0.4], [0.085, -0.6], [0.03, -0.5], [0, -0.63], [-0.03, -0.5], [-0.085, -0.6], [-0.05, -0.4], [-0.09, -0.36], [-0.095, -0.1], [-0.13, -0.09]];
  const skin = mat((x, y, z) => { const k = 0.82 + 0.4 * noise(x * 9, y * 14, z * 9), t = noise(x * 5, y * 6, 2); return [0.6 * k, lerp(0.36, 0.44, t) * k, lerp(0.24, 0.32, t) * k]; }, 0.55, P.none, { emissive: 0.03 });
  bars.forEach(([y, z], k) => { const n = k ? 11 : 12; for (let i = 0; i < n; i++) { if (rand() < 0.08) continue; const x = lerp(-w / 2 + 0.16, w / 2 - 0.16, i / (n - 1)) + (rand() - 0.5) * 0.05; if (k < 2 || i % 4) b.prism(skin, x, y - 0.0, z + 0.035, squid.map((p) => p.map((v) => v * (0.92 + rand() * 0.02))), 0, { sides: false, back: true, rx: (rand() - 0.5) * 0.16, ry: (rand() - 0.5) * 0.5 }); } });
  for (let i = 0; i < 5; i++) { const x = -w / 2 + 0.35 + i * 0.72; b.tube(mat('#b09a5e', 0.95, P.rope), [[x, 1.8, 0], [x + 0.03, 1.72, 0.05]], 0.01, { seg: 3 }); }
  b.box(M.woodGrey, 1.25, 0, 0.1, 0.5, 0.3, 0.36, { bevel: 0.012, skip: 'y' }); F.bucket(b, 0.75, 0.15, 0.2, 0.17, M.rubberBasin);
  b.snow(-0.9, 0, 0.05, 1.3, 0.9, { thick: 0.07, cover: 0.42, cell: 0.24, seed: 7, edge: 0.2, scale: 1.4 });
}

/** 마을 버스 정류장. 벽돌로 쌓고 흰 칠을 한 작은 쉼터 */
function busStop(b) {
  const W = 3.2, D = 1.5, H = 2.25, t = 0.16, wall = plaster('#dcd8cc', { blotch: 0.12 }), inner = plaster('#cfcabb', { dirt: 0.3 }), blue = mat(worn('#5f8fa3', { dirt: 0.4, blotch: 0.12 }), 0.85, P.plaster);
  const hole = { x: 0, y: 0.95, w: 0.62, h: 0.75, r: t };
  b.box(M.concrete, 0, 0, 0.12, W + 0.3, 0.12, D + 0.55, { bevel: 0.025, skip: 'y', maxEdge: 1.8 });
  const o = { lines: [], step: 1.8, band: 0.12 };
  b.side('back', D / 2, () => b.wall(wall, W, H, [], o), 0, 0.1); b.side('front', -D / 2 + t, () => b.wall(inner, W - 2 * t, H, [], { ...o, lines: [0.35, H - 0.25] }), 0, 0.1);
  for (const s of [-1, 1]) {
    b.side(s > 0 ? 'right' : 'left', W / 2, () => b.wall(wall, D, H, [hole], o), 0, 0.1);
    b.side(s > 0 ? 'left' : 'right', -W / 2 + t, () => b.wall(inner, D, H, [{ ...hole, r: 0.001 }], o), 0, 0.1);
    b.box(wall, s * (W / 2 - t / 2), 0.1, D / 2 - 0.001, t, H, 0.002, { skip: 'xXyYz' });
    b.side(s > 0 ? 'right' : 'left', W / 2, () => { F.frame(b, M.wood, 0, 1.05 - 0.03, -t / 2 - 0.02, 0.68, 0.81, 0.045, t / 2 + 0.04); b.box(blue, 0, 0.12, 0.004, D, 0.5, 0.008, { skip: 'xXyzZ' }); b.box(blue, 0, 0.12, 0.004, D, 0.5, 0.008, { skip: 'xXyz' }); });
  }
  b.side('back', D / 2, () => b.box(blue, 0, 0.12, 0.004, W, 0.5, 0.008, { skip: 'xXyz', maxEdge: 1.7 }));
  // 지붕
  const tile = mat(worn('#7a4a3c', { dirt: 0, blotch: 0.22, scale: 2.4 }), 0.75, P.plaster), y0 = H + 0.02, y1 = H + 0.62, z1 = D / 2 + 0.34, x1 = W / 2 + 0.28;
  for (const s of [1, -1]) {
    const n = Math.round((2 * x1) / 0.24);
    b.patch(tile, (u, v) => [lerp(-x1, x1, u), lerp(y0, y1, v) + 0.03 * Math.sin(u * n * 6.283185 + 0.6), s * lerp(z1, 0, v)], n * 3, 1, { flip: s < 0 });
    b.patch(M.wood, (u, v) => [lerp(-x1, x1, u), lerp(y0, y1, v) - 0.05, s * lerp(z1, 0, v)], 2, 1, { flip: s > 0 });
    b.box(M.woodDark, 0, y0 - 0.09, s * (z1 - 0.02), x1 * 2, 0.09, 0.035);
  }
  for (const s of ['left', 'right']) b.side(s, W / 2, () => { b.prism(wall, 0, 0, 0, [[-D / 2, H + 0.1], [D / 2, H + 0.1], [D / 2 - 0.05, H + 0.16], [0, y1 - 0.06], [-D / 2 + 0.05, H + 0.16]], 0, { sides: false }); b.prism(M.woodDark, 0, 0, 0.24, [[-z1, y0 - 0.09], [0, y1 - 0.1], [z1, y0 - 0.09], [z1, y0 + 0.02], [0, y1 + 0.03], [-z1, y0 + 0.02]], 0.035, { back: true }); });
  b.tube(tile, [[-x1 - 0.02, y1 + 0.02, 0], [x1 + 0.02, y1 + 0.02, 0]], 0.075, { seg: 6, caps: 'se' });
  const a = Math.atan2(y1 - y0, z1);
  b.in(at(0, (y0 + y1) / 2 + 0.02, -z1 / 2, 0, 1, 1, 1, -a), () => b.snow(-0.2, 0, 0, 3.2, 1.15, { thick: 0.09, cover: 0.36, cell: 0.27, seed: 5, edge: 0.18, scale: 1 })); b.in(at(0, (y0 + y1) / 2 + 0.02, z1 / 2, 0, 1, 1, 1, a), () => b.snow(0.5, 0, 0, 2.4, 1.1, { thick: 0.07, cover: 0.48, cell: 0.27, seed: 8, edge: 0.18, scale: 1.1 }));
  // 이름판
  b.box(M.woodDark, 0, H - 0.2, D / 2 - 0.05, W - 0.1, 0.16, 0.13, { bevel: 0.012 });
  b.in(at(0, y0 + 0.06, z1 - 0.06), () => {
    for (const x of [-0.95, 0.95]) b.box(M.iron, x, -0.12, -0.03, 0.05, 0.3, 0.04, { skip: 'yY' });
    b.box(mat(worn('#e4ddca', { dirt: 0, blotch: 0.08 }), 0.6, P.paint), 0, 0, 0, 2.5, 0.44, 0.06, { bevel: 0.014 });
    text(b, '해돋이해변', mat('#2f5f78', 0.5, P.paint, { emissive: 0.1 }), 0.17, 0.085, 0.03, 0.28, { depth: 0.02, weight: 0.135, gap: 0.2, seg: 10 });
    b.prism(paint('#d0733f', 0.5, { emissive: 0.1 }), -1.03, 0.2, 0.031, circle(0.1, 9, 0, 0, 0, Math.PI), 0.01, { sides: false });
    for (let k = 0; k < 2; k++) b.box(paint('#5f8fa3'), -1.03, 0.15 - k * 0.045, 0.034, 0.24 - k * 0.08, 0.02, 0.008, { skip: 'z' });
  });
  // 긴 의자, 시간표, 전등
  for (let i = 0; i < 3; i++) b.box(M.wood, 0, 0.5, -D / 2 + t + 0.1 + i * 0.13, W - 2 * t - 0.1, 0.035, 0.12, { skip: 'xXy' });
  for (const x of [-1.1, 0, 1.1]) b.box(M.concrete, x, 0.12, -D / 2 + t + 0.22, 0.1, 0.38, 0.34, { skip: 'yYz' });
  b.box(M.wood, 0.75, 1.15, -D / 2 + t + 0.02, 0.62, 0.72, 0.03, { bevel: 0.008, skip: 'z' }); b.box(M.paper, 0.75, 1.19, -D / 2 + t + 0.037, 0.54, 0.64, 0.004, { skip: 'z' });
  for (let i = 0; i < 5; i++) b.box(paint(i ? '#6a7478' : '#b5553c', 0.9), 0.75 - (i ? 0.04 : 0), 1.7 - i * 0.11, -D / 2 + t + 0.041, i ? 0.36 : 0.44, 0.035, 0.002, { skip: 'z' });
  b.lathe(glow('#ffcd8f', 0.9), 0, H - 0.05, -0.05, [[0, 0], [0.09, 0.03], [0.1, 0.08]], 8);
  // 표지판
  b.in(at(W / 2 + 0.45, 0, D / 2 + 0.05), () => { b.cyl(M.concrete, 0, 0, 0, 0.16, 0.07, { seg: 8 }); b.cyl(M.steel, 0, 0.06, 0, 0.025, 2.25, { seg: 6 }); for (const s of [1, -1]) b.in(at(0, 2.22, 0, s > 0 ? 0 : Math.PI), () => { b.prism(paint('#2f5f7e', 0.45), 0, 0, 0.012, circle(0.23, 14), 0.014); b.prism(mat('#e6e4da', 0.5), 0, 0, 0.026, circle(0.2, 14), 0.001, { sides: false, }); b.prism(paint('#2f5f7e', 0.45), 0, 0, 0.028, [[-0.13, -0.07], [0.13, -0.07], [0.13, 0.05], [0.09, 0.09], [-0.13, 0.09]], 0.001, { sides: false }); for (let k = 0; k < 3; k++) b.box(mat('#e6e4da', 0.5), -0.08 + k * 0.075, 0.0, 0.03, 0.055, 0.055, 0.001, { skip: 'xXyYz' }); for (const q of [-0.07, 0.07]) b.prism(paint('#22282b'), q, -0.075, 0.03, circle(0.027, 7), 0.001, { sides: false }); }); });
}

/** 길이 2 m의 도로 가드레일. x 방향으로 이어 붙인다. 도로 쪽이 +Z이다. */
function guardrail(b) {
  const steel = mat(worn('#a3a8a9', { dirt: 0.25, blotch: 0.1, dirtHeight: 0.6 }), 0.45, P.metal, { metal: 0.6 });
  const shape = [[0.045, 0.72], [0.085, 0.69], [0.085, 0.63], [0.03, 0.6], [0.03, 0.55], [0.085, 0.52], [0.085, 0.46], [0.045, 0.43]];
  const f = (u, v) => { const t = v * (shape.length - 1), i = Math.min(shape.length - 2, Math.floor(t + 1e-6)), k = t - i; return [lerp(-1, 1, u), lerp(shape[i][1], shape[i + 1][1], k), lerp(shape[i][0], shape[i + 1][0], k)]; };
  b.patch(steel, f, 1, 7, { flip: true, double: true });
  b.cyl(steel, 0, 0, -0.06, 0.058, 0.78, { seg: 8 }); b.lathe(steel, 0, 0.78, -0.06, [[0.062, 0], [0, 0.03]], 8);
  b.box(steel, 0, 0.5, 0, 0.09, 0.15, 0.09, { skip: 'zZ' });
  b.box(mat('#d98a35', 0.35, P.none, { emissive: 0.15 }), 0, 0.74, -0.01, 0.1, 0.07, 0.02, { skip: 'z' }); b.box(M.steel, 0, 0.55, 0.036, 0.03, 0.03, 0.012, { skip: 'z' });
}

/** 길이 2 m의 산책로 난간. x 방향으로 이어 붙인다. 바다 쪽이 +Z이다. */
function railPost(b) {
  const white = paint('#d5d6cf', 0.45), teal = paint('#4f7f8a', 0.45);
  b.box(M.concrete, 0, 0, 0, 0.26, 0.05, 0.26, { bevel: 0.015, skip: 'y' });
  b.box(white, 0, 0.05, 0, 0.1, 0.83, 0.1, { bevel: 0.014, skip: 'yY' }); b.lathe(teal, 0, 0.93, 0, [[0.08, -0.05], [0.08, -0.02], [0.045, 0.0], [0.055, 0.04], [0, 0.085]], 8, { crease: 0.8 });
  b.box(M.wood, 0, 0.78, 0, 2, 0.05, 0.1, { bevel: 0.014, skip: 'xX' });
  for (const y of [0.22, 0.41, 0.6]) b.tube(teal, [[-1, y, 0], [1, y, 0]], 0.014, { seg: 5 });
  b.prism(teal, -0.5, 0.5, -0.005, circle(0.13, 12), 0.01, { holes: [circle(0.105, 12)], back: true, sides: false }); b.prism(paint('#d08a55', 0.5), -0.5, 0.5, -0.004, circle(0.07, 7, 0, -0.01, 0, Math.PI), 0.008, { back: true, sides: false });
}

/** 산책로에서 모래밭으로 내려가는 계단. 원점은 첫 단 앞의 땅이고 +Z쪽 2.9 m 앞까지 1 m 내려간다. 모래 언덕의 비탈에 맞춘 기울기이다. */
function stairsBeach(b) {
  const n = 8, rise = 0.14, run = 0.36, w = 2.4, top = 0.17, c = mat(worn('#aaa398', { blotch: 0.16, dirt: 0 }), 0.93, P.concrete), l = n * run, drop = n * rise;
  b.box(c, 0, top - 0.4, -0.6, w, 0.4, 1.2, { skip: 'yz', maxEdge: 1.4 });
  for (let i = 0; i < n; i++) {
    const y = top - (i + 1) * rise;
    b.box(c, 0, y - 0.25, run * (i + 0.5), w, 0.25, run + 0.02, { bevel: 0.014, skip: 'yzxX', maxEdge: 1.3 });
    b.box(mat('#9a8650', 0.8), 0, y, run * (i + 1) - 0.045, w - 0.3, 0.005, 0.045, { skip: 'yxXz' });
  }
  for (const s of [-1, 1]) b.prism(c, s * (w / 2 + 0.11) - 0.11, 0, 0, [[1.15, top + 0.1], [0.05, top + 0.1], [-l, top - drop + 0.14], [-l - 0.12, top - drop + 0.02], [-l - 0.12, top - drop - 0.5], [1.15, -0.4]], 0.22, { ry: Math.PI / 2, back: true });
  F.railing(b, [[-w / 2 - 0.11, top + 0.1, -1.0], [-w / 2 - 0.11, top + 0.1, 0], [-w / 2 - 0.11, top - drop + 0.14, l]], { h: 0.8, material: paint('#4f7f8a', 0.45), gap: 0, mid: 1, post: 1.4 });
  // 아래쪽 단에 쓸려 온 모래
  const sand = mat((x, y, z) => { const k = 0.85 + 0.3 * noise(x * 3, 0, z * 3); return [0.47 * k, 0.39 * k, 0.28 * k]; }, 1);
  b.put(prismGeometry([[-w / 2, 0], [w / 2, 0], [w / 2, 0.3], [0.5, 0.2], [-0.3, 0.42], [-w / 2, 0.62]], 0, { sides: false }), sand, 0, top - drop + 0.01, l, { rx: -Math.PI / 2 - 0.2 });
}

/** 흰 비닐로 감은 볏짚 뭉치. 축은 x이다. */
function hayBale(b) {
  const r = 0.58, w = 1.12, seg = 16;
  const wrap = mat((x, y, z) => { const k = 0.8 + 0.16 * noise(x * 14, y * 2, z * 2) + 0.08 * noise(x * 3, y * 3, z * 3), d = clamp(y / 0.35); return [0.7 * k * lerp(0.72, 1, d), 0.71 * k * lerp(0.69, 1, d), 0.7 * k * lerp(0.62, 1, d)]; }, 0.32, P.none);
  const f = (u, v) => { const a = u * 6.283185, t = v * 8, prof = [[0, 0], [0.45, 0.012], [0.86, 0], [0.975, 0.05], [1, 0.16], [1, 0.84], [0.975, 0.95], [0.86, 1], [0, 0.99]], i = Math.min(7, Math.floor(t + 1e-6)), k = t - i, R = lerp(prof[i][0], prof[i + 1][0], k), X = lerp(prof[i][1], prof[i + 1][1], k), wob = 1 + 0.022 * Math.sin(a * 3 + X * 4) + 0.02 * (noise(Math.cos(a) * 3 + 5, X * 4, Math.sin(a) * 3 + 5) - 0.5); let y = Math.cos(a) * r * R * wob; if (y < -r * 0.9) y = -r * 0.9; return [(X - 0.5) * w, y + r * 0.9, Math.sin(a) * r * R * wob * 1.03]; };
  b.patch(wrap, f, seg, 8, {});
  b.snow(0, r * 1.86, 0, 1.0, 0.62, { thick: 0.09, cover: 0.12, cell: 0.16, seed: 6, edge: 0.14 });
}

export const PROPS = {
  'lamp-post': lampPost, 'utility-pole': utilityPole, 'street-sign': streetSign, 'flower-box': flowerBox, 'parasol-table': parasolTable, crates, 'net-pile': netPile, 'drying-rack': dryingRack,
  'bus-stop': busStop, guardrail, 'rail-post': railPost, 'stairs-beach': stairsBeach, 'hay-bale': hayBale,
};
