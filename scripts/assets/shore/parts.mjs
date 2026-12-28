/** 산책로의 모든 모델이 함께 쓰는 재질과 작은 부품 */
import { BufferAttribute, BufferGeometry } from 'three';
import { M, P, at, circle, clamp, glow, lerp, mat, noise, paint, prismGeometry, random, smooth, worn } from '../village/lib.mjs';
import { textGeometry } from '../village/letters.mjs';
import { NIGHT } from '../kit.mjs';
import { rect } from '../nature/atlas.mjs';

export { M, P, at, circle, clamp, glow, lerp, mat, noise, paint, random, smooth, worn };
export const TAU = Math.PI * 2;

/** 바닷바람에 조금 바랜 단단한 나무. 널마다 색이 조금씩 다르다. */
export const timber = (seed = 0, { grey = 0.34, light = 1 } = {}) => mat((x, y, z, nx, ny) => {
  const k = (0.8 + 0.36 * noise(seed * 5.3 + 1.7, 3.1, seed)) * light * (0.93 + 0.14 * noise(x * 1.3 + seed * 3, y * 5, z * 2)), g = clamp(grey + (noise(seed * 2.9, 8, 1) - 0.5) * 0.4 + (ny > 0.5 ? 0.06 : -0.12));
  return [lerp(0.265, 0.27, g) * k, lerp(0.15, 0.225, g) * k, lerp(0.085, 0.175, g) * k];
}, 0.66, P.wood);
export const timberDark = mat(worn('#4a372b', { blotch: 0.2, scale: 2.4, dirt: 0 }), 0.72, P.wood);
export const granite = mat(worn('#b9b2a6', { dirt: 0.18, dirtHeight: 0.25, blotch: 0.07, scale: 2.2, fade: 0.04 }), 0.62, P.granite);
export const graniteDark = mat(worn('#5b5a5c', { dirt: 0.15, dirtHeight: 0.2, blotch: 0.1, scale: 2 }), 0.58, P.granite);
export const soil = mat((x, y, z) => { const k = 0.7 + 0.6 * noise(x * 7, 1, z * 7); return [0.075 * k, 0.05 * k, 0.034 * k]; }, 1);
/** 기둥과 난간에 쓰는 짙은 청동색과 흰색 칠 */
export const bronze = paint('#2f3338', 0.42, { metal: 0.45 });
export const white = mat(worn('#e4e1d8', { dirt: 0.12, dirtHeight: 0.4, blotch: 0.05 }), 0.45, P.paint);
export const brass = mat('#b98a4a', 0.34, P.metal, { metal: 0.8 });
export const LED = glow('#ffcf97', 1);
export const cloth = (hex, k = 0.06) => mat(worn(hex, { dirt: 0, blotch: k, scale: 1.5, fade: 0 }), 0.9, P.fabric);

/** 나무널 하나. 길이 방향은 x이고 y는 윗면의 높이이다. 마루에 깔린 널은 윗면만 만들고, 틈은 밑에 깐 어두운 판이 맡는다. */
export function plank(b, seed, x, top, z, length, width, { thick = 0.03, ry = 0, skip = 'yxXzZ', bevel = 0, ...options } = {}) {
  return b.box(timber(seed, options), x, top - thick, z, length, thick, width, { bevel, skip, ry });
}

/** x 방향으로 깔린 마루. z0에서 z1까지 채운다. far이면 한 장으로 그린다. */
export function planks(b, length, z0, z1, top, { seed = 0, width = 0.142, gap = 0.008, x = 0, thick = 0.032, whole = false } = {}) {
  const n = Math.max(1, Math.round((z1 - z0) / width)), w = (z1 - z0) / n;
  if (b.far) return b.put(quad([-length / 2, 0, z1 - z0], [length / 2, 0, z1 - z0], [length / 2, 0, 0], [-length / 2, 0, 0]), timber(seed), x, top, z0);
  // 널 사이로 아래의 밝은 모래가 비치지 않게 어두운 판을 깐다.
  b.put(quad([-length / 2, 0, z1 - z0 - 0.02], [length / 2, 0, z1 - z0 - 0.02], [length / 2, 0, 0.02], [-length / 2, 0, 0.02]), M.dark, x, top - thick * 0.8, z0);
  for (let i = 0; i < n; i++) {
    const z = z0 + w * (i + 0.5), s = seed * 13 + i;
    // 널마다 어긋난 자리에서 한 번씩 이어 붙인다.
    const cut = length > 3.4 && !whole ? (0.25 + 0.5 * noise(s * 3.3, 4, 2)) * length : 0;
    for (const [from, to, k] of cut ? [[0, cut - 0.0015, 0], [cut + 0.0015, length, 0.5]] : [[0, length, 0]]) plank(b, s + k, x - length / 2 + (from + to) / 2, top, z, to - from, w - gap, { thick, skip: i === n - 1 ? 'yxXz' : i ? 'yxXzZ' : 'yxXZ' });
  }
  return b;
}

/** 네 점으로 된 면. 바깥에서 보아 반시계 방향으로 적는다. */
export function quad(...points) { return flat([points]); }
export function flat(faces) {
  const p = [], n = [];
  for (const f of faces) {
    const [a, c, d] = f, u = c.map((v, k) => v - a[k]), v = d.map((q, k) => q - a[k]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m) || 1;
    for (let i = 1; i < f.length - 1; i++) for (const q of [f[0], f[i], f[i + 1]]) { p.push(...q); n.push(m[0] / l, m[1] / l, m[2] / l); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  return g;
}

/** 밤에 등불이 비춘 자국. amount는 0..1이거나 (x, y, z) => 0..1 함수이다. */
export const washed = (material, amount) => ({ ...material, emissive: amount, pattern: (material.pattern ?? 0) + NIGHT });

/** 잎 그림(leaf.webp)의 한 칸을 붙인 카드 */
export function card(b, cell, { x = 0, y = 0, z = 0, w, h, ry = 0, lean = 0, rows = 1, tint = [1, 1, 1], dark = 0.45, flip = false, up = 0.6, bend = 1 }) {
  const { u0, v0, u1, v1 } = rect(cell), p = [], n = [], t = [];
  const point = (s, k) => { const r = lean * h * k ** (1 + bend); return [(s - 0.5) * w, h * k * (1 - 0.3 * lean * lean * k), r]; };
  const normal = (s, k) => { const v = [(s - 0.5) * 0.9, up + 0.4 * k, 0.55 + lean]; const l = Math.hypot(...v); return v.map((q) => q / l); };
  for (let i = 0; i < rows; i++) for (const [s, k] of [[0, i], [1, i], [1, i + 1], [0, i], [1, i + 1], [0, i + 1]]) {
    const v = k / rows; p.push(...point(s, v)); n.push(...normal(s, v)); t.push(lerp(u0, u1, flip ? 1 - s : s), lerp(v1, v0, v));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(t), 2));
  const tones = (px, py) => { const k = lerp(dark, 1, smooth(y, y + h * 0.7, py)); return tint.map((c) => c * k); };
  return b.put(g, { color: tones, rough: 0.8, pattern: P.leaf, material: 'leaf', bakeAO: false }, x, y, z, { ry });
}

const DIGITS = {
  0: [[[0.5, 1], [0.86, 0.86], [1, 0.5], [0.86, 0.14], [0.5, 0], [0.14, 0.14], [0, 0.5], [0.14, 0.86], [0.5, 1]]],
  2: [[[0.02, 0.76], [0.2, 0.95], [0.52, 1], [0.85, 0.9], [0.95, 0.7], [0.84, 0.48], [0, 0], [1, 0]]],
  7: [[[0, 1], [1, 1], [0.38, 0]]],
};
/** 숫자의 앞면. 가운데가 x = 0, 아래가 y = 0이다. */
export function digits(text, size, weight = 0.17, aspect = 0.62, gap = 0.2) {
  const faces = [], w = aspect, total = text.length * w + (text.length - 1) * gap;
  [...text].forEach((c, i) => {
    const x0 = -total / 2 + i * (w + gap), h = weight / 2;
    for (const line of DIGITS[c]) {
      const q = line.map(([x, y]) => [x0 + h + x * (w - weight), h + y * (1 - weight)]), n = q.length - 1, closed = Math.hypot(q[0][0] - q[n][0], q[0][1] - q[n][1]) < 1e-6;
      const dir = (k) => { const a = q[k], c2 = q[k + 1], l = Math.hypot(c2[0] - a[0], c2[1] - a[1]); return [(c2[0] - a[0]) / l, (c2[1] - a[1]) / l]; };
      const side = q.map((v, k) => {
        const a = k > 0 ? dir(k - 1) : closed ? dir(n - 1) : dir(0), e = k < n ? dir(k) : closed ? dir(0) : a, m = [-(a[1] + e[1]), a[0] + e[0]], l = Math.hypot(...m) || 1, r = h / Math.max(0.42, (m[0] / l) * -a[1] + (m[1] / l) * a[0]);
        return [(m[0] / l) * r, (m[1] / l) * r];
      });
      for (let k = 0; k < n; k++) faces.push([[q[k][0] - side[k][0], q[k][1] - side[k][1]], [q[k + 1][0] - side[k + 1][0], q[k + 1][1] - side[k + 1][1]], [q[k + 1][0] + side[k + 1][0], q[k + 1][1] + side[k + 1][1]], [q[k][0] + side[k][0], q[k][1] + side[k][1]]].map(([x, y]) => [x * size, y * size, 0]));
    }
  });
  return flat(faces);
}

/** 글자의 앞면만 만든다. */
export const words = (string, size, options = {}) => textGeometry(string, size, 0, { seg: 9, ...options }).front;

/** 휜 면(z = f(x, y)) 위에 평평한 무늬를 붙인다. */
export function drapeOn(geometry, f) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + f(p.getX(i), p.getY(i)));
  return g;
}

/** 모서리가 둥근 네모 */
export function rounded(w, d, r, n = 4) {
  const out = [];
  for (const [sx, sz, a] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) { const t = (a + i / n) * Math.PI * 0.5; out.push([sx * (w / 2 - r) + Math.cos(t) * r, sz * (d / 2 - r) + Math.sin(t) * r]); }
  return out;
}
/** 위에서 본 모양(points)을 높이만큼 세운다. y = 0이 바닥이다. */
export const slab = (b, material, points, y, h, options = {}) => b.put(prismGeometry(points.map(([x, z]) => [x, -z]), h, options), material, 0, y, 0, { rx: -Math.PI / 2, ...options });
