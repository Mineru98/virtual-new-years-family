/** 두 무대의 지형을 만드는 데 함께 쓰는 단계. 격자는 1 m 간격의 1024 x 1024이다. */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { ROAD_HALF_WIDTH } from '../map.mjs';
import { HALF, SIZE, blur, clamp, lerp, smooth, spline, toSegment } from '../field.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const N = SIZE * SIZE;
export const X = (i) => (i % SIZE) - HALF;
export const Z = (i) => Math.floor(i / SIZE) - HALF;
export const index = (x, z) => clamp(Math.round(z) + HALF, 0, SIZE - 1) * SIZE + clamp(Math.round(x) + HALF, 0, SIZE - 1);

const started = performance.now();
export const time = (label) => console.log(`${((performance.now() - started) / 1000).toFixed(1)}s ${label}`);
export const readJson = async (file) => (existsSync(path.join(root, file)) ? JSON.parse(await readFile(path.join(root, file), 'utf8')) : null);

/** 해안선에서의 거리(육지가 +)와, 가장 가까운 해안의 성질(points의 세 번째 값부터). 육지는 나아가는 방향의 오른쪽이다. */
export function measureCoast(points) {
  const extra = points[0].length - 2;
  const distance = new Float32Array(N);
  const kinds = Array.from({ length: extra }, () => new Float32Array(N));
  const segments = points.slice(1).map((b, i) => [points[i], b]);
  for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(i);
    let best = Infinity, at = 0;
    for (let k = 0; k < segments.length; k += 4) {
      const [a] = segments[k];
      const d = Math.hypot(a[0] - x, a[1] - z);
      if (d < best) { best = d; at = k; }
    }
    let hit = { d: Infinity }, pair = segments[at];
    for (let k = Math.max(0, at - 6); k < Math.min(segments.length, at + 7); k++) {
      const [a, b] = segments[k];
      const next = toSegment(x, z, a[0], a[1], b[0], b[1]);
      if (next.d < hit.d) { hit = next; pair = segments[k]; }
    }
    distance[i] = hit.side > 0 ? hit.d : -hit.d;
    for (let k = 0; k < extra; k++) kinds[k][i] = lerp(pair[0][k + 2], pair[1][k + 2], hit.t);
  }
  return { distance, kinds };
}

/** 도로의 중심선을 2 m 간격으로 나눈다: [x, z, 높이, 옆으로 기운 정도] */
export function layRoad(points) {
  const raw = spline(points, 1, true);
  const road = [];
  const lengths = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengths.at(-1);
  const count = Math.round(total / 2);
  for (let k = 0, i = 0; k < count; k++) {
    const s = (k / count) * total;
    while (lengths[i + 1] < s) i++;
    const t = (s - lengths[i]) / (lengths[i + 1] - lengths[i]);
    const a = raw[i], b = raw[(i + 1) % raw.length];
    road.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), 0]);
  }
  for (let pass = 0; pass < 60; pass++) {
    const h = road.map((p) => p[2]);
    road.forEach((p, i) => (p[2] = (h.at(i - 1) + 2 * h[i] + h[(i + 1) % count]) / 4));
  }
  // 굽은 길은 안쪽으로 조금 기울인다.
  const bank = road.map((p, i) => {
    const a = road[(i - 6 + count) % count], b = road[(i + 6) % count];
    const h1 = Math.atan2(p[1] - a[1], p[0] - a[0]), h2 = Math.atan2(b[1] - p[1], b[0] - p[0]);
    return clamp(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) * 0.16, -0.05, 0.05);
  });
  road.forEach((p, i) => { let sum = 0; for (let k = -8; k <= 8; k++) sum += bank[(i + k + count) % count]; p[3] = sum / 17; });
  console.log(`도로 ${total.toFixed(0)} m, 가장 가파른 곳 ${(Math.max(...road.map((p, i) => Math.abs(road[(i + 1) % count][2] - p[2]) / 2)) * 100).toFixed(1)}%`);
  return road;
}

/** 도로까지의 거리와, 가장 가까운 도로의 높이. onLand가 false인 구간(다리)은 땅과 관계가 없으므로 뺀다. */
export function measureRoad(road, onLand = () => true, reach = 64) {
  const roadDistance = new Float32Array(N).fill(999);
  const roadHeight = new Float32Array(N);
  road.forEach((a, k) => {
    const b = road[(k + 1) % road.length];
    if (!onLand(a) || !onLand(b)) return;
    const x0 = Math.floor(Math.min(a[0], b[0]) - reach), x1 = Math.ceil(Math.max(a[0], b[0]) + reach);
    const z0 = Math.floor(Math.min(a[1], b[1]) - reach), z1 = Math.ceil(Math.max(a[1], b[1]) + reach);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (Math.abs(x) >= HALF || Math.abs(z) >= HALF) continue;
      const i = (z + HALF) * SIZE + x + HALF;
      const hit = toSegment(x, z, a[0], a[1], b[0], b[1]);
      if (hit.d >= roadDistance[i]) continue;
      roadDistance[i] = hit.d;
      const across = Math.sign(hit.side) * Math.min(hit.d, ROAD_HALF_WIDTH + 1);
      roadHeight[i] = lerp(a[2], b[2], hit.t) + across * lerp(a[3], b[3], hit.t);
    }
  });
  return { roadDistance, roadHeight };
}

const G = 256;
/** 정해 둔 높이(set으로 적은 자리) 사이를 부드럽게 잇는 막. 낮은 해상도에서 푼 뒤 확대해서 읽는다. */
export function stretch(fill) {
  const fixed = new Float32Array(G * G).fill(NaN);
  const set = (x, z, h) => {
    const gx = Math.round(((x + HALF) / SIZE) * (G - 1)), gz = Math.round(((z + HALF) / SIZE) * (G - 1));
    if (gx >= 0 && gz >= 0 && gx < G && gz < G) fixed[gz * G + gx] = h;
  };
  const each = (visit) => {
    for (let g = 0; g < G * G; g++) {
      const x = ((g % G) / (G - 1)) * SIZE - HALF, z = (Math.floor(g / G) / (G - 1)) * SIZE - HALF;
      const h = visit(x, z, index(x, z));
      if (h !== undefined) fixed[g] = h;
    }
  };
  fill({ set, each });
  const h = new Float32Array(G * G).fill(20);
  for (let g = 0; g < G * G; g++) if (!Number.isNaN(fixed[g])) h[g] = fixed[g];
  for (let pass = 0; pass < 2600; pass++) {
    const w = pass < 2400 ? 1.86 : 1;
    for (let parity = 0; parity < 2; parity++) for (let y = 0; y < G; y++) for (let x = (y + parity) & 1; x < G; x += 2) {
      const g = y * G + x;
      if (!Number.isNaN(fixed[g])) continue;
      const mean = (h[g - (x > 0 ? 1 : -1)] + h[g + (x < G - 1 ? 1 : -1)] + h[g - (y > 0 ? G : -G)] + h[g + (y < G - 1 ? G : -G)]) / 4;
      h[g] += (mean - h[g]) * w;
    }
  }
  const soft = blur(h, 2, G, 3);
  return (x, z) => {
    const u = clamp((x + HALF) / SIZE, 0, 0.99999) * (G - 1), v = clamp((z + HALF) / SIZE, 0, 0.99999) * (G - 1);
    const ix = u | 0, iz = v | 0, fx = u - ix, fz = v - iz, g = iz * G + ix;
    return lerp(lerp(soft[g], soft[g + 1], fx), lerp(soft[g + G], soft[g + G + 1], fx), fz);
  };
}

/** 도로가 지나는 땅을 도로 높이에 맞춘다. keep(i)가 1인 곳(물길)은 그대로 둔다. */
export function carveRoad(height, roadDistance, roadHeight, keep = () => 0, widest = () => 46) {
  for (let i = 0; i < N; i++) {
    const r = roadDistance[i];
    if (r > 60) continue;
    const delta = Math.abs(height[i] - roadHeight[i]);
    const feather = Math.min(clamp(5 + delta * 1.9, 6, 46), widest(i));
    const w = 1 - smooth(ROAD_HALF_WIDTH + 1.7, ROAD_HALF_WIDTH + 1.7 + feather, r);
    // 길 바로 아래 땅은 조금 낮춰서 도로 면이 묻히지 않게 한다.
    const target = roadHeight[i] - 0.07 * smooth(ROAD_HALF_WIDTH + 0.6, ROAD_HALF_WIDTH - 0.4, r) - 0.16 * smooth(ROAD_HALF_WIDTH + 1, ROAD_HALF_WIDTH + 1.9, r) * smooth(ROAD_HALF_WIDTH + 3.4, ROAD_HALF_WIDTH + 2.2, r);
    height[i] = lerp(height[i], target, w * (1 - keep(i)));
  }
}

/** 물체가 놓일 자리를 평평하게 만든다. level을 주지 않으면 주변의 평균 높이를 쓴다. */
export function flatten(height, roadDistance, x, z, radius, feather, level = null) {
  let sum = 0, count = 0;
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) if (Math.hypot(dx, dz) <= radius) { sum += height[index(x + dx, z + dz)]; count++; }
  const target = level ?? sum / count;
  const reach = Math.ceil(radius + feather);
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
    const px = Math.round(x + dx), pz = Math.round(z + dz);
    if (Math.abs(px) >= HALF || Math.abs(pz) >= HALF) continue;
    const i = index(px, pz);
    const w = (1 - smooth(radius, radius + feather, Math.hypot(px - x, pz - z))) * smooth(ROAD_HALF_WIDTH + 1.4, ROAD_HALF_WIDTH + 4.5, roadDistance[i]);
    height[i] = lerp(height[i], target, w);
  }
  return target;
}

export function normalsOf(height) {
  const normal = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const x = i % SIZE, y = Math.floor(i / SIZE);
    const l = height[y * SIZE + Math.max(0, x - 1)], r = height[y * SIZE + Math.min(SIZE - 1, x + 1)];
    const u = height[Math.max(0, y - 1) * SIZE + x], d = height[Math.min(SIZE - 1, y + 1) * SIZE + x];
    const nx = l - r, nz = u - d, len = Math.hypot(nx, 2, nz);
    normal.set([nx / len, 2 / len, nz / len], i * 3);
  }
  return normal;
}

/** 서로 가까이 있는 것을 피해서 놓기 */
export function spacing() {
  const cell = new Map();
  return {
    near(x, z, r) {
      const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of cell.get(`${cx + a},${cz + b}`) ?? []) if (Math.hypot(t[0] - x, t[1] - z) < r) return true;
      return false;
    },
    put(x, z) {
      const k = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
      cell.set(k, [...(cell.get(k) ?? []), [x, z]]);
    },
  };
}

/** 자리(spot)가 바라보는 쪽의 시야를 가리면 true. rules는 [자리 이름, 거리, 각도] */
export const blocksView = (spots, rules) => (x, z) =>
  rules.some(([name, reach, angle]) => {
    const s = spots[name], dx = x - s.x, dz = z - s.z;
    if (Math.hypot(dx, dz) >= reach) return false;
    const diff = Math.atan2(dx, dz) - s.heading;
    return Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) < angle;
  });

export const pineTop = (type, scale) => (type === 3 ? 3.2 : [9.6, 9, 10.2][type]) * scale;

/** 나무를 얹은 높이. 해가 낮을 때 드리우는 긴 그림자를 계산한다. */
export function canopyOf(height, pines) {
  const canopy = Float32Array.from(height);
  for (const [x, z, type, , scale] of pines) {
    const top = pineTop(type, scale), radius = (type === 3 ? 1.1 : 2.7) * scale;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > radius) continue;
      const i = index(x + dx, z + dz);
      canopy[i] = Math.max(canopy[i], height[index(x, z)] + top * (1 - 0.22 * (d / radius) ** 2));
    }
  }
  return canopy;
}

/** 돌려 놓은 상자만큼 높이를 올린다. */
export function raiseBox(canopy, height, x, z, half, angle, top) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const base = height[index(x, z)];
  for (let a = -half[0]; a <= half[0] + 0.01; a += 0.8) for (let b = -half[1]; b <= half[1] + 0.01; b += 0.8) {
    const i = index(x + a * c + b * s, z - a * s + b * c);
    canopy[i] = Math.max(canopy[i], base + top);
  }
}

export const HORIZON_MAX = 0.42;
/** 해가 뜨는 쪽 지평선의 각도 */
export function horizonOf(height, canopy, azimuth) {
  const horizon = new Float32Array(N);
  const sx = Math.cos(azimuth), sz = Math.sin(azimuth);
  const sample = (x, z) => {
    if (x < 0 || z < 0 || x >= SIZE - 1 || z >= SIZE - 1) return -5;
    const ix = x | 0, iz = z | 0, fx = x - ix, fz = z - iz, i = iz * SIZE + ix;
    return lerp(lerp(canopy[i], canopy[i + 1], fx), lerp(canopy[i + SIZE], canopy[i + SIZE + 1], fx), fz);
  };
  for (let i = 0; i < N; i++) {
    const x = i % SIZE, z = Math.floor(i / SIZE), h = Math.max(height[i], 0) + 0.25;
    let best = 0;
    for (let s = 1.6; s < 460; s *= 1.055) {
      const angle = (sample(x + sx * s, z + sz * s) - h) / s;
      if (angle > best) best = angle;
    }
    horizon[i] = Math.atan(best);
  }
  return horizon;
}

/** 주변광 차폐. shade는 나무와 건물 아래가 어두워지는 정도(0..1)이다. */
export function ambientOf(height, pines, shade) {
  const ao = new Float32Array(N).fill(1);
  const low = 512, step = 2;
  const small = new Float32Array(low * low);
  for (let i = 0; i < low * low; i++) small[i] = Math.max(height[Math.floor(i / low) * step * SIZE + (i % low) * step], -0.5);
  const result = new Float32Array(low * low);
  for (let i = 0; i < low * low; i++) {
    const x = i % low, z = Math.floor(i / low);
    let open = 0;
    for (let a = 0; a < 10; a++) {
      const cx = Math.cos((a / 10) * Math.PI * 2), cz = Math.sin((a / 10) * Math.PI * 2);
      let best = 0;
      for (let s = 1; s < 34; s *= 1.5) {
        const px = clamp(Math.round(x + cx * s), 0, low - 1), pz = clamp(Math.round(z + cz * s), 0, low - 1);
        best = Math.max(best, (small[pz * low + px] - small[i]) / (s * step));
      }
      open += 1 - best / Math.sqrt(1 + best * best);
    }
    result[i] = open / 10;
  }
  const canopyShade = new Float32Array(N);
  for (const [x, z, type, , scale] of pines) {
    const r = type === 3 ? 1.6 : 4.4 * scale;
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) { const w = smooth(r, 0, Math.hypot(dx, dz)); const i = index(x + dx, z + dz); canopyShade[i] = Math.min(0.85, canopyShade[i] + w * 0.42); }
  }
  for (let i = 0; i < N; i++) canopyShade[i] = Math.max(canopyShade[i], shade[i]);
  const softShade = blur(canopyShade, 1, SIZE, 1);
  for (let i = 0; i < N; i++) {
    const x = (i % SIZE) / step, z = Math.floor(i / SIZE) / step;
    const ix = Math.min(low - 2, x | 0), iz = Math.min(low - 2, z | 0), fx = x - ix, fz = z - iz, k = iz * low + ix;
    ao[i] = lerp(lerp(result[k], result[k + 1], fx), lerp(result[k + low], result[k + low + 1], fx), fz) * (1 - softShade[i]);
  }
  return ao;
}

export const r2 = (v) => Math.round(v * 100) / 100;

export const sampler = (height) => (x, z) => {
  const fx = clamp(x + HALF, 0, SIZE - 1.001), fz = clamp(z + HALF, 0, SIZE - 1.001), ix = fx | 0, iz = fz | 0, i = iz * SIZE + ix;
  return lerp(lerp(height[i], height[i + 1], fx - ix), lerp(height[i + SIZE], height[i + SIZE + 1], fx - ix), fz - iz);
};

const MIN = -20;
/** 높이와 재질, 배치를 public/world/<map>에 적는다. */
export async function save(id, { height, ao, sand, rock, snow, forest, grow, horizon, road, pines, rocks, shrubs, colliders, spots, pouches, range: RANGE = 160, more = {} }) {
  const out = path.join(root, 'public/world', id);
  await mkdir(out, { recursive: true });
  const q = new Uint16Array(N);
  for (let i = 0; i < N; i++) q[i] = Math.round(clamp((height[i] - MIN) / RANGE) * 65535);
  // 왼쪽, 위쪽 이웃으로 예측하고 남은 값만 저장한다. 낮은 바이트와 높은 바이트를 나누면 더 잘 압축된다.
  const bytes = new Uint8Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = i % SIZE, y = Math.floor(i / SIZE);
    // 5 mm보다 작은 차이는 버린다.
    q[i] = q[i] & ~1;
    const a = x > 0 ? q[i - 1] : y > 0 ? q[i - SIZE] : 0, b = y > 0 ? q[i - SIZE] : a, c = x > 0 && y > 0 ? q[i - SIZE - 1] : b;
    const p = clamp(a + b - c, 0, 65535);
    let e = ((q[i] - p) << 16) >> 16;
    e = (e << 1) ^ (e >> 31);
    bytes[i] = e & 255;
    bytes[N + i] = (e >> 8) & 255;
  }
  const packed = gzipSync(bytes, { level: 9 });
  await writeFile(`${out}/height.bin`, packed);
  const sizes = [`height.bin ${(packed.length / 1024).toFixed(0)} KB`];
  const image = async (name, channels, quality) => {
    const data = new Uint8Array(N * 3);
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) data[i * 3 + k] = Math.round(clamp(channels[k](i)) * 255);
    const info = await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ quality, smartSubsample: true, effort: 6 }).toFile(`${out}/${name}.webp`);
    sizes.push(`${name}.webp ${(info.size / 1024).toFixed(0)} KB`);
  };
  const small = new Uint8Array(512 * 512 * 3);
  for (let i = 0; i < 512 * 512; i++) {
    const k = Math.floor(i / 512) * 2 * SIZE + (i % 512) * 2;
    small.fill(Math.round(clamp((ao[k] + ao[k + 1] + ao[k + SIZE] + ao[k + SIZE + 1]) / 4) * 255), i * 3, i * 3 + 3);
  }
  const info = await sharp(small, { raw: { width: 512, height: 512, channels: 3 } }).webp({ quality: 88, effort: 6 }).toFile(`${out}/ao.webp`);
  sizes.push(`ao.webp ${(info.size / 1024).toFixed(0)} KB`);
  await image('masks', [(i) => sand[i], (i) => rock[i], (i) => snow[i]], 86);
  await image('extra', [(i) => Math.sqrt(horizon[i] / HORIZON_MAX), (i) => forest[i], grow], 90);
  const world = {
    size: SIZE, min: MIN, range: RANGE, horizonMax: HORIZON_MAX,
    road: road.map((p) => p.map((v) => Math.round(v * 1000) / 1000)),
    pines: pines.map((p) => p.map(r2)), rocks: rocks.map((p) => p.map(r2)), shrubs: shrubs.map((p) => p.map(r2)),
    colliders, ...more,
  };
  await writeFile(`${out}/world.json`, JSON.stringify(world));
  console.log(sizes.join(', '));
  const at = sampler(height);
  const slope = (x, z) => Math.hypot(at(x + 1.5, z) - at(x - 1.5, z), at(x, z + 1.5) - at(x, z - 1.5)) / 3;
  console.log('자리의 높이(기울기):', Object.entries(spots).map(([k, s]) => `${k} ${at(s.x, s.z).toFixed(1)}(${slope(s.x, s.z).toFixed(2)})`).join(', '));
  console.log('복주머니:', pouches.map(({ x, z }, i) => `${i + 1} ${at(x, z).toFixed(1)}(${slope(x, z).toFixed(2)})`).join(', '));
}

/** 지도를 그림으로 확인한다. */
export async function preview(file, { height, normal, ao, sand, rock, snow, forest, roadDistance, pines, rocks, horizon, marks }) {
  const data = new Uint8Array(N * 3);
  const mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
  for (let i = 0; i < N; i++) {
    let c = [150, 132, 88];
    c = mix(c, [70, 82, 48], forest[i] * 0.8);
    const paved = Math.min(sand[i], rock[i]);
    c = mix(c, [214, 190, 150], sand[i] - paved);
    c = mix(c, [120, 112, 104], rock[i] - paved);
    c = mix(c, [150, 150, 156], paved);
    c = mix(c, [240, 244, 250], snow[i]);
    if (height[i] < 0) c = mix([60, 120, 130], [16, 44, 74], clamp(-height[i] / 9));
    if (roadDistance[i] < ROAD_HALF_WIDTH) c = [70, 70, 74];
    const light = 0.45 + 0.75 * clamp(normal[i * 3] * -0.5 + normal[i * 3 + 1] * 0.7 + normal[i * 3 + 2] * -0.4);
    for (let k = 0; k < 3; k++) data[i * 3 + k] = clamp((c[k] * light * (height[i] < 0 ? 1 : ao[i] * 0.6 + 0.4)) / 255) * 255;
  }
  for (const [x, z] of pines) data.set([24, 48, 26], index(x, z) * 3);
  for (const [x, z] of rocks) data.set([60, 50, 50], index(x, z) * 3);
  for (const s of marks) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) data.set([255, 40, 40], index(s.x + a, s.z + b) * 3);
  await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png().toFile(file);
  const shade = new Uint8Array(N);
  for (let i = 0; i < N; i++) shade[i] = clamp(Math.sqrt(horizon[i] / HORIZON_MAX)) * 255;
  await sharp(shade, { raw: { width: SIZE, height: SIZE, channels: 1 } }).png().toFile(file.replace('.png', '-horizon.png'));
}
