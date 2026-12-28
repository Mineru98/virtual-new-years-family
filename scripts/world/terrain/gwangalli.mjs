/** 부산 광안리: 활처럼 휜 모래사장, 민락 어항, 다리가 닿는 두 곶, 도시가 앉은 완만한 터, 금련산 */
import { random } from '../../assets/kit.mjs';
import { ROAD_HALF_WIDTH, SUN_AZIMUTH, map, pouchSpots, spots } from '../map.mjs';
import { SIZE, blur, clamp, erode, fbm, lerp, noise, ridged, smin, smooth, spline } from '../field.mjs';
import { N, X, Z, ambientOf, blocksView, canopyOf, carveRoad, flatten, horizonOf, index, layRoad, measureCoast, measureRoad, normalsOf, preview, r2, raiseBox, readJson, sampler, save, spacing, stretch, time } from './common.mjs';

const rand = random(20270111);
/** 산책로와 어항, 오솔길의 구조물이 놓이는 자리. 처음 서는 자리는 산책로 높이로 이미 평평하다. */
const pads = ((await readJson('scripts/assets/shore/pads.json')) ?? []).filter((p) => Math.hypot(p.x - spots.spawn.x, p.z - spots.spawn.z) > 3);
/** 산책로에 심은 소나무. 그늘에만 넣는다(배치는 village.json에 있다). */
const planted = (await readJson('public/world/gwangalli/village.json'))?.pines ?? [];
const city = await readJson('public/world/gwangalli/city.json');
const landing = map.bridge.landings[1];

// ---------------------------------------------------------------- 해안선
/** 북쪽 곶에서 해변을 지나 남쪽 곶까지. [x, z, 절벽 정도, 항구 정도, 물가 위 땅의 높이] */
const coast = spline([
  [640, -380, 1, 0, 14], [560, -374, 1, 0, 15], [500, -366, 1, 0, 16], [456, -356, 1, 0, 17], [418, -349, 1, 0, 17.6], [380, -353, 1, 0, 15.5], [338, -360, 0.9, 0, 12.5], [300, -354, 0.6, 0.1, 9],
  [268, -340, 0.15, 0.8, 5], [250, -334, 0, 1, 2.6], [214, -308, 0, 1, 2.6], [186, -286, 0, 1, 2.6], [160, -262, 0, 1, 2.6], [150, -246, 0, 1, 2.6], [150, -234, 0.1, 0.9, 3], [153, -224, 0.3, 0.2, 4],
  [147, -211, 0.1, 0, 4.6], [131, -186, 0, 0, 4.8], [112, -158, 0, 0, 4.8], [97, -131, 0, 0, 4.8], [84, -104, 0, 0, 4.8], [73, -76, 0, 0, 4.8], [66, -50, 0, 0, 4.8], [61, -22, 0, 0, 4.8], [60, 4, 0, 0, 4.8],
  [62, 32, 0, 0, 4.8], [67, 60, 0, 0, 4.8], [76, 88, 0, 0, 4.8], [88, 116, 0, 0, 4.8], [105, 148, 0, 0, 4.8], [125, 180, 0, 0, 4.9], [142, 206, 0.12, 0, 5.2], [152, 226, 0.5, 0, 6.5], [168, 248, 0.75, 0, 9],
  [190, 268, 0.9, 0, 13], [220, 286, 1, 0, 16], [254, 300, 1, 0, 18], [290, 312, 1, 0, 18.5], [334, 326, 1, 0, 18], [378, 342, 1, 0, 17.6], [418, 349, 1, 0, 17.6], [456, 356, 1, 0, 18], [500, 366, 1, 0, 20], [560, 378, 1, 0, 22], [640, 384, 1, 0, 22],
], 5);
const { distance, kinds: [cliff, harbor, shoreTop] } = measureCoast(coast);
/** 등대가 선 방파제. 민락 어항을 감싸며 남쪽으로 뻗는다. */
const mole = { x: spots.lighthouse.x, from: -346, to: spots.lighthouse.z, half: 5.5, head: 12 };
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i);
  const stem = mole.half - Math.hypot(x - mole.x, z - clamp(z, mole.from, mole.to));
  const tip = mole.head - Math.hypot(x - mole.x, z - mole.to);
  const pier = Math.max(stem, tip);
  if (pier > -34) {
    harbor[i] = Math.max(harbor[i], smooth(-34, -20, pier));
    cliff[i] *= 1 - smooth(-20, -2, pier);
  }
  if (pier > distance[i]) distance[i] = pier;
  harbor[i] = clamp(harbor[i]) * smooth(74, 34, Math.abs(distance[i]));
}
const cliffSoft = blur(cliff, 5);
const topSoft = blur(shoreTop, 6);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), c = cliffSoft[i];
  const jag = (ridged(x / 46, z / 46, 4, 15) - 0.5) * 22 + fbm(x / 13, z / 13, 3, 19) * 5;
  const gentle = fbm(x / 60, z / 60, 2, 13) * 1.6;
  // 다리가 닿는 곳은 해안선이 어긋나지 않게 한다.
  const steady = smooth(12, 34, Math.min(Math.hypot(x - 418, z - landing), Math.hypot(x - 418, z + landing)));
  const notch = ((ridged(x / 12, z / 12, 3, 16) - 0.5) * 5 + noise(x / 4.2, z / 4.2, 17) * 1.1) * c * (0.45 + 0.55 * steady);
  distance[i] += (jag * c * steady + notch + gentle * (1 - c)) * (1 - clamp(harbor[i] * 1.4)) * smooth(90, 30, Math.abs(distance[i]));
}
time('해안선');

const road = layRoad(map.road.map((p) => [...p]));
/** 다리 위의 도로는 땅을 만들 때 빼고, 땅에서 떨어진 정도만 따로 잰다. */
const onBridge = ([, z, y]) => Math.abs(z) < landing - 3 && y > 17;
const { roadDistance, roadHeight } = measureRoad(road, (p) => !onBridge(p));
time('도로');

// ---------------------------------------------------------------- 큰 지형
const macro = stretch(({ set, each }) => {
  const line = (points, jitter = 0) => {
    for (const p of spline(points, 3)) set(p[0], p[1], p[2] + (jitter ? fbm(p[0] / 40, p[1] / 40, 3, 71) * jitter : 0));
  };
  each((x, z, i) => (distance[i] < 10 ? topSoft[i] : undefined));
  // 도시가 앉은 터: 바닷가에서 서쪽으로 천천히 높아진다.
  line([[2, -190, 5.2], [-14, -60, 5], [-14, 60, 5], [16, 180, 5.4]]);
  line([[20, -250, 7], [-70, -150, 6.6], [-92, 0, 6.6], [-70, 130, 6.8], [10, 236, 7]]);
  line([[-30, -330, 11], [-150, -190, 11.5], [-178, 0, 12], [-150, 170, 12], [-60, 300, 12]]);
  line([[-90, -420, 16], [-222, -240, 20], [-244, -40, 22], [-226, 160, 20], [-150, 340, 19], [-60, 420, 16], [40, 512, 14]]);
  line([[60, -340, 9.5], [140, -400, 11], [220, -440, 12.6], [320, -466, 15], [420, -462, 17], [512, -440, 17]]);
  line([[30, -512, 14], [160, -500, 13], [300, -510, 15], [512, -500, 17]]);
  // 금련산과 황령산으로 이어지는 산줄기
  line([[-512, -470, 74], [-430, -400, 82], [-392, -300, 92], [-404, -190, 108], [-436, -80, 122], [-410, 30, 112], [-396, 130, 98], [-428, 240, 104], [-470, 340, 88], [-512, 420, 76]], 8);
  line([[-404, -190, 108], [-340, -150, 74], [-292, -118, 46]], 5);
  line([[-410, 30, 112], [-346, 34, 80], [-296, 20, 48]], 5);
  line([[-428, 240, 104], [-356, 226, 66], [-300, 206, 40]], 5);
  line([[-430, -400, 82], [-330, -380, 50], [-250, -390, 32]], 5);
  line([[-512, -90, 126], [-436, -80, 122]], 4);
  // 남쪽: 종각 언덕과 이기대의 등
  for (let a = 0; a < 26; a++) set(spots.bell.x + Math.cos(a) * a * 0.42, spots.bell.z + Math.sin(a) * a * 0.42, 14);
  line([[150, 330, 14], [204, 372, 18], [262, 408, 22], [330, 436, 26], [420, 446, 30], [512, 440, 34]], 0.8);
  line([[90, 380, 14], [170, 430, 22], [260, 470, 34], [380, 492, 44], [512, 500, 52]], 3);
  for (const p of road) if (!onBridge(p)) set(p[0], p[1], p[2]);
});
time('큰 지형');

const height = new Float32Array(N);
const hilliness = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i);
  const wx = x + fbm(x / 90, z / 90, 3, 41) * 26, wz = z + fbm(x / 90, z / 90, 3, 42) * 26;
  const m = macro(x, z);
  const hill = Math.max(smooth(24, 56, m) * smooth(-236, -290, x), smooth(24, 40, m) * smooth(60, 120, x) * smooth(400, 440, z)) * smooth(20, 60, distance[i]);
  hilliness[i] = hill;
  const relief = (ridged(wx / 170, wz / 170, 5, 11) - 0.42) * 27 * hill + fbm(wx / 38, wz / 38, 4, 12) * 5.2 * hill;
  const trail = smooth(120, 170, x) * smooth(230, 280, z);
  height[i] = m + relief + trail * fbm(x / 30, z / 30, 3, 14) * 1.5 * smooth(14, 40, distance[i]);
}
time('기복');
{
  const strength = new Float32Array(N);
  for (let i = 0; i < N; i++) strength[i] = clamp(hilliness[i] * 1.2) * smooth(6, 20, roadDistance[i]);
  erode(height, strength, { drops: 320000, random: rand });
  const soft = blur(height, 2, SIZE, 1);
  for (let i = 0; i < N; i++) height[i] = lerp(height[i], soft[i], hilliness[i] * 0.6);
}
time('침식');

// ---------------------------------------------------------------- 해안 단면
/** 산책로의 바다 쪽 끝(도로 가운데에서 잰 거리)과, 앉아서 바다를 보는 계단이 모래에 닿는 곳. 계단은 shore 모델이 덮는다. */
const TERRACE = 18;
const FOOT = 23.2;
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), d = distance[i], c = cliffSoft[i], h = harbor[i], r = roadDistance[i];
  // 모래사장: 물가는 완만하고, 만조선의 턱을 지나 산책로 아래까지 조금씩 높아진다.
  const ripple = 0.1 * noise(x / 17, z / 23, 21) * smooth(5, 16, d) + 0.05 * noise(x / 5, z / 6, 24) * smooth(8, 20, d);
  const beach = d < 0 ? Math.max(-14, d * 0.05 - 0.0004 * d * d) + 0.12 * noise(x / 30, z / 12, 23) * smooth(-4, -20, d) : Math.min(d, 13) * 0.078 + Math.max(0, d - 13) * 0.056 + 0.3 * smooth(6, 13, d) + ripple;
  const sandy = lerp(5, beach, clamp((r - TERRACE) / (FOOT - TERRACE)));
  const crack = ridged(x / 17, z / 17, 4, 31), layer = fbm(x / 34, z / 34, 3, 32);
  const top = Math.max(2, height[i]);
  const shelf = smooth(-14, 3, d + (crack - 0.5) * 16) * 2.4 - 1.6;
  const wall = smooth(1.5 + layer * 4, 11 + layer * 5 + crack * 3, d + (crack - 0.5) * 5);
  const bench = smooth(0.35, 0.52, wall) * 0.16 - smooth(0.62, 0.7, wall) * 0.08;
  const rocky = d < -14 ? Math.max(-16, -1.6 + (d + 14) * 0.24 + (crack - 0.4) * 3) : shelf + (top - shelf) * clamp(wall * 0.92 + bench * wall) + (crack - 0.5) * 3 * smooth(1, 0.55, wall) * smooth(-20, 0, d) * (0.35 + c);
  const flatTop = r < 24 ? 5 : height[i];
  const soft = d < 60 ? smin(sandy, Math.max(flatTop, 0), 0.4) : height[i];
  const natural = lerp(lerp(soft, height[i], smooth(46, 60, d)), d < 34 ? lerp(rocky, height[i], smooth(18, 34, d)) : height[i], smooth(0.12, 0.6, c));
  const quay = d > -0.5 ? Math.max(2.3, lerp(2.4, height[i], smooth(16, 44, d))) : Math.max(-7, -3.6 + d * 0.02);
  height[i] = lerp(natural, d < 60 ? quay : height[i], smooth(0.3, 0.75, h));
  if (d < 0 && h < 0.5) height[i] = Math.min(height[i], lerp(-0.02, 3, c));
}
{
  // 바다 밑은 멀어질수록 매끄럽게
  const soft = blur(height, 9);
  for (let i = 0; i < N; i++) if (distance[i] < -16) height[i] = lerp(height[i], Math.min(-1, soft[i]), smooth(-16, -46, distance[i]));
}
time('해안');

// ---------------------------------------------------------------- 도로와 평평한 자리
// 다리가 닿는 곳의 흙둑은 바다로 퍼지지 않게 좁힌다.
carveRoad(height, roadDistance, roadHeight, () => 0, (i) => lerp(3.5, 46, smooth(2, 24, distance[i])));
/** 해변 쪽 산책로 띠. 도로 가운데에서 6..18 m */
const arc = (x, z) => smooth(-214, -196, z) * smooth(212, 194, z) * smooth(-30, 10, x);
const promenade = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), r = roadDistance[i];
  if (r > 30 || distance[i] < 0 || distance[i] > 62) continue;
  const seaside = arc(x, z) * smooth(52, 46, distance[i]);
  const w = seaside * smooth(ROAD_HALF_WIDTH + 1.2, ROAD_HALF_WIDTH + 2.4, r) * smooth(TERRACE + 0.8, TERRACE - 0.2, r);
  height[i] = lerp(height[i], 5, w);
  promenade[i] = w;
}
const put = (x, z, radius, feather, level = null) => flatten(height, roadDistance, x, z, radius, feather, level);
const flat = {
  bus: [7, 3, 5], car: [6, 3, 5], foodtruck: [5, 3, 5],
  sculpture: [2, 7], campfire: [2.5, 7], cairn: [3, 5],
  swing: [4.5, 6], mailbox: [5, 6], telescope: [6, 6], lighthouse: [11, 1.5, 2.5], bell: [9, 9, 14], benchHill: [2.5, 4], harbor: [7, 6, 2.6],
};
for (const [name, [radius, feather, level = null]] of Object.entries(flat)) put(spots[name].x, spots[name].z, radius, feather, level);
for (const { x, z } of pouchSpots) if (Math.hypot(x - mole.x, z - mole.to) > 60 && roadDistance[index(x, z)] > 18) put(x, z, 1.5, 3);
for (const { x, z, radius, height: level = null, feather = 3 } of pads) put(x, z, radius, feather, level);
time('도로와 자리');

{
  const soft = blur(height, 1, SIZE, 1);
  for (let i = 0; i < N; i++) height[i] = lerp(height[i], soft[i], harbor[i] > 0.4 && Math.abs(distance[i]) < 3 ? 0 : promenade[i] > 0.2 ? 0 : 0.45 * (1 - smooth(0.6, 1.6, Math.abs(height[i] - soft[i]))));
}

// ---------------------------------------------------------------- 재질
const normal = normalsOf(height);
/** 마린시티 앞을 지나는 도로 가운데의 z. 그 동쪽은 건물이 끝나는 선이다. */
const northRoad = (x) => (x < 343 ? lerp(-385, -406, clamp((x - 283) / 60)) : x < 391 ? lerp(-406, -412, (x - 343) / 48) : lerp(-412, -430, clamp((x - 391) / 40)));
const sand = new Float32Array(N), rock = new Float32Array(N), snow = new Float32Array(N), forest = new Float32Array(N), paved = new Float32Array(N), park = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const x = X(i), z = Z(i), h = height[i], ny = normal[i * 3 + 1], d = distance[i], c = cliffSoft[i], r = roadDistance[i];
  const grain = fbm(x / 14, z / 14, 4, 51), broad = fbm(x / 70, z / 70, 3, 52);
  const steep = x < -230 ? smooth(0.74, 0.56, ny + grain * 0.09) : smooth(0.86, 0.68, ny + grain * 0.09);
  // 풀과 나무가 있는 땅: 종각 언덕, 이기대, 산
  const knoll = smooth(34, 24, Math.hypot(x - spots.bell.x, (z - spots.bell.z) * 1.05) + grain * 6);
  const trail = smooth(150, 176, x + grain * 12) * smooth(238, 262, z + grain * 10);
  const mountain = smooth(-240, -262, x + grain * 30 + broad * 46 + 26 * noise(z / 120, 4.2, 33) + 12 * noise(z / 46, 1.7, 34));
  const bluff = smooth(0.5, 0.85, c) * smooth(26, 14, d + grain * 10) * smooth(-300, -330, z);
  // 마린시티 앞의 바닷가 공원: 도로와 절벽 사이
  const green = smooth(284, 306, x + grain * 12) * smooth(0, 4, z - northRoad(x) + (x > 424 ? grain * 5 : 0)) * smooth(-300, -330, z) * smooth(6.2, 7.4, r);
  park[i] = clamp(Math.max(knoll, trail, mountain, bluff, green));
  rock[i] = clamp(Math.max(steep * Math.max(park[i], c), smooth(0.25, 0.6, c) * smooth(12, 4, d + grain * 9) * smooth(9, 5, h), c > 0.25 ? smooth(2, -4, d) : 0, hilliness[i] * smooth(0.52, 0.72, ridged(x / 60, z / 60, 4, 53) + broad * 0.2 - 0.18) * 0.7));
  const shore = d < 0 ? 1 : smooth(TERRACE - 0.5, TERRACE + 0.5, r) * smooth(50, 46, d) * smooth(-216, -206, z) * smooth(218, 208, z);
  sand[i] = clamp(shore * smooth(0.5, 0.2, c) * (1 - smooth(0.3, 0.7, harbor[i])));
  if (d < -2) sand[i] = Math.max(sand[i], 1 - rock[i]);
  // 산은 거의 숲이고, 이기대와 종각 언덕은 풀밭 사이로 솔숲이 있다.
  forest[i] = clamp((mountain > 0.4 ? smooth(-0.75, -0.3, broad + (grain - 0.05) * 0.4) : 0.7 * smooth(0.12, 0.5, broad + 0.04 + (grain - 0.05) * 0.6)) * smooth(0.5, 0.7, ny) * smooth(6, 12, r) * park[i]) * smooth(4, 14, d);
  const shade = clamp(0.5 - normal[i * 3] * Math.cos(SUN_AZIMUTH) * 1.6 - normal[i * 3 + 2] * Math.sin(SUN_AZIMUTH) * 1.2);
  // 부산에는 눈이 드물다. 높은 산등성이의 그늘에만 조금 남긴다.
  snow[i] = 0.7 * clamp(smooth(0.72, 1, shade * 0.5 + smooth(40, 130, h) * 0.55 + grain * 0.36 + broad * 0.3) * smooth(0.66, 0.82, ny)) * park[i] * smooth(70, 110, h);
  // 도시와 항구, 산책로의 바닥은 포장되어 있다.
  const urban = d > 0 ? (1 - park[i]) * (1 - shore) * smooth(0.5, 2, d) : 0;
  paved[i] = clamp(Math.max(urban * (1 - smooth(0.3, 0.7, c) * smooth(9, 3, d)), smooth(0.35, 0.6, harbor[i]) * smooth(-1, 0.5, d)));
  sand[i] = Math.max(sand[i] * (1 - paved[i]), paved[i]);
  rock[i] = Math.max(rock[i] * (1 - paved[i]), paved[i]);
  snow[i] *= 1 - paved[i];
  forest[i] *= 1 - paved[i];
}
time('재질');

// ---------------------------------------------------------------- 식생
const { near, put: claim } = spacing();
const spotList = [...Object.values(spots), ...pouchSpots, ...pads];
const clearOf = (x, z, r) => !spotList.some((s) => Math.hypot(s.x - x, s.z - z) < r);
const hidden = blocksView(spots, [['bell', 70, 1.05], ['swing', 46, 1.1], ['telescope', 60, 1.25], ['mailbox', 9, 3.2], ['benchHill', 40, 1]]);
const pines = [];
for (let n = 0; n < 200000 && pines.length < 3300; n++) {
  const x = rand() * 1000 - 500, z = rand() * 1000 - 500, i = index(x, z);
  if (park[i] < 0.6 || height[i] < 4) continue;
  const far = x < -240;
  const density = forest[i] * (far ? 0.1 + 0.9 * smooth(-400, -290, x) : 0.42) + (far ? 0.02 : 0.05);
  if (rand() > density || normal[i * 3 + 1] < 0.68 || roadDistance[i] < 7.5 || distance[i] < 7) continue;
  const gap = far ? 4.6 + rand() * 3.4 : 4.2 + rand() * 3.4;
  if (near(x, z, gap) || !clearOf(x, z, 5.5) || hidden(x, z)) continue;
  const young = rand() < 0.16 ? 1 : 0;
  claim(x, z);
  pines.push([x, z, young ? 3 : Math.floor(rand() * 3), rand() * Math.PI * 2, (young ? 0.75 : 0.8) + rand() * 0.42]);
}
// 이기대와 종각 언덕의 홀로 선 소나무: 실루엣을 위해 손으로 놓는다.
for (const [x, z, type, turn, scale] of [[212, 296, 0, 0.6, 0.95], [240, 306, 1, 2.6, 0.9], [252, 322, 2, 4.1, 0.86], [284, 330, 0, 3.4, 0.95], [192, 292, 1, 1.2, 0.9], [44, 254, 2, 0.7, 1.05], [48, 276, 0, 2.2, 1.1], [72, 278, 1, 4, 0.9]]) {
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
const rocks = scatter(420, 160000, (i, x, z) => {
  const d = distance[i], c = cliffSoft[i];
  if (roadDistance[i] < 6.5 || harbor[i] > 0.2 || paved[i] > 0.3 || !clearOf(x, z, 4)) return 0;
  // 가파른 벽 한가운데에는 바위가 얹혀 있을 수 없다.
  if (normal[i * 3 + 1] < 0.62 && height[i] > 1.2) return 0;
  if (Math.abs(x - 414) < 13 && Math.abs(Math.abs(z) - landing) < 16) return 0;
  const shore = c > 0.3 && d > -16 && d < 8 && height[i] > -2.6 ? 0.7 : 0;
  const end = d > -5 && d < 9 && z > 200 && z < 236 ? 0.7 : 0;
  return Math.max(shore, end, hilliness[i] * rock[i] * 0.05);
}, (i, x, z) => {
  const shore = distance[i] < 10;
  return [x, z, rand() < (shore ? 0.16 : 0.05) ? 4 : Math.floor(rand() * 4), rand() * Math.PI * 2, (shore ? 0.9 : 0.55) + rand() * (shore ? 1.3 : 0.7)];
});
const shrubs = scatter(620, 90000, (i, x, z) => {
  if (roadDistance[i] < 5.6 || height[i] < 4 || normal[i * 3 + 1] < 0.7 || park[i] < 0.6 || !clearOf(x, z, 3)) return 0;
  return x > -240 ? 0.6 : 0.05 * forest[i];
}, (_i, x, z) => [x, z, 0, rand() * Math.PI * 2, 0.7 + rand() * 0.7]);
time(`식생: 소나무 ${pines.length}, 바위 ${rocks.length}, 덤불 ${shrubs.length}`);

// ---------------------------------------------------------------- 그늘
const canopy = canopyOf(height, [...pines, ...planted]);
const shade = new Float32Array(N);
for (const [name, half, top] of [['lighthouse', [2.4, 2.4], 17], ['bell', [4.2, 4.2], 7], ['foodtruck', [2.2, 1.1], 2.6]]) raiseBox(canopy, height, spots[name].x, spots[name].z, half, spots[name].heading, top);
/** 도시의 건물. [{x, z, half, angle, height}] */
for (const b of city?.footprints ?? []) {
  const [x, z, hx, hz, angle, top] = Array.isArray(b) ? b : [b.x, b.z, b.half[0], b.half[1], b.angle ?? 0, b.height];
  if (Math.abs(x) > 505 || Math.abs(z) > 505) continue;
  raiseBox(canopy, height, x, z, [hx, hz], angle, top);
  const cos = Math.cos(angle), sin = Math.sin(angle), reach = Math.ceil(Math.hypot(hx, hz) + 5);
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
    const lx = Math.abs(dx * cos - dz * sin) - hx, lz = Math.abs(dx * sin + dz * cos) - hz;
    const out = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
    const i = index(x + dx, z + dz);
    shade[i] = Math.max(shade[i], smooth(5, 0, out) * 0.42);
  }
}
const horizon = horizonOf(height, canopy, SUN_AZIMUTH);
time('해 그림자');
const ao = ambientOf(height, [...pines, ...planted], shade);
time('주변광 차폐');

const grow = (i) => {
  const x = X(i), z = Z(i);
  if (height[i] < 3 || park[i] < 0.4) return 0;
  let open = (1 - rock[i]) * (1 - snow[i] * 0.8) * smooth(0.45, 0.8, park[i]) * smooth(ROAD_HALF_WIDTH + 0.5, ROAD_HALF_WIDTH + 1.6, roadDistance[i]);
  for (const s of spotList) if (Math.hypot(s.x - x, s.z - z) < 2.6) open *= 0.1;
  return clamp(open * (0.6 + 0.4 * fbm(x / 9, z / 9, 3, 71)) * (1 - forest[i] * 0.6)) * 0.5;
};
const colliders = [];
for (const [x, z, type, , scale] of pines) colliders.push(['c', r2(x), r2(z), type === 3 ? 0.18 : r2(0.26 * scale)]);
for (const [x, z, type, , scale] of rocks) if (scale * (type === 4 ? 2 : 0.7) > 0.55 && height[index(x, z)] > -1.5) colliders.push(['c', r2(x), r2(z), r2(scale * (type === 4 ? 1.5 : 0.55))]);
await save('gwangalli', { height, ao, sand, rock, snow, forest, grow, horizon, road, pines, rocks, shrubs, colliders, spots, pouches: pouchSpots, range: 200 });
{
  // 도로가 땅에 묻히거나 떠 있지 않은지 본다.
  const at = sampler(height);
  let high = -9, low = 9;
  for (const p of road) if (!onBridge(p)) { const gap = at(p[0], p[1]) - p[2]; high = Math.max(high, gap); low = Math.min(low, gap); }
  console.log(`도로 아래의 땅 ${low.toFixed(2)}..${high.toFixed(2)} m`);
}
time('저장');
if (process.argv.includes('--preview')) await preview('/tmp/world/terrain-gwangalli.png', { height, normal, ao, sand, rock, snow, forest, roadDistance, pines, rocks, horizon, marks: [...Object.values(spots), ...pouchSpots] });
