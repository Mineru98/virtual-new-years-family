/**
 * 벽면의 무늬. 한 장이 가로 한 칸, 세로 한 층이고 이어 붙여도 끊기지 않는다.
 * color: 벽의 색(sRGB). 유리에서는 r = 커튼 주름의 밝기
 * relief: [법선 x, 법선 y, 틈새의 그늘]. 유리에서는 [창 가운데에서 떨어진 정도, 창 안의 높이, 위쪽 그늘]
 * mask: [유리, 건물 색을 입히는 정도, 불이 켜지는 창]
 */
import sharp from 'sharp';
import { fbm, noise } from '../../world/field.mjs';

export const TILE = 256;
const S = 2;
const N = TILE * S;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hex = (c) => (typeof c === 'number' ? [c, c, c] : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255));

/** 벽 한 칸을 그리는 도화지. 좌표는 m이고 왼쪽 아래가 0, 0이다. h는 벽면에서 나온 높이(m). */
class Tile {
  constructor(w, h, base = 0.86, tint = 1) {
    Object.assign(this, { w, h });
    this.color = new Float32Array(N * N * 3).fill(base);
    this.height = new Float32Array(N * N);
    this.glass = new Float32Array(N * N);
    this.tint = new Float32Array(N * N).fill(tint);
    this.lit = new Float32Array(N * N);
    this.uv = new Float32Array(N * N * 2);
    this.shade = new Float32Array(N * N).fill(1);
  }

  /** fn(i, x, y)를 칸 안의 화소마다 부른다. 좌우와 위아래로 넘친 부분은 반대쪽에 그린다. */
  each(x0, y0, x1, y1, fn) {
    const px = (v) => Math.round((v / this.w) * N), py = (v) => Math.round((v / this.h) * N);
    for (let y = py(y0); y < py(y1); y++) {
      for (let x = px(x0); x < px(x1); x++) fn((N - 1 - (((y % N) + N) % N)) * N + (((x % N) + N) % N), ((x + 0.5) / N) * this.w, ((y + 0.5) / N) * this.h);
    }
    return this;
  }

  rect(x0, y0, x1, y1, { color, h, tint, shade } = {}) {
    const c = color === undefined ? null : hex(color);
    return this.each(x0, y0, x1, y1, (i) => {
      if (c) this.color.set(c, i * 3);
      if (h !== undefined) this.height[i] = h;
      if (tint !== undefined) this.tint[i] = tint;
      if (shade !== undefined) this.shade[i] *= shade;
      this.glass[i] = this.lit[i] = 0;
    });
  }

  /** 유리. room은 같은 방의 창이 차지하는 범위 [x0, y0, x1, y1]이고 커튼이 그 안에서 열리고 닫힌다. */
  pane(x0, y0, x1, y1, { h = -0.12, lit = 1, room = [x0, y0, x1, y1] } = {}) {
    return this.each(x0, y0, x1, y1, (i, x, y) => {
      this.glass[i] = 1;
      this.lit[i] = lit;
      this.tint[i] = 0;
      this.height[i] = h;
      this.shade[i] = 1;
      this.uv[i * 2] = clamp(Math.abs((x - (room[0] + room[2]) / 2) / ((room[2] - room[0]) / 2)));
      this.uv[i * 2 + 1] = clamp((y - room[1]) / (room[3] - room[1]));
      const fold = 0.72 + 0.2 * Math.sin(x * 34 + Math.sin(x * 7) * 1.4) + 0.08 * Math.sin(x * 71);
      this.color.set([fold, fold, fold], i * 3);
    });
  }

  /** 창틀이 있는 창. panes만큼 세로로 나눈다. */
  window(x0, y0, x1, y1, { frame = '#f4f3ee', panes = 2, bar = 0.055, h = -0.1, lit = 1, transom = 0 } = {}) {
    this.rect(x0, y0, x1, y1, { color: frame, h: h + 0.035, tint: 0 });
    const width = (x1 - x0 - bar * (panes + 1)) / panes;
    for (let k = 0; k < panes; k++) {
      const a = x0 + bar + k * (width + bar);
      if (transom) {
        this.pane(a, y0 + bar, a + width, y1 - transom - bar * 0.5, { h, lit, room: [x0, y0, x1, y1] });
        this.pane(a, y1 - transom + bar * 0.5, a + width, y1 - bar, { h, lit, room: [x0, y0, x1, y1] });
      } else this.pane(a, y0 + bar, a + width, y1 - bar, { h, lit, room: [x0, y0, x1, y1] });
    }
    return this;
  }

  /** 창대 */
  sill(x0, x1, y, { color = '#d9d6cf', tint = 0.2, size = 0.09, h = 0.06 } = {}) {
    return this.rect(x0 - 0.08, y - size, x1 + 0.08, y, { color, h, tint });
  }

  /** 벽의 얼룩과 질감. 유리에는 그리지 않는다. */
  weather(amount = 1, scale = 1) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        if (this.glass[i]) continue;
        const u = x / N, v = y / N;
        const broad = wrap(u, v, 3, 3) * 0.6 + wrap(u, v, 9, 7) * 0.4, fine = wrap(u, v, 90, 90), streak = wrap(u, v, 26, 2);
        const tone = 1 + (broad * 0.05 + fine * 0.045 * scale + Math.min(streak, 0) * 0.06) * amount;
        for (let k = 0; k < 3; k++) this.color[i * 3 + k] *= tone;
        this.height[i] += fine * 0.0016 * scale;
      }
    }
    return this;
  }

  /** 두께에서 법선과 틈새의 그늘을 구하고 절반 크기로 줄인다. */
  finish({ bump = 1, light = 1 } = {}) {
    const H = this.height, at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
    const low = blurWrap(H, 11), wide = blurWrap(H, 34);
    const step = [(this.w / N) * 2, (this.h / N) * 2];
    const out = { color: new Float32Array(TILE * TILE * 3), relief: new Float32Array(TILE * TILE * 3), mask: new Float32Array(TILE * TILE * 3) };
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x, o = (y >> 1) * TILE + (x >> 1), q = 1 / (S * S);
        const g = this.glass[i];
        let shade = this.shade[i] * clamp(1 - Math.max(0, low[i] - H[i]) * 4.2 - Math.max(0, wide[i] - H[i]) * 1.8, 0.35, 1);
        // 창 위쪽의 돌출부가 드리우는 그늘
        const over = Math.max(0, at(x, y - Math.round((0.1 / this.h) * N)) - H[i], at(x, y - Math.round((0.22 / this.h) * N)) - H[i] - 0.05);
        shade *= clamp(1 - over * 2.4 * light, 0.42, 1);
        const nx = clamp((((at(x - 1, y) - at(x + 1, y)) / step[0]) * 0.32) * bump, -0.85, 0.85), ny = clamp((((at(x, y + 1) - at(x, y - 1)) / step[1]) * 0.32) * bump, -0.85, 0.85);
        const relief = g ? [this.uv[i * 2], this.uv[i * 2 + 1], shade] : [nx * 0.5 + 0.5, ny * 0.5 + 0.5, shade];
        const mask = [g, this.tint[i], this.lit[i]];
        for (let k = 0; k < 3; k++) {
          out.color[o * 3 + k] += this.color[i * 3 + k] * q;
          out.relief[o * 3 + k] += relief[k] * q;
          out.mask[o * 3 + k] += mask[k] * q;
        }
      }
    }
    return out;
  }
}

/** 가로 a번, 세로 b번 되풀이되는 잡음(-1..1) */
function wrap(u, v, a, b) {
  const blend = (f) => {
    const x = u * a, y = v * b;
    return (f(x, y) * (1 - u) + f(x - a, y) * u) * (1 - v) + (f(x, y - b) * (1 - u) + f(x - a, y - b) * u) * v;
  };
  return blend((x, y) => noise(x + 40, y + 90, a * 7 + b));
}

function blurWrap(field, r) {
  let src = Float32Array.from(field), dst = new Float32Array(field.length);
  for (const [stride, line] of [[1, N], [N, 1]]) {
    for (let j = 0; j < N; j++) {
      const at = (i) => src[j * line + ((i + N) % N) * stride];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < N; i++) {
        dst[j * line + i * stride] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
    [src, dst] = [dst, src];
  }
  return src;
}

/** 벽돌과 타일처럼 칸으로 나뉜 면 */
function courses(t, bw, bh, { gap = 0.008, shift = 0.5, spread = 0.16, mortar = 0.62, h = 0.006, seed = 3 } = {}) {
  const across = Math.round(t.w / bw), up = Math.round(t.h / bh);
  const W = t.w / across, H = t.h / up;
  return t.each(0, 0, t.w, t.h, (i, x, y) => {
    if (t.glass[i] || t.height[i] !== 0) return;
    const row = Math.floor(y / H), sx = x / W + (row % 2) * shift, col = ((Math.floor(sx) % across) + across) % across;
    const fx = (sx - Math.floor(sx)) * W, fy = y - row * H;
    const inside = Math.min(fx, W - fx, fy, H - fy) > gap / 2;
    const dice = Math.abs(Math.sin((col + 1) * 127.1 + (row + 1) * 311.7 + seed) * 43758.5453) % 1;
    const tone = inside ? 1 + (dice - 0.5) * spread : mortar;
    for (let k = 0; k < 3; k++) t.color[i * 3 + k] *= tone;
    t.height[i] = inside ? 0 : -h;
  });
}

/** 이름, 칸의 폭과 층의 높이(m), 그리는 방법 */
export const LAYERS = [
  // 미장한 벽에 난 미닫이창
  ['punch', 3.3, 3.1, (t) => t.rect(0, 2.98, 3.3, 3.02, { h: -0.012, shade: 0.8 }).window(0.75, 0.95, 2.55, 2.45, { h: -0.14 }).sill(0.75, 2.55, 0.95).weather()],
  // 가로로 이어진 창
  ['ribbon', 3.6, 3.3, (t) => {
    t.rect(0, 0, 3.6, 3.3, { color: 0.8, h: 0 });
    for (const x of [0, 1.2, 2.4]) t.rect(x - 0.008, 0, x + 0.008, 0.9, { h: -0.015, shade: 0.7 });
    t.rect(0, 0.88, 3.6, 2.72, { color: '#33373c', h: -0.05, tint: 0 });
    for (const x of [0.03, 1.23, 2.43]) t.pane(x, 0.94, x + 1.14, 2.66, { h: -0.08, room: [0, 0.94, 3.6, 2.66] });
    return t.rect(0, 2.72, 3.6, 2.82, { color: 0.72, h: 0.05 }).weather(0.7);
  }],
  // 유리 커튼월
  ['curtain', 3.2, 3.5, (t) => {
    t.rect(0, 0, 3.2, 3.5, { color: '#5b6066', h: 0.03, tint: 0.35 });
    for (const x of [0.03, 1.63]) t.pane(x, 0.03, x + 1.54, 0.78, { h: 0, lit: 0 }).pane(x, 0.84, x + 1.54, 3.44, { h: 0, room: [0, 0.8, 3.2, 3.5] });
    return t;
  }],
  // 아파트 앞쪽: 유리로 막은 베란다
  ['veranda', 4.6, 2.9, (t) => {
    t.rect(0, 0, 4.6, 2.9, { color: 0.88, h: 0 });
    t.rect(0.16, 0.12, 4.44, 2.62, { color: 0.82, h: -0.16, tint: 0.6 });
    t.window(0.2, 1.02, 4.4, 2.56, { panes: 4, h: -0.2, frame: '#e9ebea' });
    t.rect(0.2, 0.18, 4.4, 1.0, { color: 0.7, h: -0.17, tint: 0.75 });
    for (let x = 0.3; x < 4.4; x += 0.2) t.rect(x, 0.22, x + 0.035, 0.96, { color: 0.92, h: -0.13, tint: 0.3 });
    t.rect(0.16, 0.98, 4.44, 1.05, { color: 0.93, h: -0.08, tint: 0.2 });
    return t.rect(0, 0, 4.6, 0.1, { color: 0.94, h: 0.05 }).rect(0, 0, 0.09, 2.9, { color: 0.94, h: 0.03 }).rect(4.51, 0, 4.6, 2.9, { color: 0.94, h: 0.03 }).weather(0.8);
  }],
  // 아파트 뒤쪽: 층마다 등이 켜진 복도
  ['corridor', 5.2, 2.9, (t) => {
    t.pane(0, 1.2, 5.2, 2.6, { h: -0.5 });
    t.each(0, 1.2, 5.2, 2.6, (i, x, y) => {
      const door = (x > 0.7 && x < 1.65) || (x > 3.4 && x < 4.35), glow = Math.exp(-(((x - 2.6) / 1.5) ** 2 + ((y - 2.5) / 1.3) ** 2));
      const v = (door ? 0.34 : 0.62) * (0.45 + 0.9 * glow) + (Math.abs(x - 2.6) < 0.16 && y > 2.45 ? 1 : 0);
      t.color.set([v, v, v].map((c) => clamp(c)), i * 3);
      t.uv.set([0.5, 0.8], i * 2);
    });
    return t.rect(0, 0, 5.2, 1.18, { color: 0.88, h: 0 }).rect(0, 1.16, 5.2, 1.24, { color: 0.95, h: 0.04, tint: 0.5 }).rect(0, 2.58, 5.2, 2.9, { color: 0.86, h: 0 }).rect(5.05, 1.2, 5.2, 2.6, { color: 0.84, h: 0 }).weather(0.9);
  }],
  // 아파트 옆쪽의 작은 창
  ['smallwin', 4.2, 2.9, (t) => t.rect(0, 0, 4.2, 0.03, { h: -0.012, shade: 0.75 }).window(0.7, 1.1, 1.6, 2.2, { panes: 1, h: -0.12 }).sill(0.7, 1.6, 1.1).window(2.7, 1.35, 3.4, 2.1, { panes: 1, h: -0.12 }).sill(2.7, 3.4, 1.35).rect(3.86, 0, 3.96, 2.9, { color: 0.78, h: 0.08, tint: 0.7 }).weather()],
  // 붉은 벽돌
  ['brick', 3.4, 3.0, (t) => courses(t.window(0.8, 0.95, 2.6, 2.4, { h: -0.12, frame: '#e8e4da' }).sill(0.8, 2.6, 0.95, { color: '#b9b2a6' }).rect(0.7, 2.4, 2.7, 2.58, { color: 0.72, h: 0.02 }), 0.227, 0.075, { mortar: 0.8, spread: 0.3 }).weather(1.1)],
  // 작은 타일을 붙인 벽
  ['tile', 3.4, 3.1, (t) => courses(t.window(0.55, 0.8, 2.85, 2.5, { panes: 3, h: -0.1, frame: '#4b4d50' }).sill(0.55, 2.85, 0.8, { color: '#a5a39e' }), 0.17, 0.0775, { gap: 0.007, shift: 0, spread: 0.1, mortar: 0.86 }).weather(0.8)],
  // 바닥까지 내려오는 창과 층마다 튀어나온 띠
  ['hotel', 3.6, 3.2, (t) => {
    t.rect(0, 0, 3.6, 3.2, { color: 0.86, h: 0 }).window(0.4, 0.2, 3.2, 2.62, { panes: 3, h: -0.2, frame: '#3a3634' });
    return t.rect(0, 0, 3.6, 0.2, { color: 0.96, h: 0.1, tint: 0.55 }).rect(0, 2.98, 3.6, 3.2, { color: 0.96, h: 0.1, tint: 0.55 }).weather(0.7);
  }],
  // 창이 없는 콘크리트
  ['panel', 3.6, 3.2, (t) => {
    t.rect(0, 0, 3.6, 0.025, { h: -0.015, shade: 0.72 }).rect(0, 0, 0.025, 3.2, { h: -0.015, shade: 0.72 }).rect(1.8, 0, 1.82, 3.2, { h: -0.01, shade: 0.8 });
    for (const x of [0.45, 1.35, 2.25, 3.15]) for (const y of [0.8, 2.4]) t.each(x - 0.03, y - 0.03, x + 0.03, y + 0.03, (i, px, py) => { if (Math.hypot(px - x, py - y) < 0.025) { t.height[i] = -0.02; t.shade[i] = 0.7; } });
    return t.weather(1.5);
  }],
  // 옆벽: 작은 환기창과 배관
  ['sidewall', 4.2, 3.1, (t) => t.rect(0, 0, 4.2, 0.02, { h: -0.01, shade: 0.8 }).window(1.1, 1.5, 1.7, 2.15, { panes: 1, h: -0.1 }).sill(1.1, 1.7, 1.5, { size: 0.06 }).rect(3.1, 0, 3.2, 3.1, { color: 0.74, h: 0.08, tint: 0.8 }).rect(3.06, 1.5, 3.24, 1.56, { color: 0.6, h: 0.1 }).weather(1.5)],
  // 고층 유리 탑: 세로 날개와 얇은 층띠
  ['fin', 3.0, 3.4, (t) => {
    t.rect(0, 0, 3, 3.4, { color: '#8a9096', h: 0.05, tint: 0.5 });
    for (const x of [0.04, 1.04, 2.04]) t.pane(x, 0.14, x + 0.92, 0.62, { h: 0, lit: 0 }).pane(x, 0.66, x + 0.92, 3.36, { h: 0, room: [0, 0.6, 3, 3.4] });
    return t.rect(0, 0, 3, 0.12, { color: '#c9ced2', h: 0.12, tint: 0.4 });
  }],
  // 칠한 벽과 가로 홈
  ['groove', 3.6, 2.9, (t) => t.rect(0, 0, 3.6, 0.05, { h: -0.03, shade: 0.72 }).weather(1.1)],
  // 카페의 위층: 어두운 창틀의 큰 창
  ['loft', 3.8, 3.6, (t) => t.rect(0, 0, 3.8, 3.6, { color: 0.86, h: 0 }).window(0.12, 0.28, 3.68, 3.14, { panes: 3, bar: 0.05, h: -0.16, frame: '#24211f', transom: 0.62 }).rect(0, 3.3, 3.8, 3.36, { color: 0.6, h: -0.02 }).weather(0.8)],
  // 기계실과 주차 층의 가로 살
  ['louvre', 3.0, 3.0, (t) => {
    t.rect(0, 0, 3, 3, { color: 0.3, h: -0.12, tint: 0.4 });
    for (let y = 0.06; y < 2.96; y += 0.2) t.rect(0, y, 3, y + 0.12, { color: 0.78, h: 0 });
    return t.rect(0, 0, 0.09, 3, { color: 0.7, h: 0.04 }).weather(0.8);
  }],
  // 칠한 벽에 난 긴 세로창(계단실)
  ['stair', 3.4, 3.1, (t) => t.rect(0, 0, 3.4, 0.02, { h: -0.01, shade: 0.8 }).window(1.25, 0.2, 2.15, 2.9, { panes: 1, h: -0.1, frame: '#50555a', transom: 1.2 }).weather()],
  // 돌을 붙인 벽
  ['granite', 3.6, 3.0, (t) => courses(t, 0.9, 0.6, { gap: 0.012, spread: 0.09, mortar: 0.55, h: 0.01 }).weather(1.2, 2.4)],
  // 옥상 방수 페인트
  ['roof', 5, 5, (t) => {
    t.each(0, 0, 5, 5, (i, x, y) => {
      const u = x / 5, v = y / 5, stain = wrap(u, v, 4, 4) * 0.6 + wrap(u, v, 11, 11) * 0.4;
      const tone = 1 - 0.2 * clamp(stain * 1.8) + 0.05 * wrap(u, v, 60, 60);
      for (let k = 0; k < 3; k++) t.color[i * 3 + k] *= tone;
    });
    return t.rect(0, 0, 5, 0.04, { shade: 0.82 }).rect(0, 0, 0.04, 5, { shade: 0.82 });
  }],
  // 보도블록
  ['paver', 1.6, 1.6, (t) => courses(t, 0.2, 0.1, { gap: 0.007, spread: 0.2, mortar: 0.5, h: 0.008, seed: 9 }).weather(0.8, 2)],
  // 골목의 아스팔트와 콘크리트
  ['lane', 4, 4, (t) => {
    t.each(0, 0, 4, 4, (i, x, y) => {
      const u = x / 4, v = y / 4, patch = clamp(wrap(u, v, 3, 3) * 2.4 + 0.3), grain = wrap(u, v, 120, 120) * 0.12 + wrap(u, v, 40, 40) * 0.08, crack = Math.abs(wrap(u, v, 2, 2) + 0.35 * wrap(u, v, 11, 11)) + (wrap(u, v, 3, 3) > 0.02 ? 0.1 : 0);
      const tone = 0.9 - 0.12 * patch + grain - (crack < 0.012 ? 0.1 : 0);
      for (let k = 0; k < 3; k++) t.color[i * 3 + k] *= tone;
      t.height[i] = grain * 0.012 - (crack < 0.012 ? 0.002 : 0);
    });
    return t;
  }],
];

const COLUMNS = 5;

/** 모든 층을 세 장의 그림으로 묶는다. */
export async function buildWalls(folder) {
  const rows = Math.ceil(LAYERS.length / COLUMNS), W = COLUMNS * TILE, H = rows * TILE;
  const sheets = { color: new Uint8Array(W * H * 3), relief: new Uint8Array(W * H * 3), mask: new Uint8Array(W * H * 3) };
  LAYERS.forEach(([name, w, h, draw], k) => {
    const t = draw(new Tile(w, h));
    const out = t.finish(name === 'paver' || name === 'lane' ? { bump: 1.6 } : {});
    const x0 = (k % COLUMNS) * TILE, y0 = Math.floor(k / COLUMNS) * TILE;
    for (const key of Object.keys(sheets)) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE * 3; x++) sheets[key][((y0 + y) * W + x0) * 3 + x] = Math.round(clamp(out[key][y * TILE * 3 + x]) * 255);
    }
  });
  const raw = { raw: { width: W, height: H, channels: 3 } };
  const sizes = {};
  for (const [key, options] of [['color', { quality: 82 }], ['relief', { quality: 92 }], ['mask', { quality: 82, smartSubsample: true }]]) {
    const info = await sharp(sheets[key], raw).webp({ effort: 6, smartSubsample: true, ...options }).toFile(`${folder}/city-wall-${key}.webp`);
    sizes[key] = info.size;
  }
  return { sheets, W, H, sizes };
}
