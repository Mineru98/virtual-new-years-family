/**
 * 잎 아틀라스 public/textures/leaf.webp (1024×1024 RGBA)를 그린다.
 * 바늘잎과 풀잎을 하나하나 세 배 크기로 그린 뒤 줄이고, 투명한 곳까지 색을 번지게 한다.
 */
import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';
import { clamp, lerp, mix3, random } from './noise.mjs';

export const ATLAS = 1024;
/** 칸의 위치 [x, y, 너비, 높이] (픽셀, 왼쪽 위가 0) */
export const CELLS = {
  'needle-a': [0, 0, 384, 256],
  'needle-b': [384, 0, 384, 256],
  'needle-c': [0, 256, 384, 256],
  'needle-top': [384, 256, 384, 256],
  'twig-a': [768, 0, 256, 256],
  'twig-b': [768, 256, 256, 256],
  silvergrass: [0, 512, 256, 512],
  reed: [256, 512, 256, 512],
  sprig: [512, 512, 256, 256],
  shore: [768, 512, 256, 256],
  'grass-a': [512, 768, 256, 256],
  'grass-b': [768, 768, 256, 256],
};
/** glTF uv(위쪽이 0). 옆 칸이 번지지 않게 2픽셀 안쪽을 쓴다. */
export const rect = (name, inset = 2) => {
  const [x, y, w, h] = CELLS[name];
  return { u0: (x + inset) / ATLAS, v0: (y + inset) / ATLAS, u1: (x + w - inset) / ATLAS, v1: (y + h - inset) / ATLAS };
};

const S = 3;
const TAU = Math.PI * 2;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const css = (c, k = 1) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 255))).join(',')})`;

/** 끝이 가늘어지는 휜 잎. bend는 옆으로 휘는 양(길이에 대한 비율)이다. */
function blade(ctx, x, y, angle, length, width, color, bend = 0, tip = color) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const mx = x + dx * length * 0.5 - dy * length * bend * 0.5, my = y + dy * length * 0.5 + dx * length * bend * 0.5;
  const ex = x + dx * length - dy * length * bend * 1.6, ey = y + dy * length + dx * length * bend * 1.6;
  const w = width / 2;
  const fill = ctx.createLinearGradient(x, y, ex, ey);
  fill.addColorStop(0, css(color)); fill.addColorStop(1, css(tip));
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x - dy * w * 0.7, y + dx * w * 0.7);
  ctx.quadraticCurveTo(mx - dy * w * 1.15, my + dx * w * 1.15, ex, ey);
  ctx.quadraticCurveTo(mx + dy * w * 1.15, my - dx * w * 1.15, x + dy * w * 0.7, y - dx * w * 0.7);
  ctx.closePath();
  ctx.fill();
  return [ex, ey];
}

function twig(ctx, points, w0, w1, color) {
  ctx.lineCap = 'round';
  for (let i = 1; i < points.length; i++) {
    ctx.strokeStyle = css(color, 0.85 + 0.3 * (i / points.length));
    ctx.lineWidth = lerp(w0, w1, i / points.length);
    ctx.beginPath(); ctx.moveTo(...points[i - 1]); ctx.lineTo(...points[i]); ctx.stroke();
  }
}

const NEEDLE = { deep: rgb('#1e2a1b'), mid: rgb('#444f2d'), light: rgb('#83894f'), warm: rgb('#98904f'), brown: rgb('#7c5a34') };
const BARK = rgb('#6e4c37');

/** 가지 끝의 바늘잎 뭉치. 가지 축을 둘러싼 3차원 방향으로 뻗은 바늘을 뒤에서 앞 순서로 그린다. */
function tuft(ctx, rnd, x, y, dir, size, count, light, open = 1) {
  const needles = [];
  for (let i = 0; i < count; i++) {
    const s = rnd();
    const alpha = lerp(1.15, 0.12, s ** 0.8) * open + (rnd() - 0.5) * 0.3;
    const theta = rnd() * TAU;
    needles.push({ s, along: Math.cos(alpha), side: Math.sin(alpha) * Math.cos(theta), depth: Math.sin(alpha) * Math.sin(theta) });
  }
  needles.sort((a, b) => a.depth - b.depth);
  const axis = size * 0.62;
  const draw = (list) => {
    for (const n of list) {
      const bx = x + Math.cos(dir) * axis * (n.s - 0.55), by = y + Math.sin(dir) * axis * (n.s - 0.55);
      const angle = dir + Math.atan2(n.side, n.along);
      const flat = Math.hypot(n.side, n.along);
      const up = -Math.sin(angle);
      const lit = clamp(light + n.depth * 0.36 + up * 0.18 + (rnd() - 0.5) * 0.5);
      let c = lit < 0.5 ? mix3(NEEDLE.deep, NEEDLE.mid, lit * 2) : mix3(NEEDLE.mid, NEEDLE.light, lit * 2 - 1);
      const odd = rnd();
      if (odd < 0.06) c = mix3(c, NEEDLE.warm, 0.7); else if (odd < 0.075) c = mix3(c, NEEDLE.brown, 0.8);
      blade(ctx, bx, by, angle, size * flat * lerp(0.75, 1.15, rnd()), lerp(1.6, 2.3, rnd()), c.map((v) => v * 0.82), (rnd() - 0.5) * 0.16, c.map((v) => v * 1.1));
    }
  };
  const half = needles.findIndex((n) => n.depth > 0);
  draw(needles.slice(0, half));
  twig(ctx, [[x - Math.cos(dir) * axis * 0.8, y - Math.sin(dir) * axis * 0.8], [x + Math.cos(dir) * axis * 0.4, y + Math.sin(dir) * axis * 0.4]], 2.4, 1.4, BARK);
  draw(needles.slice(half));
}

/**
 * 옆에서 본 소나무 가지 묶음. 아래 가운데에서 퍼지는 가지마다 바늘잎 뭉치가 빽빽하게 붙고, 위쪽 테두리가 구름처럼 둥글다.
 * lobes는 테두리를 이루는 둥근 덩어리 [중심 x, 중심 y, 가로 반지름, 세로 반지름] (칸 크기에 대한 비율, y는 위가 1)이다.
 */
function needleSpray(ctx, rnd, w, h, { lobes, tuftSize, count, step }) {
  const cx = w / 2, cy = h - 6;
  const spots = [];
  for (const [li, [lx, ly, rx, ry]] of lobes.entries()) {
    const ox = lx * w, oy = h - ly * h, ax = rx * w, ay = ry * h;
    twig(ctx, [[cx, cy], [lerp(cx, ox, 0.5), lerp(cy, oy, 0.36)], [ox, oy]], 3.4, 2, BARK);
    for (let y = oy - ay; y <= oy + ay * 0.8; y += step) for (let x = ox - ax; x <= ox + ax; x += step) {
      const px = x + (rnd() - 0.5) * step * 0.9, py = y + (rnd() - 0.5) * step * 0.9;
      const d = Math.hypot((px - ox) / ax, (py - oy) / ay);
      if (d > 1) continue;
      spots.push({ x: px, y: py, d, ox, oy, li, z: 1 - d + (rnd() - 0.5) * 0.35 + li * 0.05 });
    }
  }
  // 뒤쪽은 어둡게, 앞쪽 가운데는 밝게
  spots.sort((a, b) => a.z - b.z);
  for (const s of spots) {
    const out = Math.atan2(s.y - s.oy - tuftSize * 0.5, s.x - s.ox);
    const dir = -Math.PI / 2 + clamp(Math.atan2(Math.sin(out + Math.PI / 2), Math.cos(out + Math.PI / 2)), -1.9, 1.9) * lerp(0.4, 0.92, s.d) + (rnd() - 0.5) * 0.5;
    const high = clamp((s.oy - s.y) / (h * 0.25) * 0.5 + 0.5);
    const bx = s.x - Math.cos(dir) * tuftSize * 0.7, by = s.y - Math.sin(dir) * tuftSize * 0.7;
    if (rnd() < 0.6) twig(ctx, [[lerp(bx, s.ox, 0.35), lerp(by, s.oy, 0.35) + 5], [bx, by]], 2.2, 1.6, BARK.map((v) => v * 0.8));
    tuft(ctx, rnd, s.x, s.y, dir, tuftSize * lerp(0.8, 1.12, rnd()), count, lerp(0.08, 0.5, s.z) + high * 0.24 + (rnd() - 0.5) * 0.2, 1.08);
  }
}

/** 위에서 본 가지. 가운데에서 사방으로 바늘잎 뭉치가 퍼진다. */
function needleTop(ctx, rnd, w, h) {
  const rings = [[1, 17, 0.3], [0.84, 17, 0.36], [0.64, 13, 0.44], [0.42, 9, 0.5], [0.18, 5, 0.56]];
  for (const [r, n, light] of rings) for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.7) / n) * TAU, q = r * lerp(0.86, 1.04, rnd());
    const x = w / 2 + Math.cos(a) * q * (w / 2 - 40), y = h / 2 + Math.sin(a) * q * (h / 2 - 36);
    twig(ctx, [[lerp(w / 2, x, 0.15), lerp(h / 2, y, 0.15)], [lerp(w / 2, x, 0.6) + (rnd() - 0.5) * 16, lerp(h / 2, y, 0.6) + (rnd() - 0.5) * 16], [x, y]], 3.2, 1.8, BARK);
    tuft(ctx, rnd, x, y, a + (rnd() - 0.5) * 0.7, 33 * lerp(0.85, 1.1, rnd()), 52, light + (rnd() - 0.5) * 0.14, 1.2);
  }
}

/** 겨울 나뭇가지 */
function bareTwigs(ctx, rnd, w, h, color, spread) {
  const grow = (x, y, a, length, width, depth) => {
    const points = [[x, y]];
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.34; a = lerp(a, -Math.PI / 2, 0.05);
      x += (Math.cos(a) * length) / steps; y += (Math.sin(a) * length) / steps;
      points.push([x, y]);
      if (depth > 0 && i >= 1 && rnd() < 0.86) grow(x, y, a + (i % 2 ? 1 : -1) * lerp(0.45, 0.85, rnd()), length * lerp(0.45, 0.66, rnd()), width * 0.62, depth - 1);
    }
    twig(ctx, points, width, Math.max(1.5, width * 0.45), vary(rnd, color, 0.2));
    if (depth === 0) { ctx.fillStyle = css(color, 0.8); ctx.beginPath(); ctx.arc(x, y, 1.9, 0, TAU); ctx.fill(); }
  };
  for (let i = 0; i < 5; i++) grow(w / 2 + (i - 2) * 6, h - 1, -Math.PI / 2 + (i - 2) * spread, h * lerp(0.5, 0.6, rnd()) * (i % 4 ? 1 : 0.8), 5, 3);
}

const STRAW = [rgb('#b79a66'), rgb('#cbb181'), rgb('#9c8052'), rgb('#d8c498'), rgb('#8a7048')];
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const vary = (rnd, c, k = 0.18) => { const m = 1 + (rnd() - 0.5) * 2 * k; return c.map((v) => v * m); };

/** 길게 휘어지는 풀잎 다발 */
function clump(ctx, rnd, w, h, { count, height, lean, width, colors, root = 0.2, shade = 0.55 }) {
  const list = Array.from({ length: count }, (_, i) => ({ k: rnd(), z: i / count }));
  for (const b of list) {
    const side = (rnd() - 0.5) * 2;
    const a = -Math.PI / 2 + side * lean;
    const len = height * h * lerp(0.45, 1, rnd()) * (1 - Math.abs(side) * 0.22);
    const c = vary(rnd, pick(rnd, colors)).map((v) => v * lerp(0.7, 1.06, b.z));
    blade(ctx, w / 2 + side * w * root * rnd(), h - 1, a, len, width * lerp(0.8, 1.25, rnd()), c.map((v) => v * shade), side * lerp(0.08, 0.34, rnd()), c);
  }
}

/** 줄기를 따라 점을 찍은 곡선 */
function stalk(ctx, rnd, x, y, a, length, curve, w0, w1, color) {
  const points = [[x, y]];
  const n = 14;
  for (let i = 0; i < n; i++) {
    a += curve / n;
    x += (Math.cos(a) * length) / n; y += (Math.sin(a) * length) / n;
    points.push([x, y]);
  }
  twig(ctx, points, w0, w1, color);
  return { points, a };
}

/** 억새: 은빛 털이 한쪽으로 흩날리는 이삭 */
function silvergrass(ctx, rnd, w, h) {
  clump(ctx, rnd, w, h, { count: 80, height: 0.6, lean: 0.3, width: 3.8, colors: STRAW });
  const plume = [rgb('#e9dfce'), rgb('#d9c8b0'), rgb('#f3ece0'), rgb('#c7b196')];
  const heads = [[-0.22, 0.86], [0.24, 0.82], [-0.12, 0.94], [0.13, 0.95], [0.01, 0.99], [-0.28, 0.72], [0.3, 0.7], [0.05, 0.84], [-0.06, 0.78]];
  for (const [side, top] of heads) {
    const { points, a } = stalk(ctx, rnd, w / 2 + side * 26, h, -Math.PI / 2 + side * 0.36, h * top * 0.78, side * 0.3, 2.6, 1.7, vary(rnd, rgb('#b08f5c')));
    const [x, y] = points.at(-1);
    const wind = side < 0 ? -1 : 1;
    const length = h * 0.2;
    for (let f = 0; f < 12; f++) {
      const s = f / 11;
      const fa = a + (s - 0.5) * 0.5 + wind * 0.06;
      const fl = length * lerp(0.7, 1, Math.sin(Math.PI * clamp(s * 0.8 + 0.12)));
      const strand = stalk(ctx, rnd, x, y, fa, fl, wind * lerp(0.2, 0.8, rnd()), 1.7, 1.3, vary(rnd, pick(rnd, plume)));
      for (const [i, [px, py]] of strand.points.entries()) for (let k = 0; k < 7; k++) {
        const ha = fa + wind * 0.4 * (i / 14) + (rnd() - 0.5) * 1.5;
        blade(ctx, px, py, ha, lerp(8, 15, rnd()), 1.5, vary(rnd, pick(rnd, plume), 0.1), (rnd() - 0.5) * 0.3);
      }
    }
  }
}

/** 갈대: 곧은 줄기, 늘어진 창 모양 잎, 갈색의 복슬복슬한 이삭 */
function reed(ctx, rnd, w, h) {
  clump(ctx, rnd, w, h, { count: 34, height: 0.4, lean: 0.3, width: 4, colors: STRAW, root: 0.3 });
  const seed = [rgb('#86694f'), rgb('#a08467'), rgb('#6a523f'), rgb('#bda184')];
  const stems = [[-0.36, 0.84], [0.38, 0.8], [-0.2, 0.93], [0.22, 0.95], [0.03, 0.99], [-0.46, 0.66], [0.48, 0.62], [0.12, 0.76], [-0.12, 0.79]];
  for (const [side, top] of stems) {
    const { points, a } = stalk(ctx, rnd, w / 2 + side * 60, h, -Math.PI / 2 + side * 0.12, h * top * 0.8, side * 0.1, 2.9, 1.8, vary(rnd, rgb('#b09560')));
    for (let i = 2; i < 12; i += rnd() < 0.5 ? 1 : 2) {
      const s = rnd() < 0.5 ? -1 : 1;
      const tone = vary(rnd, pick(rnd, STRAW), 0.22).map((v) => v * lerp(0.72, 1, i / 12));
      blade(ctx, ...points[i], a + s * lerp(0.22, 0.6, rnd()), lerp(40, 74, rnd()), lerp(3, 4.6, rnd()), tone, s * lerp(0.15, 0.6, rnd()));
    }
    const wind = side < 0 ? -1 : 1;
    for (let f = 0; f < 9; f++) {
      const at = f / 8;
      const [px, py] = points[Math.min(14, 11 + Math.floor(at * 4))];
      const fa = a + wind * 0.14 + (rnd() - 0.5) * 0.7;
      const head = stalk(ctx, rnd, px, py, fa, h * lerp(0.08, 0.15, 1 - Math.abs(at - 0.6)), wind * lerp(0.3, 1.1, rnd()), 1.6, 1.3, vary(rnd, pick(rnd, seed)));
      for (const [i, [hx, hy]] of head.points.entries()) for (let k = 0; k < 6; k++) {
        blade(ctx, hx, hy, fa + wind * 0.5 * (i / 14) + (rnd() - 0.5) * 1.7, lerp(6, 13, rnd()), 1.9, vary(rnd, pick(rnd, seed), 0.16), (rnd() - 0.5) * 0.5);
      }
    }
  }
}

/** 상록 떨기나무의 잎가지 */
function sprig(ctx, rnd, w, h) {
  const tones = [rgb('#28341f'), rgb('#3f4e2c'), rgb('#566d3c'), rgb('#78824c')];
  const leaf = (x, y, a, size, lit) => {
    const c = vary(rnd, lit < 0.5 ? mix3(tones[0], tones[1], lit * 2) : mix3(tones[1], tones[3], lit * 2 - 1), 0.12);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const g = ctx.createLinearGradient(0, -size * 0.3, 0, size * 0.3);
    g.addColorStop(0, css(c, 1.22)); g.addColorStop(0.48, css(c, 1.02)); g.addColorStop(0.52, css(c, 0.8)); g.addColorStop(1, css(c, 0.95));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(size * 0.25, -size * 0.36, size * 0.75, -size * 0.34, size, 0);
    ctx.bezierCurveTo(size * 0.75, size * 0.34, size * 0.25, size * 0.36, 0, 0);
    ctx.fill(); ctx.restore();
  };
  const branches = Array.from({ length: 17 }, (_, i) => ({ t: (i / 16) * 2 - 1, r: rnd() })).sort((a, b) => Math.abs(b.t) - Math.abs(a.t));
  for (const [i, { t, r }] of branches.entries()) {
    const { points, a } = stalk(ctx, rnd, w / 2 + t * 10, h - 1, -Math.PI / 2 + t * 0.8, h * lerp(0.58, 0.8, r) * (1 - Math.abs(t) * 0.26), t * 0.2, 3, 1.5, rgb('#5f5038'));
    for (let k = 2; k < points.length; k++) for (const s of [-1, 1, 0]) {
      const lit = clamp(lerp(0.15, 0.62, i / branches.length) + (k / 14) * 0.3 + (rnd() - 0.5) * 0.35);
      leaf(...points[k], a + s * lerp(0.6, 1.1, rnd()) + (rnd() - 0.5) * 0.4, lerp(14, 22, rnd()), lit);
    }
  }
}

/** 갯가의 마른 풀(갯그령, 통보리사초) */
function shore(ctx, rnd, w, h) {
  const colors = [rgb('#a99a6c'), rgb('#8c8c5e'), rgb('#c2ac78'), rgb('#7a8259'), rgb('#b7a47a')];
  clump(ctx, rnd, w, h, { count: 80, height: 0.74, lean: 0.62, width: 3.6, colors, root: 0.16 });
  for (let i = 0; i < 7; i++) {
    const t = (i / 6) * 2 - 1;
    const { points, a } = stalk(ctx, rnd, w / 2 + t * 18, h, -Math.PI / 2 + t * 0.34, h * lerp(0.6, 0.76, rnd()), t * 0.2, 2.4, 1.8, vary(rnd, rgb('#b39c66')));
    const head = stalk(ctx, rnd, ...points.at(-1), a, 44, t * 0.2, 4, 2, rgb('#94703f'));
    for (const [px, py] of head.points) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) blade(ctx, px, py, a + s * lerp(0.2, 0.55, rnd()), lerp(9, 15, rnd()), 3.4, vary(rnd, rgb('#a98650')), 0);
  }
}

/** 투명한 곳을 주변 색으로 채운다(밉맵에서 어두운 테두리가 생기지 않는다). */
export function bleed(data, width, height, cells = [[0, 0, width, height]], channels = 4) {
  for (const [cx, cy, cw, ch] of cells) {
    const levels = [];
    let w = cw, h = ch;
    let cur = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((cy + y) * width + cx + x) * channels, d = (y * w + x) * 4, a = data[s + 3] / 255;
      for (let k = 0; k < 3; k++) cur[d + k] = data[s + k] * a;
      cur[d + 3] = a;
    }
    levels.push([cur, w, h]);
    while (w > 1 || h > 1) {
      const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Float32Array(nw * nh * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const d = (Math.min(nh - 1, y >> 1) * nw + Math.min(nw - 1, x >> 1)) * 4, s = (y * w + x) * 4;
        for (let k = 0; k < 4; k++) next[d + k] += cur[s + k];
      }
      cur = next; w = nw; h = nh; levels.push([cur, w, h]);
    }
    for (let l = levels.length - 2; l >= 0; l--) {
      const [fine, fw, fh] = levels[l], [coarse, gw, gh] = levels[l + 1];
      for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        const d = (y * fw + x) * 4;
        if (fine[d + 3] >= 0.999) continue;
        const s = (Math.min(gh - 1, y >> 1) * gw + Math.min(gw - 1, x >> 1)) * 4, ca = coarse[s + 3] || 1;
        const need = 1 - Math.min(1, fine[d + 3]);
        for (let k = 0; k < 3; k++) fine[d + k] += (coarse[s + k] / ca) * need;
        fine[d + 3] += need;
      }
    }
    const [out] = levels[0];
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const d = ((cy + y) * width + cx + x) * channels, s = (y * cw + x) * 4;
      if (data[d + 3] < 250) for (let k = 0; k < 3; k++) data[d + k] = Math.round(clamp(out[s + k] / out[s + 3], 0, 255));
    }
  }
}

export async function buildAtlas(file) {
  const canvas = createCanvas(ATLAS * S, ATLAS * S);
  const ctx = canvas.getContext('2d');
  const cell = (name, draw) => {
    const [x, y, w, h] = CELLS[name];
    ctx.save();
    ctx.scale(S, S); ctx.beginPath(); ctx.rect(x + 1, y + 1, w - 2, h - 2); ctx.clip(); ctx.translate(x, y);
    draw(ctx, w, h);
    ctx.restore();
  };
  cell('needle-a', (c, w, h) => needleSpray(c, random(11), w, h, { lobes: [[0.17, 0.4, 0.09, 0.14], [0.83, 0.42, 0.09, 0.15], [0.33, 0.62, 0.15, 0.2], [0.65, 0.65, 0.16, 0.18], [0.5, 0.42, 0.24, 0.26]], tuftSize: 33, count: 42, step: 24 }));
  cell('needle-b', (c, w, h) => needleSpray(c, random(23), w, h, { lobes: [[0.15, 0.32, 0.07, 0.12], [0.86, 0.34, 0.06, 0.13], [0.29, 0.52, 0.13, 0.18], [0.55, 0.68, 0.16, 0.15], [0.73, 0.52, 0.12, 0.17], [0.48, 0.38, 0.26, 0.22]], tuftSize: 32, count: 42, step: 23 }));
  cell('needle-c', (c, w, h) => needleSpray(c, random(37), w, h, { lobes: [[0.23, 0.54, 0.12, 0.18], [0.76, 0.48, 0.12, 0.18], [0.48, 0.67, 0.16, 0.15], [0.48, 0.4, 0.24, 0.24]], tuftSize: 35, count: 44, step: 25 }));
  cell('needle-top', (c, w, h) => needleTop(c, random(41), w, h));
  cell('twig-a', (c, w, h) => bareTwigs(c, random(5), w, h, rgb('#74604f'), 0.24));
  cell('twig-b', (c, w, h) => bareTwigs(c, random(9), w, h, rgb('#6b5648'), 0.32));
  cell('silvergrass', (c, w, h) => silvergrass(c, random(61), w, h));
  cell('reed', (c, w, h) => reed(c, random(71), w, h));
  cell('sprig', (c, w, h) => sprig(c, random(83), w, h));
  cell('shore', (c, w, h) => shore(c, random(97), w, h));
  cell('grass-a', (c, w, h) => clump(c, random(101), w, h, { count: 210, height: 0.88, lean: 0.46, width: 3, colors: STRAW, root: 0.3 }));
  cell('grass-b', (c, w, h) => clump(c, random(113), w, h, { count: 170, height: 0.66, lean: 0.72, width: 3.2, colors: [...STRAW, rgb('#8d8c58')], root: 0.34 }));

  const raw = await sharp(canvas.toBuffer('image/png')).resize(ATLAS, ATLAS, { kernel: 'cubic' }).ensureAlpha().raw().toBuffer();
  bleed(raw, ATLAS, ATLAS, Object.values(CELLS));
  const info = await sharp(raw, { raw: { width: ATLAS, height: ATLAS, channels: 4 } }).webp({ quality: 84, alphaQuality: 88, exact: true, effort: 6, smartSubsample: true }).toFile(file);
  console.log(`${file}: ${(info.size / 1024).toFixed(0)} KB`);
  for (const [name, [x, y, w, h]] of Object.entries(CELLS)) {
    let full = 0, sum = 0;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const a = raw[(j * ATLAS + i) * 4 + 3] / 255; sum += a; full += a > 0.4 ? 1 : 0; }
    console.log(`  ${name}: 평균 알파 ${(sum / (w * h)).toFixed(2)}, 0.4 넘는 넓이 ${(full / (w * h)).toFixed(2)}`);
  }
}
