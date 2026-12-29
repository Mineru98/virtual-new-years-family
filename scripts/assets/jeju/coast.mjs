/** 지도의 좌표에 그대로 만드는 것: 성산포항의 안벽과 부두, 일출봉의 나무 계단과 전망 마루, 섭지코지의 연대 */
import { M, P, at, lerp, mat, noise, paint, smooth, worn } from '../village/lib.mjs';
import * as F from '../village/fittings.mjs';
import { lump, stoneGeometry, wall } from './stone.mjs';

export const QUAY = { x0: 84, x1: 170, z: -404.6, y: 2.42 };
export const PIER = { x: 140, half: 3, z0: -404, ramp: -410, z1: -462, y: 1.6 };
/** 연대: 바다를 살피고 연기로 소식을 알리던 네모난 돌 망대. 계단으로 올라간다. */
export const BEACON = { x: 286, z: 284, half: 4.4, h: 4, heading: 0.5, steps: 16, wide: 1.6 };
export const SUMMIT = { x0: 230.5, x1: 246.5, z0: -245.5, z1: -228.5 };

const wet = (hex, top) => { const dry = worn(hex, { dirt: 0, blotch: 0.16, scale: 0.6 }); return (x, y, z, nx, ny, nz) => { const c = dry(x, y, z, nx, ny, nz), k = smooth(top + 0.25, top - 0.55, y + (noise(x * 0.8, y * 2, z * 0.8) - 0.5) * 0.7); return c.map((v, i) => lerp(v, [0.07, 0.09, 0.05][i], k * 0.85)); }; };
const quayMat = mat(wet('#8f8a82', 0.9), 0.9, P.concrete), deck = mat(worn('#a39d92', { dirt: 0, blotch: 0.15, scale: 0.7, fade: 0.1 }), 0.92, P.concrete), curb = mat(worn('#b5a064', { dirt: 0, blotch: 0.3, scale: 1.4 }), 0.85, P.concrete);
const bollard = (b, x, y, z) => b.lathe(mat(worn('#4d3b33', { rust: 0.5, dirt: 0 }), 0.7, P.metal, { metal: 0.35 }), x, y, z, [[0.2, 0], [0.13, 0.06], [0.11, 0.24], [0.2, 0.3], [0.19, 0.38], [0, 0.42]], 9, { crease: 0.9 });
const tyre = (b, x, y) => b.lathe(M.rubber, x, y, 0.02, [[0.2, 0], [0.33, 0], [0.36, 0.07], [0.36, 0.14], [0.32, 0.2], [0.2, 0.19]], 10, { rx: Math.PI / 2, crease: 0.9 });

function quay(b) {
  const { x0, x1, z, y } = QUAY;
  // 안벽은 북쪽(-z)을 본다.
  b.in(at((x0 + x1) / 2, 0, z, Math.PI), () => {
    const w = x1 - x0;
    b.patch(quayMat, (u, v) => [lerp(-w / 2, w / 2, u), lerp(-4.5, y, v), 0], 24, 5, {});
    b.box(curb, 0, y - 0.02, -0.25, w, 0.22, 0.5, { bevel: 0.03, skip: 'yxX', maxEdge: 4 });
    for (let x = -w / 2 + 5; x < w / 2; x += 9.4) { if (Math.abs(x - ((x0 + x1) / 2 - PIER.x)) < 4) continue; bollard(b, x, y, -0.8); tyre(b, x + 2.4, 1.3); }
    b.box(quayMat, -w / 2 - 0.2, -4.5, -5, 0.4, y + 4.5, 10, { skip: 'y' }); b.box(quayMat, w / 2 + 0.2, -4.5, -5, 0.4, y + 4.5, 10, { skip: 'y' });
  });
}
function pier(b) {
  const { x, half, z0, ramp, z1, y } = PIER, stops = [z0, ramp];
  for (let i = 1; i <= 6; i++) stops.push(lerp(ramp, z1, i / 6));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], c = stops[i + 1], ya = i ? y : QUAY.y;
    b.patch(deck, (u, v) => [x + lerp(-half, half, v), lerp(ya, y, u), lerp(a, c, u)], 3, 3, {});
    for (const s of [1, -1]) {
      b.patch(quayMat, (u, v) => [x + s * half, lerp(-4.5, lerp(ya, y, u), v), lerp(a, c, u)], 3, 4, { flip: s > 0 });
      if (i) b.box(curb, x + s * (half - 0.22), y, (a + c) / 2, 0.22, 0.2, a - c - 1.2, { bevel: 0.03, skip: 'y', maxEdge: 3 });
    }
  }
  b.patch(quayMat, (u, v) => [x + lerp(half, -half, u), lerp(-4.5, y, v), z1], 3, 4, {});
  for (const s of [1, -1]) { for (let i = 0; i < 5; i++) bollard(b, x + s * (half - 0.65), y, -416 - i * 9.4); b.in(at(x + s * half, 0, 0, (s * Math.PI) / 2), () => { for (let i = 0; i < 5; i++) tyre(b, s * (419 + i * 9), 0.72); }); }
  // 부두 끝의 작은 빨간 등대
  b.in(at(x, y, z1 + 1.8), () => {
    const red = paint('#b8402f', 0.5);
    b.lathe(M.concrete, 0, 0, 0, [[0.95, 0], [0.95, 0.3], [0.85, 0.36], [0, 0.36]], 12, { crease: 0.5 });
    b.lathe(red, 0, 0.36, 0, [[0.48, 0], [0.34, 2.3], [0.5, 2.42], [0.5, 2.52], [0.3, 2.54]], 12, { crease: 0.4 });
    b.lathe(M.whitePaint, 0, 1.35, 0, [[0.425, 0], [0.4, 0.4]], 12);
    b.lathe(mat('#ffb09a', 0.4, P.none, { emissive: 1, bakeAO: false }), 0, 2.9, 0, [[0.17, 0], [0.19, 0.16], [0.17, 0.32]], 9); b.lathe(M.iron, 0, 3.22, 0, [[0.27, 0], [0.2, 0.09], [0.05, 0.15], [0, 0.42]], 9);
  });
  b.in(at(x, y, 0), () => { F.ropeCoil(b, 1.8, 0, -419, 0.3, 4); F.ropeCoil(b, -1.9, 0, -437, 0.28, 3, '#5f8790'); F.crate(b, -2.0, 0, -426, '#4d7a86', { ry: 1.3 }); F.crate(b, -2.0, 0.28, -426, '#a8553d', { ry: 1.5 }); F.buoy(b, 2.0, 0.2, -431, 0.2, '#c9672f', { rz: 0.5 }); });
}

/** 매표소에서 꼭대기까지 이어지는 나무 계단. 디딤판은 땅의 기울기를 한 칸씩 끊는다. */
const stairs = (trail) => (b) => {
  const rail = mat('#8d7b58', 0.95, P.rope);
  let from = 0, last = null;
  const onDeck = (x, z) => x > SUMMIT.x0 - 0.2 && x < SUMMIT.x1 && z > SUMMIT.z0 && z < SUMMIT.z1;
  for (let i = 1; i < trail.length; i++) {
    if (onDeck(...trail[i])) break;
    const [x0, z0, y0] = trail[i - 1], [x1, z1, y1] = trail[i], l = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0);
    for (; from < l; from += 0.56) {
      const t = from / l, y = lerp(y0, y1, t);
      b.box(M.planks, lerp(x0, x1, t), y - 0.09, lerp(z0, z1, t), 2.5, 0.16, 0.46, { ry: a, skip: 'y' });
    }
    from -= l;
    if (i % 3) continue;
    const c = Math.cos(a), s = Math.sin(a), now = [];
    for (const q of [-1, 1]) { const p = [x1 + c * q * 1.38, y1, z1 - s * q * 1.38]; b.box(M.wood, p[0], y1 - 0.4, p[2], 0.09, 1.3, 0.09, { ry: a, skip: 'y' }); now.push(p); }
    if (last) for (const k of [0, 1]) for (const h of [0.82, 0.48]) { const p = last[k], q = now[k]; b.tube(rail, [[p[0], p[1] + h, p[2]], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + h - 0.07, (p[2] + q[2]) / 2], [q[0], q[1] + h, q[2]]], 0.022, { seg: 3 }); }
    last = now;
  }
};
/** 꼭대기의 전망 마루. 분화구 쪽에 난간이 있다. */
const summit = (level) => (b) => {
  const { x0, x1, z0, z1 } = SUMMIT, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  b.box(M.planks, cx, level - 0.12, cz, w, 0.15, d, { skip: 'y', maxEdge: 2 });
  F.railing(b, [[x0 + 6, level + 0.03, z0 + 0.1], [x1 - 0.1, level + 0.03, z0 + 0.1], [x1 - 0.1, level + 0.03, z1 - 0.1], [x0 + 9, level + 0.03, z1 - 0.1]], { h: 0.92, material: M.wood, gap: 0, mid: 2, post: 1.9, r: 0.03, box: true });
};

function beacon(level) {
  return (b) => {
    const { x, z, half, h, heading, steps, wide } = BEACON;
    b.in(at(x, level, z, heading), () => {
      const stone = lump(51), cap = lump(53, 1.2), rows = 9;
      for (let k = 0; k < 4; k++) b.in(at(0, 0, 0, (k * Math.PI) / 2), () => {
        b.patch(lump(50, 0.6), (u, v) => [lerp(-1, 1, u) * lerp(half + 0.42, half, v), lerp(-0.8, h, v), lerp(half + 0.42, half, v)], 4, 3, {});
        for (let j = 0; j < rows; j++) { const n = 14, y = -0.1 + (j + 0.5) * (h / rows), r = lerp(half + 0.42, half, y / h); for (let i = 0; i < n; i++) { const w = noise(i * 2.3, j * 3.1, k * 7); b.put(stoneGeometry((r / n) * 1.22, 0.27, 0.2, i * 5 + j * 13 + k, 5), w > 0.5 ? stone : cap, ((i + 0.5 + (j % 2) * 0.4 - 0.2) / n) * 2 * r - r, y, r + 0.02, { ry: (w - 0.5) * 0.5 }); } }
        // 위에 두른 낮은 담. 계단이 닿는 앞쪽은 비운다.
        if (k) b.in(at(0, h, half - 0.3), () => wall(b, half * 2 - 0.5, 0.8, 0.42, k + 60, { cols: 18, rows: 2 }));
        else for (const s of [-1, 1]) b.in(at(s * (half / 2 + wide / 4 + 0.1), h, half - 0.3), () => wall(b, half - wide / 2 - 0.45, 0.8, 0.42, s + 70, { cols: 7, rows: 2 }));
      });
      b.box(lump(55, 1.1), 0, h - 0.1, 0, half * 2 - 0.2, 0.12, half * 2 - 0.2, { skip: 'yxXzZ', maxEdge: 2 });
      const run = 0.34, rise = h / steps;
      for (let i = 0; i < steps; i++) b.box(cap, 0, -0.6, half + 0.3 + run * (steps - i - 0.5), wide, 0.6 + rise * (i + 1), run + 0.02, { skip: 'yz' });
      b.box(cap, 0, h - 0.5, half + 0.1, wide, 0.52, 0.44, { skip: 'yz' });
      b.put(stoneGeometry(0.9, 0.35, 0.9, 7, 9), lump(9, 0.7), -1.6, h + 0.05, -1.4);
    });
  };
}
/** terrain이 있어야 땅의 높이에 맞춘다. */
export const coast = ({ world, heightAt }) => ({ quay, pier, 'peak-stairs': stairs(world.trail), 'peak-deck': summit(heightAt(239, -237)), yeondae: beacon(heightAt(BEACON.x, BEACON.z)) });
