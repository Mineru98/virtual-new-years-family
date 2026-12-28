/** 자연물을 만들 때 쓰는 잡음 함수. 모두 씨앗이 같으면 결과가 같다. */
export { random } from '../kit.mjs';

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSRGB = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** '#rrggbb'를 선형 색으로 바꾼다. */
export const linear = (hex) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));

export const hash = (x, y, z, seed = 0) => {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
export const hash01 = (x, y, z, seed) => hash(x, y, z, seed) / 4294967296;

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const G3 = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]].flat();

/** 3차원 펄린 잡음, 대략 -1..1 */
export function noise3(x, y, z, seed = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const fx = x - X, fy = y - Y, fz = z - Z;
  const u = fade(fx), v = fade(fy), w = fade(fz);
  const g = (i, j, k) => {
    const h = (hash(X + i, Y + j, Z + k, seed) % 12) * 3;
    return G3[h] * (fx - i) + G3[h + 1] * (fy - j) + G3[h + 2] * (fz - k);
  };
  const a = lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v);
  const b = lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v);
  return lerp(a, b, w) * 1.1;
}

export function fbm3(x, y, z, octaves = 4, seed = 0, gain = 0.5) {
  let sum = 0, amp = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3(x, y, z, seed + i * 17) * amp;
    total += amp; amp *= gain; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.9;
  }
  return sum / total;
}

/** 능선이 뾰족한 잡음, 0..1 */
export function ridged3(x, y, z, octaves = 4, seed = 0) {
  let sum = 0, amp = 1, total = 0, weight = 1;
  for (let i = 0; i < octaves; i++) {
    const r = (1 - Math.abs(noise3(x, y, z, seed + i * 31))) ** 2;
    sum += r * amp * weight; total += amp; weight = clamp(r * 1.6); amp *= 0.5;
    x = x * 2.07 + 5.3; y = y * 2.07 + 1.1; z = z * 2.07 + 9.7;
  }
  return sum / total;
}

const G2 = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]).flat();
/** period 칸마다 되풀이되는 2차원 펄린 잡음, 대략 -1..1 */
export function tile2(x, y, px, py, seed = 0) {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fade(fx), v = fade(fy);
  const x0 = ((X % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((Y % py) + py) % py, y1 = (y0 + 1) % py;
  const g = (i, j, dx, dy) => { const h = (hash(i, j, 0, seed) & 15) * 2; return G2[h] * dx + G2[h + 1] * dy; };
  return lerp(lerp(g(x0, y0, fx, fy), g(x1, y0, fx - 1, fy), u), lerp(g(x0, y1, fx, fy - 1), g(x1, y1, fx - 1, fy - 1), u), v) * 1.45;
}

/** u, v는 0..1. period는 첫 옥타브의 칸 수이다. */
export function tileFbm(u, v, period, octaves = 4, seed = 0, gain = 0.5, stretch = 1) {
  let sum = 0, amp = 1, total = 0, px = period, py = Math.max(1, Math.round(period * stretch));
  for (let i = 0; i < octaves; i++) {
    sum += tile2(u * px, v * py, px, py, seed + i * 13) * amp;
    total += amp; amp *= gain; px *= 2; py *= 2;
  }
  return sum / total;
}

export function tileRidged(u, v, period, octaves = 4, seed = 0) {
  let sum = 0, amp = 1, total = 0, p = period, weight = 1;
  for (let i = 0; i < octaves; i++) {
    const r = (1 - Math.abs(tile2(u * p, v * p, p, p, seed + i * 29))) ** 2;
    sum += r * amp * weight; total += amp; weight = clamp(r * 1.5); amp *= 0.5; p *= 2;
  }
  return sum / total;
}

/** 되풀이되는 보로노이. [가장 가까운 거리, 두 번째 거리, 칸 번호 x, 칸 번호 y, 중심까지의 dx, dy] (칸 단위) */
export function tileWorley(u, v, period, seed = 0, jitter = 1) {
  const x = u * period, y = v * period, X = Math.floor(x), Y = Math.floor(y);
  let a = 9, b = 9, ci = 0, cj = 0, ax = 0, ay = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ix = (((X + i) % period) + period) % period, iy = (((Y + j) % period) + period) % period;
    const dx = X + i + 0.5 + (hash01(ix, iy, 1, seed) - 0.5) * jitter - x, dy = Y + j + 0.5 + (hash01(ix, iy, 2, seed) - 0.5) * jitter - y;
    const d = Math.hypot(dx, dy);
    if (d < a) { b = a; a = d; ci = ix; cj = iy; ax = dx; ay = dy; } else if (d < b) b = d;
  }
  return [a, b, ci, cj, ax, ay];
}

/** 가장자리가 이어지는 가우스 흐림 (상자 흐림을 세 번 겹친다) */
export function blurWrap(src, n, sigma, m = n) {
  let a = Float32Array.from(src), b = new Float32Array(n * m);
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  const w = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < m; y++) {
      let s = 0; const o = y * n;
      for (let i = -r; i <= r; i++) s += a[o + ((i % n) + n) % n];
      for (let x = 0; x < n; x++) { b[o + x] = s / w; s += a[o + (x + r + 1) % n] - a[o + (x - r + n * 8) % n]; }
    }
    for (let x = 0; x < n; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += b[(((i % m) + m) % m) * n + x];
      for (let y = 0; y < m; y++) { a[y * n + x] = s / w; s += b[((y + r + 1) % m) * n + x] - b[((y - r + m * 8) % m) * n + x]; }
    }
  }
  return a;
}
