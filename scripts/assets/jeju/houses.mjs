/** 들어갈 수 있는 제주의 집: 초가 안거리와 밖거리, 해녀의 집, 감귤 카페, 감귤 창고, 돌담 상점, 돌집, 바람민박 */
import { M, P, at, lerp, mat, paint, plaster, worn } from '../village/lib.mjs';
import { text } from '../village/letters.mjs';
import * as F from '../village/fittings.mjs';
import { minbak } from '../village/houses.mjs';
import { basalt, hip, lump, slateRoof, straw, thatch } from './stone.mjs';

const wood = M.woodDark;
/** 벽 네 면. 문과 창은 front, left, right, back에 적는다. */
function shell(b, stone, W, D, H, { front = [], left = [], right = [], back = [] }) {
  F.facade(b, 'front', D / 2, stone, W, H, front);
  F.facade(b, 'left', W / 2, stone, D, H, left);
  F.facade(b, 'right', W / 2, stone, D, H, right);
  F.facade(b, 'back', D / 2, stone, W, H, back);
}
const slab = (b, W, D, z = 0.1) => b.box(lump(5, 1.2), 0, 0, z, W + 0.5, 0.17, D + 0.6, { bevel: 0.03, skip: 'y', maxEdge: 2 });
/** 문턱 앞의 디딤돌 */
const step = (b, x, z, w = 1.3) => b.box(lump(3, 1.3), x, 0, z, w, 0.13, 0.42, { bevel: 0.04, skip: 'y' });

/** 초가 한 채. 두꺼운 돌벽에 작은 창을 내고, 바람을 피해 처마를 낮게 내렸다. */
function choga(b, { W, D, H = 2.06, rise, seed }) {
  slab(b, W, D);
  const shade = { kind: 'case', cols: 2, rows: 3, r: 0.16, metal: M.wood, sill: false };
  shell(b, basalt(seed), W, D, H, {
    front: [
      { x: 0, y: 0.17, w: 1.02, h: 1.72, r: 0.15, door: 'wood', color: '#6e5038', lit: 'warm' },
      { x: -W * 0.3, y: 0.62, w: 1.5, h: 1.1, lit: ['warm', 'curtain'], ...shade }, { x: W * 0.3, y: 0.62, w: 1.5, h: 1.1, lit: ['amber', 'warm'], ...shade },
    ],
    right: [{ x: 0.4, y: 0.8, w: 0.9, h: 0.7, lit: 'amber', ...shade }],
    back: [{ x: W * 0.28, y: 0.9, w: 0.9, h: 0.6, lit: null, ...shade }],
  });
  b.side('front', D / 2, () => {
    for (const x of [-0.62, 0.62]) b.box(wood, x, 0.17, 0.02, 0.15, H - 0.15, 0.12, { bevel: 0.012, skip: 'yYz' });
    b.box(wood, 0, H - 0.1, 0.02, W + 0.1, 0.13, 0.14, { skip: 'z' });
    // 비바람을 막는 풍채를 들어 올려 받쳐 두었다.
    for (const s of [-1, 1]) {
      b.in(at(s * W * 0.3, H - 0.16, 0.12, 0, 1, 1, 1, 0.12), () => { b.box(straw, 0, -0.03, 0.42, 1.9, 0.05, 0.86, {}); for (const x of [-0.9, 0, 0.9]) b.box(M.wood, x, -0.06, 0.42, 0.04, 0.03, 0.86, { skip: 'Y' }); });
      for (const x of [-0.86, 0.86]) b.tube(M.wood, [[s * W * 0.3 + x, 0.17, 1.0], [s * W * 0.3 + x, H - 0.28, 0.9]], 0.026, { seg: 4 });
    }
    // 벽에 건 멍석과 마른 옥수수, 마늘
    b.lathe(straw, W * 0.45, 1.25, 0.05, [[0, 0], [0.26, 0.01], [0.28, 0.05], [0, 0.06]], 12, { rx: Math.PI / 2 });
    for (let i = 0; i < 4; i++) b.lathe(mat(i % 2 ? '#d9a93a' : '#c98f2e', 0.8), -W * 0.46 + i * 0.09, 1.2 - (i % 2) * 0.05, 0.07, [[0, 0], [0.034, 0.05], [0.03, 0.19], [0.012, 0.24]], 5);
  });
  step(b, 0, D / 2 + 0.55);
  thatch(b, W / 2 + 0.62, D / 2 + 0.68, H + 0.12, rise);
}
export function angeori(b) {
  b.in(at(0, 0, -0.6), () => {
    choga(b, { W: 8.4, D: 5, rise: 1.42, seed: 1 });
    const z = 3.2;
    F.jar(b, 3.5, z, 0.25, { snow: false }); F.jar(b, 3.0, z + 0.3, 0.19, { snow: false }); F.jar(b, 3.75, z + 0.5, 0.16, { snow: false });
    // 물허벅을 올려 두는 물팡
    b.box(lump(8, 1.15), -3.4, 0, z + 0.1, 1.3, 0.62, 0.5, { bevel: 0.05, skip: 'y' });
    b.lathe(mat(worn('#5d4334', { dirt: 0, blotch: 0.2 }), 0.6), -3.45, 0.62, z + 0.1, [[0.12, 0], [0.24, 0.12], [0.27, 0.24], [0.2, 0.36], [0.06, 0.41], [0.055, 0.47], [0.085, 0.5], [0.04, 0.49]], 11);
  });
}
export function bakgeori(b) {
  b.in(at(0, 0, -0.55), () => {
    choga(b, { W: 7.2, D: 4.7, rise: 1.3, seed: 4 });
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - (j % 2); i++) b.cyl(i % 3 ? M.wood : M.woodGrey, -3.4 + i * 0.17 + (j % 2) * 0.085, 0.24 + j * 0.145, 2.42, 0.082, 0.5, { rx: Math.PI / 2, seg: 5, caps: 't', turn: i + j });
    F.bucket(b, 2.7, 3.0, 0.28, 0.2, M.rubberBasin);
  });
}

/** 간판판과 글자 */
function board(b, string, x, y, z, w, h, { back = '#e9e2d0', ink = '#2b2a28', size = h * 0.62 } = {}) {
  b.in(at(x, y, z), () => {
    b.box(mat(worn(back, { dirt: 0, blotch: 0.07 }), 0.55, P.paint), 0, 0, 0.03, w, h, 0.07, { bevel: 0.015 });
    text(b, string, mat(ink, 0.45, P.paint, { emissive: 0.08 }), 0, (h - size) / 2, 0.066, size, { depth: 0.028, side: paint(ink), weight: 0.14, gap: 0.2, seg: 11 });
  });
}
/** 해녀가 물에 띄우는 주황색 태왁과 망사리 */
export function taewak(b, x, y, z, r = 0.2) {
  b.lathe(mat(worn('#d2622a', { dirt: 0, blotch: 0.1 }), 0.6), x, y, z, [[0, 0], [r * 0.7, r * 0.2], [r, r * 0.75], [r * 0.7, r * 1.3], [0, r * 1.5]], 10);
  b.tube(mat('#3f6b62', 0.95, P.rope), [[x - r, y + r * 0.75, z + 0.02], [x - r * 0.7, y - r * 1.2, z + 0.03], [x, y - r * 1.9, z + 0.05], [x + r * 0.7, y - r * 1.2, z + 0.03], [x + r, y + r * 0.75, z + 0.02]], 0.02, { seg: 4 });
  b.patch(mat('#46695e', 0.95, P.rope), (u, v) => { const a = Math.PI * u; return [x - Math.cos(a) * r * (1 - v * 0.45), y + r * 0.5 - v * r * 2.3, z + Math.sin(a) * r * 0.5]; }, 5, 3, { double: true });
}
export function haenyeo(b) {
  const W = 9, D = 6.1, H = 2.9, white = plaster('#dedad0');
  b.in(at(0, 0, -0.75), () => {
    slab(b, W, D);
    shell(b, white, W, D, H, {
      front: [
        { x: 0.65, y: 0.17, w: 1.05, h: 2.0, r: 0.14, door: 'glass', lit: 'warm', sign: true },
        { x: -2.55, y: 0.72, w: 3.1, h: 1.4, kind: 'slide', sashes: 3, lit: ['warm', 'warm', 'curtain'], metal: M.alu }, { x: 2.95, y: 0.72, w: 2.1, h: 1.4, kind: 'slide', lit: ['warm', 'amber'], metal: M.alu },
      ],
      left: [{ x: 0.8, y: 1.0, w: 1.5, h: 1.0, kind: 'slide', lit: ['warm', null] }],
      right: [{ x: -0.6, y: 1.0, w: 1.5, h: 1.0, kind: 'slide', lit: ['amber', null] }],
      back: [{ x: -2.2, y: 0.17, w: 0.9, h: 1.9, door: 'steel', color: '#6d7f86' }, { x: 1.7, y: 1.2, w: 1.2, h: 0.7, kind: 'slide', lit: null, bars: true }],
    });
    // 허리까지 붙인 현무암
    for (const [side, d, list] of [['front', D / 2, [[-4.3, 0.4], [-2.55, 3.1, 0.55], [-0.45, 1.1], [1.55, 0.72], [2.95, 2.1, 0.55], [4.25, 0.5]]], ['right', W / 2, [[0, D]]], ['left', W / 2, [[0, D]]]]) b.side(side, d, () => { for (const [x, l, h = 0.72] of list) b.box(basalt(2), x, 0.16, 0.03, l, h, 0.06, { skip: 'yz', maxEdge: 1.6 }); });
    F.flatRoof(b, W, D, H, { rise: 0.38, wallMat: mat(worn('#3f7f9a', { dirt: 0, blotch: 0.1 }), 0.75, P.paint) });
    b.side('front', D / 2, () => {
      board(b, '해녀의 집', -1.6, 2.36, 0.06, 4.3, 0.74, { back: '#24556d', ink: '#f2ead6' });
      F.awning(b, 2.95, 2.36, 2.5, { reach: 0.9, fall: 0.3, colors: ['#3f7f9a', '#e6e1d4'], stripes: 9 });
      F.wallLamp(b, 1.45, 2.05);
      for (const [x, y] of [[-4.28, 1.75], [4.3, 1.8], [-0.55, 1.7]]) taewak(b, x, y, 0.2, 0.17);
    });
    F.waterTank(b, 2.9, H, -1.6, { color: '#3f7f9a' });
    const z = D / 2;
    // 물질한 것을 담는 수조와 고무 함지
    b.box(M.concrete, -2.9, 0, z + 0.62, 2.5, 0.6, 0.7, { bevel: 0.02, skip: 'y' }); b.box(mat('#2f6f7a', 0.12, P.none, { metal: 0.1 }), -2.9, 0.6, z + 0.62, 2.3, 0.01, 0.5, { skip: 'yxXzZ' });
    F.bucket(b, -1.1, z + 0.8, 0.27, 0.22, M.rubberBasin, { water: mat('#35606a', 0.1) }); F.bucket(b, 3.4, z + 0.9, 0.3, 0.2, M.rubberBasin); F.stool(b, 2.4, z + 0.85, '#3f7f9a'); F.stool(b, 4.0, z + 1.2, '#b8482f');
    F.pot(b, 1.75, z + 0.45, { r: 0.15, h: 0.26, seed: 3 });
    b.box(M.concrete, 0.65, 0, z + 0.5, 1.5, 0.13, 0.5, { bevel: 0.02, skip: 'y' });
  });
}

/** 귤 모양 간판 */
const orangeMark = (b, x, y, z, r) => {
  b.lathe(mat('#e8852a', 0.5, P.none, { emissive: 0.12 }), x, y, z, [[r, 0], [r * 0.96, 0.05], [0, 0.06]], 16, { rx: Math.PI / 2 });
  b.prism(paint('#4f7a3a'), x, y + r * 0.8, z + 0.02, [[0, 0], [r * 0.25, r * 0.35], [r * 0.75, r * 0.45], [r * 0.45, r * 0.08]], 0.03);
};
export function orangeCafe(b) {
  const W = 8.5, D = 6.1, H = 2.75, stone = basalt(7);
  b.in(at(0, 0, -1.35), () => {
    slab(b, W, D);
    shell(b, stone, W, D, H, {
      front: [
        { x: 2.25, y: 0.17, w: 1.05, h: 2.05, r: 0.14, door: 'glass', lit: 'warm', metal: wood, sign: true },
        { x: -1.35, y: 0.42, w: 4.6, h: 1.9, r: 0.14, kind: 'fixed', cols: 4, lit: 'warm', metal: wood }, { x: 3.5, y: 0.95, w: 0.7, h: 1.25, r: 0.14, kind: 'fixed', lit: 'amber', metal: wood },
      ],
      left: [{ x: 0.3, y: 0.7, w: 2.4, h: 1.5, r: 0.14, kind: 'fixed', cols: 2, lit: 'warm', metal: wood }],
      right: [{ x: 0, y: 0.8, w: 1.5, h: 1.3, r: 0.14, kind: 'fixed', cols: 2, lit: 'warm', metal: wood }],
      back: [{ x: -2.2, y: 0.17, w: 0.9, h: 1.9, door: 'wood', color: '#6e5038' }],
    });
    hip(b, slateRoof('#c9692c'), W / 2 + 0.5, D / 2 + 0.5, H + 0.05, 1.5, { trim: M.wood });
    b.box(stone, -2.9, H, -1.6, 0.6, 1.9, 0.6, { skip: 'y', maxEdge: 1.2 }); b.box(M.concrete, -2.9, H + 1.9, -1.6, 0.74, 0.1, 0.74, { bevel: 0.02 });
    b.side('front', D / 2, () => {
      b.box(wood, -0.2, 2.32, 0.03, W - 0.6, 0.12, 0.1, { skip: 'z' });
      F.wallLamp(b, 1.45, 1.95);
    });
  });
  // 나무 마루와 자리
  const z0 = 1.7;
  b.box(M.planks, 0, 0.24, z0 + 1.35, 7.9, 0.06, 2.8, { skip: 'yz', maxEdge: 1.6 }); b.box(wood, 0, 0, z0 + 2.72, 7.9, 0.26, 0.05, { skip: 'yz' }); for (const s of [-1, 1]) b.box(wood, s * 3.93, 0, z0 + 1.35, 0.05, 0.26, 2.8, { skip: 'y' });
  b.box(M.planks, 2.25, 0.1, z0 + 2.95, 1.7, 0.05, 0.42, {});
  for (const [x, z] of [[-2.7, z0 + 1.5], [-0.3, z0 + 1.65]]) { F.cafeTable(b, x, z, { y: 0.3 }); F.chair(b, x - 0.62, z, Math.PI / 2, { y: 0.3 }); F.chair(b, x + 0.62, z, -Math.PI / 2, { y: 0.3 }); }
  for (const x of [-3.85, 3.85]) b.box(wood, x, 0.3, z0 + 2.6, 0.09, 2.3, 0.09, { skip: 'y' });
  F.stringLights(b, [-3.85, 2.55, z0 + 2.6], [3.85, 2.55, z0 + 2.6], 0.3, 11);
  // 마당에 세운 간판과 귤 상자
  b.in(at(-3.1, 0, z0 + 3.35), () => { for (const x of [-0.8, 0.8]) b.box(wood, x, 0, 0, 0.08, 1.15, 0.08, { skip: 'y' }); board(b, '감귤 카페', 0.16, 0.62, 0.02, 1.66, 0.46, { back: '#f1e8d4', ink: '#b9541e', size: 0.25 }); orangeMark(b, -0.52, 0.85, 0.085, 0.12); });
  F.crate(b, 3.1, 0.3, z0 + 0.5, '#b98a4a', { ry: 0.1, fill: F.fruit('#e8852a', 16, 0.05) }); F.crate(b, 3.1, 0.58, z0 + 0.48, '#b98a4a', { ry: -0.08, fill: F.fruit('#e8852a', 16, 0.05) });
  for (const [x, z, s] of [[-3.55, z0 + 0.35, 1], [1.35, z0 + 0.4, 5]]) F.pot(b, x, z, { r: 0.2, h: 0.32, y: 0.3, seed: s });
}

/** 귤을 모아 두던 돌창고 */
export function orangeStore(b) {
  const W = 5.9, D = 7.3, H = 2.7, stone = basalt(11), ridge = 4.1, tin = mat(worn('#7d8a86', { dirt: 0, rust: 0.4, blotch: 0.12 }), 0.6, P.metal, { metal: 0.35 });
  b.in(at(0, 0, -0.45), () => {
    slab(b, W, D);
    shell(b, stone, W, D, H, {
      front: [{ x: 0.35, y: 0.17, w: 1.7, h: 2.1, r: 0.16, fit: false }],
      left: [-1.9, 1.7].map((x) => ({ x, y: 1.35, w: 0.8, h: 0.7, r: 0.16, kind: 'case', cols: 2, rows: 2, lit: null, metal: M.wood, sill: false })), right: [-1.7, 1.9].map((x) => ({ x, y: 1.35, w: 0.8, h: 0.7, r: 0.16, kind: 'case', cols: 2, rows: 2, lit: 'amber', metal: M.wood, sill: false })), back: [],
    });
    b.side('front', D / 2, () => {
      b.box(M.dark, 0.35, 0.17, -0.17, 1.66, 2.06, 0.02, { skip: 'z' });
      // 옆으로 밀어 둔 널문
      b.box(M.planks, 1.95, 0.2, 0.09, 1.3, 2.15, 0.07, { skip: 'z', maxEdge: 1 }); for (const y of [0.5, 1.25, 2.0]) b.box(wood, 1.95, y, 0.14, 1.3, 0.12, 0.03, { skip: 'z' }); b.box(M.iron, 1.1, 2.38, 0.09, 3.2, 0.06, 0.05, { skip: 'z' });
      b.prism(stone, 0, 0, 0, [[-W / 2, H], [W / 2, H], [0, ridge]], 0, { sides: false, maxEdge: 1.5 });
      board(b, '감귤 창고', 0, 2.72, 0.02, 2.1, 0.5, { back: '#3a2f26', ink: '#f0a23c', size: 0.3 });
    });
    b.side('back', D / 2, () => b.prism(stone, 0, 0, 0, [[-W / 2, H], [W / 2, H], [0, ridge]], 0, { sides: false, maxEdge: 1.5 }));
    for (const s of [1, -1]) b.patch(tin, (u, v) => [s * lerp(W / 2 + 0.45, 0, u), lerp(H - 0.2, ridge + 0.06, u) + (b.far ? 0 : 0.022 * Math.sin(v * 60 * Math.PI)), lerp(-D / 2 - 0.4, D / 2 + 0.4, v)], 2, b.far ? 1 : 60, { flip: s < 0 });
    for (const s of [1, -1]) b.patch(mat('#5d564c', 0.95), (u, v) => [s * lerp(W / 2 + 0.45, 0, u), lerp(H - 0.24, ridge + 0.02, u), lerp(-D / 2 - 0.4, D / 2 + 0.4, v)], 1, 1, { flip: s > 0 });
    b.box(tin, 0, ridge + 0.03, 0, 0.36, 0.06, D + 0.84, { bevel: 0.02 });
    const z = D / 2;
    // 노란 콘테이너에 가득 담긴 귤
    for (const [x, y, dz, ry] of [[-1.9, 0, 0.55, 0.05], [-1.88, 0.3, 0.56, -0.06], [-1.35, 0, 0.62, 0.2], [-2.0, 0, 1.0, 0.1]]) F.crate(b, x, y, z + dz, '#d8a92f', { ry, fill: F.fruit('#e8852a', 14, 0.05) });
  });
}

export function stoneShop(b) {
  const W = 7.4, D = 5.3, H = 2.5, stone = basalt(13);
  b.in(at(0, 0, -0.8), () => {
    slab(b, W, D);
    shell(b, stone, W, D, H, {
      front: [
        { x: 0.35, y: 0.17, w: 1.05, h: 1.95, r: 0.14, door: 'glass', lit: 'white', sign: true },
        { x: -2.0, y: 0.6, w: 2.7, h: 1.45, r: 0.14, kind: 'fixed', cols: 3, lit: 'white', metal: paint('#3d6d86') }, { x: 2.35, y: 0.6, w: 1.9, h: 1.45, r: 0.14, kind: 'fixed', cols: 2, lit: 'white', metal: paint('#3d6d86') },
      ],
      left: [{ x: 0, y: 1.1, w: 1.0, h: 0.8, kind: 'slide', lit: null }], right: [], back: [{ x: 1.8, y: 0.17, w: 0.9, h: 1.85, door: 'steel', color: '#6d7f86' }],
    });
    hip(b, slateRoof('#3d6d86'), W / 2 + 0.55, D / 2 + 0.55, H + 0.05, 1.25);
    b.side('front', D / 2, () => { board(b, '돌담 상점', -0.35, 2.3, 0.6, 3.2, 0.56, { back: '#f1ead6', ink: '#27485a', size: 0.35 }); F.wallLamp(b, 1.12, 1.9); });
    const z = D / 2;
    // 문 앞에 내놓은 귤과 음료 상자, 평상
    F.crate(b, -2.6, 0.16, z + 0.45, '#d8a92f', { fill: F.fruit('#e8852a', 14, 0.05) }); F.crate(b, -2.02, 0.16, z + 0.45, '#d8a92f', { ry: 0.06, fill: F.fruit('#e8852a', 14, 0.05) }); F.crate(b, -1.44, 0.16, z + 0.45, '#5f8f52', { ry: -0.05, fill: F.fruit('#7f9a3c', 9, 0.07) });
    b.in(at(2.5, 0, z + 0.85), () => { b.box(M.planks, 0, 0.36, 0, 1.9, 0.06, 0.85, { bevel: 0.012, skip: 'y' }); for (const x of [-0.8, 0.8]) for (const q of [-0.33, 0.33]) b.box(wood, x, 0, q, 0.08, 0.36, 0.08, { skip: 'yY' }); });
    b.box(M.concrete, 0.35, 0, z + 0.45, 1.4, 0.12, 0.45, { bevel: 0.02, skip: 'y' });
  });
}

export function stoneHome(b) {
  const W = 7.1, D = 6.1, H = 2.55, stone = basalt(17);
  b.in(at(0, 0, -0.7), () => {
    slab(b, W, D);
    const frame = M.whitePaint;
    shell(b, stone, W, D, H, {
      front: [{ x: 1.5, y: 0.17, w: 1.02, h: 1.95, r: 0.14, door: 'wood', color: '#4f7f6a', lit: 'amber' }, { x: -1.6, y: 0.62, w: 2.6, h: 1.4, r: 0.14, kind: 'slide', lit: ['warm', 'curtain'], metal: frame }],
      left: [{ x: 0.6, y: 0.85, w: 1.5, h: 1.05, kind: 'slide', lit: ['curtain', null], metal: frame }], right: [{ x: -0.4, y: 0.95, w: 1.2, h: 0.95, kind: 'slide', lit: ['amber', null], metal: frame }],
      back: [{ x: -1.6, y: 1.0, w: 1.2, h: 0.8, kind: 'slide', lit: null, metal: frame }],
    });
    hip(b, slateRoof('#4f7a5c'), W / 2 + 0.55, D / 2 + 0.55, H + 0.05, 1.35);
    b.side('front', D / 2, () => F.wallLamp(b, 0.72, 1.85)); b.side('back', D / 2, () => { F.flue(b, 1.2, 1.8, 0.9); F.gasMeter(b, 2.6, 0.9, 1.1); });
    b.side('right', W / 2, () => F.acUnit(b, 1.5, 0.3, { pipe: 1.6 }));
    const z = D / 2;
    b.box(M.planks, -1.6, 0.36, z + 0.42, 2.7, 0.06, 0.62, { bevel: 0.012, skip: 'y' }); for (const x of [-2.8, -0.4]) b.box(lump(4), x, 0, z + 0.42, 0.3, 0.36, 0.4, { skip: 'yY' });
    step(b, 1.5, z + 0.5); F.pot(b, 2.5, z + 0.4, { r: 0.18, h: 0.3, seed: 3 }); F.pot(b, 2.95, z + 0.55, { r: 0.13, h: 0.24, seed: 6, plant: 'twig' }); F.jar(b, 3.1, z + 1.0, 0.18, { snow: false });
  });
}
export const inn = (b) => minbak(b, '바람민박');
