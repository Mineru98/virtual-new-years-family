/**
 * 민락 어항. quay, mole, pier, pontoon은 월드 좌표 그대로 만들어 shore-coast.glb에 담고,
 * 나머지(시장, 상자, 그물, 테트라포드)는 원점에 만들어 배치한다.
 */
import { spline } from '../../world/field.mjs';
import { PROPS } from '../village/props.mjs';
import * as F from '../village/fittings.mjs';
import { LED, M, P, TAU, at, cloth, flat, glow, lerp, mat, noise, paint, quad, random, smooth, timber, timberDark, washed, white, words, worn } from './parts.mjs';
import { spots } from './path.mjs';

/** 안벽 윗면의 높이(m) */
export const QUAY = 2.48;
/** 안벽 앞면의 선. 지형의 물가보다 2.6 m 바다 쪽이고, 남서쪽에서 북동쪽으로 간다. */
const water = [[155.9, -226], [152.9, -234.2], [152.8, -245], [161.9, -260.2], [187.7, -284], [215.5, -305.8], [246.3, -328.2]];
export const quayLine = (() => {
  const dense = spline(water, 3), out = [];
  dense.forEach(([x, z], i) => { const a = dense[Math.max(0, i - 1)], c = dense[Math.min(dense.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); out.push({ x, z, tx: (c[0] - a[0]) / l, tz: (c[1] - a[1]) / l }); });
  return out;
})();
/** 등대가 선 방파제. x = 252에서 남쪽으로 뻗고 끝이 둥글다. */
export const MOLE = { x: spots.lighthouse.x, from: -338, to: spots.lighthouse.z, half: 6.3, head: 12.8, top: QUAY };
/** (x, z)에서 heading의 반대쪽으로 갈 때 안벽까지의 거리 */
const toQuay = (x, z, heading) => {
  const dx = -Math.sin(heading), dz = -Math.cos(heading);
  for (let i = 0; i < quayLine.length - 1; i++) {
    const a = quayLine[i], c = quayLine[i + 1], ex = c.x - a.x, ez = c.z - a.z, k = dx * ez - dz * ex, t = ((a.x - x) * ez - (a.z - z) * ex) / k, u = ((a.x - x) * dz - (a.z - z) * dx) / k;
    if (t > 0 && u >= 0 && u <= 1) return t;
  }
  throw new Error('안벽과 만나지 않습니다');
};
/** 어선을 대는 잔교. heading 방향으로 뻗는다. 안벽과 비스듬히 만나므로 flat만큼은 평평하게 안벽 위에 걸친다. */
export const PIER = (() => { const h = spots.pier.heading, d = [Math.sin(h), Math.cos(h)], half = 1.9, sides = [-1, 1].map((s) => toQuay(spots.pier.x + s * half * d[1], spots.pier.z - s * half * d[0], h)), back = Math.max(...sides) + 0.1, ahead = 4.5; return { x: spots.pier.x + (d[0] * (ahead - back)) / 2, z: spots.pier.z + (d[1] * (ahead - back)) / 2, length: back + ahead, flat: back - Math.min(...sides) + 0.1, half, y: 1.5, heading: h }; })();
/** 배 옆의 뜬 다리. 안벽에서 비탈을 타고 내려간다. */
export const PONTOONS = [spots.boatA, spots.boatB].map((boat) => { const h = boat.heading, d = [Math.sin(h), Math.cos(h)], side = [-d[1], d[0]], x = boat.x + side[0] * 2.45, z = boat.z + side[1] * 2.45, back = toQuay(x, z, h) + 0.3; return { x, z, d, heading: h, back, ahead: 3.6, ramp: 6, half: 1.05, y: 0.52 }; });

const wet = (hex, top = 1.0) => {
  const dry = worn(hex, { dirt: 0, blotch: 0.16, scale: 0.6 });
  return (x, y, z, nx, ny, nz) => {
    const c = dry(x, y, z, nx, ny, nz), n = noise(x * 0.8, y * 2, z * 0.8), edge = smooth(top + 0.3, top - 0.5, y + (n - 0.5) * 0.7), low = smooth(0.35, -0.1, y + (n - 0.5) * 0.3), algae = [0.07, 0.09, 0.05], dark = [0.032, 0.04, 0.03];
    return c.map((v, i) => lerp(lerp(v, algae[i] * (0.8 + n * 0.5), edge * 0.8), dark[i], low * 0.85));
  };
};
const concrete = mat(wet('#a39d93'), 0.9, P.concrete), way = mat(worn('#a8a298', { dirt: 0, blotch: 0.12, scale: 0.35 }), 0.88, P.granite), curb = mat((x, y, z) => (Math.floor((x + z) / 1.6) % 2 ? [0.5, 0.33, 0.07] : [0.32, 0.31, 0.29]).map((v) => v * (0.8 + 0.35 * noise(x * 2, y, z * 2))), 0.8, P.concrete);
const rust = mat(worn('#5a4238', { rust: 0.5, dirt: 0 }), 0.7, P.metal, { metal: 0.35 });

/** 단면 [바다 쪽 거리, 높이, 재질]을 길을 따라 민다. 바다는 (-tz, tx) 쪽이다. */
function sweep(b, line, profile) {
  for (let k = 0; k < profile.length - 1; k++) {
    const [o0, y0, m = concrete, rows = 1] = profile[k], [o1, y1] = profile[k + 1], faces = [];
    const p = (q, v) => { const o = lerp(o0, o1, v); return [q.x - q.tz * o, lerp(y0, y1, v), q.z + q.tx * o]; };
    for (let i = 0; i < line.length - 1; i++) for (let r = 0; r < rows; r++) faces.push([p(line[i], r / rows), p(line[i + 1], r / rows), p(line[i + 1], (r + 1) / rows), p(line[i], (r + 1) / rows)].reverse());
    b.put(flat(faces), m);
  }
}
const bollard = (b, x, y, z) => b.lathe(rust, x, y, z, [[0.2, 0], [0.13, 0.06], [0.11, 0.24], [0.2, 0.3], [0.19, 0.38], [0, 0.42]], 9, { crease: 0.9 });
const tyre = (b, x, y, r = 0.36) => { b.lathe(M.rubber, x, y, 0.02, [[r * 0.55, 0], [r * 0.92, 0], [r, 0.07], [r, 0.14], [r * 0.9, 0.2], [r * 0.55, 0.19]], 9, { rx: Math.PI / 2, crease: 0.9 }); };
const ladder = (b, x, top, bottom) => { for (const s of [-1, 1]) b.tube(rust, [[x + s * 0.2, bottom, 0.12], [x + s * 0.2, top + 0.45, 0.12], [x + s * 0.2, top + 0.5, -0.1], [x + s * 0.2, top, -0.3]], 0.022, { seg: 4 }); for (let y = bottom + 0.2; y < top + 0.1; y += 0.34) b.tube(rust, [[x - 0.2, y, 0.12], [x + 0.2, y, 0.12]], 0.016, { seg: 3 }); };
/** 구명환 걸이 */
function lifeRing(b) {
  b.box(paint('#c0573c', 0.5), 0, 0, 0, 0.1, 1.25, 0.08, { skip: 'y' }); b.box(white, 0, 0.74, 0.01, 0.74, 0.74, 0.08, { bevel: 0.02 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, c = ((i + 1) / 12) * TAU; b.tube(paint(i % 3 === 0 ? '#e5e2d8' : '#c8582f', 0.55), [[Math.cos(a) * 0.26, 1.11 + Math.sin(a) * 0.26, 0.11], [Math.cos(c) * 0.26, 1.11 + Math.sin(c) * 0.26, 0.11]], 0.055, { seg: 5 }); }
}

function quay(b) {
  b.part.ao = { floor: null, distance: 2.4 };
  sweep(b, quayLine, [[-5, QUAY - 0.5, way], [-5, QUAY, way, 2], [-0.42, QUAY, curb], [-0.4, QUAY + 0.17, curb], [-0.06, QUAY + 0.17, concrete], [0, QUAY + 0.1, concrete, 4], [0.12, -5]]);
  const n = quayLine.length, local = (i, fn) => { const p = quayLine[i]; b.in(at(p.x, 0, p.z, Math.atan2(-p.tz, p.tx)), fn); };
  // 벽의 좌표계는 x가 안벽을 따라가고 +z가 바다이다.
  for (let i = 3; i < n - 2; i += 3) local(i, () => { if (i % 2) { bollard(b, 0, QUAY, -0.85); tyre(b, 1.2, 1.35, 0.4); } else tyre(b, 0, 1.3, 0.4); });
  for (const i of [9, 24, 38]) if (i < n) local(i, () => ladder(b, 0.8, QUAY, -0.4));
}

function mole(b) {
  const { x, from, to, half, head, top } = MOLE;
  b.part.ao = { floor: null, distance: 2.4 };
  const n = 12, zs = Array.from({ length: n + 1 }, (_, i) => lerp(from, to - Math.sqrt(head * head - half * half) + 0.05, i / n));
  const strip = (x0, y0, x1, y1, m, rows = 1) => { const f = []; for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) { const p = (z, v) => [lerp(x0, x1, v), lerp(y0, y1, v), z]; f.push([p(zs[i], r / rows), p(zs[i], (r + 1) / rows), p(zs[i + 1], (r + 1) / rows), p(zs[i + 1], r / rows)].reverse()); } b.put(flat(f), m); };
  // 서쪽(어항)에서 동쪽(바다)으로: 벽, 턱, 길, 파도막이벽, 바깥 비탈
  strip(x - half - 0.1, -5, x - half, top + 0.1, concrete, 3); strip(x - half, top + 0.1, x - half + 0.05, top + 0.18, concrete); strip(x - half + 0.05, top + 0.18, x - half + 0.36, top + 0.18, curb); strip(x - half + 0.36, top + 0.18, x - half + 0.38, top, curb);
  strip(x - half + 0.38, top, x + half - 1.05, top, way, 3); strip(x + half - 1.05, top, x + half - 0.95, top + 1.02, way); strip(x + half - 0.95, top + 1.02, x + half - 0.1, top + 1.02, way); strip(x + half - 0.1, top + 1.02, x + half + 0.3, -5, concrete, 3);
  // 둥근 머리: 바다 쪽 반원에는 파도막이벽이 이어진다.
  const open = Math.asin(half / head), seg = 30, ring = (r0, y0, r1, y1, m, a0, a1, rows = 1) => { const f = [], k = Math.max(3, Math.round((seg * Math.abs(a1 - a0)) / TAU)); for (let i = 0; i < k; i++) for (let r = 0; r < rows; r++) { const p = (u, v) => { const a = lerp(a0, a1, u), R = lerp(r0, r1, v); return [x + Math.sin(a) * R, lerp(y0, y1, v), to + Math.cos(a) * R]; }; f.push([p(i / k, r / rows), p((i + 1) / k, r / rows), p((i + 1) / k, (r + 1) / rows), p(i / k, (r + 1) / rows)]); } b.put(flat(f), m); };
  const start = -Math.PI + open, end = Math.PI - open, wall = -0.55;
  ring(head + 0.3, -5, head, top + 0.1, concrete, start, end, 3); ring(head, top, 0, top, way, -Math.PI, Math.PI, 3);
  ring(head, top + 0.1, head - 0.34, top + 0.18, curb, start, wall); ring(head - 0.34, top + 0.18, head - 0.36, top, curb, start, wall);
  ring(head, top, head - 0.1, top + 1.02, concrete, wall, end); ring(head - 0.1, top + 1.02, head - 0.9, top + 1.02, way, wall, end); ring(head - 0.9, top + 1.02, head - 1, top, way, wall, end);
  { const p = (r, y) => [x + Math.sin(wall) * r, y, to + Math.cos(wall) * r]; b.put(flat([[p(head - 1, top), p(head, top), p(head - 0.1, top + 1.02), p(head - 0.9, top + 1.02)].reverse()]), way); }
  // 줄눈
  for (let i = 1; i < n; i++) b.box(M.black, x - 0.35, top + 0.002, zs[i], half * 2 - 1.5, 0.003, 0.05, { skip: 'yxXzZ' });
  for (let i = 0; i < 8; i++) bollard(b, x - half + 0.85, top, lerp(from + 6, -278, i / 7));
  b.in(at(x - half, 0, 0, -Math.PI / 2), () => { for (let i = 0; i < 7; i++) tyre(b, lerp(-322, -280, i / 6), 1.25); ladder(b, -304, top, -0.4); });
  b.in(at(x + half - 1.02, top, -300, -Math.PI / 2), () => lifeRing(b)); b.in(at(x - 7.6, top, to + 5.2, 2.5), () => lifeRing(b));
}

/** 말뚝 위에 얹은 나무 잔교. 길 방향이 heading(+z)이다. */
function pier(b) {
  const { x, z, length: L, flat: level, half, y, heading } = PIER;
  b.part.ao = { floor: null, distance: 1.6 };
  b.in(at(x, 0, z, heading), () => {
    const slope = level + 5.2, boards = Math.round(L / 0.24), high = (q) => lerp(QUAY + 0.02, y, smooth(-L / 2 + level, -L / 2 + slope, q));
    for (let i = 0; i < boards; i++) { const q = -L / 2 + (L / boards) * (i + 0.5); b.box(timber(400 + i, { grey: 0.55 }), (noise(i, 2, 7) - 0.5) * 0.05, high(q) - 0.05, q, half * 2, 0.05, L / boards - 0.012, { skip: 'yxX' }); }
    for (const s of [-1, 1]) {
      b.box(timberDark, s * (half - 0.25), y - 0.33, slope / 2, 0.16, 0.28, L - slope, { skip: 'Yz' }); b.box(timberDark, s * (half - 0.06), y, slope / 2, 0.12, 0.12, L - slope, { bevel: 0.02, skip: 'y' });
      for (let i = 0; i < 9; i++) { const q = -L / 2 + slope + ((L - slope - 0.4) * i) / 8; b.cyl(mat(wet('#5e4a3a', 0.8), 0.92), s * (half - 0.05), -5, q, 0.15, y + 5 + (i % 2 ? 0.1 : 0.72), { seg: 8 }); if (i % 2 === 0) { b.lathe(mat('#a08a62', 0.95, P.rope), s * (half - 0.05), y + 0.36, q, [[0.165, 0], [0.18, 0.03], [0.165, 0.06], [0.18, 0.09], [0.165, 0.12]], 8, { crease: 2 }); b.lathe(white, s * (half - 0.05), y + 0.7, q, [[0.155, 0], [0.155, 0.04], [0, 0.06]], 8); } }
    }
    for (let i = 0; i < 9; i++) b.box(timberDark, 0, y - 0.48, -L / 2 + slope + ((L - slope - 0.4) * i) / 8, half * 2 + 0.3, 0.16, 0.16, { skip: 'Y' });
    // 난간 줄
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const q0 = -L / 2 + slope + ((L - slope - 0.4) * i) / 4, q1 = -L / 2 + slope + ((L - slope - 0.4) * (i + 1)) / 4, pts = Array.from({ length: 7 }, (_, k) => { const t = k / 6; return [s * (half - 0.05), y + 0.56 - 0.5 * t * (1 - t), lerp(q0, q1, t)]; }); b.tube(mat('#b7a27a', 0.95, P.rope), pts, 0.022, { seg: 4 }); }
    F.ropeCoil(b, -1.1, y, 8, 0.24, 4); F.crate(b, 1.15, y, 11.4, '#4d7a86', { ry: 0.2 }); F.crate(b, 1.15, y + 0.28, 11.4, '#a8553d', { ry: 0.05 }); F.bucket(b, -1.2, 11.9, 0.17, 0.24, paint('#5f9aa0'), { y });
    // 끝에 앉아 쉬는 자리와 등
    b.box(timber(470, { light: 1.1 }), 0, y + 0.38, L / 2 - 0.55, 1.7, 0.05, 0.4, { bevel: 0.012 }); for (const s of [-1, 1]) b.box(timberDark, s * 0.68, y, L / 2 - 0.55, 0.1, 0.38, 0.34, { skip: 'yY' });
    for (const [px, q] of [[half - 0.32, L / 2 - 0.4], [-half + 0.32, -L / 2 + slope + 1]]) { b.box(timberDark, px, y, q, 0.15, 0.95, 0.15, { bevel: 0.012, skip: 'y' }); b.box(LED, px, y + 0.95, q, 0.12, 0.15, 0.12, { skip: 'yY' }); b.box(timberDark, px, y + 1.1, q, 0.19, 0.045, 0.19, { bevel: 0.012 }); }
  });
}
export const PIER_LIGHTS = [[PIER.half - 0.32, PIER.length / 2 - 0.4], [-PIER.half + 0.32, -PIER.length / 2 + PIER.flat + 6.2]];

/** 배 옆의 뜬 다리와, 안벽에서 내려가는 비탈 */
function pontoon(b) {
  b.part.ao = { floor: null, distance: 1.4 };
  for (const { x, z, heading, back, ahead, ramp, half, y } of PONTOONS) b.in(at(x, 0, z, heading), () => {
    const from = -back + ramp, L = ahead - from;
    const boards = Math.round(L / 0.24);
    for (let i = 0; i < boards; i++) b.box(timber(500 + i, { grey: 0.5 }), 0, y - 0.045, from + (L / boards) * (i + 0.5), half * 2, 0.045, L / boards - 0.012, { skip: 'yxX' });
    for (const s of [-1, 1]) { b.box(white, s * (half + 0.02), y - 0.3, (from + ahead) / 2, 0.07, 0.3, L, { bevel: 0.015, skip: 'y' }); for (let i = 0; i < 4; i++) b.box(mat(wet('#3d4a52', 0.3), 0.7), s * (half - 0.4), -0.3, from + ((i + 0.5) * L) / 4, 0.62, 0.55, L / 4 - 0.5, { skip: 'Y' }); for (let i = 0; i < 4; i++) { const q = from + 1 + ((L - 2) * i) / 3; b.tube(M.steel, [[s * (half - 0.14), y, q - 0.14], [s * (half - 0.14), y + 0.1, q - 0.08], [s * (half - 0.14), y + 0.1, q + 0.08], [s * (half - 0.14), y, q + 0.14]], 0.022, { seg: 5 }); } }
    b.box(white, 0, y - 0.3, ahead + 0.02, half * 2 + 0.1, 0.3, 0.07, { bevel: 0.015, skip: 'y' });
    for (const [s, q] of [[-1, from + L * 0.3], [-1, ahead - 0.4]]) { b.cyl(mat(wet('#8f9a9e', 0.8), 0.6, P.metal, { metal: 0.4 }), s * (half + 0.24), -5, q, 0.13, 7.4, { seg: 9 }); b.lathe(paint('#c8582f'), s * (half + 0.24), 2.4, q, [[0.135, 0], [0.13, 0.05], [0, 0.2]], 9); }
    // 비탈과 그 난간
    const a = Math.atan2(QUAY - y, ramp), l = Math.hypot(ramp, QUAY - y) + 0.3;
    b.in(at(0, (QUAY + y) / 2 + 0.03, from - ramp / 2, 0, 1, 1, 1, a), () => {
      b.box(mat('#8d9294', 0.55, P.metal, { metal: 0.6 }), 0, -0.07, 0, 1.5, 0.07, l, { bevel: 0.01 });
      for (let i = 0; i < 14; i++) b.box(M.steel, 0, 0, -l / 2 + (l * (i + 0.5)) / 14, 1.3, 0.014, 0.035, { skip: 'yxX' });
      for (const s of [-1, 1]) F.railing(b, [[s * 0.75, 0, -l / 2 + 0.1], [s * 0.75, 0, l / 2 - 0.1]], { h: 0.92, material: M.steel, gap: 0, mid: 1, post: 1.5, r: 0.02 });
    });
    b.box(timberDark, -half + 0.16, y, ahead - 0.2, 0.13, 0.7, 0.13, { skip: 'y' }); b.box(LED, -half + 0.16, y + 0.7, ahead - 0.2, 0.11, 0.13, 0.11, { skip: 'yY' }); b.box(timberDark, -half + 0.16, y + 0.83, ahead - 0.2, 0.17, 0.04, 0.17, {});
  });
}

/** 활어시장. 앞이 트인 긴 가게로, 수조와 대야가 늘어서 있다. 앞이 +z(물 쪽)이다. */
export const MARKET_SIZE = { w: 14, d: 8.4 };
function market(b) {
  const { w, d } = MARKET_SIZE, h = 3.3, wall = mat(worn('#d9d4c6', { dirt: 0.4, blotch: 0.1, dirtHeight: 0.6 }), 0.9, P.plaster), teal = paint('#3f7f8c', 0.5), front = d / 2 - 2.6;
  b.box(way, 0, -0.35, 0, w + 1.2, 0.47, d + 1.2, { bevel: 0.03, skip: 'y', maxEdge: b.far ? 0 : 3 });
  b.side('back', d / 2, () => b.box(wall, 0, 0.12, -0.1, w, h, 0.2, { skip: 'yYZ'.replace('Z', '') }));
  for (const s of [-1, 1]) b.box(wall, s * (w / 2 - 0.1), 0.12, -1.3, 0.2, h, d - 2.6, { skip: 'yY', maxEdge: b.far ? 0 : 1.6 });
  const glowWall = washed(mat(worn('#cfd2cb', { dirt: 0.2 }), 0.85, P.plaster), 0.34);
  b.box(glowWall, 0, 0.12, -d / 2 + 0.32, w - 0.4, h, 0.02, { skip: 'zxXyY' });
  // 지붕: 골함석 맞배지붕과 앞 처마
  const roof = mat(worn('#3d6f8e', { dirt: 0, blotch: 0.14, rust: 0.12, fade: 0.1 }), 0.55, P.rooftile, { metal: 0.2 }), top = h + 1.55, eave = h + 0.12;
  for (const s of [1, -1]) { const p = [[-w / 2 - 0.5, eave, s * (d / 2 + 0.55)], [w / 2 + 0.5, eave, s * (d / 2 + 0.55)], [w / 2 + 0.5, top, 0], [-w / 2 - 0.5, top, 0]]; b.put(flat([s > 0 ? p : [...p].reverse()]), roof); const u = p.map(([x, y, z]) => [x, y - 0.07, z]); b.put(flat([s > 0 ? [...u].reverse() : u]), washed(M.woodDark, 0.12)); b.box(teal, 0, eave - 0.16, s * (d / 2 + 0.53), w + 1, 0.2, 0.05, {}); }
  for (const s of [-1, 1]) b.put(flat([s > 0 ? [[w / 2, h, d / 2], [w / 2, h, -d / 2], [w / 2, top - 0.1, 0]] : [[-w / 2, h, -d / 2], [-w / 2, h, d / 2], [-w / 2, top - 0.1, 0]]]), wall);
  // 앞쪽 기둥과 간판
  for (let i = 0; i <= 4; i += b.far ? 4 : 1) b.box(teal, lerp(-w / 2 + 0.15, w / 2 - 0.15, i / 4), 0.12, d / 2 - 0.15, 0.18, h - 0.1, 0.18, { skip: 'yY' });
  b.box(washed(paint('#24405c', 0.5), 0.4), 0, h - 0.8, d / 2 + 0.02, w - 0.4, 0.62, 0.1, { bevel: b.far ? 0 : 0.015 });
  const letter = { ...mat('#fff1cf', 0.5), emissive: 0.75, bakeAO: false };
  if (b.far) b.put(quad([-1.4, h - 0.68, d / 2 + 0.08], [1.4, h - 0.68, d / 2 + 0.08], [1.4, h - 0.3, d / 2 + 0.08], [-1.4, h - 0.3, d / 2 + 0.08]), { ...letter, emissive: 0.35 });
  else { b.put(words('활어시장', 0.44, { gap: 0.3, weight: 0.14 }), letter, 0, h - 0.71, d / 2 + 0.072); b.put(words('회', 0.4), letter, -4.6, h - 0.7, d / 2 + 0.072); b.put(words('해물', 0.38, { gap: 0.24 }), letter, 4.5, h - 0.69, d / 2 + 0.072); }
  // 수조: 푸른 불빛이 비치는 유리 상자 두 층
  const glass = { ...mat('#7fd0cf', 0.1, P.none), emissive: 0.6, bakeAO: false }, glassDim = { ...mat('#3f8f98', 0.1), emissive: 0.34, bakeAO: false };
  for (let i = 0; i < 4; i++) {
    const x = lerp(-w / 2 + 1.75, w / 2 - 1.75, i / 3);
    if (b.far) { b.box(glassDim, x, 0.3, front, 2.82, 1.5, 0.84, { skip: 'yYz' }); continue; }
    for (const [y, th] of [[0.32, 0.62], [1.14, 0.5]]) {
      b.box(M.alu, x, 0.12 + y - 0.2, front, 2.9, 0.2, 0.92, { skip: 'yY' }); b.box(glassDim, x, 0.12 + y, front, 2.82, th, 0.84, { skip: 'yY' }); b.put(quad([x - 1.41, 0.12 + y + th - 0.07, front + 0.42], [x + 1.41, 0.12 + y + th - 0.07, front + 0.42], [x + 1.41, 0.12 + y + th - 0.07, front - 0.42], [x - 1.41, 0.12 + y + th - 0.07, front - 0.42]), glass);
      if (b.far) continue;
      for (const q of [-1.42, -0.47, 0.47, 1.42]) b.box(M.alu, x + q, 0.12 + y, front + 0.43, 0.035, th, 0.035, { skip: 'yYz' });
      const r = random(i * 7 + Math.round(y * 10)), fish = [mat('#4d5a5c', 0.5), mat('#c98a6a', 0.5), mat('#7a6a4a', 0.55)];
      for (let k = 0; k < 5; k++) { const fx = x - 1.2 + r() * 2.4, fy = 0.12 + y + 0.12 + r() * (th - 0.3), s = 0.13 + r() * 0.09, dir = r() < 0.5 ? 1 : -1; b.put(flat([[[-s, 0, 0], [-s * 0.3, -s * 0.32, 0], [s * 0.5, -s * 0.2, 0], [s * 0.72, 0, 0], [s * 0.5, s * 0.2, 0], [-s * 0.3, s * 0.32, 0]], [[s * 0.6, 0, 0], [s * 1.05, -s * 0.3, 0], [s * 1.05, s * 0.3, 0]]].map((f) => f.map(([p, q, t]) => [p, q, t]))), { ...fish[k % 3], emissive: 0.1 }, fx, fy, front + 0.424, { ry: dir > 0 ? 0 : 0 }); }
    }
    b.tube(M.pvc, [[x + 1.2, 1.95, front], [x + 1.2, 2.5, front - 0.3], [x + 1.2, h, front - 0.3]], 0.025, { seg: 4 });
    // 갓을 씌운 전구
    b.tube(M.black, [[x, h + 0.4, front + 1.1], [x, 2.62, front + 1.1]], 0.008, { seg: 3 }); b.lathe(paint('#2f5f4e'), x, 2.44, front + 1.1, [[0.2, 0], [0.06, 0.13], [0.03, 0.2]], b.far ? 5 : 10); b.lathe(glow('#ffe0ae', 1), x, 2.38, front + 1.1, [[0, 0], [0.07, 0.05], [0.05, 0.12]], b.far ? 5 : 8);
  }
  if (b.far) return;
  // 처마 밑의 줄무늬 차양과 앞에 늘어놓은 고무대야
  const stripes = 24, colors = ['#c9573f', '#e8e0cc'].map((c) => washed(cloth(c), 0.18));
  for (let i = 0; i < stripes; i++) { const x0 = lerp(-w / 2, w / 2, i / stripes), x1 = lerp(-w / 2, w / 2, (i + 1) / stripes); for (const f of [false, true]) b.patch(colors[i % 2], (u, v) => [lerp(x0, x1, u), h - 0.84 - 0.34 * v, d / 2 + 0.06 + 1.15 * v], 1, 1, { flip: !f }); b.put(quad([x0, h - 1.34, d / 2 + 1.215], [x1, h - 1.34, d / 2 + 1.215], [x1, h - 1.18, d / 2 + 1.21], [x0, h - 1.18, d / 2 + 1.21]), colors[i % 2]); }
  const basin = [M.rubberBasin, mat('#a8432f', 0.7, P.rubber), mat('#3f6f86', 0.7, P.rubber)], r = random(11), sea = { ...mat('#8fb8b8', 0.12), emissive: 0.1 };
  for (let i = 0; i < 9; i++) {
    const x = lerp(-w / 2 + 1, w / 2 - 1, i / 8) + (r() - 0.5) * 0.3, z = d / 2 + 0.05 + (i % 2) * 0.3, R = 0.32 + 0.07 * r();
    b.lathe(basin[i % 3], x, 0.12, z, [[R * 0.78, 0], [R, 0.2], [R * 1.06, 0.22], [R * 0.94, 0.2], [R * 0.86, 0.14]], 9, { crease: 0.7 }); b.lathe(sea, x, 0.27, z, [[R * 0.92, 0], [0, 0.002]], 9);
    const kind = i % 3, shell = mat(['#6f5a48', '#b86a52', '#3f3a3a'][kind], 0.6);
    for (let k = 0; k < 6; k++) { const a = k * 2.4 + i, q = R * 0.55 * Math.sqrt(k / 6); b.lathe(shell, x + Math.cos(a) * q, 0.26, z + Math.sin(a) * q, [[0.07, 0], [0, 0.05]], 5, { crease: 2, ry: a }); }
  }
  for (const [x, c] of [[-3.4, '#c9573f'], [-2.9, '#4f8fa0'], [3.2, '#4f8fa0']]) F.stool(b, x, d / 2 - 0.9, c, 0.12);
}

/** 스티로폼 상자와 플라스틱 상자 더미 */
const { crates, 'net-pile': netPile, 'drying-rack': dryingRack } = PROPS;
/** 말려 둔 부표와 통발 */
function buoys(b) {
  const r = random(4);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, q = 0.17 * i ** 0.62; F.buoy(b, Math.cos(a) * q, i > 5 ? 0.42 : 0.18, Math.sin(a) * q, 0.17 + r() * 0.03, ['#c9672f', '#d3a63c', '#d9d3c4', '#b8432f'][i % 4], { rz: r() * 1.4, rx: r() }); }
  F.trap(b, 1.05, 0, 0.1, {}); F.trap(b, 1.02, 0.22, 0.05, { ry: 0.6 }); F.trap(b, 1.55, 0, -0.15, { ry: 1 }); F.ropeCoil(b, -0.95, 0, 0.35, 0.26, 4);
}
/** 높이 약 2 m의 테트라포드 */
const tetra = (seg, bevel) => (b) => {
  const c = mat((x, y, z) => { const k = 0.8 + 0.35 * noise(x * 2 + 5, y * 2, z * 2) - 0.12 * noise(x * 7, y * 7, z * 7); return [0.335 * k, 0.325 * k, 0.3 * k]; }, 0.94, P.concrete), r0 = bevel ? 0.44 : 0.5, r1 = bevel ? 0.3 : 0.35, l = 1.18;
  for (const [vx, vy, vz] of [[0, 1, 0], [0, -1 / 3, 0.9428], [0.8165, -1 / 3, -0.4714], [-0.8165, -1 / 3, -0.4714]]) b.lathe(c, 0, 0, 0, bevel ? [[r0, 0.12], [r1, l - 0.07], [r1 - 0.07, l], [0, l]] : [[r0, 0.12], [r1, l], [0, l]], seg, { ry: Math.atan2(vx, vz), rx: Math.acos(vy), crease: 0.5 });
};
/** 방파제 바깥(동쪽과 남동쪽)에 쌓은 테트라포드 [x, y, z, rx, ry, rz, 크기] */
export function tetrapodPlaces() {
  const r = random(77), out = [], { x, from, to, half, head } = MOLE;
  const drop = (px, pz, y) => out.push([px, y, pz, r() * TAU, r() * TAU, r() * TAU, 0.9 + r() * 0.26].map((v) => Math.round(v * 100) / 100));
  [[1.5, 1.25], [3.3, 0.35], [5.2, -0.6]].forEach(([o, y], k) => {
    const gap = 2.15 + k * 0.1, end = to - 8;
    for (let z = from + 3 + (k % 2) * 1.1; z < end; z += gap) drop(x + half + o + (r() - 0.5) * 0.5, z + (r() - 0.5) * 0.5, y + (r() - 0.5) * 0.35);
    const R = head + o, count = Math.round((2.35 * R) / gap);
    for (let i = 0; i <= count; i++) { const a = lerp(2.45, 0.1, i / count); drop(x + Math.sin(a) * R, to + Math.cos(a) * R, y + (r() - 0.5) * 0.35); }
  });
  return out;
}

export const COAST = { quay, mole, pier, pontoon };
export const HARBOUR = { market, crates, 'net-pile': netPile, 'drying-rack': dryingRack, buoys, 'life-ring': lifeRing, tetrapod: tetra(8, true), 'tetrapod-far': tetra(3, false) };
