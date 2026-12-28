/** 나무 계단과 마루: 모래로 내려가는 긴 걸터앉는 단, 해맞이 마당, 해변 무대, 모래 위의 길, 절벽 산책로 */
import { LED, M, P, TAU, at, bronze, circle, flat, glow, granite, lerp, mat, noise, plank, planks, quad, smooth, timber, timberDark, washed, worn } from './parts.mjs';
import { tubeGeometry } from '../village/lib.mjs';

/** 앉는 단 하나의 높이와 깊이, 산책로보다 조금 도드라진 맨 위 마루의 높이(m) */
export const TIER = { rise: 0.42, run: 0.76, top: 0.03, length: 4 };

/** 턱 밑의 등이 비춘 자국. 등에서 멀어질수록 옅어진다. */
const lit = (material, top, reach, amount = 0.8) => washed(material, (x, y) => amount * Math.max(0, 1 - (top - y) / reach) ** 1.8);
const riser = mat(worn('#6b4d38', { blotch: 0.2, scale: 2.1, dirt: 0 }), 0.75, P.wood);
const led = { ...LED, color: '#ffc88a' };

/** 바다로 내려가는 곧은 단. x가 해안을 따르고 +z가 바다이다. z = 0이 산책로의 끝이다. */
const terrace = (n) => (b) => {
  const { rise, run, top, length: L } = TIER;
  b.part.ao = { floor: null, distance: 1.6 };
  planks(b, L, -1.68, 0.05, top, { seed: n, width: 0.19 });
  for (let k = 0; k <= n; k++) {
    const y = top - rise * k, z = run * k, last = k === n;
    if (k) planks(b, L, z - run - 0.01, z + 0.05, y, { seed: n * 7 + k, width: 0.26, whole: true });
    const low = last ? y - 0.95 : y - rise;
    if (b.far) {
      b.put(quad([-L / 2, low, z + 0.04], [L / 2, low, z + 0.04], [L / 2, y, z + 0.04], [-L / 2, y, z + 0.04]), washed(riser, 0.2));
      if (k % 2 === 0) b.put(quad([-L / 2, y - 0.055, z + 0.05], [L / 2, y - 0.055, z + 0.05], [L / 2, y - 0.03, z + 0.05], [-L / 2, y - 0.03, z + 0.05]), led);
      continue;
    }
    b.put(quad([-L / 2, low, z], [L / 2, low, z], [L / 2, (y + low) / 2, z], [-L / 2, (y + low) / 2, z]), lit(riser, y - 0.03, rise));
    b.put(quad([-L / 2, (y + low) / 2, z], [L / 2, (y + low) / 2, z], [L / 2, y - 0.03, z], [-L / 2, y - 0.03, z]), lit(riser, y - 0.03, rise));
    b.box(led, 0, y - 0.05, z + 0.022, L, 0.014, 0.012, { skip: 'xXzY' });
  }
};

/** 앉는 단 위에 얹는 걸어 내려가는 디딤단. 단마다 반 높이의 디딤판을 놓고 양옆에 손잡이를 세운다. */
const steps = (n, w = 2.6) => (b) => {
  const { rise, run, top } = TIER;
  b.part.ao = { floor: null, distance: 1.2 };
  if (b.far) {
    for (let k = 0; k <= n; k++) { const y = top - rise * k - rise / 2, z = run * k + 0.05, d = run / 2 - 0.02; b.put(flat([[[-w / 2, y, z + d], [w / 2, y, z + d], [w / 2, y, z], [-w / 2, y, z]], [[-w / 2, y - rise / 2, z + d], [w / 2, y - rise / 2, z + d], [w / 2, y, z + d], [-w / 2, y, z + d]]]), granite); }
    for (const s of [-1, 1]) b.tube(bronze, [[s * (w / 2 + 0.06), top + 0.86, -0.5], [s * (w / 2 + 0.06), top + 0.86, 0], [s * (w / 2 + 0.06), top - rise * (n + 0.5) + 0.86, run * n + 0.6]], 0.03, { seg: 3 });
    return;
  }
  for (let k = 0; k <= n; k++) {
    const y = top - rise * k - rise / 2, z = run * k + 0.05, d = run / 2 - 0.02;
    b.box(granite, 0, y - rise / 2 - (k === n ? 0.6 : 0), z + d / 2, w, rise / 2 + (k === n ? 0.6 : 0), d, { bevel: b.far ? 0 : 0.014, skip: 'yz', maxEdge: 1.4 });
    if (!b.far) b.box(mat('#d2a24c', 0.6), 0, y, z + d - 0.05, w - 0.12, 0.004, 0.035, { skip: 'yxXz' });
  }
  const end = run * n + 0.4, foot = top - rise * (n + 0.5);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.06), rail = (h) => [[x, top + h - 0.12, -0.62], [x, top + h, -0.5], [x, top + h, 0], [x, foot + h, end], [x, foot + h, end + 0.24], [x, foot + h - 0.12, end + 0.34]];
    b.tube(bronze, rail(0.86), 0.022, { seg: 5, caps: 'se' });
    if (!b.far) b.tube(bronze, rail(0.5).slice(1, 5), 0.013, { seg: 4 });
    for (let k = 0; k <= n; k += 1) { const z = Math.min(end, run * k), y = lerp(top, foot, z / end), base = top - rise * k; b.tube(bronze, [[x, base - 0.02, z - 0.02], [x, y + 0.86, z - 0.02]], 0.018, { seg: 4 }); }
  }
};

/** 해맞이 마당: 산책로가 바다 쪽으로 둥글게 나온 마루. 원점은 산책로 끝의 가운데, 반원의 중심이다. */
export const PLAZA = { radius: 5.4 };
const plaza = (n) => (b) => {
  const { rise, run } = TIER, R = PLAZA.radius, top = 0.05;
  b.part.ao = { floor: null, distance: 1.6 };
  const seg = b.far ? 12 : 24, arc = (r) => Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r]; });
  // 바닥널은 해안과 나란하고 둥근 테두리에서 잘린다.
  if (b.far) b.put(flat([[...arc(R)].reverse().map(([x, z]) => [x, top, z])]), timber(3));
  else {
    b.put(flat([[...arc(R - 0.02)].reverse().map(([x, z]) => [x, top - 0.026, z])]), M.dark);
    const w = 0.15, rows = Math.ceil((R - 0.16) / w);
    for (let i = 0; i < rows; i++) {
      const z = w * (i + 0.5), half = Math.sqrt(Math.max(0, (R - 0.17) ** 2 - (z + w / 2) ** 2));
      if (half < 0.3) break;
      const cuts = [-half, ...[-3.6, 0, 3.6].map((c) => c + (noise(i * 4.1, c, 3) - 0.5) * 2.2).filter((c) => Math.abs(c) < half - 0.5), half];
      for (let k = 0; k < cuts.length - 1; k++) plank(b, i * 5 + k, (cuts[k] + cuts[k + 1]) / 2, top, z, cuts[k + 1] - cuts[k] - 0.003, w - 0.007, { thick: 0.03, light: 1.05 });
    }
  }
  const ring = (r0, r1, y, m) => { const a = arc(r0), c = arc(r1); return b.put(flat(a.slice(1).map((_, i) => [[a[i][0], y, a[i][1]], [a[i + 1][0], y, a[i + 1][1]], [c[i + 1][0], y, c[i + 1][1]], [c[i][0], y, c[i][1]]].reverse()).map((f) => f.slice().reverse())), m); };
  const drop = (r, y0, y1, m) => { const a = arc(r); return b.put(smoothWall(a, y0, y1), m); };
  // 둥근 테두리는 폭이 좁은 널 여러 줄로 휘어 깐다.
  if (!b.far) { ring(R - 0.17, R + 0.05, top + 0.002, timber(91, { light: 0.8 })); drop(R + 0.05, top - 0.05, top + 0.002, timber(92)); }
  for (let k = 0; k <= n; k++) {
    const y = top - 0.02 - rise * k, r = R + run * k, low = k === n ? y - 1 : y - rise;
    if (k) {
      const lines = b.far ? 1 : 2;
      for (let i = 0; i < lines; i++) { const a = r - run + ((run + 0.05) * i) / lines, c = r - run + ((run + 0.05) * (i + 1)) / lines - 0.009; ring(a, c, y, timber(k * 9 + i)); if (i === lines - 1 && !b.far) drop(c, y - 0.035, y, timber(k * 9 + i)); }
    }
    if (b.far) drop(r, low, y - 0.01, washed(riser, 0.2));
    else { drop(r, low, (y + low) / 2, lit(riser, y - 0.03, rise)); drop(r, (y + low) / 2, y - 0.03, lit(riser, y - 0.03, rise)); }
    if (!b.far || k % 2 === 0) drop(r + 0.012, y - 0.052, y - 0.036, led);
  }
  // 가운데로 내려가는 디딤단
  b.in(at(0, 0.02, R), () => steps(n, 3.4)(b));
  if (b.far) return;
  // 마루에 박은 작은 바닥등
  for (let i = 0; i < 11; i++) { const a = lerp(0.12, Math.PI - 0.12, i / 10), r = R - 0.42; if (Math.abs(Math.cos(a) * r) < 1.9) continue; b.lathe(mat('#6d7072', 0.4, P.metal, { metal: 0.7 }), Math.cos(a) * r, top, Math.sin(a) * r, [[0.075, 0.005], [0.05, 0.006]], 8); b.lathe(LED, Math.cos(a) * r, top, Math.sin(a) * r, [[0.05, 0.005], [0, 0.007]], 8); }
};
/** 둥근 벽. 법선이 부드럽게 이어진다. */
function smoothWall(points, y0, y1) {
  const g = flat(points.slice(1).map((q, i) => [[q[0], y0, q[1]], [points[i][0], y0, points[i][1]], [points[i][0], y1, points[i][1]], [q[0], y1, q[1]]]));
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getZ(i)); n.setXYZ(i, p.getX(i) / l, 0, p.getZ(i) / l); }
  return g;
}

/** 해변 무대. x가 해안을 따르고 +z가 바다이다. 한 단 낮은 디딤 마루가 사방을 두른다. */
export const STAGE_SIZE = { w: 9.2, d: 8.2, high: 0.36, step: 0.5 };
function stage(b) {
  const { w, d, high, step } = STAGE_SIZE, deep = 1.6;
  b.part.ao = { floor: null, distance: 1.6 };
  if (b.far) {
    for (const [W, D, y, low] of [[w, d, high, 0], [w + step * 2, d + step * 2, high / 2, -deep]]) { b.box(washed(riser, 0.14), 0, low, 0, W, y - low - 0.002, D, { skip: 'yY' }); b.put(quad([-W / 2, y, D / 2], [W / 2, y, D / 2], [W / 2, y, -D / 2], [-W / 2, y, -D / 2]), timber(21)); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(glow('#ffcf97', 0.95), x * (w / 2 - 0.2), high + 0.45, z * (d / 2 - 0.2), 0.16, 0.2, 0.16, { skip: 'y' });
    return;
  }
  planks(b, w, -d / 2, d / 2, high, { seed: 21, width: 0.15 });
  planks(b, w + step * 2, d / 2, d / 2 + step, high / 2, { seed: 27 }); planks(b, w + step * 2, -d / 2 - step, -d / 2, high / 2, { seed: 28 });
  for (const s of [-1, 1]) b.in(at(s * (w / 2 + step / 2), 0, 0, Math.PI / 2), () => planks(b, d, -step / 2, step / 2, high / 2, { seed: 30 + s }));
  for (const [W, D, y, low] of [[w, d, high, high / 2], [w + step * 2, d + step * 2, high / 2, -deep]]) for (let i = 0; i < 4; i++) {
    const L = i % 2 ? D : W, o = (i % 2 ? W : D) / 2;
    b.in(at(0, 0, 0, (i * Math.PI) / 2), () => {
      const top = y - 0.03, mid = Math.max(low, top - 0.3);
      b.put(quad([-L / 2, mid, o - 0.05], [L / 2, mid, o - 0.05], [L / 2, top, o - 0.05], [-L / 2, top, o - 0.05]), lit(riser, top, 0.3));
      if (low < mid) b.put(quad([-L / 2, low, o - 0.05], [L / 2, low, o - 0.05], [L / 2, mid, o - 0.05], [-L / 2, mid, o - 0.05]), riser);
      b.box(led, 0, y - 0.05, o - 0.032, L - 0.1, 0.014, 0.012, { skip: 'xXzY' });
    });
  }
  // 네 모서리의 낮은 등. 드론쇼와 해돋이를 가리지 않게 무릎 높이로 둔다.
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.in(at(x * (w / 2 - 0.2), high, z * (d / 2 - 0.2)), () => {
    b.box(timberDark, 0, 0, 0, 0.17, 0.5, 0.17, { bevel: 0.014, skip: 'y' }); b.box(glow('#ffcf97', 0.95), 0, 0.5, 0, 0.13, 0.15, 0.13, { skip: 'yY' }); b.box(timberDark, 0, 0.65, 0, 0.2, 0.05, 0.2, { bevel: 0.014 });
  });
  // 양옆의 낮은 걸상
  for (const s of [-1, 1]) for (const z of [-0.5, 2.2]) b.in(at(s * (w / 2 - 0.42), high, z, Math.PI / 2), () => {
    for (let i = 0; i < 3; i++) plank(b, 40 + i + s, 0, 0.42, -0.15 + i * 0.15, 1.9, 0.142, { thick: 0.045, skip: 'y', light: 1.1 });
    for (const q of [-0.72, 0.72]) b.box(granite, q, 0, 0, 0.16, 0.375, 0.4, { bevel: 0.02, skip: 'yY' });
  });
}

/** 늘어진 전구 줄 */
export function bulbs(b, from, to, drop, n, { size = 0.045, color = '#ffc478' } = {}) {
  const line = Array.from({ length: n * 2 + 1 }, (_, i) => { const t = i / (n * 2); return from.map((v, k) => lerp(v, to[k], t) - (k === 1 ? drop * 4 * t * (1 - t) : 0)); });
  b.tube(M.black, line.filter((_, i) => i % 2 === 0 || i === n * 2), 0.008, { seg: 3 });
  const m = glow(color, 1);
  for (let i = 1; i < line.length; i += 2) { const [x, y, z] = line[i]; b.lathe(m, x, y - size * 2.2, z, b.far ? [[0, 0], [size * 0.85, size * 0.9], [0, size * 2.1]] : [[0, 0], [size * 0.86, size * 0.8], [size * 0.3, size * 2.1]], b.far ? 3 : 6, { crease: 2 }); }
}

/** 모래 위에 놓인 폭 2.2 m, 길이 2 m의 나무 길. x 방향으로 이어 붙인다. */
function walk(b) {
  b.part.ao = { floor: null, distance: 0.8 };
  const n = b.far ? 1 : 13;
  if (b.far) b.put(quad([-1, 0.1, 1.1], [1, 0.1, 1.1], [1, 0.1, -1.1], [-1, 0.1, -1.1]), timber(5));
  else b.in(at(0, 0, 0, Math.PI / 2), () => { b.put(quad([-1.08, 0.07, 1], [1.08, 0.07, 1], [1.08, 0.07, -1], [-1.08, 0.07, -1]), M.dark); for (let i = 0; i < n; i++) plank(b, 60 + i, 0, 0.1, -1 + (2 / n) * (i + 0.5), 2.2, 2 / n - 0.012, { thick: 0.035, grey: 0.5, skip: 'yzZ' }); });
  for (const s of [-1, 1]) b.box(timberDark, 0, -0.3, s * 0.95, 2, 0.365, 0.1, { skip: 'yYxX' });
}

/** 절벽 산책로의 마루. 폭 2 m, 길이 2 m이고 x 방향으로 이어 붙인다. 아래의 받침은 땅속까지 내려간다. */
function trailDeck(b) {
  b.part.ao = { floor: null, distance: 1 };
  const n = 13;
  if (b.far) b.put(quad([-1.01, 0.26, 1], [1.01, 0.26, 1], [1.01, 0.26, -1], [-1.01, 0.26, -1]), timber(5));
  else b.in(at(0, 0, 0, Math.PI / 2), () => { b.put(quad([-0.98, 0.23, 1], [0.98, 0.23, 1], [0.98, 0.23, -1], [-0.98, 0.23, -1]), M.dark); for (let i = 0; i < n; i++) plank(b, 80 + i, 0, 0.26, -1 + (2 / n) * (i + 0.5), 2, 2 / n - 0.012, { thick: 0.036, skip: 'yzZ', grey: 0.42 }); });
  for (const s of [-1, 1]) { b.box(timberDark, 0, 0.06, s * 0.86, 2.02, 0.165, 0.09, { skip: 'YxX' }); b.box(timberDark, 0, -1.4, s * 0.84, 0.13, 1.5, 0.13, { skip: 'yY' }); }
}

/** 산책로 마루 옆의 난간. 길이 2 m이고 기둥 하나와 가로살 셋, 굵은 손잡이로 되어 있다. 마루 위에 선다. */
function trailRail(b) {
  b.part.ao = { floor: null, distance: 0.8 };
  b.box(timberDark, 0, -0.25, 0, 0.11, 1.27, 0.11, { bevel: 0.012, skip: 'y' });
  b.box(timber(7, { light: 1.15 }), 0, 1.0, 0, 2.02, 0.055, 0.15, { bevel: 0.014, skip: 'xX' });
  for (const y of [0.24, 0.5, 0.76]) b.tube(bronze, [[-1.01, y, 0], [1.01, y, 0]], 0.011, { seg: 4 });
  if (!b.far) b.lathe(M.steel, 0, 0.88, 0.058, [[0.022, 0], [0.018, 0.012], [0, 0.014]], 6, { rx: Math.PI / 2 });
}

/** 가파른 곳의 나무 디딤단 하나. 폭 2 m, 디딤 0.34 m. 윗면이 y = 0이다. */
function trailStep(b) {
  b.part.ao = { floor: null, distance: 0.8 };
  b.in(at(0, 0, 0, Math.PI / 2), () => { for (const s of [-1, 1]) plank(b, 100 + s, 0, 0, s * 0.092, 2, 0.176, { thick: 0.045, skip: 'y', bevel: 0.007, grey: 0.42 }); });
  b.box(timberDark, 0.02, -0.5, 0, 0.3, 0.46, 1.9, { skip: 'yY' });
}

/** 망원경 전망대. +z가 바다 쪽이고 바다 쪽 두 모서리를 깎았다. */
export const LOOKOUT_SIZE = { w: 9, d: 8, cut: 2.4, y: 0.24 };
export function lookoutEdge() {
  const { w, d, cut } = LOOKOUT_SIZE;
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2 - cut], [w / 2 - cut, d / 2], [-w / 2 + cut, d / 2], [-w / 2, d / 2 - cut]];
}
function lookout(b) {
  const { w, d, cut, y } = LOOKOUT_SIZE, edge = lookoutEdge();
  b.part.ao = { floor: null, distance: 1.4 };
  if (b.far) b.put(flat([[...edge].reverse().map(([x, z]) => [x, y, z])]), timber(4));
  else b.put(flat([[...edge].reverse().map(([x, z]) => [x * 0.995, y - 0.026, z * 0.995])]), M.dark);
  if (!b.far) for (let i = 0, n = Math.round(d / 0.15); i < n; i++) {
    const z = -d / 2 + (d / n) * (i + 0.5), half = w / 2 - Math.max(0, z + 0.07 - (d / 2 - cut)), split = (noise(i * 3.7, 2, 9) - 0.5) * 3;
    plank(b, 120 + i, (-half + split) / 2, y, z, split + half - 0.004, d / n - 0.009, { grey: 0.4 }); plank(b, 160 + i, (half + split) / 2, y, z, half - split - 0.004, d / n - 0.009, { grey: 0.4 });
  }
  edge.forEach((p, i) => {
    // 땅과 이어지는 뒤쪽(0)과 산책로가 들어오는 오른쪽(1)은 난간 없이 열어 둔다.
    const q = edge[(i + 1) % edge.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), back = i < 2;
    b.in(at((p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2, Math.atan2(-(q[1] - p[1]), q[0] - p[0])), () => {
      b.box(timberDark, 0, y - 0.28, 0, l, 0.25, 0.08, { skip: 'YxX' });
      if (!back) b.box(led, 0, y - 0.045, 0.045, l - 0.1, 0.014, 0.012, { skip: 'xXzY' });
      const n = Math.max(1, Math.round(l / (b.far ? 3.4 : 1.7)));
      for (let k = 0; k < n; k++) b.box(timberDark, -l / 2 + (l * (k + 0.5)) / n, -2.6, -0.1, 0.16, 2.6, 0.16, { skip: 'yY' });
      if (back) return;
      // 모서리마다 기둥을 하나씩 두고 유리 대신 가는 줄을 다섯 가닥 친다.
      b.box(timber(9, { light: 1.15 }), 0, y + 1.0, -0.08, l + 0.06, 0.055, 0.16, { bevel: b.far ? 0 : 0.014 });
      const posts = Math.max(1, Math.round(l / (b.far ? 3.2 : 1.6)));
      for (let k = 0; k < posts; k++) b.box(timberDark, -l / 2 + 0.06 + (l * k) / posts, y, -0.08, 0.1, 1.0, 0.1, { skip: 'yY' });
      for (let k = 0; k < 5; k++) if (!b.far || k === 2) b.tube(M.steel, [[-l / 2, y + 0.16 + k * 0.18, -0.08], [l / 2, y + 0.16 + k * 0.18, -0.08]], 0.007, { seg: 3 });
    });
  });
}

/** 종각 언덕의 돌계단 한 단. 폭 2.8 m이고 길 방향이 x, 윗면이 y = 0이다. */
export const STONE_STEP = { width: 2.8, run: 0.4 };
const hewn = (seed, pattern = P.stone) => mat(worn(['#9c948a', '#a59d90', '#928b84'][seed % 3], { blotch: 0.22, scale: 1.7, dirt: 0 }), 0.86, pattern);
const trodden = (seed) => hewn(seed, P.granite);
const stoneStep = (seed) => (b) => {
  const { width: w, run } = STONE_STEP;
  b.part.ao = { floor: null, distance: 0.7 };
  if (b.far) { b.box(trodden(seed), 0, -0.4, 0, run + 0.03, 0.4, w, { skip: 'y' }); return; }
  const cut = (noise(seed * 5, 1, 1) - 0.5) * 1.3, wob = (k) => (noise(seed * 3 + k, 7, 2) - 0.5) * 0.03;
  for (const [z0, z1, k] of [[-w / 2, cut - 0.008, 0], [cut + 0.008, w / 2, 1]]) b.box(trodden(seed + k), wob(k), -0.4 + wob(k + 2) * 0.3, (z0 + z1) / 2, run + 0.035, 0.4, z1 - z0, { bevel: 0.022, skip: 'y', maxEdge: 0.9 });
};
/** 계단 사이의 평평한 길에 까는 넓적한 돌. 길이 1 m */
const flagstone = (b) => {
  b.part.ao = { floor: null, distance: 0.7 };
  if (b.far) { b.box(trodden(0), 0, -0.3, 0, 1.02, 0.3, 2.8, { skip: 'y' }); return; }
  let z = -1.4;
  for (let i = 0; z < 1.4 - 0.05; i++) { const l = Math.min(1.4 - z, 0.62 + 0.45 * noise(i * 7.7, 3, 3)), cut = (noise(i * 3.1, 9, 4) - 0.5) * 0.4; for (const [x0, x1, k] of [[-0.51, cut - 0.008, 0], [cut + 0.008, 0.51, 1]]) b.box(trodden(i * 2 + k), (x0 + x1) / 2, -0.3 + (noise(i, k, 5) - 0.5) * 0.012, z + l / 2, x1 - x0, 0.3, l - 0.016, { bevel: 0.02, skip: 'y' }); z += l; }
};
/** 길 양옆의 낮은 돌담. 길이 2 m이고 x 방향으로 이어 붙인다. */
const stoneWall = (seed) => (b) => {
  b.part.ao = { floor: 0, distance: 0.8 };
  const cap = mat(worn('#5e6165', { dirt: 0, blotch: 0.14, scale: 2.6 }), 0.7, P.none);
  if (b.far) b.box(hewn(1), 0, -0.5, 0, 2.02, 0.94, 0.34, { skip: 'y' });
  else for (let row = 0, y = -0.45; row < 4; row++) {
    const h = 0.225; let x = -1.01;
    for (let i = 0; x < 1.0; i++) { const l = Math.min(1.01 - x, 0.26 + 0.34 * noise(i * 2.7 + row * 9 + seed, 5, 2)); b.box(hewn(i + row + seed), x + l / 2, y, 0, l - 0.012, h - 0.012, 0.32 + 0.05 * noise(i, row, seed), { bevel: 0.03, skip: row < 3 ? 'yxX' : 'yxX' }); x += l; }
    y += h;
  }
  // 기와를 얹은 지붕. 가까이에서는 둥근 기와가 골을 이룬다.
  const y = 0.45, tile = mat(worn('#4d5156', { dirt: 0, blotch: 0.2, scale: 3 }), 0.72, P.none);
  for (const s of [-1, 1]) {
    const slope = [[-1.01, y, s * 0.27], [1.01, y, s * 0.27], [1.01, y + 0.13, 0], [-1.01, y + 0.13, 0]];
    b.put(flat([s > 0 ? slope : slope.reverse()]), b.far ? tile : cap);
    if (b.far) continue;
    for (let i = 0; i < 8; i++) {
      const x = -0.89 + i * 0.2525, r = 0.052, a = [[x - r, y, s * 0.285], [x, y + 0.05, s * 0.285], [x + r, y, s * 0.285]], c = [[x - r, y + 0.13, 0], [x, y + 0.17, 0], [x + r, y + 0.13, 0]];
      const faces = [[a[0], a[1], c[1], c[0]], [a[1], a[2], c[2], c[1]], [a[2], a[1], a[0]]];
      b.put(flat(s > 0 ? faces : faces.map((f) => f.reverse())), tile);
    }
  }
  b.box(cap, 0, y - 0.03, 0, 2.02, 0.03, 0.52, { skip: 'xXY' });
  b.put(tubeGeometry([[-1.01, y + 0.15, 0], [1.01, y + 0.15, 0]], 0.055, { seg: b.far ? 4 : 6 }), cap);
};

export const DECKS = {
  ...Object.fromEntries([2, 3, 4, 5, 6, 7].flatMap((n) => [[`terrace-${n}`, terrace(n)], [`steps-${n}`, steps(n)]])),
  stage, walk, 'trail-deck': trailDeck, 'trail-rail': trailRail, 'trail-step': trailStep, lookout,
  'stone-step-0': stoneStep(0), 'stone-step-1': stoneStep(1), 'stone-step-2': stoneStep(2), flagstone, 'stone-wall-0': stoneWall(0), 'stone-wall-1': stoneWall(4),
};
/** 마당의 단 수는 앞의 모래 높이에 따라 정한다. */
export const plazaModel = plaza;
export const decor = { circle, smooth, TAU };
