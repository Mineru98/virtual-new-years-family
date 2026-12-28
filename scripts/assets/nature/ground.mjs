/**
 * 이어 붙일 수 있는 땅 텍스처(1024×1024, 한 장이 약 2 m)와 물결 법선, 잡음을 만든다.
 * 높이를 먼저 쌓고(알갱이, 풀잎, 솔잎, 자갈을 하나씩 놓는다) 높이에서 법선과 틈의 어두움을 얻는다. 빛의 방향은 넣지 않는다.
 */
import sharp from 'sharp';
import { blurWrap, clamp, hash01, lerp, linear, mix3, random, smooth, tile2, tileFbm, tileRidged, tileWorley, toSRGB } from './noise.mjs';

const N = 2048, OUT = 1024;
const TAU = Math.PI * 2;
const wrap = (v) => ((v % N) + N) % N;

/** 높이 z(mm 정도의 단위)와 선형 색을 함께 쌓는 판. 더 높은 것이 아래를 가린다. */
class Plate {
  z = new Float32Array(N * N);
  c = new Float32Array(N * N * 3);
  /** fn(u, v, x, y) => [높이, r, g, b] */
  base(fn) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, [z, r, g, b] = fn(x / N, y / N, x, y);
      this.z[i] = z; this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b;
    }
    return this;
  }
  put(x, y, z, r, g, b) {
    const i = wrap(y) * N + wrap(x);
    if (z <= this.z[i]) return;
    this.z[i] = z; this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b;
  }
  /** 가늘고 긴 잎. 땅의 높이를 따라 눕고 lift만큼 떠 있다. */
  blade(x, y, angle, length, width, bend, lift, c0, c1, ridge = 0.5) {
    const steps = Math.ceil(length * 1.3), base = this.z[wrap(Math.round(y)) * N + wrap(Math.round(x))];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, a = angle + bend * t;
      x += (Math.cos(a) * length) / steps; y += (Math.sin(a) * length) / steps;
      const w = (width / 2) * Math.min(1, (1 - t) * 3 + 0.25) * Math.min(1, t * 6 + 0.5), nx = -Math.sin(a), ny = Math.cos(a);
      const z = base + lift * (0.4 + Math.sin(Math.PI * Math.min(1, t * 1.2)) * 0.6);
      for (let k = -Math.ceil(w); k <= w; k++) {
        const e = Math.abs(k) / (w + 0.5), shade = 1 - e * e * 0.22;
        this.put(Math.round(x + nx * k), Math.round(y + ny * k), z + ridge * (1 - e * e), lerp(c0[0], c1[0], t) * shade, lerp(c0[1], c1[1], t) * shade, lerp(c0[2], c1[2], t) * shade);
      }
    }
  }
  /** 자갈이나 조개 조각. sink는 땅에 묻힌 비율이다. */
  pebble(x, y, rx, ry, angle, height, color, seed, sink = 0.35) {
    const r = Math.ceil(Math.max(rx, ry) * 1.25), c = Math.cos(angle), s = Math.sin(angle), base = this.z[wrap(Math.round(y)) * N + wrap(Math.round(x))];
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const u = (i * c + j * s) / rx, v = (j * c - i * s) / ry, a = Math.atan2(v, u);
      const d = Math.hypot(u, v) * (1 + 0.1 * Math.sin(a * 3 + seed) + 0.06 * Math.sin(a * 5 + seed * 2.3));
      if (d >= 1) continue;
      const h = Math.sqrt(1 - d * d), tone = 0.86 + 0.14 * h + (hash01(i, j, seed | 0, 5) - 0.5) * 0.1;
      this.put(Math.round(x + i), Math.round(y + j), base + height * (h - sink), color[0] * tone, color[1] * tone, color[2] * tone);
    }
  }
  /** 높이의 오목한 곳을 어둡게 한다. */
  cavity(sigma, strength, limit = 0.6) {
    const soft = blurWrap(this.z, N, sigma);
    for (let i = 0; i < N * N; i++) {
      const k = clamp(1 + (this.z[i] - soft[i]) * strength, limit, 1.12);
      for (let q = 0; q < 3; q++) this.c[i * 3 + q] *= k;
    }
    return this;
  }
  /** 넓은 얼룩을 눌러서 되풀이가 눈에 띄지 않게 한다. */
  even(sigma, amount) {
    for (let q = 0; q < 3; q++) {
      const ch = new Float32Array(N * N); let mean = 0;
      for (let i = 0; i < N * N; i++) { ch[i] = this.c[i * 3 + q]; mean += ch[i]; }
      mean /= N * N;
      const soft = blurWrap(ch, N, sigma);
      for (let i = 0; i < N * N; i++) this.c[i * 3 + q] = ch[i] * lerp(1, mean / Math.max(1e-4, soft[i]), amount);
    }
    return this;
  }
  /** relief: z 1만큼이 몇 mm인지. 한 픽셀은 2 m / 1024이다. */
  async save(name, dir, { relief = 1, quality = 82, normalQuality = 80, soften = 0 }) {
    const half = (src, ch) => {
      const out = new Float32Array(OUT * OUT * ch);
      for (let y = 0; y < OUT; y++) for (let x = 0; x < OUT; x++) for (let q = 0; q < ch; q++) {
        const a = (y * 2 * N + x * 2) * ch + q;
        out[(y * OUT + x) * ch + q] = (src[a] + src[a + ch] + src[a + N * ch] + src[a + N * ch + ch]) / 4;
      }
      return out;
    };
    const color = half(this.c, 3);
    const z = half(this.z, 1);
    if (soften) { const soft = blurWrap(z, OUT, 1); for (let i = 0; i < z.length; i++) z[i] = lerp(z[i], soft[i], soften); }
    const rgb = Buffer.alloc(OUT * OUT * 3), nor = Buffer.alloc(OUT * OUT * 3);
    let lo = 1e9, hi = -1e9; const mean = [0, 0, 0];
    for (const v of z) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const sorted = Float32Array.from(z).sort(); lo = sorted[Math.floor(sorted.length * 0.002)]; hi = sorted[Math.floor(sorted.length * 0.998)];
    const mm = 2000 / OUT, at = (x, y) => z[((y + OUT) % OUT) * OUT + ((x + OUT) % OUT)];
    for (let y = 0; y < OUT; y++) for (let x = 0; x < OUT; x++) {
      const i = y * OUT + x;
      for (let q = 0; q < 3; q++) { mean[q] += color[i * 3 + q] / OUT / OUT; rgb[i * 3 + q] = Math.round(clamp(toSRGB(clamp(color[i * 3 + q]))) * 255); }
      const dx = ((at(x + 1, y) - at(x - 1, y)) * 2 + at(x + 1, y - 1) - at(x - 1, y - 1) + at(x + 1, y + 1) - at(x - 1, y + 1)) / 8;
      const dy = ((at(x, y + 1) - at(x, y - 1)) * 2 + at(x - 1, y + 1) - at(x - 1, y - 1) + at(x + 1, y + 1) - at(x + 1, y - 1)) / 8;
      // 아래로 갈수록 v가 커지는 glTF 방식에서 초록이 위쪽(+Y)을 가리킨다.
      const nx = (-dx * relief) / mm, ny = (dy * relief) / mm, l = Math.hypot(nx, ny, 1);
      nor[i * 3] = Math.round((nx / l * 0.5 + 0.5) * 255); nor[i * 3 + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      nor[i * 3 + 2] = Math.round(clamp((z[i] - lo) / (hi - lo)) * 255);
    }
    const raw = { raw: { width: OUT, height: OUT, channels: 3 } };
    const a = await sharp(rgb, raw).webp({ quality, effort: 6, smartSubsample: true }).toFile(`${dir}/ground-${name}.webp`);
    const b = await sharp(nor, raw).webp({ quality: normalQuality, effort: 6, smartSubsample: true }).toFile(`${dir}/ground-${name}-n.webp`);
    console.log(`  ground-${name}: 색 ${(a.size / 1024).toFixed(0)} KB, 법선 ${(b.size / 1024).toFixed(0)} KB, 평균 색 (선형) ${mean.map((v) => v.toFixed(3)).join(' ')}, 높이 폭 ${((hi - lo) * relief).toFixed(1)} mm`);
    return a.size + b.size;
  }
}

const shades = (rnd, list, spread = 0.15) => { const c = list[Math.floor(rnd() * list.length)], k = 1 + (rnd() - 0.5) * 2 * spread; return c.map((v) => v * k); };

function sand() {
  const rnd = random(1), light = linear('#d3c3a4'), mid = linear('#bda988'), dark = linear('#94815f'), wetline = linear('#a8977a');
  const plate = new Plate().base((u, v, x, y) => {
    // 바람이 만든 낮은 물결. 물결 수가 정수라서 이어진다.
    const bend = tileFbm(u, v, 3, 3, 11) * 1.15 + tileFbm(u, v, 9, 3, 12) * 0.3;
    const phase = (v * 17 + u * 3 + bend) * TAU, fade = lerp(0.55, 1, smooth(-0.4, 0.4, tileFbm(u, v, 4, 2, 15)));
    const ripple = (0.5 + 0.5 * Math.sin(phase + 0.5 * Math.sin(phase))) * fade;
    const grain = hash01(x >> 1, y >> 1, 0, 3), fine = tile2(u * 512, v * 512, 512, 512, 6), soft = tileFbm(u, v, 24, 4, 5);
    const z = ripple * 1.9 + soft * 1.5 + fine * 0.42 + (grain - 0.5) * 0.45;
    let c = mix3(mid, light, clamp(0.45 + ripple * 0.12 + soft * 0.35 + fine * 0.5 + (grain - 0.5) * 0.5));
    c = mix3(c, wetline, clamp((1 - ripple) * 0.28 * fade));
    if (grain > 0.95) c = mix3(c, dark, 0.65); else if (grain < 0.05) c = mix3(c, [0.86, 0.83, 0.76], 0.5);
    return [z, ...c.map((q) => q * (0.95 + grain * 0.1))];
  });
  const stones = ['#8d8375', '#6f6a63', '#a99a80', '#b9a688', '#7f6a55'].map(linear), shells = ['#e6dccb', '#d9c3ab', '#efe9dd', '#c9ab94'].map(linear);
  for (let i = 0; i < 900; i++) plate.pebble(rnd() * N, rnd() * N, lerp(1.5, 3.4, rnd()), lerp(1.4, 2.8, rnd()), rnd() * TAU, 1.1, shades(rnd, stones), i, 0.3);
  for (let i = 0; i < 110; i++) plate.pebble(rnd() * N, rnd() * N, lerp(3.5, 7.5, rnd() ** 2), lerp(3, 5.5, rnd()), rnd() * TAU, 3, shades(rnd, stones), i, 0.4);
  for (let i = 0; i < 260; i++) plate.pebble(rnd() * N, rnd() * N, lerp(2, 5.5, rnd() ** 2), lerp(1.2, 3, rnd()), rnd() * TAU, 1.4, shades(rnd, shells, 0.08), i, 0.2);
  return plate.cavity(5, 0.09, 0.7).even(120, 0.85);
}

function grass() {
  const rnd = random(2), soilA = linear('#6a5840'), soilB = linear('#4d3f2d');
  const plate = new Plate().base((u, v, x, y) => {
    const h = tileFbm(u, v, 8, 6, 21), k = clamp(0.5 + h + (hash01(x, y, 0, 8) - 0.5) * 0.4);
    return [h * 7, ...mix3(soilB, soilA, k)];
  });
  const straw = ['#c3ab78', '#b09765', '#d2bf90', '#9d8557', '#bba06b', '#8b7349'].map(linear), green = ['#7e8449', '#6b7640', '#8f9055'].map(linear);
  // 뭉치마다 결이 조금씩 다르게 눕는다.
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 26000; i++) {
    const x = rnd() * N, y = rnd() * N, u = x / N, v = y / N;
    const cover = tileFbm(u, v, 7, 3, 25);
    if (cover < -0.42 && rnd() < 0.7) continue;
    const flow = tileFbm(u, v, 5, 2, 27) * 5 + (rnd() - 0.5) * 2.6;
    const c = rnd() < 0.1 + smooth(0.05, 0.45, tileFbm(u, v, 6, 2, 29)) * 0.22 ? shades(rnd, green) : shades(rnd, straw, 0.2);
    const tone = lerp(0.62, 1.06, layer / 2);
    plate.blade(x, y, flow, lerp(28, 74, rnd()), lerp(2.2, 4.2, rnd()), (rnd() - 0.5) * 1.5, 1.4 + layer * 2.3 + rnd() * 2.6, c.map((q) => q * tone * 0.86), c.map((q) => q * tone), 0.8);
  }
  return plate.cavity(7, 0.055, 0.5).even(150, 0.75);
}

function forest() {
  const rnd = random(3), soilA = linear('#574534'), soilB = linear('#382c21');
  const plate = new Plate().base((u, v, x, y) => {
    const h = tileFbm(u, v, 7, 6, 31), crumb = tileWorley(u, v, 150, 4)[0];
    return [h * 8 + (0.6 - crumb) * 2.2, ...mix3(soilB, soilA, clamp(0.45 + h * 0.8 + (0.5 - crumb) * 0.7 + (hash01(x, y, 0, 9) - 0.5) * 0.3))];
  });
  const old = ['#75553a', '#634832', '#8a6a49', '#574436'].map(linear), fresh = ['#a5713f', '#b98350', '#94602f', '#c19a68'].map(linear), greens = ['#66703a', '#7c7f45'].map(linear);
  const litter = (count, list, tone, lift) => {
    for (let i = 0; i < count; i++) {
      const x = rnd() * N, y = rnd() * N;
      if (tileFbm(x / N, y / N, 6, 3, 35) < -0.45 && rnd() < 0.75) continue;
      const a = rnd() * TAU, length = lerp(62, 120, rnd()), c = shades(rnd, list, 0.2).map((q) => q * tone), z = lift + rnd() * 2.6, bend = (rnd() - 0.5) * 0.7;
      // 솔잎은 두 가닥씩 묶여 있다.
      for (const s of [-1, 1]) plate.blade(x, y, a + s * lerp(0.02, 0.16, rnd()), length, 2.5, bend + s * 0.12, z, c.map((q) => q * 0.75), c, 0.9);
    }
  };
  litter(9000, old, 0.72, 0.8);
  litter(8000, [...old, ...fresh], 0.88, 2.6);
  litter(5200, fresh, 1, 4.6);
  litter(260, greens, 0.95, 6);
  for (let i = 0; i < 26; i++) plate.blade(rnd() * N, rnd() * N, rnd() * TAU, lerp(70, 190, rnd()), lerp(5, 8, rnd()), (rnd() - 0.5) * 0.9, 7, shades(rnd, [linear('#5c4a3c')]), shades(rnd, [linear('#7b6655')]), 3);
  for (let i = 0; i < 240; i++) plate.pebble(rnd() * N, rnd() * N, lerp(4, 12, rnd()), lerp(3, 8, rnd()), rnd() * TAU, 3, shades(rnd, ['#6b4a36', '#7d5a42', '#4c382b'].map(linear)), i, 0.1);
  return plate.cavity(7, 0.06, 0.45).even(150, 0.75);
}

function rock() {
  const pale = linear('#a69d90'), grey = linear('#807b75'), warm = linear('#987f64'), dark = linear('#35322f'), white = linear('#c4bdb1'), lichen = linear('#8f8b5c'), mint = linear('#9da293');
  return new Plate().base((u, v, x, y) => {
    const w1 = tileFbm(u, v, 4, 5, 41), w2 = tileFbm(u, v, 4, 5, 42), wx = u + w1 * 0.09, wy = v + w2 * 0.09;
    // 깨진 면: 칸마다 기울기가 다른 평면이 계단처럼 만난다.
    const facet = (period, seed) => { const [, , cx, cy, dx, dy] = tileWorley(wx, wy, period, seed); return (hash01(cx, cy, 1, seed) - 0.5) * 0.45 + (hash01(cx, cy, 2, seed) - 0.5) * dx * 3 + (hash01(cx, cy, 3, seed) - 0.5) * dy * 3; };
    const slab = facet(3, 43) * 16 + facet(7, 44) * 9 + facet(19, 45) * 3.4;
    // 금: 휘어진 잡음의 0인 선을 따라가되 군데군데 끊긴다.
    const line = (period, seed, width, from) => {
      const mask = smooth(from, from + 0.22, tileFbm(u, v, 5, 2, seed + 1));
      if (mask === 0) return 0;
      const f = (du, dv) => tileFbm(wx + du, wy + dv, period, 4, seed, 0.42), e = 0.0015, m = f(0, 0);
      return smooth(width, width * 0.15, Math.abs(m) / Math.max(0.6, Math.hypot(f(e, 0) - m, f(0, e) - m) / e)) * mask;
    };
    const crack = Math.max(line(2, 46, 0.0042, -0.12), line(3, 48, 0.0034, 0.02)), hair = line(5, 50, 0.0022, 0.0) * 0.7;
    const rough = tileFbm(u, v, 14, 7, 52, 0.58), ridge = tileRidged(u, v, 7, 4, 53);
    const pit = smooth(0.35, 0.1, tileWorley(u, v, 90, 54)[0]) * smooth(0.05, 0.35, tileFbm(u, v, 10, 2, 55));
    const z = slab + rough * 7 + ridge * 4 - crack * 9 - hair * 3.5 - pit * 1.8;
    let c = mix3(grey, pale, clamp(0.5 + rough * 0.9 + slab * 0.02));
    c = mix3(c, warm, clamp(tileFbm(u, v, 6, 5, 56) * 1.3 + 0.16));
    // 장석, 석영, 흑운모 알갱이
    for (const [period, seed, k] of [[230, 57, 0.34], [400, 58, 0.3]]) {
      const [d, , cx, cy] = tileWorley(u, v, period, seed), kind = hash01(cx, cy, 0, seed), body = smooth(0.62, 0.3, d) * k;
      if (kind < 0.17) c = mix3(c, dark, body * 1.5); else if (kind > 0.74) c = mix3(c, white, body); else if (kind > 0.62) c = mix3(c, warm, body);
    }
    const spot = smooth(0.2, 0.26, tileFbm(u, v, 13, 6, 59, 0.6));
    c = mix3(c, tileFbm(u, v, 8, 1, 60) > 0.05 ? lichen : mint, spot * 0.32);
    c = mix3(c, dark, clamp(crack * 0.55 + hair * 0.36 + pit * 0.3));
    return [z, ...c.map((q) => q * (0.94 + hash01(x, y, 1, 61) * 0.12))];
  }).cavity(8, 0.05, 0.55).even(130, 0.75);
}

function asphalt() {
  const tar = linear('#3b3b3d'), worn = linear('#565553'), stones = ['#7d7a75', '#8f8a82', '#66645f', '#9a9183', '#74706d', '#55565a'].map(linear), dust = linear('#8d8370');
  return new Plate().base((u, v, x, y) => {
    let z = 0, c = mix3(tar, worn, clamp(0.5 + tileFbm(u, v, 40, 4, 61) * 0.9 + (hash01(x, y, 0, 62) - 0.5) * 0.4)), top = 0;
    const wear = smooth(-0.35, 0.35, tileFbm(u, v, 6, 3, 63));
    // 크기가 다른 골재를 세 겹으로 박는다.
    for (const [period, size, seed] of [[105, 0.46, 64], [170, 0.44, 65], [290, 0.42, 66]]) {
      const [a, b, cx, cy] = tileWorley(u, v, period, seed), id = hash01(cx, cy, 1, seed), r = size * lerp(0.55, 1.05, hash01(cx, cy, 2, seed));
      if (id < 0.22 || a > r || b - a < 0.05) continue;
      const h = Math.sqrt(1 - (a / r) ** 2) * (90 / period + 0.35) * lerp(0.6, 1, id);
      const flat = Math.min(h, 0.55);
      if (flat <= top) continue;
      top = flat; z = flat * 2.1;
      const s = stones[Math.floor(hash01(cx, cy, 3, seed) * stones.length)];
      c = mix3(c, s, clamp(0.35 + wear * 0.5) * smooth(0, 0.3, h) * lerp(0.55, 1, id));
    }
    const wx = u + tileFbm(u, v, 9, 5, 67) * 0.028, wy = v + tileFbm(u, v, 9, 5, 68) * 0.028, [a, b] = tileWorley(wx, wy, 3, 69);
    const crack = smooth(0.008, 0.001, b - a) * smooth(-0.12, 0.12, tileFbm(u, v, 4, 2, 70));
    const sandy = smooth(0.1, 0.5, tileFbm(u, v, 5, 4, 71)) * smooth(1.2, 0.2, z) * 0.26;
    c = mix3(mix3(c, dust, sandy), linear('#1d1d1e'), crack * 0.7);
    return [z + tileFbm(u, v, 14, 4, 72) * 0.9 - crack * 4 + sandy * 0.4, ...c];
  }).cavity(4, 0.1, 0.6).even(110, 0.9);
}

function snow() {
  const white = linear('#eef1f6'), blue = linear('#cdd8ea'), dusk = linear('#dde3ee');
  return new Plate().base((u, v, x, y) => {
    // 바람에 다져진 결: 가로로 길고 한쪽이 가파른 물결
    const wx = u + tileFbm(u, v, 4, 3, 81) * 0.06, wy = v + tileFbm(u, v, 4, 3, 82) * 0.05;
    const drift = tileFbm(wx, wy, 3, 5, 83, 0.5, 3), scour = tileRidged(wx, wy, 5, 4, 84), step = smooth(-0.05, 0.12, drift);
    const grain = tile2(u * 420, v * 420, 420, 420, 85), sugar = hash01(x >> 1, y >> 1, 0, 86);
    const z = step * 5 + drift * 9 + scour * 3.5 + grain * 0.35 + (sugar - 0.5) * 0.3;
    let c = mix3(blue, white, clamp(0.62 + drift * 0.3 + scour * 0.12 + grain * 0.3 + (sugar - 0.5) * 0.35));
    c = mix3(c, dusk, clamp(0.25 - step * 0.2));
    return [z, ...c.map((q) => q * (0.96 + (sugar > 0.985 ? 0.1 : sugar * 0.05)))];
  }).cavity(8, 0.02, 0.8).even(120, 0.8);
}

/** 여러 방향의 물결을 더한 법선. R, G = 법선 xy, B = 높이. 한 장이 되풀이되는 넓이는 자유롭게 정한다. */
async function water(dir, n = 512) {
  const rnd = random(8), waves = [];
  // 바다의 스펙트럼: 긴 물결이 크고 바람 방향(+x)에 모인다.
  for (let ky = -26; ky <= 26; ky++) for (let kx = 0; kx <= 26; kx++) {
    const k = Math.hypot(kx, ky);
    if (k < 1.5 || k > 26 || (kx === 0 && ky <= 0)) continue;
    const spread = Math.abs(kx / k) ** 2 * 0.85 + 0.15, amp = Math.exp(-((2.6 / k) ** 2)) * k ** -1.75 * Math.sqrt(spread) * lerp(0.35, 1.3, rnd());
    waves.push([kx, ky, amp, rnd() * TAU]);
  }
  const h = new Float32Array(n * n);
  const cos = Array.from({ length: n }, (_, i) => Math.cos((i / n) * TAU)), sin = Array.from({ length: n }, (_, i) => Math.sin((i / n) * TAU));
  for (const [kx, ky, amp, p] of waves) {
    const cp = Math.cos(p), sp = Math.sin(p);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (((kx * x + ky * y) % n) + n) % n, s = sin[i] * cp + cos[i] * sp;
      h[y * n + x] += amp * (Math.exp(s * 0.9) - 1.21) * 0.85;
    }
  }
  let dev = 0; for (const v of h) dev += v * v; dev = Math.sqrt(dev / h.length);
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)] / dev;
  const slopes = new Float32Array(n * n * 2); let steep = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = (at(x + 1, y) - at(x - 1, y)) / 2, sy = (at(x, y + 1) - at(x, y - 1)) / 2;
    slopes.set([sx, sy], (y * n + x) * 2); steep += sx * sx + sy * sy;
  }
  const gain = 0.34 / Math.sqrt(steep / n / n), out = Buffer.alloc(n * n * 3);
  for (let i = 0; i < n * n; i++) {
    const nx = -slopes[i * 2] * gain, ny = slopes[i * 2 + 1] * gain, l = Math.hypot(nx, ny, 1);
    out[i * 3] = Math.round((nx / l * 0.5 + 0.5) * 255); out[i * 3 + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); out[i * 3 + 2] = Math.round(clamp(0.5 + (h[i] / dev) * 0.17) * 255);
  }
  const info = await sharp(out, { raw: { width: n, height: n, channels: 3 } }).webp({ quality: 95, effort: 6, smartSubsample: true }).toFile(`${dir}/water-normal.webp`);
  console.log(`  water-normal: ${(info.size / 1024).toFixed(0)} KB`);
  return info.size;
}

/** R = 펄린 fbm, G = 보로노이(칸 중심에서 0), B = 파란 잡음, A = 능선 잡음(0.25..1) */
async function noise(dir, n = 256) {
  const rank = (src) => { const order = Array.from(src.keys()).sort((a, b) => src[a] - src[b]), out = new Float32Array(src.length); order.forEach((i, k) => (out[i] = (k + 0.5) / src.length)); return out; };
  let blue = Float32Array.from({ length: n * n }, (_, i) => hash01(i, 3, 0, 91));
  for (let pass = 0; pass < 14; pass++) { const soft = blurWrap(blue, n, 1.6); blue = rank(blue.map((v, i) => v - soft[i])); }
  const stretch = (src) => { let lo = 1e9, hi = -1e9; for (const v of src) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return src.map((v) => (v - lo) / (hi - lo)); };
  const field = (fn) => stretch(Float32Array.from({ length: n * n }, (_, i) => fn((i % n) / n, Math.floor(i / n) / n)));
  const perlin = field((u, v) => tileFbm(u, v, 4, 6, 92)), cells = field((u, v) => tileWorley(u, v, 8, 93)[0]), ridges = field((u, v) => tileRidged(u, v, 4, 5, 94));
  const out = Buffer.alloc(n * n * 4);
  for (let i = 0; i < n * n; i++) [perlin[i], cells[i], blue[i], 0.25 + ridges[i] * 0.75].forEach((v, k) => (out[i * 4 + k] = Math.round(v * 255)));
  const info = await sharp(out, { raw: { width: n, height: n, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toFile(`${dir}/noise.webp`);
  console.log(`  noise: ${(info.size / 1024).toFixed(0)} KB`);
  return info.size;
}

const GROUNDS = {
  sand: [sand, { relief: 1, normalQuality: 84 }], grass: [grass, { relief: 0.55, quality: 76, normalQuality: 60, soften: 0.6 }], forest: [forest, { relief: 0.55, quality: 76, normalQuality: 60, soften: 0.6 }],
  rock: [rock, { relief: 1 }], asphalt: [asphalt, { relief: 0.7 }], snow: [snow, { relief: 0.8, quality: 85, normalQuality: 86 }],
};
export async function buildGround(dir, only = null) {
  let total = 0;
  for (const [name, [make, options]] of Object.entries(GROUNDS)) if (!only || only.includes(name)) total += await make().save(name, dir, options);
  if (!only || only.includes('water')) total += await water(dir);
  if (!only || only.includes('noise')) total += await noise(dir);
  console.log(`  땅과 물 텍스처 합계 ${(total / 1024).toFixed(0)} KB`);
}
