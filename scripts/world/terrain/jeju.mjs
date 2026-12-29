/** 제주 성산: 일출봉의 분화구, 광치기해변과 이끼 낀 용암 바닥, 섭지코지, 돌담 밭과 귤밭, 오름 */
import { random } from '../../assets/kit.mjs';
import { PEAK } from '../../../src/world/maps/jeju.ts';
import { ROAD_HALF_WIDTH, SUN_AZIMUTH, map, pouchSpots, spots } from '../map.mjs';
import { SIZE, blur, clamp, fbm, lerp, noise, ridged, smin, smooth, spline } from '../field.mjs';
import { N, X, Z, ambientOf, blocksView, canopyOf, carveRoad, flatten, horizonOf, index, layRoad, measureCoast, measureRoad, normalsOf, preview, r2, raiseBox, readJson, save, spacing, stretch, time } from './common.mjs';

const village = await readJson('public/world/jeju/village.json');
const buildings = village?.buildings ?? [];
const radii = Object.fromEntries(Object.entries(village?.types ?? {}).map(([type, { half }]) => [type, Math.hypot(...half) * 0.86]));
const radiusOf = (b) => (radii[b.type] ?? 6) * (b.scale ?? 1);
const rand = random(20270128);

// ---------------------------------------------------------------- 해안선
/** 북쪽에서 남쪽으로 가는 해안선. [x, z, 절벽, 항구, 용암 바닥] */
const coast = spline([
  [48, -640, 0.4, 0, 0.7], [62, -560, 0.4, 0, 0.8], [54, -500, 0.2, 0, 0.9], [58, -446, 0.05, 0.3, 0.6], [76, -412, 0, 1, 0], [100, -405, 0, 1, 0], [140, -405, 0, 1, 0], [174, -404, 0, 1, 0],
  [194, -398, 0.4, 0.2, 0.5], [220, -396, 0.9, 0, 0.4], [250, -388, 1, 0, 0.3], [292, -386, 1, 0, 0.3], [340, -384, 1, 0, 0.3], [390, -364, 1, 0, 0.3], [432, -324, 1, 0, 0.3], [456, -270, 1, 0, 0.3], [458, -212, 1, 0, 0.3],
  [440, -160, 1, 0, 0.3], [404, -118, 1, 0, 0.3], [356, -98, 1, 0, 0.4], [308, -98, 1, 0, 0.5], [264, -112, 0.8, 0, 0.7], [234, -118, 0.3, 0, 0.9], [208, -122, 0, 0, 0.7], [188, -118, 0, 0, 0.5], [170, -106, 0, 0, 0.7],
  [158, -78, 0, 0, 0.5], [152, -44, 0, 0, 0.1], [150, 0, 0, 0, 0], [151, 40, 0, 0, 0.1], [156, 78, 0, 0, 0.7], [166, 106, 0.1, 0, 1], [184, 128, 0.3, 0, 1], [206, 146, 0.6, 0, 0.8],
  [234, 166, 0.9, 0, 0.6], [264, 188, 1, 0, 0.5], [298, 204, 1, 0, 0.5], [332, 212, 1, 0, 0.5], [364, 218, 1, 0, 0.5], [398, 228, 1, 0, 0.5], [432, 252, 1, 0, 0.5], [446, 290, 1, 0, 0.5], [436, 326, 1, 0, 0.5],
  [404, 350, 1, 0, 0.5], [356, 358, 1, 0, 0.5], [306, 370, 1, 0, 0.5], [252, 384, 0.8, 0, 0.6], [200, 386, 0.4, 0, 0.8], [160, 396, 0.1, 0, 0.6], [128, 414, 0.1, 0, 0.4], [110, 442, 0.1, 0, 0.5], [104, 480, 0.3, 0, 0.8], [118, 522, 0.6, 0, 0.8], [128, 640, 0.6, 0, 0.8],
], 5);
const { distance, kinds: [cliff, harbor, lava] } = measureCoast(coast);
for (let i = 0; i < N; i++) harbor[i] = clamp(harbor[i]) * smooth(66, 30, Math.abs(distance[i]));
const cliffSoft = blur(cliff, 6), lavaSoft = blur(lava, 5);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), c = cliffSoft[i], l = lavaSoft[i];
  const jag = (ridged(x / 40, z / 40, 4, 5) - 0.5) * 20 + fbm(x / 12, z / 12, 3, 9) * 6;
  const gentle = fbm(x / 60, z / 60, 2, 3) * 3;
  distance[i] += (jag * Math.max(c, l * 0.8) + gentle * (1 - c)) * (1 - harbor[i]) * smooth(90, 30, Math.abs(distance[i]));
}
time('해안선');

const road = layRoad(map.road.map((p) => [...p]));
const { roadDistance, roadHeight } = measureRoad(road);
time('도로');

// ---------------------------------------------------------------- 큰 지형
/** 응회구인 일출봉. 가운데는 넓고 얕은 사발, 둘레는 뾰족한 바위, 서쪽만 풀밭 비탈이다. */
/** 서쪽을 바라보면 1, 바다를 바라보면 0 */
const landward = (x, z) => smooth(1.25, 0.55, Math.abs(Math.atan2(Math.sin(Math.atan2(z - PEAK.z, x - PEAK.x) - Math.PI), Math.cos(Math.atan2(z - PEAK.z, x - PEAK.x) - Math.PI))));
function tuff(x, z) {
  const dx = x - PEAK.x, dz = z - PEAK.z, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx), w = landward(x, z);
  // 바위 봉우리가 왕관처럼 둘러선다.
  const crown = (0.5 + 0.5 * Math.sin(a * 21 + 2.4 * Math.sin(a * 5 + 1))) * 7 + (0.5 + 0.5 * Math.sin(a * 47 + 3)) * 3 + noise(a * 9, 3, 6) * 5;
  const rim = PEAK.rim + 6 * noise(a * 2.2 + 9, 1, 4) + 3 * noise(a * 7, 5, 8);
  // 전망 마루에서 해가 뜨는 쪽의 봉우리 사이는 낮게 트여 있다.
  const gap = 21 * Math.exp(-(((a - 0.92) / 0.22) ** 2));
  const top = lerp(60 + crown + 4 * Math.sin(a * 2 + 0.6) - gap, 55 + noise(a * 6, 2, 3) * 1.6, w);
  const bowl = 40 + 3 * smooth(0, 60, r) + 1.2 * noise(x / 26, z / 26, 7);
  if (r < rim) return lerp(bowl, top, smooth(rim - 31, rim - 1, r) ** 1.35);
  const flute = ridged(a * 6.5, r / 160, 3, 23) - 0.45;
  const wild = lerp(top, 27 + flute * 16, smooth(rim, rim + 34, r) ** 0.82) - smooth(rim + 30, rim + 76, r) * 6;
  const green = lerp(top, 11, smooth(rim, rim + 86, r) ** 0.86) + noise(x / 18, z / 18, 9) * 0.8;
  return lerp(wild, green, w);
}
/** 기생 화산인 오름. 능선이 둥글고 꼭대기가 살짝 파여 있다. */
const cones = [[-366, 96, 150, 54, 13], [-404, -164, 172, 70, 18], [-88, -446, 122, 42, 9], [-126, 402, 142, 46, 11], [-338, 336, 166, 62, 16], [-486, -26, 110, 46, 0]];
const oreum = (x, z) => cones.reduce((sum, [cx, cz, r, h, dent]) => {
  const d = Math.hypot((x - cx) * (1 + 0.14 * Math.sin(cz)), z - cz) + noise(x / 60, z / 60, 13) * 10;
  return sum + h * (d < r ? (1 - (d / r) ** 2) ** 1.7 : 0) - dent * smooth(r * 0.24, 0, d);
}, 0);
const macro = stretch(({ set, each }) => {
  const line = (points, jitter = 0) => { for (const p of spline(points, 3)) set(p[0], p[1], p[2] + (jitter ? fbm(p[0] / 40, p[1] / 40, 3, 71) * jitter : 0)); };
  each((x, z, i) => {
    const d = distance[i], c = cliffSoft[i];
    if (harbor[i] > 0.5 && d < 20) return 2.6;
    return d < 10 ? lerp(3, z > 60 ? 19 : 9, c * smooth(150, 230, Math.abs(z))) : undefined;
  });
  // 한라산 쪽으로 천천히 높아지는 들판
  line([[-512, -500, 34], [-500, -300, 44], [-512, -100, 52], [-512, 100, 56], [-512, 300, 52], [-500, 512, 40]], 4);
  line([[-300, -330, 27], [-300, -230, 32], [-310, -60, 38], [-306, 60, 40], [-290, 210, 36], [-250, 300, 28]], 3);
  line([[-150, -180, 18], [-150, -60, 21], [-150, 40, 21], [-140, 120, 19]], 1.5);
  line([[-60, -250, 11], [-50, -120, 11.5], [-50, 0, 12], [-46, 120, 12]], 0.8);
  line([[40, -260, 7], [40, -150, 7.2], [36, -20, 7.4], [36, 90, 7.2], [30, 180, 8]], 0.5);
  line([[-200, 420, 20], [-60, 470, 15], [40, 500, 12]], 2);
  line([[0, 330, 12], [70, 350, 9]], 1);
  // 섭지코지의 등과 붉은오름
  line([[190, 262, 18], [250, 282, 21], [310, 284, 23], [352, 290, 23.5], [420, 296, 22]], 0.5);
  for (let a = 0; a < 20; a++) set(spots.bell.x + Math.cos(a) * a * 0.7, spots.bell.z + Math.sin(a) * a * 0.7, 40);
  for (const [x, z, h] of road) set(x, z, h);
});
time('큰 지형');

const height = new Float32Array(N);
const hilliness = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), m = macro(x, z), hill = oreum(x, z);
  hilliness[i] = smooth(6, 34, hill);
  const relief = fbm(x / 74, z / 74, 3, 12) * (0.5 + 4 * smooth(22, 46, m)) * smooth(4, 12, m) + fbm(x / 30, z / 30, 3, 15) * 1.1 * hilliness[i];
  height[i] = m + hill * smooth(8, 60, roadDistance[i]) + relief;
  // 붉은오름: 등대가 서 있는 송이 언덕
  const red = Math.hypot(x - spots.lighthouse.x, z - spots.lighthouse.z);
  height[i] += 9 * smooth(40, 12, red);
  const r = Math.hypot(x - PEAK.x, z - PEAK.z), w = landward(x, z);
  const own = lerp(smooth(206, 158, r), smooth(196, 150, r), w);
  if (own > 0) height[i] = lerp(height[i], tuff(x, z), own);
}
time('기복');

// ---------------------------------------------------------------- 해안 단면
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), d = distance[i], c = cliffSoft[i], h = harbor[i], l = lavaSoft[i];
  const berm = 0.35 * smooth(6, 13, d) + 0.25 * noise(x / 17, z / 23, 21) * smooth(6, 20, d);
  const dune = smooth(22, 32, d) * 0.9 + (fbm(x / 21, z / 21, 3, 22) * 0.9 + 0.35) * smooth(18, 34, d) * smooth(58, 40, d);
  let beach = d < 0 ? Math.max(-14, d * 0.05 + 0.0004 * d * Math.abs(d) * -1) + 0.12 * noise(x / 30, z / 12, 23) * smooth(-4, -20, d) : d * 0.074 + berm + dune + Math.max(0, d - 34) * 0.12 + Math.max(0, d - 40) ** 2 * 0.06;
  const crack = ridged(x / 17, z / 17, 4, 31), layer = fbm(x / 34, z / 34, 3, 32);
  // 용암이 바다로 흘러 굳은 바닥: 판처럼 평평하고, 금이 간 웅덩이에 물이 고인다.
  const slab = 0.24 + 0.3 * smooth(0.36, 0.7, crack) - 0.75 * smooth(0.36, 0.24, crack) + 0.12 * layer + 0.02 * d;
  const flat = l * smooth(-34, -22, d + layer * 14) * smooth(17, 6, d);
  beach = lerp(beach, Math.max(slab, d > 0 ? beach - 0.4 : -3), flat);
  const top = Math.max(2, height[i]);
  const shelf = smooth(-20, 3, d + (crack - 0.5) * 16) * 2.4 - 1.6;
  const wall = smooth(2.5 + layer * 5, 12 + layer * 6 + crack * 3, d + (crack - 0.5) * 5);
  const bench = smooth(0.35, 0.52, wall) * 0.16 - smooth(0.62, 0.7, wall) * 0.08;
  const rocky = d < -20 ? Math.max(-16, -1.6 + (d + 20) * 0.24 + (crack - 0.4) * 3) : shelf + (top - shelf) * clamp(wall * 0.92 + bench * wall) + (crack - 0.5) * 3.2 * smooth(1, 0.55, wall) * smooth(-20, 0, d) * (0.35 + c);
  const natural = lerp(d < 60 ? smin(beach, Math.max(height[i], 0), 1.5) : height[i], d < 40 ? lerp(rocky, height[i], smooth(20, 40, d)) : height[i], smooth(0.12, 0.6, c));
  const quay = d > -0.5 ? Math.max(2.3, lerp(2.4, height[i], smooth(16, 60, d))) : Math.max(-7, -3.6 + d * 0.02);
  height[i] = lerp(d < 60 ? natural : height[i], d < 60 ? quay : height[i], smooth(0.3, 0.75, h));
  if (d < 0 && h < 0.5) height[i] = Math.min(height[i], lerp(0.62 * l - 0.02, 3, c));
}
{
  const soft = blur(height, 9);
  for (let i = 0; i < N; i++) if (distance[i] < -36) height[i] = lerp(height[i], Math.min(-1, soft[i]), smooth(-36, -60, distance[i]));
}
time('해안');

// ---------------------------------------------------------------- 도로와 평평한 자리, 일출봉에 오르는 길
carveRoad(height, roadDistance, roadHeight);
/** 매표소 앞에서 꼭대기까지. scripts/assets/jeju/coast.mjs가 이 길 위에 나무 계단을 놓는다. */
const trail = spline([[163, -243], [176, -249], [190, -258], [204, -262], [214, -255], [216, -243], [213, -230], [217, -218], [226, -214], [232, -222], [234, -231]], 1);
{
  const lengths = [0];
  for (let k = 1; k < trail.length; k++) lengths.push(lengths[k - 1] + Math.hypot(trail[k][0] - trail[k - 1][0], trail[k][1] - trail[k - 1][1]));
  const low = height[index(...trail[0])], high = 54.6, total = lengths.at(-1);
  trail.forEach((p, k) => { p[2] = lerp(low, high, (lengths[k] / total) ** 1.06); });
  console.log(`꼭대기 길 ${total.toFixed(0)} m, ${low.toFixed(1)} m에서 ${high} m까지`);
  for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(i);
    if (x < 142 || x > 252 || z < -290 || z > -192) continue;
    let best = Infinity, y = 0;
    for (const [tx, tz, ty] of trail) { const d = Math.hypot(tx - x, tz - z); if (d < best) { best = d; y = ty; } }
    height[i] = lerp(height[i], y, smooth(15, 1.9, best));
  }
}
const put = (x, z, radius, feather, level = null) => flatten(height, roadDistance, x, z, radius, feather, level);
put(239, -237, 9, 7, 54.6);
const pads = {
  car: [9, 6, 5.05], spawn: [6, 5, 5], yut: [4, 5], sculpture: [5, 6], foodtruck: [6, 5, 5], campfire: [4, 5], lanterns: [2.5, 4], sparklers: [3, 4], fireworks: [2, 4], kite: [3, 5], cairn: [3, 4],
  swing: [4.5, 6], mailbox: [6, 7], lighthouse: [12, 12, 31], bell: [11, 20, 40], benchNorth: [2.5, 4], benchSouth: [2.5, 4], harbor: [6, 8, 2.5],
};
for (const [name, [radius, feather, level = null]] of Object.entries(pads)) put(spots[name].x, spots[name].z, radius, feather, level);
for (let z = -44; z <= 34; z += 4) put(103, z, 6, 5, 5);
for (let z = -100; z <= 80; z += 4) put(114, z, 1.6, 4, z > -46 && z < 38 ? 4.96 : null);
for (const { x, z } of pouchSpots) put(x, z, 1.5, 3);
for (let x = 158; x <= 168; x += 5) put(x, -243, 6, 6);
for (const b of buildings) put(b.x, b.z, radiusOf(b), 4);
for (const { x, z, r } of village?.pads ?? []) put(x, z, r, 4);
time('도로와 자리');

// ---------------------------------------------------------------- 돌담 밭
/** 밭의 칸. src/world/ground.ts의 셰이더와 같은 식이다. */
const FIELD = { turn: 0.13, w: 27, h: 44 };
const [fc, fs] = [Math.cos(FIELD.turn), Math.sin(FIELD.turn)];
const cellOf = (x, z) => [Math.floor((x * fc - z * fs) / FIELD.w), Math.floor((x * fs + z * fc) / FIELD.h)];
const fromCell = (u, v) => [u * FIELD.w * fc + v * FIELD.h * fs, -u * FIELD.w * fs + v * FIELD.h * fc];
/** 칸마다 심은 것: canola 유채, radish 무, soil 빈 밭, orange 귤밭 */
const cells = new Map();
const field = new Float32Array(N);
{
  const own = new Array(N), dice = random(77);
  const quiet = (x, z) => buildings.every((b) => Math.hypot(b.x - x, b.z - z) > radiusOf(b) + 7) && (village?.pads ?? []).every((p) => Math.hypot(p.x - x, p.z - z) > p.r + 3);
  for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(i);
    if (x < -170 || x > 82 || z < -236 || z > 214) continue;
    const region = smooth(9, 12, roadDistance[i]) * smooth(74, 70, x + 0.16 * Math.abs(z)) * (quiet(x, z) ? 1 : 0) * smooth(24, 32, distance[i]);
    if (region < 0.01) continue;
    const [u, v] = cellOf(x, z), key = `${u},${v}`;
    const cell = cells.get(key) ?? cells.set(key, { u, v, sum: 0, w: 0, crop: null }).get(key);
    cell.sum += height[i] * region; cell.w += region;
    own[i] = cell; field[i] = region;
  }
  for (const cell of [...cells.values()].sort((a, b) => a.u - b.u || a.v - b.v)) {
    const [x, z] = fromCell(cell.u + 0.5, cell.v + 0.5), luck = dice();
    // 길에서 잘 보이는 바다 쪽은 유채, 안쪽은 귤밭이 많다.
    cell.crop = x > 6 ? (luck < 0.62 ? 'canola' : luck < 0.86 ? 'radish' : 'soil') : x > -96 ? (luck < 0.38 ? 'orange' : luck < 0.6 ? 'canola' : luck < 0.86 ? 'radish' : 'soil') : luck < 0.5 ? 'orange' : luck < 0.8 ? 'radish' : 'soil';
    if (cell.w < 520) cells.delete(`${cell.u},${cell.v}`);
  }
  for (let i = 0; i < N; i++) {
    const cell = own[i];
    if (!cell) continue;
    if (!cells.has(`${cell.u},${cell.v}`)) { field[i] = 0; continue; }
    const level = cell.sum / cell.w, keep = smooth(0.3, 0.9, field[i]);
    // 비탈진 밭은 반쯤만 고른다.
    height[i] = lerp(height[i], lerp(level, height[i], 0.42), keep);
    field[i] = keep;
  }
}
const cropAt = (x, z) => { const [u, v] = cellOf(x, z); return cells.get(`${u},${v}`)?.crop ?? null; };
{
  const soft = blur(height, 1, SIZE, 1);
  for (let i = 0; i < N; i++) height[i] = lerp(height[i], soft[i], harbor[i] > 0.4 && Math.abs(distance[i]) < 3 ? 0 : 0.45 * (1 - smooth(0.6, 1.6, Math.abs(height[i] - soft[i]))));
}
// 계단은 자리와 도로를 모두 고른 뒤의 땅을 따라간다.
for (const p of trail) {
  const ix = Math.floor(p[0]), iz = Math.floor(p[1]), u = p[0] - ix, v = p[1] - iz, at = (x, z) => height[index(x, z)];
  p[2] = (at(ix, iz) * (1 - u) + at(ix + 1, iz) * u) * (1 - v) + (at(ix, iz + 1) * (1 - u) + at(ix + 1, iz + 1) * u) * v;
}
const walls = [], colliders = [], blocks = [];
{
  /** 칸의 금을 따라 2 m마다 돌담 한 토막. 칸마다 드나드는 자리를 하나씩 비운다. */
  const run = (from, to, a, b) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]), n = Math.round(length / 2), dx = (to[0] - from[0]) / length, dz = (to[1] - from[1]) / length, turn = Math.atan2(-dz, dx);
    const gap = 3 + Math.floor(rand() * (n - 6));
    let open = null;
    const close = (k) => { if (open === null) return; const s = open * 2, e = k * 2; blocks.push(['b', r2(from[0] + (dx * (s + e)) / 2), r2(from[1] + (dz * (s + e)) / 2), r2((e - s) / 2), 0.3, r2(turn)]); open = null; };
    for (let k = 0; k < n; k++) {
      const s = k * 2 + 1, x = from[0] + dx * s, z = from[1] + dz * s, i = index(x, z);
      // 양쪽 어디든 밭이 있어야 담을 쌓는다.
      const inner = [[a, 1.5], [b, -1.5]].some(([cell, side]) => cell && field[index(x - dz * side, z + dx * side)] > 0.5 || cell && field[index(x + dz * side, z - dx * side)] > 0.5);
      if (!inner || Math.abs(k - gap) < 1.2 || roadDistance[i] < 6.4 || spotsNear(x, z, 4)) { close(k); continue; }
      walls.push([x, z, Math.floor(rand() * 2), turn + (rand() < 0.5 ? Math.PI : 0), 0.94 + rand() * 0.14]);
      if (open === null) open = k;
      if (k - open >= 6) { close(k + 1); }
    }
    close(n);
  };
  // 집담
  for (const [x0, z0, x1, z1] of village?.fences ?? []) {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 2), dx = (x1 - x0) / l, dz = (z1 - z0) / l, turn = Math.atan2(-dz, dx), scale = l / n / 2;
    for (let k = 0; k < n; k++) walls.push([x0 + dx * l * ((k + 0.5) / n), z0 + dz * l * ((k + 0.5) / n), k % 2, turn + (k % 3 ? Math.PI : 0), Math.max(1, scale) * 1.02]);
    blocks.push(['b', r2((x0 + x1) / 2), r2((z0 + z1) / 2), r2(l / 2), 0.3, r2(turn)]);
  }
  const spotsNear = (x, z, r) => Object.values(spots).concat(pouchSpots).some((s) => Math.hypot(s.x - x, s.z - z) < r);
  const has = (u, v) => cells.get(`${u},${v}`);
  const us = [...cells.values()].map((c) => c.u), vs = [...cells.values()].map((c) => c.v);
  for (let u = Math.min(...us); u <= Math.max(...us) + 1; u++) for (let v = Math.min(...vs); v <= Math.max(...vs) + 1; v++) {
    if (has(u, v) || has(u - 1, v)) run(fromCell(u, v), fromCell(u, v + 1), has(u, v), has(u - 1, v));
    if (has(u, v) || has(u, v - 1)) run(fromCell(u, v), fromCell(u + 1, v), has(u, v), has(u, v - 1));
  }
}
time(`돌담 밭 ${cells.size}칸, 돌담 ${walls.length}토막`);

// ---------------------------------------------------------------- 재질
const normal = normalsOf(height);
const sand = new Float32Array(N), rock = new Float32Array(N), snow = new Float32Array(N), forest = new Float32Array(N);
const lot = { x: 103.5, z: -5, half: [6.6, 41] }, square = { x: 163, z: -243, half: [6, 9] };
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), h = height[i], ny = normal[i * 3 + 1], d = distance[i], c = cliffSoft[i], l = lavaSoft[i];
  const grain = fbm(x / 14, z / 14, 4, 51), broad = fbm(x / 70, z / 70, 3, 52);
  const steep = smooth(0.8, 0.62, ny + grain * 0.09);
  rock[i] = clamp(Math.max(steep, smooth(0.25, 0.6, c) * smooth(14, 5, d + grain * 9) * smooth(9, 5, h), c > 0.25 ? smooth(2, -4, d) : 0, l * smooth(-38, -26, d) * smooth(15, 7, d + grain * 6)));
  sand[i] = clamp((d < 0 ? 1 : smooth(56 + grain * 20, 38 + grain * 14, d)) * smooth(0.45, 0.15, c) * (1 - smooth(0.3, 0.7, harbor[i]))) * (1 - rock[i] * 0.9);
  if (d < -2) sand[i] = Math.max(sand[i], 1 - rock[i]);
  // 분화구 안은 억새밭이라 나무가 없다.
  const peak = Math.hypot(x - PEAK.x, z - PEAK.z) < 175;
  forest[i] = peak ? clamp(smooth(0.1, 0.4, grain + 0.2) * smooth(24, 40, h) * smooth(0.95, 0.85, ny) * 0.7) : clamp(smooth(-0.05, 0.3, broad + hilliness[i] * 0.42 + smooth(20, 34, h) * 0.12 - smooth(60, 20, d) * 0.4 + (grain - 0.1) * 0.35) * smooth(0.55, 0.75, ny) * smooth(7, 14, roadDistance[i]));
  if (x > 180 && z > 180) forest[i] *= 0.25;
  if (harbor[i] > 0.2) forest[i] = 0;
  const wobble = fbm(x / 7, z / 7, 2, 81) * 1.6;
  const edge = Math.min(...[lot, square].map((s) => Math.max(Math.abs(x - s.x) - s.half[0], Math.abs(z - s.z) - s.half[1])));
  const quay = smooth(0.35, 0.6, harbor[i]) * smooth(-1, 0.5, d) * smooth(21 + wobble * 2, 17 + wobble * 2, d);
  if (field[i] > 0) { const f = field[i]; sand[i] = Math.max(sand[i], f); snow[i] = f; rock[i] *= 1 - f; forest[i] *= 1 - f; }
  const paved = Math.max(smooth(0.9, -0.6, edge + wobble * 0.3), quay);
  sand[i] = Math.max(sand[i] * (1 - paved), paved);
  rock[i] = Math.max(rock[i] * (1 - paved), paved);
  snow[i] *= 1 - paved;
  forest[i] *= 1 - paved;
}
time('재질');

// ---------------------------------------------------------------- 식생
const { near, put: claim } = spacing();
const spotList = Object.values(spots).concat(pouchSpots.map((p) => ({ ...p, heading: 0 })));
const items = village?.items ?? [];
const onTrail = (x, z, r) => x > 150 && x < 254 && z < -190 && z > -290 && trail.some((p) => Math.hypot(p[0] - x, p[1] - z) < r);
const clearOf = (x, z, r) => !spotList.some((s) => Math.hypot(s.x - x, s.z - z) < r) && !buildings.some((b) => Math.hypot(b.x - x, b.z - z) < radiusOf(b) + r * 0.6) && !items.some((b) => Math.hypot(b.x - x, b.z - z) < 1.8) && !onTrail(x, z, 2.6 + r * 0.2) && !(village?.pads ?? []).some((p) => Math.hypot(p.x - x, p.z - z) < p.r);
const hidden = blocksView(spots, [['bell', 62, 0.75], ['swing', 50, 1], ['telescope', 60, 1.2], ['lighthouse', 26, 3.2], ['benchHill', 50, 0.8], ['spawn', 40, 1.5]]);
const pines = [];
for (let n = 0; n < 90000 && pines.length < 2100; n++) {
  const x = rand() * 1000 - 500, z = rand() * 1000 - 500, i = index(x, z);
  const peak = Math.hypot(x - PEAK.x, z - PEAK.z) < 175;
  const density = peak ? forest[i] * 0.12 * landward(x, z) : forest[i] * (0.16 + 0.6 * smooth(190, 50, roadDistance[i])) + (hilliness[i] > 0.2 ? 0.01 : 0);
  if (rand() > density || height[i] < 2.6 || normal[i * 3 + 1] < 0.72 || roadDistance[i] < 7.5 || distance[i] < 9 || field[i] > 0) continue;
  if (near(x, z, 4.4 + rand() * 3) || !clearOf(x, z, 6) || hidden(x, z)) continue;
  const young = rand() < 0.2 ? 1 : 0;
  claim(x, z);
  pines.push([x, z, young ? 3 : Math.floor(rand() * 3), rand() * Math.PI * 2, (young ? 0.75 : 0.72) + rand() * 0.36]);
}
const plants = { tangerine: [], camellia: [], palm: [] };
const plant = (name, x, z, scale, r) => {
  const i = index(x, z);
  if (roadDistance[i] < ROAD_HALF_WIDTH + 1.5 || !clearOf(x, z, 2.2) || near(x, z, r)) return;
  claim(x, z);
  plants[name].push([r2(x), r2(z), 0, r2(rand() * Math.PI * 2), r2(scale)]);
};
// 귤밭: 줄을 맞춰 심은 나무
for (const { u, v, crop } of cells.values()) {
  if (crop !== 'orange') continue;
  for (let a = 0; a < 7; a++) for (let b = 0; b < 11; b++) {
    const [x, z] = fromCell(u + (a + 0.7) / 7.4 + (rand() - 0.5) * 0.02, v + (b + 0.7) / 11.4 + (rand() - 0.5) * 0.014);
    if (field[index(x, z)] > 0.7) plant('tangerine', x, z, 0.86 + rand() * 0.28, 2.6);
  }
}
// 바닷가 길과 섭지코지 길의 야자수
road.forEach(([x, z], k) => {
  const [nx, nz] = road[(k + 1) % road.length], l = Math.hypot(nx - x, nz - z), side = (o) => [x + (-(nz - z) / l) * o, z + ((nx - x) / l) * o];
  if (k % 8 === 0 && x > 86 && x < 124 && Math.abs(z) < 150) { const [px, pz] = side(5.8); plant('palm', px, pz, 0.88 + rand() * 0.3, 6); }
  if (k % 9 === 4 && z > 226 && x > 200 && x < 330) { const [px, pz] = side(-5.8); plant('palm', px, pz, 0.7 + rand() * 0.24, 6); }
  // 안쪽 길가의 동백
  if (k % 3 === 0 && x < 60 && x > -150 && rand() < 0.5) { const [px, pz] = side(rand() < 0.5 ? 6 : -6); plant('camellia', px, pz, 0.8 + rand() * 0.4, 3); }
});
for (const [x, z, s] of village?.camellias ?? []) plant('camellia', x, z, s, 1.6);
const scatter = (count, tries, accept, make) => {
  const list = [];
  for (let n = 0; n < tries && list.length < count; n++) {
    const x = rand() * 1016 - 508, z = rand() * 1016 - 508, i = index(x, z);
    if (rand() < accept(i, x, z)) list.push(make(i, x, z));
  }
  return list;
};
const rocks = scatter(620, 140000, (i, x, z) => {
  const d = distance[i], c = cliffSoft[i], l = lavaSoft[i];
  if (roadDistance[i] < 6.5 || harbor[i] > 0.2 || field[i] > 0 || !clearOf(x, z, 4)) return 0;
  const shore = c > 0.3 && d > -20 && d < 8 && height[i] > -2.6 ? 0.6 : 0;
  const slab = l > 0.4 && d > -24 && d < 12 ? 0.22 * l : 0;
  return Math.max(shore, slab, d < -14 || height[i] < 1 ? 0 : 0.0016);
}, (i, x, z) => {
  const shore = distance[i] < 10;
  return [x, z, rand() < (shore ? 0.12 : 0.04) ? 4 : Math.floor(rand() * 4), rand() * Math.PI * 2, (shore ? 0.7 : 0.55) + rand() * (shore ? 1.1 : 0.7)];
});
const shrubs = scatter(1000, 70000, (i, x, z) => {
  if (roadDistance[i] < 5.6 || height[i] < 2.6 || normal[i * 3 + 1] < 0.62 || harbor[i] > 0.1 || field[i] > 0 || !clearOf(x, z, 3)) return 0;
  return forest[i] * 0.34 + (sand[i] > 0.2 && sand[i] < 0.8 ? 0.2 : 0) + hilliness[i] * 0.06 + (x > 200 ? 0.1 : 0);
}, (_i, x, z) => [x, z, 0, rand() * Math.PI * 2, 0.7 + rand() * 0.7]);
time(`식생: 소나무 ${pines.length}, 귤나무 ${plants.tangerine.length}, 동백 ${plants.camellia.length}, 야자수 ${plants.palm.length}, 바위 ${rocks.length}, 덤불 ${shrubs.length}`);

// ---------------------------------------------------------------- 그늘
const canopy = canopyOf(height, [...pines, ...plants.tangerine.map(([x, z, , a, s]) => [x, z, 3, a, s * 0.7]), ...plants.camellia.map(([x, z, , a, s]) => [x, z, 3, a, s * 0.7])]);
const shade = new Float32Array(N);
for (const b of buildings) {
  const { half = [4, 4], height: top = 4 } = village.types[b.type] ?? {};
  raiseBox(canopy, height, b.x, b.z, half.map((v) => v * 0.8 * (b.scale ?? 1)), b.heading, top * (b.scale ?? 1) * 0.9);
  const r = radiusOf(b) + 1;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const i = index(b.x + dx, b.z + dz); shade[i] = Math.max(shade[i], smooth(r, r * 0.45, Math.hypot(dx, dz)) * 0.6); }
}
for (const [name, r, h] of [['lighthouse', 2.4, 20], ['bell', 4.5, 7], ['foodtruck', 1.6, 2.6]]) raiseBox(canopy, height, spots[name].x, spots[name].z, [r, r], 0, h);
const horizon = horizonOf(height, canopy, SUN_AZIMUTH);
time('해 그림자');
const ao = ambientOf(height, [...pines, ...plants.tangerine.map(([x, z, , a, s]) => [x, z, 3, a, s])], shade);
time('주변광 차폐');

const grow = (i) => {
  const x = X(i), z = Z(i);
  if (height[i] < 0.12) return 0;
  if (field[i] > 0.5) {
    const crop = cropAt(x, z), patch = 0.5 + 0.5 * fbm(x / 6, z / 6, 2, 73);
    return crop === 'canola' ? 0.74 + 0.26 * patch : crop === 'radish' ? 0.3 : 0;
  }
  let open = (1 - smooth(0.25, 0.7, sand[i])) * (1 - rock[i]) * smooth(ROAD_HALF_WIDTH + 0.5, ROAD_HALF_WIDTH + 1.6, roadDistance[i]) * (1 - smooth(0.2, 0.6, harbor[i]) * 0.8);
  if ([lot, square].some((s) => Math.abs(x - s.x) < s.half[0] + 0.6 && Math.abs(z - s.z) < s.half[1] + 0.6) || onTrail(x, z, 2) || (x > 230 && x < 247 && z > -246 && z < -228)) open = 0;
  if (Math.abs(x - 114) < 1.8 && z > -103 && z < 83) open = 0;
  for (const s of spotList) if (Math.hypot(s.x - x, s.z - z) < 2.6) open *= 0.1;
  for (const b of buildings) if (Math.hypot(b.x - x, b.z - z) < radiusOf(b) * 0.95) open = 0;
  return clamp(open * (0.6 + 0.4 * fbm(x / 9, z / 9, 3, 71)) * (1 - forest[i] * 0.75)) * 0.5;
};
for (const [x, z, type, , scale] of pines) colliders.push(['c', r2(x), r2(z), type === 3 ? 0.18 : r2(0.26 * scale)]);
for (const [x, z, , , scale] of plants.tangerine) colliders.push(['c', x, z, r2(0.5 * scale)]);
for (const [x, z, , , scale] of plants.camellia) colliders.push(['c', x, z, r2(0.4 * scale)]);
for (const [x, z] of plants.palm) colliders.push(['c', x, z, 0.24]);
for (const [x, z, type, , scale] of rocks) if (scale * (type === 4 ? 2 : 0.7) > 0.55 && height[index(x, z)] > -1.5) colliders.push(['c', r2(x), r2(z), r2(scale * (type === 4 ? 1.5 : 0.55))]);
colliders.push(...blocks);
await save('jeju', { height, ao, sand, rock, snow, forest, grow, horizon, road, pines, rocks, shrubs, colliders, spots, pouches: pouchSpots, more: { walls: walls.map((p) => p.map(r2)), plants, trail: trail.map((p) => p.map(r2)) } });
time('저장');
if (process.argv.includes('--preview')) await preview('/tmp/world/terrain-jeju.png', { height, normal, ao, sand, rock, snow, forest, roadDistance, pines: [...pines, ...plants.tangerine], rocks: [...rocks, ...walls], horizon, marks: [...Object.values(spots), ...pouchSpots, ...buildings] });
