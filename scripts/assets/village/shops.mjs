/** 가게 세 채: 카페, 횟집, 슈퍼. 앞쪽이 +Z이고 원점은 터의 가운데 땅이다. */
import { M, P, at, circle, glow, lerp, mat, paint, plaster, plastic, prismGeometry, random, tone, worn, boxGeometry, fabric, noise } from './lib.mjs';
import { text } from './letters.mjs';
import * as F from './fittings.mjs';

/** 떠오르는 해와 물결 무늬 */
export function sunMark(b, x, y, z, r, sun, sea) {
  b.prism(sun, x, y, z, circle(r, 9, 0, 0, 0, Math.PI), 0.02);
  for (let i = 0; i < 5; i++) { const a = Math.PI * (0.1 + 0.2 * i); b.box(sun, x + Math.cos(a) * r * 1.42, y + Math.sin(a) * r * 1.42 - r * 0.0, z, r * 0.46, r * 0.13, 0.02, { rz: a, skip: 'zxX' }); }
  for (let k = 0; k < 2; k++) b.box(sea, x, y - r * (0.24 + 0.26 * k), z, r * (2.7 - k * 0.8), r * 0.12, 0.02, { skip: 'zxX' });
}

export function cafe(b) {
  const W = 8.4, D = 6, H = 2.85;
  const wall = plaster('#ded5c4'), upper = plaster('#e4ddcf', { base: 2.8, dirt: 0.12 }), cedar = mat(worn('#a06f49', { blotch: 0.2, scale: 2.8, dirt: 0.2 }), 0.72), siding = { ...cedar, pattern: P.wood };
  const dark = paint('#34403d', 0.42, { metal: 0.3 });
  b.in(at(0, 0, -1.35), () => {
    // 1층
    b.box(M.concrete, 0, 0, 0, W + 0.12, 0.3, D + 0.12, { bevel: 0.02, skip: 'y', maxEdge: 2 });
    facade(b, 'front', D / 2, wall, W, H, [
      { x: -1.35, y: 0.42, w: 5.0, h: 1.92, r: 0.2, kind: 'fixed', cols: 4, rows: 2, split: 1.42, lit: 'warm', metal: dark, sill: cedar },
      { x: 2.25, y: 0.3, w: 1.02, h: 2.0, r: 0.24, door: 'glass', lit: 'warm', metal: cedar, sign: true },
      { x: 3.5, y: 1.0, w: 0.66, h: 1.2, r: 0.16, kind: 'case', cols: 1, rows: 2, lit: 'amber', metal: dark, sill: cedar },
    ]);
    F.facade(b, 'right', W / 2, wall, D, H, [
      { x: -1.2, y: 0.95, w: 1.7, h: 1.2, kind: 'case', cols: 2, rows: 2, lit: ['warm', 'soft'], metal: dark, snow: 1, seed: 4 },
    ]);
    F.facade(b, 'left', W / 2, wall, D, H, [
      { x: 0.9, y: 0.95, w: 2.6, h: 1.15, kind: 'fixed', cols: 3, lit: 'warm', metal: dark, snow: 1, seed: 9 },
    ]);
    F.facade(b, 'back', D / 2, wall, W, H, [
      { x: -2.6, y: 0.18, w: 0.95, h: 1.9, door: 'steel', color: '#5c6a63' },
      { x: 0.2, y: 1.2, w: 1.5, h: 0.9, kind: 'slide', lit: ['cool', null], bars: true },
    ]);
    // 간판 띠와 얇은 차양
    b.side('front', D / 2, () => {
      b.box(siding, 0, 2.4, 0.05, W + 0.06, 0.52, 0.1, { bevel: 0.012, skip: 'z' });
      b.box(dark, 0, 2.36, 0.48, W + 0.1, 0.05, 0.94, { bevel: 0.012, maxEdge: 3 });
      for (const x of [-3.2, -1.1, 1.0, 3.2]) b.cyl(glow('#ffd6a0', 1), x, 2.335, 0.62, 0.05, 0.03, { seg: 6, caps: 'b' });
      for (const x of [-4.0, -2.5, 1.9, 4.0]) b.tube(dark, [[x, 2.42, 0.86], [x, 2.9, 0.1]], 0.01, { seg: 3 });
      // 글자는 차양 끝에 세워서 가까이에서도 올려다보인다.
      b.box(dark, -0.05, 2.41, 0.86, 3.5, 0.025, 0.03, { skip: 'yz' });
      text(b, '카페 해돋이', glow('#ffe7bf', 0.8, 0.5), 0.38, 2.435, 0.84, 0.4, { depth: 0.05, side: mat('#b98f5e', 0.6), weight: 0.115, gap: 0.2, seg: 10 });
      sunMark(b, -1.42, 2.56, 0.84, 0.15, glow('#ffb35a', 0.8), mat('#e6d6b6', 0.6));
      b.snow(2.7, 2.41, 0.5, 2.4, 0.66, { thick: 0.05, cover: 0.36, cell: 0.4, seed: 3, edge: 0.2 }); b.snow(-3.2, 2.41, 0.5, 1.5, 0.6, { thick: 0.05, cover: 0.4, cell: 0.4, seed: 4, edge: 0.2 });
      // 문 옆 나무 벽
      for (let i = 0; i < 4; i++) for (const x0 of [1.5, 2.86]) b.box(cedar, x0 + 0.055 + i * 0.075 - 0.02, 0.32, 0.012, 0.068, 2.06, 0.024, { skip: 'yz' });
      F.wallLamp(b, 1.56, 1.75);
    });
    // 2층
    b.in(at(-1.5, 0, -0.35), () => {
      const w = 5.4, d = 5.1, h = 2.45, y = H;
      F.facade(b, 'front', d / 2, upper, w, h, [
        { x: 0.15, y: 0.62, w: 3.9, h: 1.36, r: 0.18, kind: 'fixed', cols: 3, lit: 'soft', metal: dark, sill: cedar },
      ], { y });
      F.facade(b, 'right', w / 2, upper, d, h, [
        { x: -1.1, y: 0.12, w: 0.95, h: 1.9, r: 0.16, door: 'glass', lit: 'soft', metal: cedar },
        { x: 0.9, y: 0.75, w: 1.6, h: 1.1, kind: 'case', cols: 2, lit: ['soft', 'curtain'], metal: dark },
      ], { y });
      F.facade(b, 'left', w / 2, upper, d, h, [{ x: 0.6, y: 0.75, w: 1.5, h: 1.1, kind: 'case', cols: 2, lit: ['curtain', null], metal: dark, snow: 1, seed: 7 }], { y });
      F.facade(b, 'back', d / 2, upper, w, h, [{ x: 0.9, y: 0.8, w: 1.4, h: 1.0, kind: 'slide', lit: [null, 'amber'] }], { y });
      F.flatRoof(b, w, d, y + h, { rise: 0.28, wallMat: upper, coping: dark });
      b.snow(-0.4, y + h, -0.3, w - 0.6, d - 0.5, { thick: 0.1, cover: 0.42, cell: 0.6, seed: 5 });
      b.side('left', w / 2, () => F.downpipe(b, 2.2, y + h + 0.05, { bottom: 0.25 }), 0);
      // 난로 연통
      b.cyl(M.zinc, -1.7, y + h, -1.5, 0.11, 1.0, { seg: 9 });
      b.lathe(M.iron, -1.7, y + h + 1.0, -1.5, [[0.09, 0], [0.09, 0.1], [0.2, 0.12], [0.03, 0.24], [0, 0.24]], 9);
      F.acUnit(b, 1.4, y + h + 0.12, { bracket: false, pipe: 0 });
    });
    // 옥상 마루
    const deck = mat(worn('#9c7753', { blotch: 0.2, scale: 2, dirt: 0 }), 0.8, P.wood);
    b.put(boxGeometry(W + 0.1, 0.1, D + 0.1, { bevel: 0.02 }), M.concrete, 0, H - 0.04, 0, { maxEdge: 2 });
    b.box(deck, 2.72, H + 0.06, 0, 2.8, 0.035, 5.95, { skip: 'yx', maxEdge: 2 });
    F.railing(b, [[1.35, H + 0.06, 2.86], [4.08, H + 0.06, 2.86], [4.08, H + 0.06, -2.86], [1.35, H + 0.06, -2.86]], { h: 0.82, material: dark, gap: 0, mid: 2, post: 1.45 });
    for (const [x, z] of [[1.42, 2.8], [4.02, 2.8], [4.02, -0.1]]) b.cyl(cedar, x, H + 0.06, z, 0.035, 2.05, { seg: 6, r1: 0.028 });
    const top = H + 2.05;
    F.stringLights(b, [1.42, top, 2.8], [4.02, top, 2.8], 0.16, 4);
    F.stringLights(b, [4.02, top, 2.8], [4.02, top, -0.1], 0.18, 4);
    F.stringLights(b, [4.02, top, -0.1], [1.24, top + 0.1, -0.6], 0.2, 4);
    F.cafeTable(b, 2.85, 1.3, { y: H + 0.09 });
    F.chair(b, 2.25, 1.35, Math.PI / 2, { y: H + 0.09 }); F.chair(b, 3.45, 1.2, -Math.PI / 2 + 0.2, { y: H + 0.09 });
    F.pot(b, 3.75, -2.4, { y: H + 0.09, r: 0.2, h: 0.32, seed: 4 });
    b.snow(2.7, H + 0.09, -1.9, 2.2, 1.6, { thick: 0.06, cover: 0.45, cell: 0.5, seed: 11 });
    b.box(cedar, -1.4, H + 0.06, 2.62, 4.2, 0.24, 0.3, { bevel: 0.015, skip: 'y' });
    for (let i = 0; i < 6; i++) F.shrub(b, -3.1 + i * 0.68, H + 0.24, 2.62, 0.19 + (i % 3) * 0.025, { seed: i + 2, seg: 6 });
    // 옆과 뒤
    b.side('right', W / 2, () => { F.acUnit(b, 0.55, 0.42, { pipe: 1.5 }); F.gasMeter(b, 2.45, 0.9, 1.0); F.downpipe(b, -2.8, H - 0.05); });
    b.side('back', D / 2, () => { F.vent(b, 1.5, 2.25, 0.3); F.flue(b, -1.2, 2.0, 1.4); F.downpipe(b, 3.9, H - 0.05); b.box(M.concrete, -2.6, 0, 0.35, 1.2, 0.18, 0.6, { bevel: 0.02, skip: 'yz' }); F.gooseneck(b, -2.6, 2.3, { reach: 0.3 }); });
    // 테라스
    const T = 2.75, z0 = D / 2 + 0.06, wide = 7.9;
    b.box(deck, 0, 0.25, z0 + T / 2, wide, 0.05, T, { skip: 'xXyzZ', maxEdge: 2 });
    
    b.box(cedar, 0, 0.05, z0 + T + 0.012, wide + 0.02, 0.24, 0.03, { bevel: 0.008, skip: 'yz' });
    for (const s of [-1, 1]) b.box(cedar, s * (wide / 2 + 0.012), 0.05, z0 + T / 2, 0.03, 0.24, T, { bevel: 0.008, skip: 'yz' });
    b.box(cedar, 2.25, 0, z0 + T + 0.22, 1.7, 0.15, 0.4, { bevel: 0.012, skip: 'y' });
    const y = 0.3, end = z0 + T - 0.08;
    F.railing(b, [[1.15, y, end], [-wide / 2 + 0.08, y, end], [-wide / 2 + 0.08, y, z0 + 0.1]], { h: 0.72, material: dark, gap: 0, mid: 2, post: 1.7 });
    F.railing(b, [[3.35, y, end], [wide / 2 - 0.08, y, end], [wide / 2 - 0.08, y, z0 + 0.1]], { h: 0.72, material: dark, gap: 0, mid: 2, post: 1.7 });
    F.cafeTable(b, -2.75, z0 + 1.45, { y }); F.chair(b, -3.35, z0 + 1.5, Math.PI / 2 + 0.15, { y }); F.chair(b, -2.15, z0 + 1.35, -Math.PI / 2 - 0.1, { y });
    F.cafeTable(b, -0.35, z0 + 1.6, { y }); F.chair(b, -0.98, z0 + 1.6, Math.PI / 2, { y }); 
    F.pot(b, 1.48, z0 + 0.35, { y, r: 0.17, h: 0.34, seed: 2, material: M.concreteDark });
    b.snow(-3.3, y, z0 + 2.4, 1.3, 0.5, { thick: 0.05, cover: 0.3, cell: 0.3, seed: 12, edge: 0.12 });
    b.snow(3.45, y, z0 + 2.0, 0.8, 1.2, { thick: 0.05, cover: 0.35, cell: 0.32, seed: 14, edge: 0.12 });
    // 입간판
    b.in(at(0.95, 0, z0 + T + 0.5, 0.25), () => {
      for (const s of [-1, 1]) b.in(at(0, 0, s * 0.14, s > 0 ? 0 : Math.PI, 1, 1, 1, -0.2), () => {
        F.frame(b, cedar, 0, 0, -0.02, 0.5, 0.86, 0.04, 0.03);
        b.box(mat('#2c3532', 0.9), 0, 0.12, -0.015, 0.43, 0.7, 0.02, { skip: 'xXyYz' });
        text(b, '커피', mat('#efe3c8', 0.9), 0, 0.52, 0.006, 0.15, { depth: 0.001, seg: 8 });
        text(b, '라떼', mat('#e3b06c', 0.9), 0, 0.31, 0.006, 0.12, { depth: 0.001, seg: 8 });
      });
    });
  });
}
const facade = F.facade;

/** 물고기 한 마리. 머리가 +x이다. */
function fish(b, x, y, z, l, ry, color, flat = false) {
  const m = mat((X, Y, Z, nx, ny) => { const c = F.tint(color), k = ny < -0.2 ? 1.7 : 0.8 + 0.4 * noise(X * 30, Y * 30, Z * 30); return c.map((v) => Math.min(1, v * k)); }, 0.35, P.none, { emissive: 0.08 });
  b.in(at(x, y, z, ry), () => {
    const prof = [[0, 0], [0.15, 0.18], [0.16, 0.45], [0.03, 0.88]].map(([r, t]) => [r * l, t * l]);
    b.in(at(l / 2, 0, 0, 0, 1, flat ? 0.3 : 1.15, flat ? 1.5 : 0.55), () => b.lathe(m, 0, 0, 0, prof, 5, { rz: Math.PI / 2, crease: 2 }));
    const tail = [[0, 0.02 * l], [-0.17 * l, 0.12 * l], [-0.13 * l, 0], [-0.17 * l, -0.12 * l], [0, -0.02 * l]];
    b.prism(m, -l * 0.36, 0, 0, tail, 0, { sides: false, back: true, rx: flat ? Math.PI / 2 : 0 });
  });
}
function crab(b, x, y, z, s, ry) {
  const m = mat('#c4693d', 0.5, P.none, { emissive: 0.05 });
  b.in(at(x, y, z, ry, s), () => {
    b.lathe(m, 0, 0.03, 0, [[0.05, 0], [0.11, 0.03], [0.08, 0.065], [0, 0.075]], 7, { crease: 2 });
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { const a = -0.6 + i * 0.6; b.tube(m, [[side * 0.09, 0.05, a * 0.12], [side * 0.22, 0.1, a * 0.28], [side * 0.3, 0.0, a * 0.42]], 0.012, { seg: 3 }); }
  });
}
/** 수조. 안쪽을 향한 면만 만들어 어느 쪽에서 보아도 속이 보인다. */
function tank(b, x, y, z, w, h, d, inside) {
  const water = mat((X, Y) => { const t = Math.min(1, Math.max(0, (Y - y) / h)); return [lerp(0.02, 0.1, t), lerp(0.16, 0.42, t), lerp(0.2, 0.46, t)]; }, 0.3, P.none, { emissive: 0.42, bakeAO: false });
  b.in(at(x, y, z), () => {
    const face = (W, H, m = water) => prismGeometry(F.rect(W, H), 0, { sides: false });
    b.put(face(w, h), water, 0, h / 2, -d / 2, { maxEdge: 0.6 });
    b.put(face(d, h), water, -w / 2, h / 2, 0, { ry: Math.PI / 2 });
    b.put(face(d, h), water, w / 2, h / 2, 0, { ry: -Math.PI / 2 });
    b.put(face(w, h), water, 0, h / 2, d / 2, { ry: Math.PI });
    b.put(face(w, d), mat('#8d8c78', 0.9, P.none, { emissive: 0.12 }), 0, 0.012, 0, { rx: -Math.PI / 2 });
    b.put(face(w, d), mat('#8fc4c4', 0.05, P.none, { emissive: 0.12 }), 0, h * 0.88, 0, { rx: -Math.PI / 2 });
    inside();
    for (const s of [-1, 1]) { b.put(prismGeometry(F.rect(w + 0.03, h + 0.03), 0.02, { holes: [F.rect(w - 0.03, h - 0.03)] }), M.alu, 0, h / 2, s * (d / 2), { ry: s > 0 ? 0 : Math.PI }); b.put(prismGeometry(F.rect(d, h + 0.03), 0.02, { holes: [F.rect(d - 0.05, h - 0.03)] }), M.alu, s * w / 2, h / 2, 0, { ry: (s * Math.PI) / 2 }); }
    b.tube(mat('#d9d4c4', 0.5), [[w * 0.42, h * 0.1, -d * 0.4], [w * 0.42, h * 1.12, -d * 0.4], [w * 0.2, h * 1.15, -d * 0.45]], 0.014, { seg: 4 });
  });
}

export function seafood(b) {
  const W = 9, D = 6, H = 5.35;
  const lower = mat(worn('#b9c4c4', { dirt: 0.45, blotch: 0.08 }), 0.5, P.plaster), wall = plaster('#d9d6cb', { blotch: 0.13 });
  const blue = paint('#2f6480', 0.42);
  b.in(at(0, 0, -0.75), () => {
    F.facade(b, 'front', D / 2, wall, W, H - 0.32, [
      { x: 0.65, y: 0.12, w: 3.6, h: 1.98, r: 0.14, door: 'slide', sashes: 4, lit: ['white', 'warm', 'white', 'warm'], pulls: [-0.12, 0.12] },
      { x: -2.95, y: 1.45, w: 2.5, h: 0.72, kind: 'slide', lit: ['warm', 'white'] },
      { x: 3.5, y: 0.75, w: 1.5, h: 1.3, kind: 'slide', lit: ['warm', 'curtain'] },
      { x: -2.25, y: 3.75, w: 3.7, h: 1.12, kind: 'slide', sashes: 4, lit: ['amber', 'warm', 'amber', null], snow: 1, seed: 3 },
      { x: 2.1, y: 3.75, w: 3.3, h: 1.12, kind: 'slide', sashes: 4, lit: [null, 'amber', null, null], snow: 1, seed: 4 },
    ], { lines: [0.62, H - 0.4] });
    F.facade(b, 'right', W / 2, wall, D, H - 0.32, [
      { x: 1.9, y: 0.12, w: 0.9, h: 1.85, door: 'steel', color: '#6d7a7b' },
      { x: -1.5, y: 3.7, w: 1.5, h: 1.05, kind: 'slide', lit: ['amber', null] }, { x: 1.4, y: 3.8, w: 1.0, h: 0.9, kind: 'slide', lit: null },
    ]);
    F.facade(b, 'left', W / 2, wall, D, H - 0.32, [
      { x: 0.8, y: 1.0, w: 1.8, h: 1.05, kind: 'slide', lit: ['warm', null], bars: true },
      { x: 0.8, y: 3.75, w: 1.8, h: 1.05, kind: 'slide', lit: null, snow: 1, seed: 6 },
    ]);
    F.facade(b, 'back', D / 2, wall, W, H - 0.32, [
      { x: -2.9, y: 0.12, w: 0.9, h: 1.85, door: 'steel', color: '#7d6a55' }, { x: 0.4, y: 1.1, w: 1.8, h: 0.9, kind: 'slide', lit: ['cool', null], bars: true },
      { x: 0.4, y: 3.75, w: 1.8, h: 1.0, kind: 'slide', lit: ['curtain', null] },
    ]);
    F.flatRoof(b, W, D, H - 0.32, { rise: 0.4, wallMat: wall });
    b.snow(0.5, H - 0.32, -0.4, W - 0.8, D - 1.2, { thick: 0.1, cover: 0.45, cell: 0.7, seed: 21 });
    // 타일 벽 아래쪽
    b.side('front', D / 2, () => {
      for (const [x, w] of [[-2.85, 3.3], [3.48, 2.04]]) b.box(lower, x, 0, 0.02, w, 0.62, 0.04, { bevel: 0.012, skip: 'yz', maxEdge: 1.4 });
      b.box(M.concrete, 0.65, 0, 0.3, 4.0, 0.12, 0.7, { bevel: 0.02, skip: 'yz' });
      // 간판
      const board = paint('#2b5f7c', 0.45);
      b.box(board, 0, 2.52, 0.14, W - 0.1, 0.86, 0.2, { bevel: 0.02, skip: 'z', maxEdge: 2.4 });
      b.put(prismGeometry(F.rect(W - 0.06, 0.9), 0.03, { holes: [F.rect(W - 0.2, 0.76)] }), M.alu, 0, 2.95, 0.23);
      text(b, '동해횟집', glow('#fff0d2', 0.7, 0.5), -0.55, 2.65, 0.24, 0.6, { depth: 0.06, side: mat('#c9b48c', 0.6), weight: 0.15, gap: 0.2, seg: 12 });
      for (const [i, word] of ['활어회', '물회 대게'].entries()) text(b, word, glow('#ffcf6b', 0.6, 0.5), 2.9, 3.0 - i * 0.3, 0.245, 0.22, { depth: 0.002, weight: 0.14, seg: 8 });
      b.in(at(-3.25, 2.95, 0.25), () => { // 물고기 그림
        const shape = Array.from({ length: 12 }, (_, i) => { const a = (i / 11) * Math.PI * 1.72 + 0.44; return [Math.cos(a) * 0.4 - 0.08, Math.sin(a) * 0.2]; });
        b.prism(glow('#f3e3c4', 0.5, 0.5), 0, 0, 0, [...shape, [0.5, -0.17], [0.43, 0], [0.5, 0.17]], 0.025);
        b.prism(board, -0.3, 0.05, 0.026, circle(0.028, 8), 0.004); b.box(board, -0.17, -0.1, 0.022, 0.018, 0.2, 0.008, { rz: 0.15, skip: 'z' });
      });
      for (const x of [-3.1, 0, 2.9]) F.gooseneck(b, x, 3.42, { reach: 0.55, size: 0.85 });
      F.awning(b, 0, 2.5, W - 0.2, { reach: 1.3, fall: 0.36, stripes: 12, colors: ['#4b7c93', '#d9d4c5'] });
      // 세로 간판
      b.in(at(4.28, 3.55, 0.42), () => {
        b.box(board, 0, 0, 0, 0.14, 1.3, 0.62, { bevel: 0.02 });
        for (const s of [-1, 1]) b.in(at(s * 0.072, 1.2, 0, (s * Math.PI) / 2), () => text(b, '횟집', glow('#fff0d2', 0.7, 0.5), 0, 0, 0.002, 0.48, { depth: 0.002, vertical: true, weight: 0.14, gap: 0.12, seg: 9 }));
        for (const Y of [0.15, 1.1]) b.box(M.steel, 0, Y, -0.36, 0.04, 0.04, 0.14, { skip: 'zZ' });
      });
      // 유리에 붙인 글자
      text(b, '활어', paint('#b3402f'), 0.65 + 1.32, 1.05, -0.055, 0.25, { depth: 0.002, seg: 8 }); text(b, '물회', paint('#2d5f86'), 0.65 - 1.32, 1.05, -0.055, 0.25, { depth: 0.002, seg: 8 });
    });
    // 수조
    const z = D / 2 + 0.42;
    b.box(lower, -2.95, 0, z, 2.85, 0.46, 0.66, { bevel: 0.015, skip: 'y', maxEdge: 1 });
    b.box(M.steel, -2.95, 0.46, z, 2.9, 0.05, 0.7, { bevel: 0.01 });
    const rand = random(5);
    for (const [i, x] of [-3.9, -2.95, -2.0].entries()) tank(b, x, 0.51, z, 0.9, 0.56, 0.6, () => {
      if (i === 2) { for (let k = 0; k < 2; k++) crab(b, -0.2 + k * 0.38, 0.02 + (k % 2) * 0.09, -0.12 + (k % 2) * 0.24, 0.8, k * 1.3); return; }
      for (let k = 0; k < 4; k++) fish(b, (rand() - 0.5) * 0.45, 0.14 + rand() * 0.28, (rand() - 0.5) * 0.35, i ? 0.24 : 0.32, (rand() - 0.5) * 1.2 + (k % 2 ? Math.PI : 0), i ? '#8b8f86' : '#5f6d70');
      if (!i) fish(b, 0.05, 0.045, 0.12, 0.36, 0.5, '#6d5a44', true);
    });
    b.box(M.concreteDark, -2.95, 0, z + 0.72, 3.1, 0.05, 0.6, { bevel: 0.01, skip: 'y' });
    // 문 앞 살림
    F.bucket(b, -1.1, z + 0.5, 0.28, 0.24, M.rubberBasin, { water: mat('#31464a', 0.06) });
    F.bucket(b, -4.15, z + 0.66, 0.2, 0.3, plastic('#4d7f8c')); F.stool(b, 2.85, z + 0.15, '#4a748c'); F.stool(b, 3.3, z + 0.45, '#a84b3c');
    F.crate(b, 4.05, 0, z + 0.1, '#ab8f3d', { ry: 0.1 }); F.crate(b, 4.05, 0.28, z + 0.12, '#4c7a6a', { ry: -0.08 });
    b.tube(plastic('#4a7d5e'), [[-1.42, 0.35, z - 0.05], [-1.36, 0.06, z + 0.1], [-1.0, 0.03, z + 0.95], [-0.3, 0.03, z + 0.85], [0.1, 0.03, z + 1.05]], 0.016, { seg: 4 });
    // 오른쪽 벽: 배기 덕트, 실외기, 가스통
    b.side('right', W / 2, () => {
      b.box(M.zinc, -0.35, 1.75, 0.22, 0.5, 0.5, 0.44, { bevel: 0.015, skip: 'z' });
      b.box(M.zinc, -0.35, 2.25, 0.24, 0.36, H - 1.75, 0.36, { bevel: 0.012, skip: 'y' });
      b.in(at(-0.35, H + 0.5, 0.24), () => { b.lathe(M.zinc, 0, 0, 0, [[0.17, 0], [0.17, 0.14], [0.3, 0.2], [0.26, 0.4], [0, 0.47]], 8); });
      for (const Y of [2.9, 4.2]) b.box(M.steel, -0.35, Y, 0.21, 0.42, 0.04, 0.44, { skip: 'z' });
      F.acUnit(b, -2.1, 0.5, { pipe: 2.2 }); F.gasMeter(b, 0.6, 0.85, 1.6); F.downpipe(b, 2.8, H - 0.4);
      F.gasTank(b, 0.65, 0.28); F.gasTank(b, 1.02, 0.26); b.box(M.concrete, 1.9, 0, 0.35, 1.1, 0.12, 0.6, { bevel: 0.02, skip: 'yz' });
    });
    b.side('left', W / 2, () => { F.downpipe(b, -2.75, H - 0.4); F.flue(b, -0.7, 2.2); });
    b.side('back', D / 2, () => { F.vent(b, 1.9, 2.2, 0.32); F.acUnit(b, 3.4, 2.7); b.box(M.concrete, -2.9, 0, 0.35, 1.1, 0.12, 0.6, { bevel: 0.02, skip: 'yz' }); });
    F.waterTank(b, 2.9, H - 0.32, -1.6, { color: '#8d9794', r: 0.5, h: 0.95 });
    F.antenna(b, -3.0, H - 0.3, 1.9, 1.7);
  });
}

function vending(b, x, z, ry = 0) {
  b.in(at(x, 0, z, ry), () => {
    const body = paint('#7d3b32', 0.4);
    b.box(body, 0, 0.05, 0, 0.62, 1.5, 0.5, { bevel: 0.025 });
    b.box(M.black, 0, 0, 0, 0.56, 0.06, 0.44, { skip: 'yY' });
    b.box(glow('#ffe6c0', 0.85), 0, 1.0, 0.252, 0.5, 0.42, 0.012, { bevel: 0.004, skip: 'z' });
    text(b, '커피', paint('#6b3226'), 0, 1.22, 0.265, 0.15, { depth: 0.002, seg: 9 });
    const cup = ['#8c5a3c', '#c9a16a', '#5f4636', '#b86f4d'];
    for (let i = 0; i < 4; i++) { b.box(paint(cup[i]), -0.17 + i * 0.113, 1.06, 0.265, 0.07, 0.09, 0.008, { skip: 'z' }); b.box(glow('#ffb84d', 0.7), -0.17 + i * 0.113, 0.93, 0.255, 0.05, 0.03, 0.012, { skip: 'z' }); }
    b.box(M.black, 0.08, 0.42, 0.24, 0.26, 0.24, 0.02, { skip: 'z' }); F.frame(b, M.steel, 0.08, 0.4, 0.245, 0.3, 0.28, 0.02, 0.018);
    b.box(M.steel, -0.19, 0.6, 0.255, 0.1, 0.18, 0.014, { bevel: 0.005, skip: 'z' });
    b.snow(0, 1.55, 0, 0.6, 0.48, { thick: 0.06, cover: 0.2, cell: 0.15, seed: 2, edge: 0.08 });
  });
}
function iceBox(b, x, z) {
  const body = paint('#c9d3d3', 0.35), trim = paint('#3f7387', 0.4);
  b.in(at(x, 0, z), () => {
    b.box(body, 0, 0.07, 0, 1.4, 0.66, 0.64, { bevel: 0.035 });
    b.box(trim, 0, 0.3, 0.004, 1.405, 0.2, 0.645, { skip: 'yYz' });
    b.box(M.black, 0, 0, 0, 1.3, 0.08, 0.54, { skip: 'yY' });
    b.in(at(0, 0.735, 0, 0, 1, 1, 1, 0.12), () => {
      for (const s of [-1, 1]) { b.box(mat('#9fbccb', 0.06, P.none, { metal: 0.1 }), s * 0.34, 0.03 + (s > 0 ? 0.02 : 0), 0, 0.68, 0.014, 0.56, { skip: 'y' }); b.put(prismGeometry(F.rect(0.7, 0.58), 0.025, { holes: [F.rect(0.64, 0.52)] }), M.alu, s * 0.34, 0.025 + (s > 0 ? 0.02 : 0), 0, { rx: -Math.PI / 2 }); }
    });
    text(b, '아이스크림', mat('#eef1ea', 0.5), 0.05, 0.34, 0.328, 0.12, { depth: 0.003, seg: 9, weight: 0.12 });
    b.box(M.aluDark, 0.5, 0.12, 0.322, 0.28, 0.12, 0.008, { skip: 'z' });
  });
}

export function mart(b) {
  const W = 7.4, D = 5.2, H = 2.85;
  const wall = plaster('#d8c9a2', { blotch: 0.13 }), tile = mat(worn('#8fa89a', { blotch: 0.12 }), 0.45, P.plaster), red = '#a63d2d';
  b.in(at(0, 0, -0.75), () => {
    b.box(M.concrete, 0, 0, 0.1, W + 0.2, 0.1, D + 0.4, { bevel: 0.02, skip: 'y', maxEdge: 2 });
    F.facade(b, 'front', D / 2, wall, W, H, [
      { x: 0.35, y: 0.1, w: 2.9, h: 2.0, r: 0.14, door: 'slide', sashes: 4, lit: ['cool', 'white', 'white', 'cool'], pulls: [-0.1, 0.1] },
      { x: -2.4, y: 0.75, w: 2.0, h: 1.35, kind: 'fixed', cols: 2, rows: 2, split: 0.95, lit: 'white', sill: tile },
      { x: 2.85, y: 0.75, w: 1.3, h: 1.35, kind: 'fixed', cols: 1, rows: 2, split: 0.95, lit: 'cool', sill: tile },
    ]);
    F.facade(b, 'right', W / 2, wall, D, H, [{ x: 0.9, y: 1.15, w: 1.5, h: 0.95, kind: 'slide', lit: ['curtain', null], bars: true, hood: true }]);
    F.facade(b, 'left', W / 2, wall, D, H, [{ x: -1.3, y: 1.2, w: 1.2, h: 0.9, kind: 'slide', lit: null, bars: true, hood: true }]);
    F.facade(b, 'back', D / 2, wall, W, H, [{ x: 2.2, y: 0.1, w: 0.9, h: 1.85, door: 'steel', color: '#7a5a42' }, { x: -0.6, y: 1.1, w: 1.5, h: 1.0, kind: 'slide', lit: ['warm', 'curtain'], hood: true }]);
    F.flatRoof(b, W, D, H, { rise: 0.34, wallMat: wall });
    b.snow(-0.6, H, -0.3, W - 1.4, D - 0.8, { thick: 0.1, cover: 0.42, cell: 0.6, seed: 31 });
    // 옥탑 창고
    b.in(at(1.9, H, -1.2), () => {
      const small = plaster('#cbbf9e', { base: 2.8, dirt: 0.2 });
      F.facade(b, 'front', 0.95, small, 2.2, 1.95, [{ x: 0.45, y: 0.05, w: 0.8, h: 1.65, door: 'steel', color: '#59757a' }]);
      F.facade(b, 'left', 1.1, small, 1.9, 1.95, [{ x: 0, y: 0.9, w: 0.7, h: 0.6, kind: 'slide', lit: null }]); F.facade(b, 'right', 1.1, small, 1.9, 1.95, []); F.facade(b, 'back', 0.95, small, 2.2, 1.95, []);
      b.box(M.concrete, 0, 1.92, 0.05, 2.5, 0.12, 2.2, { bevel: 0.02, maxEdge: 1.2 }); b.snow(0, 2.04, 0, 2.3, 2.0, { thick: 0.09, cover: 0.3, cell: 0.4, seed: 33 });
    });
    F.waterTank(b, -2.6, H, -1.5, { color: '#b99a4a', r: 0.5, h: 0.95, stand: 0.3 }); F.antenna(b, 0.4, H, -2.2, 2.4, 0.9);
    b.side('front', D / 2, () => {
      for (const [x, w] of [[-2.42, 2.52], [2.76, 1.84]]) b.box(tile, x, 0.08, 0.018, w, 0.6, 0.036, { bevel: 0.01, skip: 'yz', maxEdge: 1.4 });
      b.box(mat(worn('#dcd3bd', { dirt: 0, blotch: 0.1 }), 0.55, P.paint), 0, 2.42, 0.16, W + 0.1, 0.86, 0.26, { bevel: 0.025, skip: 'z', maxEdge: 2.4 });
      b.box(paint('#4f7a66', 0.5), 0, 2.44, 0.294, W, 0.1, 0.012, { skip: 'z' }); b.box(paint('#4f7a66', 0.5), 0, 3.15, 0.294, W, 0.05, 0.012, { skip: 'z' });
      text(b, '해돋이슈퍼', mat(red, 0.45, P.paint, { emissive: 0.12 }), 0.45, 2.59, 0.29, 0.51, { depth: 0.05, side: paint('#7d2f24'), weight: 0.15, gap: 0.17 });
      sunMark(b, -2.55, 2.82, 0.29, 0.21, paint('#cf6f35', 0.5, { emissive: 0.12 }), paint('#3f7387', 0.5));
      for (const x of [-2.4, 2.4]) F.gooseneck(b, x, 3.24, { reach: 0.6, size: 0.8 });
      F.awning(b, 0, 2.36, W - 0.1, { reach: 1.15, fall: 0.3, stripes: 10, colors: ['#5b8069', '#d5cfbc'], valance: 0.15 });
      b.box(M.paper, 1.86, 1.2, 0.012, 0.32, 0.44, 0.012, { skip: 'z' }); b.box(paint('#b5654a'), 1.86, 1.5, 0.02, 0.26, 0.09, 0.004, { skip: 'z' });
      text(b, '라면', paint(red), 0.35 - 1.06, 1.35, -0.055, 0.2, { depth: 0.002, seg: 8 }); text(b, '영업중', paint('#3c6e58'), 0.35 + 1.06, 1.35, -0.055, 0.13, { depth: 0.002, seg: 8 });
    });
    // 가게 앞
    const z = D / 2 + 0.5;
    iceBox(b, -2.55, z + 0.02);
    vending(b, 3.28, z - 0.18);
    F.crate(b, -1.5, 0.1, z - 0.1, '#b0903c', { fill: F.fruit('#d9782c', 12) });
    F.crate(b, -1.45, 0, z + 0.5, '#4d7a86', { ry: 0.12, fill: F.fruit('#a83a2c', 10, 0.05) });
    b.box(M.woodGrey, 2.4, 0.1, z - 0.22, 0.75, 0.36, 0.36, { bevel: 0.012 }); F.crate(b, 2.4, 0.46, z - 0.2, '#c7c0ac', { fill: F.fruit('#cfa23c', 8, 0.05) });
    // 평상
    b.in(at(2.1, 0, z + 0.62), () => {
      for (let i = 0; i < 5; i++) b.box(M.wood, 0, 0.38, -0.32 + i * 0.16, 1.7, 0.04, 0.148, { bevel: 0.01, skip: 'y' });
      for (const x of [-0.72, 0.72]) for (const Z of [-0.28, 0.28]) b.box(M.woodDark, x, 0, Z, 0.08, 0.38, 0.08, { skip: 'yY' });
      b.box(M.woodDark, 0, 0.3, 0.33, 1.6, 0.08, 0.04, { skip: 'z' }); b.box(M.woodDark, 0, 0.3, -0.33, 1.6, 0.08, 0.04, { skip: 'Z' });
      F.stool(b, -1.15, 0.05, '#a84b3c');
      b.lathe(mat('#b8a06a', 0.4, P.none, { metal: 0.6 }), 0.35, 0.42, 0, [[0.09, 0], [0.11, 0.06], [0.1, 0.1], [0, 0.12]], 9);
    });
    // 빗자루와 생수 묶음
    b.tube(M.wood, [[-3.5, 0.35, z - 0.42], [-3.56, 1.35, z - 0.47]], 0.014, { seg: 5 }); b.put(boxGeometry(0.26, 0.34, 0.08, { bevel: 0.02 }), mat('#a5854d', 0.95, P.rope), -3.49, 0.1, z - 0.4, { rz: 0.05 });
    b.side('right', W / 2, () => { F.acUnit(b, -1.4, 0.5, { pipe: 1.6 }); F.gasMeter(b, 2.1, 0.85, 1.4); F.gasTank(b, -0.45, 0.25); F.downpipe(b, 2.45, H - 0.02); F.flue(b, -0.35, 2.05); });
    b.side('left', W / 2, () => {
      F.downpipe(b, 2.4, H - 0.02);
      b.box(M.wood, 0.9, 0.95, 0.03, 1.3, 0.9, 0.06, { bevel: 0.012, skip: 'z' }); b.box(mat('#51675a', 0.95, P.fabric), 0.9, 1.01, 0.062, 1.18, 0.78, 0.004, { skip: 'z' });
      const rand = random(8), papers = ['#ddd6c4', '#d9c79c', '#c9d2cf', '#dcb9a4'];
      for (let i = 0; i < 6; i++) b.box(mat(papers[i % 4], 0.9), 0.5 + (i % 3) * 0.38, 1.08 + Math.floor(i / 3) * 0.37, 0.068, 0.24, 0.3 - rand() * 0.06, 0.004, { rz: (rand() - 0.5) * 0.12, skip: 'z' });
      b.box(M.wood, 0.9, 1.85, 0.1, 1.45, 0.03, 0.22, { rx: 0.3, bevel: 0.008 });
      for (let i = 0; i < 3; i++) F.crate(b, -0.6 - (i === 2 ? 0.3 : i * 0.58), i === 2 ? 0.28 : 0, 0.26, ['#4c7a6a', '#a8553d', '#ab8f3d'][i], { ry: 0.05 * i });
    });
    b.side('back', D / 2, () => { F.downpipe(b, 3.4, H - 0.02); b.box(M.concrete, 2.2, 0, 0.4, 1.1, 0.1, 0.6, { bevel: 0.02, skip: 'yz' }); });
  });
}
