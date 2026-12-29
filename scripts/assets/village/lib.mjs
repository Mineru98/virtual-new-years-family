/** 마을 모델을 만드는 기본 도형과 재질. 좌표는 모델 좌표(m)이고 y는 바닥 기준, x와 z는 가운데 기준이다. */
import { BufferAttribute, BufferGeometry, Color, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import { Part, PATTERN as P, at, random } from '../kit.mjs';

export { P, at, random };

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** 0..1 사이의 부드러운 3차원 잡음 */
export function noise(x, y = 0, z = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const h = (a, b, c) => hash(xi + a, yi + b, zi + c);
  return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

const linear = (hex) => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

/**
 * 바래고 때 묻은 색. dirt는 땅에서 튄 때의 세기, blotch는 얼룩의 세기, rust는 녹의 양이다.
 * fade를 주면 위쪽을 향한 면이 햇볕에 바랜다.
 */
export function worn(hex, { dirt = 0.45, dirtHeight = 0.7, dirtColor = '#5b5046', blotch = 0.12, scale = 0.9, rust = 0, fade = 0.12, base = 0 } = {}) {
  const c = linear(hex), d = linear(dirtColor), r = linear('#7a4327'), light = linear('#d9d2c6');
  return (x, y, z, nx, ny) => {
    let out = c.map((v) => v * (1 - blotch + 2 * blotch * noise(x * scale + 7.3, y * scale * 0.6, z * scale + 3.1)));
    if (fade && ny > 0.35) out = mix(out, light, fade * ny);
    const h = (y - base) / dirtHeight + 0.35 * noise(x * 1.7, 0, z * 1.7);
    if (dirt) out = mix(out, d, dirt * (1 - smooth(0, 1, h)));
    if (rust) out = mix(out, r, smooth(1 - rust, 1.15 - rust * 0.5, noise(x * 2.3 + 11, y * 1.1, z * 2.3)) * 0.85);
    return out;
  };
}

export const mat = (color, rough = 0.8, pattern = P.none, extra = {}) => ({ color, rough, pattern, ...extra });
export const tone = (m, color) => ({ ...m, color });

/** 마을 전체가 함께 쓰는 재질 */
export const M = {
  concrete: mat(worn('#a7a199', { blotch: 0.14 }), 0.92, P.concrete),
  concreteDark: mat(worn('#7f7a73', { blotch: 0.16 }), 0.94, P.concrete),
  stone: mat(worn('#8d857b', { blotch: 0.3, scale: 3.1 }), 0.95, P.stone),
  roofGreen: mat(worn('#5f7f68', { dirt: 0, blotch: 0.18, fade: 0.15 }), 0.72, P.concrete),
  alu: mat('#a9adae', 0.42, P.metal, { metal: 0.75 }),
  aluDark: mat('#4a4c4d', 0.45, P.metal, { metal: 0.6 }),
  steel: mat('#8b8f90', 0.48, P.metal, { metal: 0.7 }),
  iron: mat('#37393a', 0.55, P.paint, { metal: 0.35 }),
  rusty: mat(worn('#6d5547', { rust: 0.55, dirt: 0 }), 0.85, P.metal, { metal: 0.25 }),
  zinc: mat(worn('#9aa0a2', { dirt: 0.2, blotch: 0.08 }), 0.5, P.metal, { metal: 0.55 }),
  pvc: mat('#c9c5b8', 0.6, P.none),
  pvcGrey: mat('#8f9290', 0.6, P.none),
  whitePaint: mat('#d8d4ca', 0.55, P.paint),
  // 무늬 wood는 가로 14 cm 널을 그리므로 넓은 마루와 널벽에만 쓴다. 기둥이나 살에는 무늬가 없는 나무를 쓴다.
  planks: mat(worn('#94694a', { blotch: 0.18, scale: 2.2, dirt: 0.25 }), 0.78, P.wood),
  wood: mat(worn('#94694a', { blotch: 0.24, scale: 3.1, dirt: 0.25 }), 0.78),
  woodDark: mat(worn('#5a4030', { blotch: 0.24, scale: 3.1, dirt: 0.2 }), 0.76),
  woodGrey: mat(worn('#8a7f72', { blotch: 0.26, scale: 3.1, dirt: 0.3 }), 0.9),
  rubber: mat('#26272a', 0.9, P.rubber),
  black: mat('#17181a', 0.9),
  dark: mat('#131417', 0.95, P.none, { bakeAO: false }),
  snow: mat((x, y, z, nx, ny) => { const k = 0.86 + 0.08 * noise(x * 2, y * 2, z * 2) + 0.03 * ny; return [k * 0.95, k * 0.975, k]; }, 0.94, P.none),
  terracotta: mat(worn('#a65f42', { blotch: 0.12, dirt: 0.25 }), 0.88, P.plaster),
  rubberBasin: mat('#7a3b2b', 0.75, P.rubber),
  leaf: mat((x, y, z) => { const k = 0.75 + 0.6 * noise(x * 9, y * 9, z * 9); return [0.055 * k, 0.1 * k, 0.045 * k]; }, 0.85, P.leaf),
  soil: mat('#4a3a2e', 1),
  paper: mat('#ddd6c4', 0.9),
};
export const paint = (hex, rough = 0.5, extra = {}) => mat(hex, rough, P.paint, extra);
export const fabric = (hex) => mat(worn(hex, { dirt: 0, blotch: 0.12, scale: 1.6 }), 0.92, P.fabric);
export const plastic = (hex) => mat(hex, 0.5, P.none);
export const plaster = (hex, options) => mat(worn(hex, { dirt: 0.5, blotch: 0.1, ...options }), 0.93, P.plaster);
export const glow = (hex, emissive = 1, rough = 0.4) => mat(hex, rough, P.none, { emissive, bakeAO: false });

// ---------------------------------------------------------------- 도형

const geo = (positions, normals) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  return g;
};
const V = (a) => new Vector3(...a);

class Mesh {
  p = []; n = [];
  tri(a, b, c, na, nb = na, nc = na) { this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); }
  /** a b c d는 바깥에서 보아 반시계 방향이다. */
  quad(a, b, c, d, na, nb = na, nc = na, nd = na) { this.tri(a, b, c, na, nb, nc); this.tri(a, c, d, na, nc, nd); }
  flat(...pts) { const n = V(pts[1]).sub(V(pts[0])).cross(V(pts[2]).sub(V(pts[0]))).normalize().toArray(); for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], n); }
  build() { return geo(this.p, this.n); }
}
export const mesh = () => new Mesh();

/** 모서리를 깎은 상자. skip은 만들지 않을 면이다: x X y Y z Z (소문자가 음의 방향) */
export function boxGeometry(w, h, d, { bevel = 0, skip = '' } = {}) {
  const m = new Mesh(), half = [w / 2, h / 2, d / 2];
  const r = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
  const names = [['x', 'X'], ['y', 'Y'], ['z', 'Z']];
  const off = (axis, s) => skip.includes(names[axis][s > 0 ? 1 : 0]);
  const point = (axis, signs) => signs.map((s, k) => s * (half[k] - (k === axis || off(k, s) ? 0 : r)) + (k === 1 ? half[1] : 0));
  const normal = (axis, s) => [0, 1, 2].map((k) => (k === axis ? s : 0));
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    if (off(a, s)) continue;
    const u = (a + 1) % 3, v = (a + 2) % 3;
    const c = (su, sv) => { const q = [0, 0, 0]; q[a] = s; q[u] = su; q[v] = sv; return point(a, q); };
    const q = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
    if (s < 0) q.reverse();
    m.quad(...q, normal(a, s));
  }
  if (r > 0) {
    for (let a = 0; a < 3; a++) for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      if (off(u, su) || off(v, sv)) continue;
      const c = (face, sa) => { const q = [0, 0, 0]; q[a] = sa; q[u] = su; q[v] = sv; return point(face, q); };
      const nu = normal(u, su), nv = normal(v, sv);
      const q = [c(u, -1), c(u, 1), c(v, 1), c(v, -1)], n = [nu, nu, nv, nv];
      if (su * sv < 0) { q.reverse(); n.reverse(); }
      // a, u, v가 오른손 좌표계이므로 su*sv > 0이면 u -> v 방향이 뒤집힌다.
      m.quad(...[q[1], q[0], q[3], q[2]], ...[n[1], n[0], n[3], n[2]]);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      if (off(0, sx) || off(1, sy) || off(2, sz)) continue;
      const s = [sx, sy, sz], q = [0, 1, 2].map((a) => point(a, s)), n = [0, 1, 2].map((a) => normal(a, s[a]));
      if (sx * sy * sz < 0) { q.reverse(); n.reverse(); }
      m.tri(...q, ...n);
    }
  }
  return m.build();
}

/** 옆면이 부드러운 원기둥이나 원뿔대. 축은 y, 바닥이 y = 0이다. caps는 t(위)와 b(아래) */
export function cylinderGeometry(r0, r1, h, { seg = 8, caps = 't', turn = 0 } = {}) {
  const m = new Mesh(), slope = (r0 - r1) / h;
  const ring = Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * Math.PI * 2 + turn; return [Math.sin(a), Math.cos(a)]; });
  for (let i = 0; i < seg; i++) {
    const [s0, c0] = ring[i], [s1, c1] = ring[i + 1];
    const n0 = V([s0, slope, c0]).normalize().toArray(), n1 = V([s1, slope, c1]).normalize().toArray();
    const a = [s0 * r0, 0, c0 * r0], b = [s1 * r0, 0, c1 * r0], c = [s1 * r1, h, c1 * r1], d = [s0 * r1, h, c0 * r1];
    if (r1 === 0) m.tri(a, b, c, n0, n1, n1); else if (r0 === 0) m.tri(a, c, d, n0, n1, n0); else m.quad(a, b, c, d, n0, n1, n1, n0);
    if (i > 0 && i < seg - 1) {
      if (caps.includes('t') && r1 > 0) m.tri([ring[0][0] * r1, h, ring[0][1] * r1], d, c, [0, 1, 0]);
      if (caps.includes('b') && r0 > 0) m.tri([ring[0][0] * r0, 0, ring[0][1] * r0], b, a, [0, -1, 0]);
    }
  }
  return m.build();
}

/** profile은 [반지름, 높이] 목록(아래에서 위로). 꺾인 각도가 crease보다 크면 모서리를 세운다. */
export function latheGeometry(profile, seg = 12, { crease = 0.7, arc = Math.PI * 2 } = {}) {
  const m = new Mesh(), parts = profile.length - 1;
  const face = (i) => { const [r0, y0] = profile[i], [r1, y1] = profile[i + 1]; const l = Math.hypot(r1 - r0, y1 - y0) || 1; return [(y1 - y0) / l, (r0 - r1) / l]; };
  const at2 = (i, side) => {
    const own = face(side), other = i === side ? (i > 0 ? face(i - 1) : own) : (i < parts ? face(i) : own);
    const dot = own[0] * other[0] + own[1] * other[1];
    if (dot < Math.cos(crease)) return own;
    const n = [own[0] + other[0], own[1] + other[1]], l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l];
  };
  for (let i = 0; i < parts; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], n0 = at2(i, i), n1 = at2(i + 1, i);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * arc, a1 = ((k + 1) / seg) * arc;
      const pt = (r, y, a) => [Math.sin(a) * r, y, Math.cos(a) * r], nn = (n, a) => [Math.sin(a) * n[0], n[1], Math.cos(a) * n[0]];
      const a = pt(r0, y0, a0), b = pt(r0, y0, a1), c = pt(r1, y1, a1), d = pt(r1, y1, a0);
      if (r0 > 1e-6) m.tri(a, b, c, nn(n0, a0), nn(n0, a1), nn(n1, a1));
      if (r1 > 1e-6) m.tri(a, c, d, nn(n0, a0), nn(n1, a1), nn(n1, a0));
    }
  }
  return m.build();
}

/** 점을 따라가는 관. 관의 방향은 평행 이동으로 이어서 꼬이지 않는다. */
export function tubeGeometry(points, radius, { seg = 5, caps = '', closed = false } = {}) {
  const m = new Mesh(), pts = points.map(V), count = pts.length;
  const radii = (i) => (typeof radius === 'function' ? radius(i / (count - 1)) : radius);
  const dir = (i) => {
    const a = closed ? pts[(i - 1 + count) % count] : pts[Math.max(0, i - 1)], b = closed ? pts[(i + 1) % count] : pts[Math.min(count - 1, i + 1)];
    const p = pts[i], u = p.clone().sub(a), v = b.clone().sub(p);
    if (u.lengthSq() < 1e-12) return v.normalize();
    if (v.lengthSq() < 1e-12) return u.normalize();
    return u.normalize().add(v.normalize()).normalize();
  };
  let side = null;
  const rings = pts.map((p, i) => {
    const t = dir(i);
    if (!side) side = new Vector3(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0);
    side = side.clone().addScaledVector(t, -side.dot(t)).normalize();
    const up = t.clone().cross(side);
    // 꺾인 곳에서 관이 가늘어지지 않게 늘린다.
    const next = i < count - 1 ? pts[i + 1].clone().sub(p).normalize() : t;
    const stretch = Math.min(1.6, 1 / Math.max(0.5, Math.abs(next.dot(t))));
    return Array.from({ length: seg }, (_, k) => {
      const a = (k / seg) * Math.PI * 2, n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      return { p: p.clone().addScaledVector(n, radii(i) * stretch).toArray(), n: n.toArray() };
    });
  });
  const last = closed ? count : count - 1;
  for (let i = 0; i < last; i++) for (let k = 0; k < seg; k++) {
    const A = rings[i], B = rings[(i + 1) % count], j = (k + 1) % seg;
    m.quad(A[k].p, A[j].p, B[j].p, B[k].p, A[k].n, A[j].n, B[j].n, B[k].n);
  }
  const cap = (ring, n, flip) => { for (let k = 1; k < seg - 1; k++) flip ? m.tri(ring[0].p, ring[k + 1].p, ring[k].p, n) : m.tri(ring[0].p, ring[k].p, ring[k + 1].p, n); };
  if (caps.includes('s')) cap(rings[0], dir(0).negate().toArray(), true);
  if (caps.includes('e')) cap(rings[count - 1], dir(count - 1).toArray(), false);
  return m.build();
}

/** f(u, v) => [x, y, z] 곡면. du x dv 방향이 앞면이다. keep(u0, v0, u1, v1)가 거짓인 칸은 만들지 않는다. */
export function patchGeometry(f, nu, nv, { flip = false, flat = false, keep = null } = {}) {
  const m = new Mesh(), e = 1e-3;
  const node = (i, j) => {
    const u = i / nu, v = j / nv, p = f(u, v);
    const a = V(f(Math.min(1, u + e), v)).sub(V(f(Math.max(0, u - e), v))), b = V(f(u, Math.min(1, v + e))).sub(V(f(u, Math.max(0, v - e))));
    const n = a.cross(b).normalize();
    if (flip) n.negate();
    return { p, n: n.toArray() };
  };
  const grid = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => node(i, j)));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (keep && !keep(i / nu, j / nv, (i + 1) / nu, (j + 1) / nv)) continue;
    let q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
    if (flip) q = [q[0], q[3], q[2], q[1]];
    if (flat) m.flat(...q.map((x) => x.p)); else m.quad(...q.map((x) => x.p), ...q.map((x) => x.n));
  }
  return m.build();
}

/** xy 평면의 다각형을 +z로 밀어낸 도형. 앞면은 z = depth이다. */
export function prismGeometry(points, depth, { holes = [], back = false, sides = true, smoothSides = false } = {}) {
  const m = new Mesh();
  const outline = points.map((p) => new Vector2(...p)), inner = holes.map((h) => h.map((p) => new Vector2(...p)));
  if (ShapeUtils.isClockWise(outline)) outline.reverse();
  for (const h of inner) if (!ShapeUtils.isClockWise(h)) h.reverse();
  const all = [outline, ...inner].flat();
  for (const [a, b, c] of ShapeUtils.triangulateShape(outline, inner)) {
    const q = [a, b, c].map((i) => all[i]);
    m.tri(...q.map((v) => [v.x, v.y, depth]), [0, 0, 1]);
    if (back) m.tri(...q.reverse().map((v) => [v.x, v.y, 0]), [0, 0, -1]);
  }
  if (sides && depth > 0) for (const loop of [outline, ...inner]) {
    const n = loop.length;
    const edge = (i) => { const a = loop[i % n], b = loop[(i + 1) % n], l = a.distanceTo(b) || 1; return [(b.y - a.y) / l, -(b.x - a.x) / l, 0]; };
    for (let i = 0; i < n; i++) {
      const a = loop[i], b = loop[(i + 1) % n], e = edge(i);
      let na = e, nb = e;
      if (smoothSides) { const p = edge(i + n - 1), q = edge(i + 1); na = V(p).add(V(e)).normalize().toArray(); nb = V(q).add(V(e)).normalize().toArray(); }
      m.quad([a.x, a.y, 0], [b.x, b.y, 0], [b.x, b.y, depth], [a.x, a.y, depth], na, nb, nb, na);
    }
  }
  return m.build();
}

const cuts = (length, step, fixed) => {
  const base = [...new Set([-length / 2, length / 2, ...fixed].map((v) => Math.round(v * 1e4) / 1e4))].filter((v) => v >= -length / 2 - 1e-6 && v <= length / 2 + 1e-6).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < base.length - 1; i++) {
    const n = Math.max(1, Math.round((base[i + 1] - base[i]) / step));
    for (let k = 0; k < n; k++) out.push(lerp(base[i], base[i + 1], k / n));
  }
  return [...out, base.at(-1)];
};

/**
 * 구멍이 뚫린 벽. x는 가운데, y는 바닥 기준이고 바깥쪽은 +z이다. openings: [{ x, y, w, h, r }] (r은 창이 들어간 깊이)
 * 구멍 둘레에는 좁은 띠를 둘러서 창 주변의 그늘이 벽 전체로 번지지 않게 한다. columns는 기둥에 가려지는 자리의 양옆처럼 세로로 더 자를 곳이다.
 */
export function wallGeometry(w, h, openings = [], { step = 2.4, lines = [0.3, h - 0.25], columns = [], band = 0.17 } = {}) {
  const m = new Mesh();
  const rims = openings.map((o) => ({ o, x0: o.x - o.w / 2, x1: o.x + o.w / 2, y0: o.y, y1: o.y + o.h, l: band, r: band, b: band, t: band }));
  for (const a of rims) {
    a.l = Math.min(a.l, a.x0 + w / 2); a.r = Math.min(a.r, w / 2 - a.x1); a.b = Math.min(a.b, a.y0); a.t = Math.min(a.t, h - a.y1);
    for (const c of rims) {
      if (c === a || a.y0 - band > c.y1 + band || a.y1 + band < c.y0 - band || a.x0 - band > c.x1 + band || a.x1 + band < c.x0 - band) continue;
      if (c.x0 >= a.x1) a.r = Math.min(a.r, (c.x0 - a.x1) / 2); else if (c.x1 <= a.x0) a.l = Math.min(a.l, (a.x0 - c.x1) / 2);
      else if (c.y0 >= a.y1) a.t = Math.min(a.t, (c.y0 - a.y1) / 2); else if (c.y1 <= a.y0) a.b = Math.min(a.b, (a.y0 - c.y1) / 2);
    }
  }
  const outer = rims.map((a) => [a.x0 - a.l, a.x1 + a.r, a.y0 - a.b, a.y1 + a.t]);
  const xs = cuts(w, step, [...outer.flatMap((q) => q.slice(0, 2)), ...columns]);
  const ys = cuts(h, step, [...outer.flatMap((q) => q.slice(2)), ...lines].map((y) => y - h / 2)).map((y) => y + h / 2);
  const inside = (x, y) => outer.some(([a, b, c, d]) => x > a && x < b && y > c && y < d);
  const N = [0, 0, 1], e = 1e-3;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    if (inside((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2)) continue;
    m.quad([xs[i], ys[j], 0], [xs[i + 1], ys[j], 0], [xs[i + 1], ys[j + 1], 0], [xs[i], ys[j + 1], 0], N);
  }
  rims.forEach((a, k) => {
    const [X0, X1, Y0, Y1] = outer[k], { x0, x1, y0, y1 } = a, r = -(a.o.r ?? 0.12);
    const on = (list, from, to) => list.filter((v) => v > from - e && v < to + e);
    // 바깥 격자의 점들과 구멍의 두 모서리를 부채꼴로 잇는다. 격자와 점을 공유해서 틈이 생기지 않는다.
    const fan = (points, p, q) => {
      const mid = Math.ceil((points.length - 1) / 2);
      points.slice(0, -1).forEach((s, i) => m.tri(s, points[i + 1], i < mid ? p : q, N));
      m.tri(points[mid], q, p, N);
    };
    if (a.b > e) fan(on(xs, X0, X1).map((x) => [x, Y0, 0]), [x0, y0, 0], [x1, y0, 0]);
    if (a.t > e) fan(on(xs, X0, X1).reverse().map((x) => [x, Y1, 0]), [x1, y1, 0], [x0, y1, 0]);
    if (a.r > e) fan(on(ys, Y0, Y1).map((y) => [X1, y, 0]), [x1, y0, 0], [x1, y1, 0]);
    if (a.l > e) fan(on(ys, Y0, Y1).reverse().map((y) => [X0, y, 0]), [x0, y1, 0], [x0, y0, 0]);
    m.quad([x0, y0, r], [x0, y1, r], [x0, y1, 0], [x0, y0, 0], [1, 0, 0]);
    m.quad([x1, y0, 0], [x1, y1, 0], [x1, y1, r], [x1, y0, r], [-1, 0, 0]);
    m.quad([x0, y1, r], [x1, y1, r], [x1, y1, 0], [x0, y1, 0], [0, -1, 0]);
    if (y0 > 0.01) m.quad([x0, y0, 0], [x1, y0, 0], [x1, y0, r], [x0, y0, r], [0, 1, 0]);
  });
  return m.build();
}

/**
 * 평평한 면 위에 쌓인 눈. w x d 안에서 잡음이 cover보다 큰 곳에만 쌓이고, 가장자리는 등고선을 따라 잘라 둥글게 얇아진다.
 * y = 0이 바닥이다.
 */
export function snowGeometry(w, d, { thick = 0.07, cover = 0.45, cell = 0.45, seed = 0, scale = 0.7, edge = 0.35 } = {}) {
  const m = new Mesh(), nu = Math.max(2, Math.round(w / cell)), nv = Math.max(2, Math.round(d / cell)), rim = Math.min(edge, w * 0.3, d * 0.3);
  const field = (x, z) => {
    const side = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)), corner = Math.min(1, Math.hypot(Math.max(0, rim * 2 - w / 2 + Math.abs(x)), Math.max(0, rim * 2 - d / 2 + Math.abs(z))) / (rim * 2));
    const k = noise(x * scale + seed * 9.7, seed * 3.3, z * scale) * 0.72 + noise(x * scale * 2.9 + seed, 5, z * scale * 2.9) * 0.28;
    return k + 0.12 - cover - 0.75 * Math.max(0, 1 - side / rim) ** 1.5 - 0.35 * corner ** 3;
  };
  const height = (x, z) => 0.006 + thick * smooth(0, 0.22, field(x, z));
  const node = (x, z) => ({ x, z, k: field(x, z) });
  const grid = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => {
    const inner = i > 0 && j > 0 && i < nu && j < nv ? 0.45 : 0;
    return node(((i + (hash(i, j, seed) - 0.5) * inner) / nu - 0.5) * w, ((j + (hash(i, j, seed + 7) - 0.5) * inner) / nv - 0.5) * d);
  }));
  const vertex = ({ x, z, k }) => {
    const e = 0.04, n = new Vector3(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
    return [[x, k <= 1e-6 ? 0.002 : height(x, z), z], n.toArray()];
  };
  const cut = (a, b) => { const t = a.k / (a.k - b.k); return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), k: 0 }; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const t of (i + j) % 2 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) {
    const q = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]], tri = t.map((n) => q[n]), out = [];
    for (let n = 0; n < 3; n++) { const a = tri[n], b = tri[(n + 1) % 3]; if (a.k > 0) out.push(a); if (a.k > 0 !== b.k > 0) out.push(cut(a, b)); }
    for (let n = 1; n < out.length - 1; n++) { const [A, B, C] = [out[0], out[n], out[n + 1]].map(vertex); m.tri(A[0], B[0], C[0], A[1], B[1], C[1]); }
  }
  return m.build();
}

// ---------------------------------------------------------------- 만드는 도구

export class Builder {
  /** far를 주면 멀리서 볼 때 쓰는 단순한 모델을 만든다. 이 크기(m)보다 작은 부품은 빼고, 둥근 것은 각을 줄인다. bare이면 쌓인 눈을 뺀다. */
  constructor(name, { far = 0, bare = false } = {}) { this.part = new Part(name); this.m = new Matrix4(); this.name = name; this.far = far; this.bare = bare; }
  /** 좌표계를 옮긴 상태로 fn을 실행한다. */
  in(matrix, fn) { const old = this.m; this.m = old.clone().multiply(matrix); fn(this); this.m = old; return this; }
  /** 벽의 좌표계: x는 벽을 따라 오른쪽, y는 위, z는 바깥쪽. side는 front right back left */
  side(side, distance, fn, shift = 0, y = 0) {
    const a = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 }[side];
    return this.in(at(0, y, 0, a).multiply(at(shift, 0, distance)), fn);
  }
  put(geometry, material, x = 0, y = 0, z = 0, { ry = 0, rx = 0, rz = 0, s = 1, maxEdge = 0 } = {}) {
    if (this.bare && material === M.snow) return this;
    if (process.env.PROFILE) {
      const lines = new Error().stack.split('\n').slice(2).map((l) => l.match(/village\/(\w+)\.mjs:(\d+)/)).filter((l) => l && l[1] !== 'lib' && l[1] !== 'build');
      const key = process.env.PROFILE === 'in' ? new Error().stack.split('\n').slice(2).map((l) => l.match(/at (?:Module\.|Builder\.)?(\w+)/)?.[1]).find((n) => !['box', 'put', 'cyl', 'tube', 'lathe', 'patch', 'prism'].includes(n)) : lines.length > 1 && lines[0][1] === 'fittings' ? new Error().stack.split('\n').slice(2).filter((l) => /fittings/.test(l)).at(-1).match(/at (?:Module\.)?(\S+)/)[1] : lines[0]?.slice(1, 3).join(':');
      (this.profile ??= new Map()).set(key, (this.profile.get(key) ?? 0) + (geometry.index?.count ?? geometry.attributes.position.count) / 3);
    }
    if (this.far) {
      geometry.computeBoundingBox();
      const size = geometry.boundingBox.getSize(new Vector3()), k = Array.isArray(s) ? Math.max(...s) : s;
      if (Math.max(size.x, size.y, size.z) * k < this.far) return this;
      maxEdge = 0;
    }
    this.part.add(geometry, { ...material, maxEdge, matrix: this.m.clone().multiply(at(x, y, z, ry, ...(Array.isArray(s) ? s : [s, s, s]), rx, rz)) });
    return this;
  }
  box(material, x, y, z, w, h, d, options = {}) { if (this.far) options = { ...options, bevel: 0 }; return this.put(boxGeometry(w, h, d, options), material, x, y, z, options); }
  cyl(material, x, y, z, r, h, options = {}) { if (this.far) options = { ...options, seg: Math.min(5, options.seg ?? 8) }; return this.put(cylinderGeometry(r, options.r1 ?? r, h, options), material, x, y, z, options); }
  lathe(material, x, y, z, profile, seg, options = {}) { if (this.far) seg = Math.max(5, Math.round(seg * 0.5)); return this.put(latheGeometry(profile, seg, options), material, x, y, z, options); }
  tube(material, points, r, options = {}) { if (this.far) { if (r < 0.019) return this; options = { ...options, seg: 3, caps: '' }; } return this.put(tubeGeometry(points, r, options), material); }
  patch(material, f, nu, nv, options = {}) {
    this.put(patchGeometry(f, nu, nv, options), material);
    if (options.double) this.put(patchGeometry(f, nu, nv, { ...options, flip: !options.flip }), options.under ?? material);
    return this;
  }
  prism(material, x, y, z, points, depth, options = {}) { return this.put(prismGeometry(points, depth, options), material, x, y, z, options); }
  wall(material, w, h, openings, options) { if (this.far) options = { ...options, step: 99, lines: [], columns: [], band: 0.01 }; return this.put(wallGeometry(w, h, openings, options), material); }
  snow(x, y, z, w, d, options = {}) { if (this.far) options = { ...options, cell: (options.cell ?? 0.45) * 2.2 }; return this.put(snowGeometry(w, d, options), M.snow, x, y, z, options); }
}

export const circle = (r, n, cx = 0, cy = 0, from = 0, to = Math.PI * 2) => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (to - from >= Math.PI * 2 - 1e-6 ? n : n - 1); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
/** 두 점 사이에 늘어진 줄 */
export const sag = (a, b, drop, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - drop * 4 * t * (1 - t), lerp(a[2], b[2], t)]; });
export { lerp, clamp };
