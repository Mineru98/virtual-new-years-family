/** 지형을 만들 때 쓰는 격자, 잡음, 곡선 도구 */
export const SIZE = 1024;
export const HALF = SIZE / 2;

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};

const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** -1에서 1 사이의 그래디언트 잡음 */
export function noise(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (cx, cy) => {
    const a = hash(ix + cx, iy + cy, seed) * Math.PI * 2;
    return Math.cos(a) * (fx - cx) + Math.sin(a) * (fy - cy);
  };
  return lerp(lerp(g(0, 0), g(1, 0), u), lerp(g(0, 1), g(1, 1), u), v) * 1.55;
}

export function fbm(x, y, octaves = 5, seed = 0, gain = 0.5, lacunarity = 2.03) {
  let sum = 0, amp = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, seed + i * 17) * amp;
    total += amp;
    amp *= gain;
    x *= lacunarity;
    y *= lacunarity;
  }
  return sum / total;
}

/** 산등성이처럼 날카로운 잡음, 0..1 */
export function ridged(x, y, octaves = 5, seed = 0) {
  let sum = 0, amp = 0.5, prev = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    const n = (1 - Math.abs(noise(x, y, seed + i * 31))) ** 2;
    sum += n * amp * prev;
    total += amp;
    prev = n;
    amp *= 0.5;
    x *= 2.07;
    y *= 2.07;
  }
  return sum / total;
}

/** 닫히거나 열린 Catmull-Rom 곡선을 촘촘한 점으로 바꾼다. */
export function spline(points, step = 2, closed = false) {
  const out = [];
  const n = points.length;
  const at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const length = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const count = Math.max(1, Math.round(length / step));
    for (let k = 0; k < count; k++) {
      const t = k / count, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, d) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  if (!closed) out.push(points.at(-1).slice());
  return out;
}

/** 점과 선분의 거리. 가장 가까운 곳의 비율 t를 함께 돌려준다. */
export function toSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2) : 0;
  const x = ax + dx * t - px, y = ay + dy * t - py;
  return { d: Math.sqrt(x * x + y * y), t, side: dx * (py - ay) - dy * (px - ax) };
}

/** 격자에 물체를 흐리게 한다(분리 가능한 상자 흐림을 세 번). */
export function blur(field, radius, size = SIZE, passes = 3) {
  let src = Float32Array.from(field), dst = new Float32Array(field.length);
  const r = Math.max(1, Math.round(radius));
  for (let pass = 0; pass < passes; pass++) {
    for (const [stride, line] of [[1, size], [size, 1]]) {
      for (let j = 0; j < size; j++) {
        let sum = 0;
        const at = (i) => src[j * line + clamp(i, 0, size - 1) * stride];
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < size; i++) {
          dst[j * line + i * stride] = sum / (2 * r + 1);
          sum += at(i + r + 1) - at(i - r);
        }
      }
      [src, dst] = [dst, src];
    }
  }
  return src;
}

/** 물방울을 굴려서 골짜기를 판다. strength(i)는 자리마다 침식되는 정도(0..1)이다. */
export function erode(height, strength, { drops = 260000, steps = 48, random }) {
  const R = 3;
  const brush = [];
  let total = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const w = Math.max(0, R - Math.hypot(x, y));
    if (w > 0) { brush.push([x, y, w]); total += w; }
  }
  for (const b of brush) b[2] /= total;
  const sample = (x, y) => {
    const ix = x | 0, iy = y | 0, u = x - ix, v = y - iy, i = iy * SIZE + ix;
    const a = height[i], b = height[i + 1], c = height[i + SIZE], d = height[i + SIZE + 1];
    return { h: a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v, gx: (b - a) * (1 - v) + (d - c) * v, gy: (c - a) * (1 - u) + (d - b) * u };
  };
  for (let n = 0; n < drops; n++) {
    let x = 4 + random() * (SIZE - 9), y = 4 + random() * (SIZE - 9);
    if (strength[(y | 0) * SIZE + (x | 0)] < 0.05) continue;
    let dx = 0, dy = 0, speed = 1, water = 1, sediment = 0;
    for (let s = 0; s < steps; s++) {
      const ix = x | 0, iy = y | 0, u = x - ix, v = y - iy, i = iy * SIZE + ix;
      const { h, gx, gy } = sample(x, y);
      dx = dx * 0.06 - gx * 0.94;
      dy = dy * 0.06 - gy * 0.94;
      const l = Math.hypot(dx, dy);
      if (l < 1e-6) break;
      dx /= l; dy /= l;
      x += dx; y += dy;
      if (x < 4 || y < 4 || x > SIZE - 6 || y > SIZE - 6) break;
      const fall = sample(x, y).h - h;
      const capacity = Math.max(-fall * speed * water * 3.2, 0.008);
      const power = strength[i];
      if (sediment > capacity || fall > 0) {
        const amount = fall > 0 ? Math.min(fall, sediment) : (sediment - capacity) * 0.28;
        sediment -= amount;
        height[i] += amount * (1 - u) * (1 - v);
        height[i + 1] += amount * u * (1 - v);
        height[i + SIZE] += amount * (1 - u) * v;
        height[i + SIZE + 1] += amount * u * v;
      } else {
        const amount = Math.min((capacity - sediment) * 0.3, -fall) * power;
        for (const [bx, by, w] of brush) height[i + by * SIZE + bx] -= amount * w;
        sediment += amount;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - fall * 4));
      water *= 0.985;
    }
  }
}
