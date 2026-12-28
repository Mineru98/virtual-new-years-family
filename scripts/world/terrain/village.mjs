/** 동해 등대마을: 초승달 해변, 항구마을, 등대곶, 종각 언덕, 갈대밭과 논 */
import { random } from '../../assets/kit.mjs';
import { ROAD_HALF_WIDTH, SUN_AZIMUTH, map, pouchSpots, spots } from '../map.mjs';
import { SIZE, blur, clamp, erode, fbm, lerp, noise, ridged, smin, smooth, spline, toSegment } from '../field.mjs';
import { N, X, Z, ambientOf, blocksView, canopyOf, carveRoad, flatten, horizonOf, index, layRoad, measureCoast, measureRoad, normalsOf, preview, r2, raiseBox, readJson, save, spacing, stretch, time } from './common.mjs';

const village = await readJson('public/world/village/village.json');
const rand = random(20270101);

// ---------------------------------------------------------------- 해안선
/** 북쪽에서 남쪽으로 가는 해안선. [x, z, 절벽 정도, 항구 정도] */
const coast = spline([
  [96, -640, 0.8, 0], [128, -540, 1, 0], [172, -486, 1, 0], [196, -440, 1, 0], [182, -398, 0.9, 0], [158, -362, 0.6, 0], [145, -338, 0.1, 0.7],
  [139, -322, 0, 1], [138, -286, 0, 1], [138, -246, 0, 1], [138, -210, 0, 1], [142, -196, 0.2, 0.6], [160, -180, 0.55, 0], [172, -166, 0.45, 0], [166, -148, 0.1, 0],
  [157, -116, 0, 0], [152, -76, 0, 0], [150, -34, 0, 0], [151, 8, 0, 0], [153, 48, 0, 0], [157, 80, 0.05, 0], [167, 104, 0.35, 0], [186, 124, 0.6, 0],
  [206, 142, 0.8, 0], [232, 164, 1, 0], [262, 190, 1, 0], [296, 208, 1, 0], [330, 219, 1, 0], [362, 226, 1, 0], [396, 234, 1, 0], [430, 258, 1, 0], [444, 294, 1, 0],
  [432, 330, 1, 0], [398, 352, 1, 0], [352, 358, 1, 0], [306, 372, 1, 0], [252, 384, 0.9, 0], [200, 382, 0.6, 0], [160, 392, 0.25, 0], [128, 410, 0.1, 0],
  [110, 436, 0.1, 0], [104, 476, 0.4, 0], [118, 520, 0.9, 0], [128, 640, 1, 0],
], 5);

const { distance, kinds: [cliff, harbor] } = measureCoast(coast);
for (let i = 0; i < N; i++) harbor[i] = clamp(harbor[i]) * smooth(74, 34, Math.abs(distance[i]));
const cliffSoft = blur(cliff, 6);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), c = cliffSoft[i];
  const jag = (ridged(x / 46, z / 46, 4, 5) - 0.5) * 26 + fbm(x / 13, z / 13, 3, 9) * 6;
  const gentle = fbm(x / 60, z / 60, 2, 3) * 3;
  distance[i] += (jag * c + gentle * (1 - c)) * (1 - harbor[i]) * smooth(90, 30, Math.abs(distance[i]));
}
time('해안선');

const road = layRoad(map.road.map((p) => [...p]));
const { roadDistance, roadHeight } = measureRoad(road);
time('도로');

// ---------------------------------------------------------------- 큰 지형
const macro = stretch(({ set, each }) => {
  const line = (points, jitter = 0) => {
    for (const p of spline(points, 3)) set(p[0], p[1], p[2] + (jitter ? fbm(p[0] / 40, p[1] / 40, 3, 71) * jitter : 0));
  };
  each((x, z, i) => {
    const d = distance[i], c = cliffSoft[i];
    if (harbor[i] > 0.5 && d < 20) return 2.6;
    return d < 10 ? lerp(3, 23, c * smooth(150, 260, z)) + (z < -330 ? c * 9 : 0) + (z > 460 ? c * 14 : 0) : undefined;
  });
  // 서쪽 산줄기와 봉우리
  line([[-512, -420, 86], [-420, -350, 74], [-352, -270, 62], [-318, -180, 58], [-322, -90, 60], [-318, -10, 57], [-300, 70, 52], [-280, 140, 47], [-300, 220, 50], [-340, 320, 60], [-430, 430, 74], [-512, 500, 84]], 7);
  line([[-318, -180, 58], [-400, -140, 78], [-512, -110, 104]], 6);
  line([[-318, -10, 57], [-410, 20, 80], [-512, 40, 110]], 6);
  line([[-300, 220, 50], [-400, 240, 72], [-512, 250, 92]], 6);
  line([[-352, -270, 62], [-270, -360, 46], [-190, -430, 38], [-120, -512, 44]], 5);
  line([[-190, -430, 38], [-90, -400, 27], [10, -420, 24], [80, -470, 30]], 4);
  // 종각 언덕
  for (let a = 0; a < 20; a++) set(spots.bell.x + Math.cos(a) * a * 0.7, spots.bell.z + Math.sin(a) * a * 0.7, 43.5);
  // 안쪽 구릉과 평야
  line([[-150, -200, 34], [-120, -120, 30], [-140, -30, 28], [-150, 50, 27]], 5);
  line([[-70, -230, 16], [-40, -150, 17], [-52, -60, 14], [-60, 30, 13], [-70, 90, 12]], 3);
  line([[40, -200, 6], [36, -100, 6.4], [30, 0, 6], [30, 90, 5]], 0.8);
  line([[-140, 280, 22], [-90, 340, 26], [-60, 430, 30], [-40, 512, 36]], 4);
  line([[70, 330, 9], [40, 400, 12], [30, 512, 24]], 2);
  // 곶의 등
  line([[190, 270, 21], [250, 286, 25], [310, 288, 27.5], [352, 292, 27], [396, 296, 27], [420, 296, 25]], 0.6);
  for (const [x, z, h] of road) set(x, z, h);
});
time('큰 지형');

const height = new Float32Array(N);
const hilliness = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i);
  const wx = x + fbm(x / 90, z / 90, 3, 41) * 26, wz = z + fbm(x / 90, z / 90, 3, 42) * 26;
  const m = macro(x, z);
  const hill = smooth(9, 36, m) * smooth(20, 70, distance[i]);
  hilliness[i] = hill;
  const relief = (ridged(wx / 170, wz / 170, 5, 11) - 0.42) * 25 * hill + fbm(wx / 38, wz / 38, 4, 12) * (1.1 + 4.2 * hill) * smooth(3.5, 9, m);
  height[i] = m + relief * (1 - smooth(120, 200, x) * 0.7);
}
time('기복');

// ---------------------------------------------------------------- 침식
{
  const strength = new Float32Array(N);
  for (let i = 0; i < N; i++) strength[i] = clamp(hilliness[i] * 1.2) * smooth(6, 20, roadDistance[i]);
  erode(height, strength, { drops: 300000, random: rand });
  const soft = blur(height, 2, SIZE, 1);
  for (let i = 0; i < N; i++) height[i] = lerp(height[i], soft[i], hilliness[i] * 0.6);
}
time('침식');

// ---------------------------------------------------------------- 석호와 개울
const stream = spline([[-128, 96, 4.4, 1.6], [-84, 132, 3, 2.2], [-46, 164, 1.2, 4], [-14, 186, -0.5, 9], [10, 200, -0.9, 13], [26, 222, -0.8, 7], [36, 244, -0.75, 4.2], [46, 268, -0.75, 4.4], [60, 304, -0.8, 5], [76, 346, -0.8, 6], [96, 390, -0.9, 9], [124, 424, -1.6, 14], [150, 440, -3, 20]], 3);
const lagoon = { x: -2, z: 186, rx: 58, rz: 30, turn: 0.5 };
const wetness = new Float32Array(N);
/** 물길 안쪽이면 1. 도로가 메우지 않게 한다. */
const channel = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i);
  if (x < -200 || z < 20) continue;
  let best = Infinity, bed = 0, width = 1;
  for (let k = 1; k < stream.length; k++) {
    const a = stream[k - 1], b = stream[k];
    if (Math.abs(a[0] - x) > 70 && Math.abs(a[1] - z) > 70) continue;
    const hit = toSegment(x, z, a[0], a[1], b[0], b[1]);
    if (hit.d < best) { best = hit.d; bed = lerp(a[2], b[2], hit.t); width = lerp(a[3], b[3], hit.t); }
  }
  const wobble = fbm(x / 9, z / 9, 3, 77) * 1.4;
  const c = Math.cos(lagoon.turn), s = Math.sin(lagoon.turn);
  const lx = (x - lagoon.x) * c + (z - lagoon.z) * s, lz = -(x - lagoon.x) * s + (z - lagoon.z) * c;
  const e = Math.hypot(lx / lagoon.rx, lz / lagoon.rz) + fbm(x / 26, z / 26, 3, 78) * 0.24;
  // 개울 둑은 완만하게, 물가는 갈대가 자라는 낮은 습지로 만든다.
  const bank = Math.max(0, best + wobble - width);
  if (best < 60) {
    const profile = bed + smooth(0, 3.4, bank) * 1.2 + Math.max(0, bank - 3.4) * 0.14;
    height[i] = lerp(smin(height[i], profile, 0.8), height[i], smooth(12, 46, bank));
    wetness[i] = Math.max(wetness[i], smooth(13, 0, bank) * smooth(3.2, 0.5, bed));
    channel[i] = smooth(3.4, 1.4, bank);
  }
  if (e < 3) {
    const basin = -1.05 + smooth(0.55, 1.08, e) * 1.75 + smooth(1.05, 1.9, e) * 1.6;
    height[i] = lerp(smin(height[i], basin, 0.8), height[i], smooth(1.35, 3, e));
    wetness[i] = Math.max(wetness[i], smooth(1.5, 0.98, e));
  }
}

// ---------------------------------------------------------------- 해안 단면
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), d = distance[i], c = cliffSoft[i], h = harbor[i];
  // 모래사장: 완만한 경사, 만조선의 턱, 낮은 모래언덕
  const berm = 0.35 * smooth(6, 13, d) + 0.25 * noise(x / 17, z / 23, 21) * smooth(6, 20, d);
  const dune = smooth(22, 32, d) * 0.9 + (fbm(x / 21, z / 21, 3, 22) * 0.9 + 0.35) * smooth(18, 34, d) * smooth(58, 40, d);
  const beach = d < 0 ? Math.max(-14, d * 0.05 - 0.0004 * d * d * -1 * -1) + 0.12 * noise(x / 30, z / 12, 23) * smooth(-4, -20, d) : d * 0.074 + berm + dune + Math.max(0, d - 34) * 0.12 + Math.max(0, d - 40) ** 2 * 0.06;
  // 절벽: 물가의 너럭바위, 가파른 벽, 위쪽 턱의 단층
  const crack = ridged(x / 17, z / 17, 4, 31), layer = fbm(x / 34, z / 34, 3, 32);
  const top = Math.max(2, height[i]);
  const shelf = smooth(-14, 3, d + (crack - 0.5) * 16) * 2.4 - 1.6;
  const wall = smooth(2.5 + layer * 5, 13 + layer * 6 + crack * 3, d + (crack - 0.5) * 5);
  const bench = smooth(0.35, 0.52, wall) * 0.16 - smooth(0.62, 0.7, wall) * 0.08;
  const rocky = d < -14 ? Math.max(-16, -1.6 + (d + 14) * 0.24 + (crack - 0.4) * 3) : shelf + (top - shelf) * clamp(wall * 0.92 + bench * wall) + (crack - 0.5) * 3.2 * smooth(1, 0.55, wall) * smooth(-20, 0, d) * (0.35 + c);
  const natural = lerp(d < 60 ? smin(beach, Math.max(height[i], 0), 1.5) : height[i], d < 40 ? lerp(rocky, height[i], smooth(24, 40, d)) : height[i], smooth(0.12, 0.6, c));
  const quay = d > -0.5 ? Math.max(2.3, lerp(2.4, height[i], smooth(16, 60, d))) : Math.max(-7, -3.6 + d * 0.02);
  height[i] = lerp(d < 60 ? natural : height[i], d < 60 ? quay : height[i], smooth(0.3, 0.75, h));
  if (d < 0 && h < 0.5) height[i] = Math.min(height[i], lerp(-0.02, 3, c));
}
{
  // 바다 밑은 멀어질수록 매끄럽게
  const soft = blur(height, 9);
  for (let i = 0; i < N; i++) if (distance[i] < -16) height[i] = lerp(height[i], Math.min(-1, soft[i]), smooth(-16, -46, distance[i]));
}
time('해안');

// ---------------------------------------------------------------- 도로와 평평한 자리
const bridge = { x: 36, z: 244, reach: 6.4 };
carveRoad(height, roadDistance, roadHeight, (i) => {
  const onBridge = Math.hypot(X(i) - bridge.x, Z(i) - bridge.z);
  return Math.max(smooth(bridge.reach + 3, bridge.reach - 1.5, onBridge) * 0.6, onBridge < 26 ? channel[i] : 0);
});
const put = (x, z, radius, feather, level = null) => flatten(height, roadDistance, x, z, radius, feather, level);
const pads = {
  car: [9, 6, 4.75], spawn: [6, 5, 4.7], yut: [4, 5], sculpture: [5, 6], foodtruck: [6, 5, 4.7], campfire: [4, 5], lanterns: [2.5, 4], sparklers: [3, 4], fireworks: [2, 4], kite: [3, 5], cairn: [3, 4],
  swing: [4.5, 6], mailbox: [6, 7, 26.2], telescope: [6, 7], lighthouse: [13, 9, 26.8], bell: [11, 20, 43.5], benchNorth: [2.5, 4], benchSouth: [2.5, 4], benchHill: [2.5, 5], harbor: [6, 8, 2.5],
};
for (const [name, [radius, feather, level = null]] of Object.entries(pads)) put(spots[name].x, spots[name].z, radius, feather, level);
// 해변 주차장과 산책로 자리
for (let z = -44; z <= 34; z += 4) put(103, z, 6, 5, 4.7);
for (let z = -100; z <= 80; z += 4) put(114, z, 1.6, 4, z > -46 && z < 38 ? 4.66 : null);
for (const { x, z } of pouchSpots) put(x, z, 1.5, 3);
const buildingRadius = { cafe: 9, seafood: 7, mart: 6, minbak: 8, giwa: 7, slate: 6, brick: 7, shed: 5 };
for (const b of village?.buildings ?? []) put(b.x, b.z, buildingRadius[b.type] ?? 6, 4);
time('도로와 자리');

// ---------------------------------------------------------------- 겨울 논
/** 논의 칸. src/world/ground.ts의 셰이더와 같은 식이다. */
const FIELD = { turn: 0.13, w: 27, h: 44 };
const field = new Float32Array(N);
{
  const c = Math.cos(FIELD.turn), s = Math.sin(FIELD.turn);
  const sums = new Map(), cells = new Array(N);
  for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(i);
    if (x < -112 || x > 30 || z < -190 || z > 168) continue;
    const wobble = fbm(x / 24, z / 24, 2, 91) * 14;
    const region = smooth(-104, -88, x + wobble) * smooth(24, 8, x + wobble) * smooth(-182, -160, z + wobble) * smooth(150, 128, z + wobble) * smooth(9, 16, roadDistance[i]) * (1 - smooth(0.02, 0.3, wetness[i])) * smooth(0.3, 0.12, hilliness[i]);
    const nearHouse = (village?.buildings ?? []).some((b) => Math.hypot(b.x - x, b.z - z) < 13);
    if (region < 0.01 || nearHouse) continue;
    const u = (x * c - z * s) / FIELD.w, v = (x * s + z * c) / FIELD.h;
    const key = `${Math.floor(u)},${Math.floor(v)}`;
    const cell = sums.get(key) ?? sums.set(key, { sum: 0, w: 0 }).get(key);
    cell.sum += height[i] * region; cell.w += region;
    const e = Math.min(Math.min(u - Math.floor(u), 1 - (u - Math.floor(u))) * FIELD.w, Math.min(v - Math.floor(v), 1 - (v - Math.floor(v))) * FIELD.h);
    cells[i] = { cell, e };
    field[i] = region;
  }
  for (let i = 0; i < N; i++) {
    if (!cells[i]) continue;
    const { cell, e } = cells[i];
    if (cell.w < 500) { field[i] = 0; continue; }
    const level = cell.sum / cell.w;
    const keep = smooth(0.3, 0.9, field[i]);
    height[i] = lerp(height[i], lerp(Math.max(level, lerp(height[i], level, 0.4)) + 0.22, level, smooth(0.4, 1.5, e)), keep);
    field[i] = keep;
  }
}

// 1 m 격자에서 계단처럼 보이는 곳을 조금 부드럽게 한다(절벽은 그대로).
{
  const soft = blur(height, 1, SIZE, 1);
  for (let i = 0; i < N; i++) height[i] = lerp(height[i], soft[i], harbor[i] > 0.4 && Math.abs(distance[i]) < 3 ? 0 : 0.45 * (1 - smooth(0.6, 1.6, Math.abs(height[i] - soft[i]))));
}

// ---------------------------------------------------------------- 재질
const normal = normalsOf(height);
const sand = new Float32Array(N), rock = new Float32Array(N), snow = new Float32Array(N), forest = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), h = height[i], ny = normal[i * 3 + 1], d = distance[i], c = cliffSoft[i];
  const grain = fbm(x / 14, z / 14, 4, 51), broad = fbm(x / 70, z / 70, 3, 52);
  const steep = smooth(0.86, 0.68, ny + grain * 0.09);
  rock[i] = clamp(Math.max(steep, smooth(0.25, 0.6, c) * smooth(14, 5, d + grain * 9) * smooth(9, 5, h) , c > 0.25 ? smooth(2, -4, d) : 0, hilliness[i] * smooth(0.42, 0.62, ridged(x / 60, z / 60, 4, 53) + broad * 0.2 - 0.18) * 0.8));
  sand[i] = clamp((d < 0 ? 1 : smooth(56 + grain * 20, 38 + grain * 14, d)) * smooth(0.45, 0.15, c) * (1 - smooth(0.3, 0.7, harbor[i])));
  if (d < -2) sand[i] = Math.max(sand[i], 1 - rock[i]);
  sand[i] = Math.max(sand[i], wetness[i] * smooth(0.5, -0.1, h) * 0.9);
  forest[i] = clamp(smooth(-0.12, 0.3, broad + hilliness[i] * 0.55 - smooth(60, 20, d) * 0.4 + (grain - 0.1) * 0.35) * smooth(0.55, 0.75, ny) * smooth(7, 14, roadDistance[i]));
  // 눈은 그늘진 북서쪽 비탈과 높은 곳, 숲 가장자리에 남아 있다.
  const shade = clamp(0.5 - normal[i * 3] * Math.cos(SUN_AZIMUTH) * 1.6 - normal[i * 3 + 2] * Math.sin(SUN_AZIMUTH) * 1.2);
  snow[i] = clamp(smooth(0.42, 0.72, shade * 0.5 + smooth(16, 110, h) * 0.5 + grain * 0.36 + broad * 0.3) * smooth(0.66, 0.82, ny) * smooth(1.2, 3.4, h) * (1 - sand[i] * 0.93));
}
// 솔숲: 해변 뒤의 방풍림
const grove = (x, z) => {
  const wx = x + fbm(x / 34, z / 34, 3, 61) * 34, wz = z + fbm(x / 40, z / 40, 3, 62) * 60;
  return smooth(62, 30, Math.abs(wx - 60)) * smooth(-158, -104, wz) * smooth(140, 84, wz);
};
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i);
  forest[i] = clamp(Math.max(forest[i] * smooth(-20, -90, x) + forest[i] * smooth(170, 220, x) * 0.6, grove(x, z) * smooth(6, 12, roadDistance[i]) * smooth(-0.35, 0.1, fbm(x / 26, z / 26, 3, 54) + 0.25)));
  if (wetness[i] > 0.1 || harbor[i] > 0.2) forest[i] = 0;
}
/** 자동차가 서는 해변 주차장 */
const lot = { x: 103.5, z: -5, half: [6.6, 41] };
/** 포장된 곳(주차장, 항구 앞마당): 모래와 바위 값을 함께 1로 적는다. */
const paved = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), d = distance[i];
  const wobble = fbm(x / 7, z / 7, 2, 81) * 1.6;
  const lotEdge = Math.max(Math.abs(x - lot.x) - lot.half[0], Math.abs(z - lot.z) - lot.half[1]);
  const quay = smooth(0.35, 0.6, harbor[i]) * smooth(-1, 0.5, d) * smooth(19 + wobble * 2, 15 + wobble * 2, d);
  if (field[i] > 0) { const f = field[i] * (1 - rock[i]); sand[i] = Math.max(sand[i], f); snow[i] = Math.max(snow[i] * (1 - f), f); rock[i] *= 1 - f; forest[i] *= 1 - f; }
  paved[i] = Math.max(smooth(0.9, -0.6, lotEdge + wobble * 0.3), quay);
  if (paved[i] > 0 && field[i] > 0) { sand[i] *= 1 - field[i]; snow[i] *= 1 - field[i]; }
  sand[i] = Math.max(sand[i] * (1 - paved[i]), paved[i]);
  rock[i] = Math.max(rock[i] * (1 - paved[i]), paved[i]);
  snow[i] *= 1 - paved[i];
  forest[i] *= 1 - paved[i];
}
time('재질');

// ---------------------------------------------------------------- 식생
const { near, put: claim } = spacing();
const spotList = Object.values(spots).concat(pouchSpots.map((p) => ({ ...p, heading: 0 })));
const clearOf = (x, z, r) => !spotList.some((s) => Math.hypot(s.x - x, s.z - z) < r) && !(village?.buildings ?? []).some((b) => Math.hypot(b.x - x, b.z - z) < (buildingRadius[b.type] ?? 6) + r * 0.6) && !(village?.items ?? []).some((b) => Math.hypot(b.x - x, b.z - z) < 1.6);
/** 절벽과 언덕 위에서 해를 가리지 않아야 하는 시야 */
const hidden = blocksView(spots, [['bell', 62, 0.75], ['swing', 50, 1], ['telescope', 60, 1.2], ['lighthouse', 26, 3.2], ['benchHill', 50, 0.8], ['spawn', 40, 1.5]]);
const pines = [];
for (let n = 0; n < 90000 && pines.length < 2900; n++) {
  const x = rand() * 1000 - 500, z = rand() * 1000 - 500, i = index(x, z);
  const g = grove(x, z) > 0.3;
  const close = smooth(190, 60, roadDistance[i] < 900 ? roadDistance[i] : Math.hypot(x + 120, z) - 60);
  const density = forest[i] * (g ? 1 : 0.1 + 0.75 * close) + (hilliness[i] > 0.2 ? 0.035 : 0) + (x > 190 && height[i] > 14 ? 0.05 : 0);
  if (rand() > density || height[i] < 2.4 || normal[i * 3 + 1] < 0.72 || roadDistance[i] < 7.5 || distance[i] < 9) continue;
  const gapSize = g ? 3.6 : 4.6 + rand() * 3;
  if (near(x, z, gapSize) || !clearOf(x, z, 6) || hidden(x, z)) continue;
  const young = rand() < 0.16 ? 1 : 0;
  claim(x, z);
  pines.push([x, z, young ? 3 : Math.floor(rand() * 3), rand() * Math.PI * 2, (young ? 0.75 : 0.8) + rand() * 0.42]);
}
// 도로가의 홀로 선 소나무: 실루엣을 위해 손으로 놓는다.
for (const [x, z, type, turn, scale] of [[118, 118, 0, 0.4, 1.1], [168, 150, 1, 2.2, 0.95], [236, 214, 2, 1.1, 0.9], [300, 262, 0, 3.6, 0.92], [346, 306, 1, 5.1, 1], [-188, 118, 2, 0.6, 1.12], [-228, 150, 0, 2.4, 1.18], [-196, 168, 1, 4.2, 1.05], [414, 322, 2, 1.7, 0.85], [82, -72, 0, 2, 1.1], [80, 60, 1, 1, 1.05]]) {
  if (!near(x, z, 2.5) && roadDistance[index(x, z)] > 5.4) { claim(x, z); pines.push([x, z, type, turn, scale]); }
}
const scatter = (count, tries, accept, make) => {
  const list = [];
  for (let n = 0; n < tries && list.length < count; n++) {
    const x = rand() * 1016 - 508, z = rand() * 1016 - 508, i = index(x, z);
    if (rand() < accept(i, x, z)) list.push(make(i, x, z));
  }
  return list;
};
const rocks = scatter(560, 120000, (i, x, z) => {
  const d = distance[i], c = cliffSoft[i];
  if (roadDistance[i] < 6.5 || harbor[i] > 0.2 || !clearOf(x, z, 4)) return 0;
  const shore = c > 0.3 && d > -16 && d < 8 && height[i] > -2.6 ? 0.7 : 0;
  const end = d > -6 && d < 10 && (Math.abs(z - 104) < 16 || Math.abs(z + 166) < 16) ? 0.6 : 0;
  return Math.max(shore, end, hilliness[i] * rock[i] * 0.08, d < -14 || height[i] < 1 ? 0 : 0.0012);
}, (i, x, z) => {
  const shore = distance[i] < 10;
  return [x, z, rand() < (shore ? 0.16 : 0.05) ? 4 : Math.floor(rand() * 4), rand() * Math.PI * 2, (shore ? 0.9 : 0.55) + rand() * (shore ? 1.3 : 0.7)];
});
const shrubs = scatter(900, 60000, (i, x, z) => {
  if (roadDistance[i] < 5.6 || height[i] < 2.6 || normal[i * 3 + 1] < 0.7 || harbor[i] > 0.1 || !clearOf(x, z, 3)) return 0;
  return forest[i] * 0.34 + (sand[i] > 0.2 && sand[i] < 0.8 ? 0.3 : 0) + hilliness[i] * 0.1 + (x > 200 ? 0.12 : 0);
}, (_i, x, z) => [x, z, 0, rand() * Math.PI * 2, 0.7 + rand() * 0.7]);
time(`식생: 소나무 ${pines.length}, 바위 ${rocks.length}, 덤불 ${shrubs.length}`);

// ---------------------------------------------------------------- 그늘
const canopy = canopyOf(height, pines);
const buildingHeight = { cafe: 6.4, seafood: 5.4, mart: 4, minbak: 6.4, giwa: 4.2, slate: 3.8, brick: 6.6, shed: 3.2 };
const shade = new Float32Array(N);
for (const b of village?.buildings ?? []) {
  const w = (buildingRadius[b.type] ?? 6) * 0.62;
  raiseBox(canopy, height, b.x, b.z, [w, w * 0.8], b.heading, (buildingHeight[b.type] ?? 4) * (b.scale ?? 1));
  const r = (buildingRadius[b.type] ?? 6) + 1;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const i = index(b.x + dx, b.z + dz); shade[i] = Math.max(shade[i], smooth(r, r * 0.45, Math.hypot(dx, dz)) * 0.6); }
}
for (const [name, r, h] of [['lighthouse', 2.4, 20], ['bell', 4.5, 7], ['foodtruck', 1.6, 2.6]]) raiseBox(canopy, height, spots[name].x, spots[name].z, [r, r], 0, h);
const horizon = horizonOf(height, canopy, SUN_AZIMUTH);
time('해 그림자');
const ao = ambientOf(height, pines, shade);
time('주변광 차폐');

const grow = (i) => {
  const x = X(i), z = Z(i);
  if (height[i] < 0.12) return 0;
  let open = (1 - smooth(0.25, 0.7, sand[i])) * (1 - rock[i]) * (1 - snow[i] * 0.8) * smooth(ROAD_HALF_WIDTH + 0.5, ROAD_HALF_WIDTH + 1.6, roadDistance[i]) * (1 - smooth(0.2, 0.6, harbor[i]) * 0.8);
  if (Math.abs(x - lot.x) < lot.half[0] + 0.6 && Math.abs(z - lot.z) < lot.half[1] + 0.6) open = 0;
  if (Math.abs(x - 114) < 1.8 && z > -103 && z < 83) open = 0;
  for (const s of spotList) if (Math.hypot(s.x - x, s.z - z) < 2.6) open *= 0.1;
  for (const b of village?.buildings ?? []) if (Math.hypot(b.x - x, b.z - z) < (buildingRadius[b.type] ?? 6) * 0.95) open = 0;
  const marsh = smooth(0.25, 0.6, wetness[i]) * smooth(1.9, 0.9, height[i]) * smooth(-0.25, 0.05, height[i] - 0.1) * open;
  return marsh > 0.15 ? 0.55 + 0.45 * marsh : clamp(open * (0.55 + 0.45 * fbm(X(i) / 9, Z(i) / 9, 3, 71)) * (1 - forest[i] * 0.75)) * 0.5;
};
const colliders = [];
for (const [x, z, type, , scale] of pines) if (roadDistance[index(x, z)] < 999) colliders.push(['c', r2(x), r2(z), type === 3 ? 0.18 : r2(0.26 * scale)]);
for (const [x, z, type, , scale] of rocks) if (scale * (type === 4 ? 2 : 0.7) > 0.55 && height[index(x, z)] > -1.5) colliders.push(['c', r2(x), r2(z), r2(scale * (type === 4 ? 1.5 : 0.55))]);
await save('village', { height, ao, sand, rock, snow, forest, grow, horizon, road, pines, rocks, shrubs, colliders, spots, pouches: pouchSpots, more: { bridge: { x: bridge.x, z: bridge.z } } });
time('저장');
if (process.argv.includes('--preview')) await preview('/tmp/world/terrain-village.png', { height, normal, ao, sand, rock, snow, forest, roadDistance, pines, rocks, horizon, marks: [...Object.values(spots), ...pouchSpots] });
