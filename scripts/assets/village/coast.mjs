/**
 * 항구와 바닷가의 구조물. boardwalk와 tetrapod만 원점에 두고 나머지는 월드 좌표에 그대로 만든다.
 * 부두 윗면 1.6 m, 안벽과 방파제 길 2.4 m, 방파제 파도막이벽 3.2 m이다.
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { M, P, at, circle, glow, lerp, mat, noise, paint, plastic, prismGeometry, random, smooth, worn } from './lib.mjs';
import { text } from './letters.mjs';
import * as F from './fittings.mjs';

export const PIER = { x0: 139.4, ramp: 145.4, x1: 205, z: -214, half: 3, y: 1.6 };
export const QUAY = 2.42;
/** 배를 끌어올리는 비탈. 땅은 안벽까지 평평하므로 안벽 끝에서 시작한다. */
export const SLIP = { z: -270, half: 4, x0: 137.9, x1: 153, top: 2.43, low: -1.9 };
/** 안벽 앞면의 선. 북쪽에서 남쪽으로 간다. */
const wallLine = [[145.2, -339.5], [142.6, -331], [140.3, -322], [139.2, -313], [139.2, -274], null, [139.2, -266], [139.2, -205], [142.2, -199], [142.4, -195.5]];

/** 방파제 길의 가운데 선. 뿌리는 안벽이고 끝에 붉은 등대가 있다. */
export const breakwaterPath = (() => {
  const curve = new CatmullRomCurve3([[139.5, -330.5], [150, -330], [196, -334], [240, -320], [272, -285], [285, -240]].map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal');
  const n = 34;
  return Array.from({ length: n + 1 }, (_, i) => { const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n); return { x: p.x, z: p.z, tx: t.x, tz: t.z, s: (curve.getLength() * i) / n }; });
})();
export const BREAKWATER_LENGTH = breakwaterPath.at(-1).s;

/** 바닷물에 젖고 이끼가 낀 콘크리트 */
const wet = (hex, top = 0.9) => {
  const dry = worn(hex, { dirt: 0, blotch: 0.16, scale: 0.6 });
  return (x, y, z, nx, ny, nz) => {
    const c = dry(x, y, z, nx, ny, nz), n = noise(x * 0.8, y * 2, z * 0.8), edge = smooth(top + 0.25, top - 0.55, y + (n - 0.5) * 0.7), low = smooth(0.35, -0.1, y + (n - 0.5) * 0.3);
    const algae = [0.075, 0.095, 0.05], dark = [0.035, 0.042, 0.032];
    return c.map((v, i) => lerp(lerp(v, algae[i] * (0.8 + n * 0.5), edge * 0.8), dark[i], low * 0.85));
  };
};
const quay = mat(wet('#a09a90'), 0.9, P.concrete), rubble = mat(wet('#7d766c', 1.5), 0.95, P.stone), curb = mat(worn('#b5a064', { dirt: 0, blotch: 0.3, scale: 1.4 }), 0.85, P.concrete);

/** 단면을 길을 따라 민다. profile: [[바깥쪽 거리, 높이, 재질?], ...]을 안쪽 아래에서 바깥쪽 아래로 적는다. */
function sweep(b, path, profile, { step = 1 } = {}) {
  const n = path.length - 1;
  for (let k = 0; k < profile.length - 1; k++) {
    const [o0, y0, m = quay, parts = 1] = profile[k], [o1, y1] = profile[k + 1];
    b.patch(m, (u, v) => {
      const t = u * n, i = Math.min(n - 1, Math.floor(t + 1e-6)), f = t - i, p = path[i], q = path[i + 1], o = lerp(o0, o1, v);
      const tx = lerp(p.tx, q.tx, f), tz = lerp(p.tz, q.tz, f);
      return [lerp(p.x, q.x, f) + tz * o, lerp(p.y ?? 0, q.y ?? 0, f) + lerp(y0, y1, v), lerp(p.z, q.z, f) - tx * o];
    }, Math.round(n / step), parts, {});
  }
}
const line = (points, every = 5) => {
  const out = [];
  points.forEach((p, i) => { if (i === points.length - 1) return; const q = points[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), c = Math.max(1, Math.round(l / every)); for (let k = 0; k < c; k++) out.push([lerp(p[0], q[0], k / c), lerp(p[1], q[1], k / c)]); });
  out.push(points.at(-1));
  return out.map(([x, z], i) => { const a = out[Math.max(0, i - 1)], c = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return { x, z, tx: (c[0] - a[0]) / l, tz: (c[1] - a[1]) / l }; });
};

const bollard = (b, x, y, z) => { b.lathe(mat(worn('#4d3b33', { rust: 0.5, dirt: 0 }), 0.7, P.metal, { metal: 0.35 }), x, y, z, [[0.2, 0], [0.13, 0.06], [0.11, 0.24], [0.2, 0.3], [0.19, 0.38], [0, 0.42]], 9, { crease: 0.9 }); };
/** 벽에 매단 타이어. 벽의 좌표계(z가 바다 쪽)에서 쓴다. */
const tyre = (b, x, y, r = 0.36) => {
  b.lathe(M.rubber, x, y, 0.02, [[r * 0.55, 0], [r * 0.92, 0], [r, 0.07], [r, 0.14], [r * 0.9, 0.2], [r * 0.55, 0.19]], 10, { rx: Math.PI / 2, crease: 0.9 });
  b.lathe(M.black, x, y, 0.02, [[r * 0.56, 0.19], [r * 0.6, 0]], 10, { rx: Math.PI / 2 });
  for (const s of [-1, 1]) b.tube(mat('#8d7b58', 0.95, P.rope), [[x + s * r * 0.45, y + r * 0.8, 0.12], [x + s * r * 0.5, y + r + 0.3, 0.03]], 0.015, { seg: 3 });
};
const ladder = (b, x, top, bottom) => { for (const s of [-1, 1]) b.tube(M.rusty, [[x + s * 0.2, bottom, 0.12], [x + s * 0.2, top + 0.35, 0.12], [x + s * 0.2, top + 0.4, -0.1], [x + s * 0.2, top, -0.25]], 0.022, { seg: 4 }); for (let y = bottom + 0.2; y < top + 0.1; y += 0.32) b.tube(M.rusty, [[x - 0.2, y, 0.12], [x + 0.2, y, 0.12]], 0.016, { seg: 3 }); };
/** 구명환 */
const lifeRing = (b, x, y, z, ry = 0) => b.in(at(x, y, z, ry), () => {
  b.box(paint('#c0573c', 0.5), 0, 0, 0, 0.1, 1.2, 0.08, { skip: 'yY' }); b.box(paint('#d9d4c6', 0.5), 0, 0.72, 0.01, 0.74, 0.74, 0.08, { bevel: 0.02 });
  const seg = 12; for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.2832, c = ((i + 1) / seg) * 6.2832; b.tube(paint(i % 3 === 0 ? '#e5e2d8' : '#c8582f', 0.55), [[Math.cos(a) * 0.26, 1.09 + Math.sin(a) * 0.26, 0.11], [Math.cos(c) * 0.26, 1.09 + Math.sin(c) * 0.26, 0.11]], 0.055, { seg: 5 }); }
});

function pier(b) {
  const { x0, ramp, x1, z, half, y } = PIER, deck = mat(worn('#a39d92', { dirt: 0, blotch: 0.15, scale: 0.7, fade: 0.1 }), 0.92, P.concrete);
  // 안벽에서 내려가는 비탈과 부두 몸체. 8.5 m마다 신축 줄눈이 있다.
  const stops = [x0, ramp]; const n = 7; for (let i = 1; i <= n; i++) stops.push(lerp(ramp, x1, i / n));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i] + (i ? 0.02 : 0), c = stops[i + 1] - 0.02, ya = i ? y : QUAY, w = half - 0.14;
    b.patch(deck, (u, v) => [lerp(a, c, u), lerp(ya, y, u), z + lerp(w, -w, v)], 3, 3, {});
    for (const s of [1, -1]) {
      b.patch(quay, (u, v) => [lerp(a, c, u), lerp(-5, lerp(ya, y, u) - 0.02, v), z + s * half], 3, 4, { flip: s < 0 });
      b.patch(deck, (u, v) => [lerp(a, c, u), lerp(ya, y, u) - 0.14 * v, z + s * lerp(w, half, v ** 0.5)], 3, 1, { flip: s > 0, double: false });
      if (i) { const mid = (a + c) / 2; b.box(curb, mid, y, z + s * (half - 0.22), c - a - 1.3, 0.2, 0.22, { bevel: 0.03, skip: 'y', maxEdge: 3 }); }
    }
    b.box(M.black, c + 0.02, -1, z, 0.03, ya === y ? y + 0.985 : y + 0.985, half * 2 - 0.05, { skip: 'yxX' });
  }
  b.patch(quay, (u, v) => [x1 - 0.02, lerp(-5, y, v), z + lerp(half, -half, u)], 3, 4, {});
  b.box(curb, x1 - 0.25, y, z, 0.22, 0.2, half * 2 - 1.5, { bevel: 0.03, skip: 'y' });
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const x = 151 + i * 9.3; bollard(b, x, y, z + s * (half - 0.62)); }
  for (const s of [1, -1]) b.in(at(0, 0, z + s * half, s > 0 ? 0 : Math.PI), () => { for (let i = 0; i < 6; i++) tyre(b, s * (148.5 + i * 9.6), 0.72); ladder(b, s * (s > 0 ? 163.2 : 181.8), y, -0.6); });
  // 끝의 작은 흰 등대
  b.in(at(x1 - 1.7, y, z), () => {
    const white = mat(worn('#dcdad2', { dirt: 0.3, dirtHeight: 1.2, base: 1.6, blotch: 0.06 }), 0.6, P.paint);
    b.lathe(M.concrete, 0, 0, 0, [[0.95, 0], [0.95, 0.3], [0.85, 0.36], [0, 0.36]], 12, { crease: 0.5 });
    b.lathe(white, 0, 0.36, 0, [[0.48, 0], [0.34, 2.3], [0.5, 2.42], [0.5, 2.52], [0.3, 2.54]], 12, { crease: 0.4 });
    b.lathe(paint('#4d7a66', 0.5), 0, 1.35, 0, [[0.425, 0], [0.4, 0.4]], 12);
    b.lathe(glow('#9fe0b8', 1), 0, 2.9, 0, [[0.17, 0], [0.19, 0.16], [0.17, 0.32]], 9); b.lathe(M.iron, 0, 3.22, 0, [[0.27, 0], [0.2, 0.09], [0.05, 0.15], [0.02, 0.4], [0, 0.42]], 9);
    F.railing(b, circle(0.46, 7).concat([[0.46, 0]]).map(([p, q]) => [p, 2.88, q]), { h: 0.34, material: white, gap: 0, mid: 1, post: 9, r: 0.013 });
    b.box(paint('#5c6b68', 0.5), 0, 0.36, 0.45, 0.42, 1.0, 0.08, { bevel: 0.02, rx: -0.06, skip: 'z' }); b.box(M.steel, -0.12, 0.8, 0.5, 0.03, 0.12, 0.03);
  });
  // 부두 위의 살림
  lifeRing(b, 160, y, z - half + 0.35, 0); lifeRing(b, 188, y, z + half - 0.35, Math.PI);
  b.in(at(0, y, z), () => {
    F.ropeCoil(b, 154.3, 0, 1.7, 0.3, 4); F.ropeCoil(b, 178.6, 0, -1.9, 0.28, 3, '#5f8790');
    F.crate(b, 166.1, 0, -2.05, '#4d7a86', { ry: 0.2 }); F.crate(b, 166.1, 0.28, -2.05, '#a8553d', { ry: 0.05 }); F.crate(b, 166.75, 0, -2.1, '#ab8f3d', { ry: -0.15 });
    F.bucket(b, 176, 1.9, 0.24, 0.26, plastic('#4d7f8c'));
    for (const [x, Z, l] of [[152.2, 2.0, 0.2], [170.7, -2.1, 0.17]]) F.buoy(b, x, l, Z, l, '#c9672f', { rz: 0.5 });
  });
  b.snow(172.5, y, z - 1.2, 5, 1.8, { thick: 0.05, cover: 0.5, cell: 0.5, seed: 81 }); b.snow(195, y, z + 1.2, 6, 1.6, { thick: 0.05, cover: 0.45, cell: 0.5, seed: 83 });
}

function breakwater(b) {
  const way = mat(worn('#a7a198', { dirt: 0, blotch: 0.15, scale: 0.5 }), 0.92, P.concrete), cap = mat(worn('#b0aaa0', { dirt: 0, blotch: 0.14, scale: 0.5 }), 0.9, P.concrete);
  sweep(b, breakwaterPath, [[-2.7, -5, quay, 4], [-2.4, 2.4, curb], [-2.4, 2.6, curb], [-2.12, 2.6, curb], [-2.1, 2.4, way, 2], [1.3, 2.4, way, 1], [1.42, 3.2, cap, 1], [2.3, 3.2, quay, 2], [2.6, 1.7]]);
  // 테트라포드 밑의 사석 비탈
  const n = breakwaterPath.length - 1;
  b.patch(rubble, (u, v) => { const t = u * n, i = Math.min(n - 1, Math.floor(t + 1e-6)), f = t - i, p = breakwaterPath[i], q = breakwaterPath[i + 1], o = lerp(2.5, 10.5, v), r = v > 0 && v < 1 ? 1.1 * (noise(t * 1.7, v * 6, 3) - 0.5) : 0, tx = lerp(p.tx, q.tx, f), tz = lerp(p.tz, q.tz, f); return [lerp(p.x, q.x, f) + tz * o, lerp(1.75, -4.6, v) + r, lerp(p.z, q.z, f) - tx * o]; }, n * 2, 4, { flat: true });
  const local = (i, fn) => { const p = breakwaterPath[i]; b.in(at(p.x, 0, p.z, Math.atan2(-p.tz, p.tx)), fn); };
  // 줄눈, 계선주, 타이어, 사다리. x가 길 방향이고 -z가 바다 쪽이다.
  for (let i = 2; i < n; i += 2) local(i, () => { b.box(M.black, 0, 2.395, 0.4, 0.05, 0.01, 3.4, { skip: 'xXyzZ' }); b.box(M.black, 0, 2.4, -1.355, 0.03, 0.8, 0.02, { skip: 'xXyYz', rx: 0.15 }); b.box(M.black, 0, 3.195, -1.86, 0.05, 0.01, 0.86, { skip: 'xXyzZ' }); });
  for (let i = 3; i < n - 1; i += 4) local(i, () => bollard(b, 0, 2.4, 1.72));
  for (let i = 5; i < n - 1; i += 4) local(i, () => b.in(at(0, 0, 2.46), () => tyre(b, 0, 1.25)));
  for (const i of [9, 23]) local(i, () => b.in(at(1.4, 0, 2.46), () => ladder(b, 0, 2.4, -0.4)));
  // 파도막이벽으로 오르는 계단
  for (const i of [13, 25]) local(i, () => { for (let k = 0; k < 4; k++) b.box(M.concrete, k * 0.3, 2.4, -1.02 - 0.0, 0.32, 0.2 * (k + 1), 0.66, { skip: 'yz' }); });
  local(6, () => lifeRing(b, 0, 2.4, -1.0, 0)); local(19, () => lifeRing(b, 0, 2.4, -1.0, 0));
  local(3, () => { b.in(at(0, 2.86, -1.31, 0, 1, 1, 1, -0.15), () => text(b, '해돋이항', paint('#3f7387', 0.8), 0, -0.2, 0.0, 0.42, { depth: 0.004, weight: 0.14, gap: 0.22, seg: 10 })); });
  for (const [i, x, w] of [[8, 0, 7], [16, 1, 5], [28, 0, 7]]) local(i, () => b.snow(x, 2.4, -0.7, w, 1.1, { thick: 0.12, cover: 0.32, cell: 0.42, seed: 90 + i }));
  // 끝의 둥근 머리
  const e = breakwaterPath[n], heading = Math.atan2(-e.tz, e.tx);
  b.in(at(e.x, 0, e.z, heading), () => {
    const R = 4.6;
    b.in(at(2.1, 0, -0.3), () => {
      b.lathe(quay, 0, 0, 0, [[R + 0.3, -5], [R + 0.12, 0.4], [R, 2.4]], 24); b.lathe(way, 0, 2.408, 0, [[R, 0], [R * 0.55, 0], [0, 0]], 24);
      const arc = (r0, y0, r1, y1, m, a0, a1) => b.patch(m, (u, v) => { const a = lerp(a0, a1, u), r = lerp(r0, r1, v); return [Math.sin(a) * r, lerp(y0, y1, v), Math.cos(a) * r]; }, 18, 1, {});
      const from = Math.PI * 1.5 + 0.56, to = Math.PI * 3.5 - 0.24;
      arc(R - 0.05, 2.38, R - 0.05, 2.62, curb, from, to); arc(R - 0.05, 2.62, R - 0.33, 2.62, curb, from, to); arc(R - 0.33, 2.62, R - 0.35, 2.4, curb, from, to);
      redTower(b);
    });
  });
}

/** 방파제 끝의 붉은 등대. 바닥이 y = 2.4이고 높이는 7 m이다. */
export const TOWER = { height: 7, light: 6.05 };
function redTower(b) {
  const red = mat(worn('#b03a2b', { dirt: 0.25, dirtHeight: 1.4, base: 2.8, blotch: 0.12, fade: 0.05 }), 0.5, P.paint), white = mat(worn('#dfdcd3', { dirt: 0, blotch: 0.07 }), 0.55, P.paint);
  b.in(at(0, 2.4, 0), () => {
    b.lathe(M.concrete, 0, 0, 0, [[2.0, 0], [2.0, 0.22], [1.95, 0.27], [1.55, 0.27], [1.55, 0.48], [1.5, 0.53], [0, 0.53]], 16, { crease: 0.5 });
    const body = [[1.02, 0.53], [0.9, 1.5], [0.8, 2.6], [0.72, 3.7], [0.68, 4.7]];
    b.lathe(red, 0, 0, 0, [[1.1, 0.53], [1.1, 0.68], [1.0, 0.76], ...body.slice(1, 3)], 18, { crease: 0.5 });
    b.lathe(white, 0, 0, 0, [body[2], [0.755, 3.15]], 18); b.lathe(red, 0, 0, 0, [[0.755, 3.15], body[3], body[4]], 18);
    b.lathe(white, 0, 4.7, 0, [[0.68, 0], [0.98, 0.18], [1.04, 0.2], [1.04, 0.32], [0.98, 0.34], [0.4, 0.34]], 18, { crease: 0.5 });
    F.railing(b, circle(0.95, 10).concat([[0.95, 0]]).map(([x, z]) => [x, 5.04, z]), { h: 0.62, material: white, gap: 0, mid: 1, post: 9, r: 0.018 });
    // 등실
    b.lathe(red, 0, 5.04, 0, [[0.56, 0], [0.56, 0.5], [0.6, 0.52], [0.6, 0.58], [0.5, 0.58]], 12, { crease: 0.4 });
    b.lathe(glow('#ff8f66', 1), 0, 5.62, 0, [[0.2, 0], [0.27, 0.14], [0.27, 0.5], [0.2, 0.66]], 10);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; b.box(white, Math.sin(a) * 0.52, 5.6, Math.cos(a) * 0.52, 0.045, 0.74, 0.045, { ry: a, skip: 'yY' }); }
    b.lathe(red, 0, 6.32, 0, [[0.66, 0], [0.68, 0.05], [0.5, 0.26], [0.2, 0.4], [0.07, 0.44], [0.06, 0.52], [0.1, 0.57], [0.06, 0.63], [0.015, 0.66], [0.01, 0.98], [0, 1.0]], 14, { crease: 0.6 });
    b.lathe(white, 0, 6.32, 0, [[0.45, 0.02], [0.66, 0]], 12);
    // 문과 창, 사다리, 태양 전지판
    for (const [a, y, w, h] of [[Math.PI * 1.5, 0.53, 0.62, 1.55]]) b.in(at(0, y, 0, a), () => { b.box(white, 0, 0, 0.98, w + 0.16, h + 0.1, 0.12, { bevel: 0.025, skip: 'yz' }); b.box(paint('#4f6266', 0.5), 0, 0.02, 1.0, w, h, 0.12, { bevel: 0.015, skip: 'yz' }); b.box(M.steel, 0.2, 0.75, 1.07, 0.04, 0.16, 0.03, { skip: 'z' }); b.box(white, 0, h + 0.1, 1.05, w + 0.34, 0.07, 0.4, { bevel: 0.02 }); b.box(M.concrete, 0, -0.26, 1.3, 1.0, 0.26, 0.5, { bevel: 0.02, skip: 'yz' }); });
    for (const [a, y] of [[Math.PI * 1.5, 3.45], [Math.PI * 0.5, 2.0], [Math.PI * 0.5, 3.9], [0, 2.9]]) b.in(at(0, y, 0, a), () => { const r = lerp(0.9, 0.68, (y - 1.5) / 3.2); F.frame(b, white, 0, 0, r - 0.09, 0.34, 0.48, 0.05, 0.13); b.box(mat('#33424e', 0.1, P.window, { metal: 0.3 }), 0, 0.04, r - 0.06, 0.26, 0.4, 0.06, { skip: 'z' }); });
    b.in(at(0, 0, 0, Math.PI), () => { b.box(M.steel, 0, 5.05, 1.06, 0.6, 0.03, 0.5, { rx: 0.7 }); b.box(mat('#1c2a3c', 0.15, P.none, { metal: 0.4 }), 0, 5.082, 1.08, 0.54, 0.012, 0.44, { rx: 0.7, skip: 'y' }); });
    b.snow(0.9, 0.27, 1.45, 0.9, 0.5, { thick: 0.07, cover: 0.2, cell: 0.2, seed: 3, edge: 0.12 });
  });
}

function seawall(b) {
  const parts = [[]];
  for (const p of wallLine) p ? parts.at(-1).push(p) : parts.push([]);
  // 북에서 남으로 갈 때 바다(동쪽)는 왼쪽이므로 sweep의 바깥쪽과 같다.
  for (const part of parts) sweep(b, line(part), [[-1.35, 2.2, quay, 1], [-1.35, QUAY, mat(worn('#aba59b', { dirt: 0, blotch: 0.15, scale: 0.6 }), 0.9, P.concrete), 1], [-0.3, QUAY, curb, 1], [-0.27, QUAY + 0.17, curb, 1], [-0.05, QUAY + 0.17, quay, 1], [0, QUAY - 0.05, quay, 4], [0.12, -5]]);
  for (const z of [-306, -296, -286, -278, -258, -248, -238, -228]) bollard(b, 138.45, QUAY, z);
  b.in(at(139.22, 0, 0, Math.PI / 2), () => { for (const z of [-310, -301, -291, -281, -261, -252.5, -243, -233, -223]) tyre(b, -z, 1.35, 0.4); ladder(b, 266 + 27, QUAY, -0.3); ladder(b, 246, QUAY, -0.3); });
  lifeRing(b, 138.0, QUAY, -254, -Math.PI / 2);
  b.snow(138.1, QUAY, -293, 0.9, 5, { thick: 0.08, cover: 0.4, cell: 0.35, seed: 101, edge: 0.2 }); b.snow(138.1, QUAY, -234, 0.9, 6, { thick: 0.08, cover: 0.42, cell: 0.35, seed: 103, edge: 0.2 });
}

function slipway(b) {
  const { z, half, x0, x1, top, low } = SLIP, ramp = mat((x, y, Z) => wet('#a39d92', 0.75)(x, y, Z, 0, 1, 0), 0.92, P.concrete);
  const yAt = (x) => lerp(top, low, (x - x0) / (x1 - x0));
  b.patch(ramp, (u, v) => [lerp(x0, x1, u), yAt(lerp(x0, x1, u)) + 0.01, z + lerp(half, -half, v)], 12, 4, {});
  // 배를 끌어올리는 침목과 레일
  for (let i = 0; i < 15; i++) { const x = lerp(x0 + 0.8, x1 - 2, i / 14), a = Math.atan2(top - low, x1 - x0); b.box(mat(wet('#6a5642', 0.6), 0.9), x, yAt(x), z, 0.16, 0.09, 3.0, { rz: -a, skip: 'y' }); }
  for (const s of [-1, 1]) b.tube(M.rusty, [[x0 + 0.3, yAt(x0 + 0.3) + 0.12, z + s * 0.85], [x1 - 1, yAt(x1 - 1) + 0.12, z + s * 0.85]], 0.05, { seg: 4 });
  for (const s of [-1, 1]) {
    // 양옆 벽: 땅에서는 낮은 턱, 물에서는 안벽과 이어진다.
    const Z = z + s * (half + 0.18), wall = [[x0, top - 0.4], [x0, QUAY + 0.17], [139.6, QUAY + 0.17], [x1 - 5, 1.0], [x1, 0.55], [x1, -4.5], [139, -4.5]];
    b.prism(quay, 0, 0, Z - 0.18, wall, 0.36, { back: true, maxEdge: 3 });
  }
  b.patch(quay, (u, v) => [x1, lerp(-4.5, low, v), z + lerp(half, -half, u)], 2, 1, {});
  // 권양기
  b.in(at(SLIP.x0 - 3.4, 2.4, z), () => {
    b.box(M.concrete, 0, 0, 0, 1.3, 0.16, 1.7, { bevel: 0.03, skip: 'y' });
    const green = mat(worn('#4d6f62', { rust: 0.35, blotch: 0.16, dirt: 0 }), 0.6, P.paint, { metal: 0.2 });
    for (const s of [-1, 1]) b.prism(green, 0, 0.16, s * 0.55 - 0.03, [[-0.45, 0], [0.45, 0], [0.18, 0.7], [-0.18, 0.7]], 0.06, { back: true });
    b.lathe(M.rusty, 0, 0.55, -0.52, [[0.32, 0], [0.32, 0.05], [0.19, 0.06], [0.19, 0.98], [0.32, 0.99], [0.32, 1.04]], 10, { rx: Math.PI / 2, crease: 0.5 });
    b.box(green, -0.15, 0.16, 0.85, 0.5, 0.42, 0.42, { bevel: 0.04 }); b.tube(M.steel, [[0.1, 0.72, 0], [3.3, 0.2, 0], [7.5, -0.95, 0]], 0.012, { seg: 3 });
  });
}

/** 갈대밭 물길 위의 다리. 도로의 높이와 굽이를 따라간다. road는 [x, z, 높이, 기울기] 목록이다. */
function bridge(b, road) {
  const path = road.map(([x, z, y], i) => { const a = road[Math.max(0, i - 1)], c = road[Math.min(road.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return { x, z, y: y - 0.07, tx: (c[0] - a[0]) / l, tz: (c[1] - a[1]) / l }; });
  const body = mat((x, y, z, nx, ny, nz) => { const c = worn('#aaa49a', { dirt: 0, blotch: 0.15, scale: 0.7 })(x, y, z, nx, ny, nz), low = smooth(0.7, -0.3, y); return c.map((v, i) => lerp(v, [0.06, 0.075, 0.045][i], low * 0.8)); }, 0.92, P.concrete), edge = mat(worn('#b8b2a6', { dirt: 0, blotch: 0.1 }), 0.88, P.concrete);
  sweep(b, path, [[-3.55, -0.62, body], [-4.12, -0.42, body], [-4.12, 0.24, edge], [-3.74, 0.24, edge], [-3.7, 0.0, body, 3], [3.7, 0.0, edge], [3.74, 0.24, edge], [4.12, 0.24, body], [4.12, -0.42, body], [3.55, -0.62, body]]);
  sweep(b, path, [[3.55, -0.62, body, 3], [-3.55, -0.62]]);
  const n = path.length - 1, local = (t, fn) => { const i = Math.min(n - 1, Math.floor(t)), f = t - i, p = path[i], q = path[i + 1]; b.in(at(lerp(p.x, q.x, f), lerp(p.y, q.y, f), lerp(p.z, q.z, f), Math.atan2(-p.tz, p.tx)), fn); };
  // 교각과 교대
  for (const k of [0.34, 0.66]) local(n * k, () => { b.box(body, 0, -1.15, 0, 0.95, 0.55, 7.0, { bevel: 0.06, maxEdge: 2.4 }); for (const z of [-2.3, 0, 2.3]) b.cyl(body, 0, -7.6, z, 0.4, 6.5, { seg: 10, caps: '' }); });
  for (const [t, s] of [[0.4, -1], [n - 0.4, 1]]) local(t, () => { b.box(mat(worn('#8f877b', { blotch: 0.28, scale: 2.4, dirt: 0 }), 0.95, P.stone), s * 0.6, -6.5, 0, 1.3, 5.95, 8.2, { skip: 'yY', maxEdge: 2.2 }); });
  // 난간: 콘크리트 기둥 사이에 쇠난간
  const teal = paint('#4f7f8a', 0.45);
  for (const s of [-1, 1]) {
    const pts = path.map((p) => [p.x + p.tz * s * 3.93, p.y + 0.24, p.z - p.tx * s * 3.93]);
    const even = pts.filter((_, i) => i % 2 === 0 || i === n);
    for (const h of [0.2, 0.42, 0.64]) b.tube(teal, even.map(([x, y, z]) => [x, y + h, z]), 0.022, { seg: 5 });
    b.tube(teal, even.map(([x, y, z]) => [x, y + 0.84, z]), 0.036, { seg: 6 });
    for (let i = 1; i < n; i++) b.tube(teal, [pts[i], [pts[i][0], pts[i][1] + 0.84, pts[i][2]]], 0.026, { seg: 5 });
    for (const [t, e] of [[0, 0], [n, 1]]) local(t, () => {
      const z = -s * 3.93;
      b.box(edge, 0, -0.4, z, 0.5, 1.62, 0.5, { bevel: 0.03, skip: 'y' }); b.box(edge, 0, 1.22, z, 0.62, 0.1, 0.62, { bevel: 0.03 });
      b.lathe(glow('#ffc888', 0.9), 0, 1.32, z, [[0.07, 0], [0.15, 0.1], [0.12, 0.27], [0, 0.33]], 9); b.lathe(M.iron, 0, 1.32, z, [[0.1, 0], [0.1, 0.03], [0.07, 0.03]], 8);
      // 이름판은 길에서 보이는 안쪽에 붙인다.
      b.in(at(0, 0.62, z + s * 0.252, s > 0 ? 0 : Math.PI), () => { b.box(mat('#3c3a36', 0.5, P.stone), 0, 0, 0, 0.4, 0.42, 0.02, { bevel: 0.006, skip: 'z' }); if ((s > 0) === (e === 0)) text(b, '해돋이교', mat('#d9c48f', 0.45, P.none, { metal: 0.4 }), 0, 0.17, 0.021, 0.075, { depth: 0.003, seg: 7, gap: 0.18 }); });
    });
  }
}

/** 길이 4 m, 폭 2.4 m의 나무 산책로. z 방향으로 잇는다. 윗면은 땅에서 0.06 m이고 아래로 0.5 m 내려간다. */
export const BOARDWALK_LAMP = [-1.12, 0.62, 0];
function boardwalk(b) {
  const plank = mat((x, y, z, nx, ny) => { const i = Math.floor((z + 2) / 0.2), k = 0.82 + 0.36 * noise(i * 3.7, 1, 2) + 0.12 * (noise(x * 3, i, z * 9) - 0.5), g = noise(i * 1.3, 7, 3); const c = [0.33, 0.215, 0.13], old = [0.3, 0.26, 0.215]; return c.map((v, q) => lerp(v, old[q], 0.25 + 0.5 * g) * k * (ny > 0.5 ? 1 : 0.8)); }, 0.82);
  for (let i = 0; i < 20; i++) { const j = (noise(i * 5.1, 2, 2) - 0.5) * 0.03; b.box(plank, j, 0.02, -1.9 + i * 0.2, 2.36, 0.04, 0.186, { skip: 'yxX', maxEdge: 1.4 }); }
  for (const s of [-1, 1]) { b.box(M.woodDark, s * 1.17, -0.5, 0, 0.07, 0.53, 4.0, { skip: 'yzZ', maxEdge: 2 }); b.box(M.woodGrey, s * 1.16, 0.03, 0, 0.1, 0.06, 4.0, { skip: 'yzZ' }); }
  b.box(M.dark, 0, -0.02, 0, 2.3, 0.02, 4.0, { skip: 'xXyzZ' });
  // 낮은 등
  b.box(M.iron, -1.12, 0.03, 0, 0.13, 0.5, 0.13, { bevel: 0.012, skip: 'y' }); b.box(glow('#ffc27c', 0.95), -1.12, 0.53, 0, 0.1, 0.1, 0.1, { skip: 'yY' }); b.box(M.iron, -1.12, 0.63, 0, 0.17, 0.03, 0.17, { bevel: 0.008 });
}

/** 높이 약 2 m의 테트라포드. 원점은 네 다리가 만나는 가운데이다. */
const tetra = (seg, bevel) => (b) => {
  const c = mat((x, y, z, nx, ny, nz) => { const k = 0.8 + 0.35 * noise(x * 2 + 5, y * 2, z * 2) - 0.12 * noise(x * 7, y * 7, z * 7); return [0.335 * k, 0.325 * k, 0.3 * k]; }, 0.94, P.concrete);
  const r0 = 0.44, r1 = 0.3, l = 1.18, dirs = [[0, 1, 0], [0, -1 / 3, 0.9428], [0.8165, -1 / 3, -0.4714], [-0.8165, -1 / 3, -0.4714]];
  for (const d of dirs) {
    const v = new Vector3(...d), ry = Math.atan2(v.x, v.z), rx = Math.acos(v.y);
    b.lathe(c, 0, 0, 0, bevel ? [[r0, 0.12], [r1, l - 0.07], [r1 - 0.07, l], [0, l]] : [[r0, 0.12], [r1, l], [0, l]], seg, { ry, rx, crease: 0.5 });
  }
};

/** 바깥쪽 비탈에 세 줄로 쌓은 테트라포드: [x, y, z, rx, ry, rz, s] */
export function tetrapodPlaces() {
  const rand = random(77), out = [], length = BREAKWATER_LENGTH, curve = breakwaterPath, n = curve.length - 1;
  const rows = [[3.7, 1.5], [5.5, 0.6], [7.4, -0.4]];
  const drop = (x, z, y) => out.push([x, y, z, rand() * 6.283, rand() * 6.283, rand() * 6.283, 0.86 + rand() * 0.26].map((v) => Math.round(v * 100) / 100));
  rows.forEach(([o, y], k) => {
    const gap = 2.12 + k * 0.08, count = Math.floor((length - 8) / gap);
    for (let i = 0; i <= count; i++) {
      const s = 7 + (k % 2) * gap * 0.5 + i * gap + (rand() - 0.5) * 0.5;
      if (s > length + 0.5) continue;
      const t = Math.min(n - 1e-3, (s / length) * n), j = Math.floor(t), f = t - j, p = curve[j], q = curve[j + 1], O = o + (rand() - 0.5) * 0.6;
      drop(lerp(p.x, q.x, f) + lerp(p.tz, q.tz, f) * O, lerp(p.z, q.z, f) - lerp(p.tx, q.tx, f) * O, y + (rand() - 0.5) * 0.35);
    }
  });
  // 끝을 감싸는 반원
  const e = curve[n], cx = e.x + e.tx * 2.1 + e.tz * 0.3, cz = e.z + e.tz * 2.1 - e.tx * 0.3, base = Math.atan2(-e.tx, e.tz);
  for (const [R, y, count] of [[6.0, 0.9, 9], [7.8, -0.1, 11]]) for (let i = 0; i < count; i++) { const a = base + lerp(0.05, 2.5, i / (count - 1)) + (rand() - 0.5) * 0.1; drop(cx + Math.cos(a) * R, cz + Math.sin(a) * R, y + (rand() - 0.5) * 0.3); }
  return out;
}

export const coast = (road) => ({ pier, breakwater, seawall, slipway, bridge: (b) => bridge(b, road), boardwalk, tetrapod: tetra(8, true), 'tetrapod-far': tetra(5, false) });
/** 도로 자료에서 다리가 놓일 구간만 고른다. 자료가 없으면 layout의 중심선으로 짐작한다. */
export function bridgeRoad(world, roadLoop) {
  if (world) {
    const k = world.map((p, i) => [Math.hypot(p[0] - 36, p[1] - 244), i]).sort((a, c) => a[0] - c[0])[0][1];
    return Array.from({ length: 18 }, (_, i) => world[(k - 9 + i + world.length) % world.length]);
  }
  const c = new CatmullRomCurve3(roadLoop.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal'), total = c.getLength();
  let best = [Infinity, 0];
  for (let i = 0; i < 4000; i++) { const p = c.getPointAt(i / 4000), d = Math.hypot(p.x - 36, p.z - 244); if (d < best[0]) best = [d, i / 4000]; }
  return Array.from({ length: 18 }, (_, i) => { const p = c.getPointAt((best[1] + ((i - 9) * 2) / total + 1) % 1); return [p.x, p.z, 5.15, 0]; });
}
