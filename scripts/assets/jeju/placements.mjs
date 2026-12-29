/** 제주의 배치. 도로를 따라 거리와 방향을 정하고, 겹치거나 길을 막는 것이 없는지 확인한다. */
import { pouchSpots, spots } from './map.mjs';
import { check } from '../village/check.mjs';
import { TYPES as COMMON } from '../village/placements.mjs';
import { LAMP_LIGHT, WIRE_POINTS } from '../village/props.mjs';
import { BEACON, PIER, QUAY, SUMMIT } from './coast.mjs';
import { BULTEOK } from './things.mjs';

const EAST = Math.PI / 2, WEST = -Math.PI / 2, NORTH = Math.PI, TAU = Math.PI * 2;
const box = (x, z, hx, hz, angle = 0) => ({ type: 'box', x, z, half: [hx, hz], angle });
const disc = (x, z, r) => ({ type: 'circle', x, z, r });
const { slate, seafood, ...rest } = COMMON;
void slate; void seafood;

/** 종류마다 원점을 기준으로 한 값. 뜻은 scripts/assets/village/placements.mjs와 같다. */
export const TYPES = {
  ...rest,
  angeori: { half: [4.9, 4.0], center: [0, -0.1], height: 3.6, colliders: [box(0, -0.6, 4.16, 2.46), disc(3.5, 2.6, 0.3), disc(3.0, 2.9, 0.22), box(-3.4, 2.7, 0.66, 0.28)], lights: [[-2.5, 1.5, 2.4, '#ffc27a'], [2.5, 1.5, 2.4, '#ffc27a']] },
  bakgeori: { half: [4.3, 3.7], center: [0, -0.2], height: 3.4, colliders: [box(0, -0.55, 3.56, 2.31), disc(2.7, 2.45, 0.32)], smoke: [[-2.6, 2.2, -2.9]], lights: [[2.1, 1.5, 2.3, '#ffc27a']] },
  haenyeo: { half: [4.8, 4.0], center: [0, -0.3], height: 3.4, colliders: [box(0, -0.75, 4.46, 3.01), box(-2.9, 2.92, 1.25, 0.36), disc(-1.1, 3.1, 0.3), disc(3.4, 3.2, 0.32)], lights: [[-2.5, 1.4, 3.2, '#ffd9a8'], [0.65, 2.0, 3.2, '#ffe2b8']] },
  'orange-cafe': { half: [4.6, 5.0], center: [0, 0.1], height: 4.6, colliders: [box(0, -1.35, 4.21, 3.01), box(-1.35, 4.42, 2.58, 0.05), box(3.52, 4.42, 0.42, 0.05), box(-3.93, 3.05, 0.05, 1.35), box(3.93, 3.05, 0.05, 1.35), disc(-2.7, 3.2, 0.5), disc(-0.3, 3.35, 0.5), box(3.1, 2.2, 0.3, 0.24)], decks: [{ x: 0, z: 3.05, half: [3.95, 1.4], y: 0.3, surface: 'wood' }, { x: 2.25, z: 4.65, half: [0.85, 0.22], y: 0.15, surface: 'wood' }], smoke: [[-2.9, 4.8, -2.95]], lights: [[-1.3, 1.6, 2.6, '#ffc98a'], [2.6, 2.3, 4.2, '#ffc27a']] },
  'orange-store': { half: [3.4, 4.3], center: [0, -0.1], height: 4.1, colliders: [box(0, -0.45, 2.91, 3.61), box(-1.75, 3.9, 0.62, 0.42)], lights: [[0.35, 1.8, 2.9, '#ffbf73']] },
  'stone-shop': { half: [4.1, 3.7], center: [0, -0.4], height: 3.8, colliders: [box(0, -0.8, 3.66, 2.61), box(-2.02, 2.3, 0.88, 0.24), box(2.5, 2.7, 0.95, 0.42)], lights: [[-2, 1.6, 2.8, '#f4ead8'], [2.35, 1.6, 2.8, '#f4ead8']] },
  'stone-home': { half: [4.0, 4.1], center: [0, -0.3], height: 4, colliders: [box(0, -0.7, 3.51, 3.01), box(-1.6, 2.77, 1.36, 0.32), disc(2.5, 2.75, 0.2), disc(2.95, 2.9, 0.16)], lights: [[-1.6, 1.5, 3.0, '#ffc98a']] },
  inn: COMMON.minbak,
  hareubang: { colliders: [box(0, 0, 0.5, 0.43)] },
  bangsatap: { colliders: [disc(0, 0, 1.5)] },
  jeongnang: { colliders: [box(-1.5, 0, 0.17, 0.22), box(1.5, 0, 0.17, 0.22)] },
  bulteok: { colliders: Array.from({ length: 9 }, (_, i) => { const a = BULTEOK.open + ((TAU - BULTEOK.open * 2) * (i + 0.5)) / 9; return box(Math.sin(a) * BULTEOK.r, Math.cos(a) * BULTEOK.r, 0.95, 0.27, a); }).concat(disc(0, 0, 0.6)), lights: [[0, 0.5, 0, '#ff9a4a']], smoke: [[0, 0.5, 0]] },
  'taewak-rack': { colliders: [box(0, 0, 1.5, 0.3)] },
  'tangerine-stand': { colliders: [box(0, 0, 1.05, 0.48)], lights: [[0, 1.8, 0.2, '#ffd08a']] },
};
/** 초가마을의 집담 [x0, z0, x1, z1]. 정낭을 지나 올레를 따라 들어가면 두 집의 마당이 나온다. */
const fences = [[63.5, 27.5, 63.5, 45.7], [63.5, 49.3, 63.5, 66], [18, 25.5, 63.5, 27.5], [16.5, 70, 18, 25.5], [44.5, 69.5, 16.5, 70], [38.6, 26.8, 38.2, 43.5], [38.4, 53, 38.8, 69.4]];
/** 바람개비가 선 자리 [x, z, 크기, 방향] */
const turbines = [[30, -478, 1, 0.5], [-34, -498, 1.05, 0.42], [-150, -484, 1, 0.55], [-262, -470, 1.05, 0.4], [-384, -440, 1, 0.5]];

export function place({ heightAt, world }) {
  const { road } = world, n = road.length;
  /** 도로의 i번째 점(2 m 간격). side가 양수이면 진행 방향의 왼쪽(바다 쪽)이다. */
  const on = (i, side = 0) => {
    const k = Math.floor(i), f = i - k, at = (j) => road[((j % n) + n) % n], a = at(k), b = at(k + 1), p = at(k - 2), q = at(k + 3), l = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
    return { x: a[0] + (b[0] - a[0]) * f - tz * side, z: a[1] + (b[1] - a[1]) * f + tx * side, tx, tz, toRoad: Math.atan2(tz * Math.sign(side || 1), -tx * Math.sign(side || 1)) };
  };
  const nearest = (x, z) => road.reduce((best, p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); return d < best[0] ? [d, i] : best; }, [Infinity, 0]);
  const near = (x, z) => nearest(x, z)[1];
  const buildings = [], items = [], colliders = [], platforms = [], lights = [], smoke = [], camellias = [];
  const build = (type, x, z, heading, scale = 1) => buildings.push({ type, x, z, heading, scale });
  /** (x, z)에서 가장 가까운 길가에, 길을 바라보게 놓는다. */
  const beside = (type, x, z, distance, turn = 0, scale = 1) => { const i = near(x, z), r = road[i], q = on(i), side = Math.sign((x - r[0]) * -q.tz + (z - r[1]) * q.tx) || 1, p = on(i, side * distance); build(type, p.x, p.z, p.toRoad + turn, scale); };
  const item = (type, x, z, heading = 0, extra = {}) => items.push({ type, x, z, heading, ...extra });
  const itemBeside = (type, i, side, turn = 0) => { const p = on(i, side); item(type, p.x, p.z, p.toRoad + turn); };

  // ---------------------------------------------------------------- 건물
  // 초가마을: 올레를 따라 마주 보는 안거리와 밖거리. 큰길가에 카페와 상점이 있다.
  build('orange-cafe', 76, 52, EAST);
  build('stone-shop', 77.5, 31, EAST + 0.04);
  build('angeori', 50, 36, 0.04); build('bakgeori', 48.5, 58, NORTH - 0.05);
  build('angeori', 27, 34, EAST - 0.1); build('bakgeori', 29, 62, NORTH + 0.4);
  build('stone-home', 76, 74, EAST - 0.08); build('orange-store', 53, 78, NORTH + 0.1);
  // 성산마을: 일출봉 아래의 가게와 민박
  beside('inn', 158, -278, 12.6, 0.03); beside('stone-shop', 164, -222, 11.6, -0.05); beside('orange-cafe', 126, -262, 12.6, 0.02); beside('stone-home', 124, -238, 11.8, 0.05);
  beside('inn', 112, -296, 13, -0.04); beside('haenyeo', 124, -352, 12.6, 0.05); beside('stone-home', 92, -330, 12, 0.08); beside('stone-shop', 60, -352, 12, 0);
  // 항구의 창고
  build('shed', 104, -388.5, NORTH + 0.05); build('shed', 160, -386, NORTH - 0.06);
  // 해변 남쪽의 해녀의 집
  build('haenyeo', 128, 113, EAST + 0.2);
  // 들판과 오름길의 외딴집
  beside('orange-store', -36, -318, 13, 0.1); beside('stone-home', -96, -276, 12.4, -0.08); beside('bakgeori', -190, -178, 11.8, 0.06); beside('stone-home', -226, -30, 12, 0);
  beside('orange-store', -122, 194, 13, 0.05); beside('angeori', -30, 238, 12.4, 0.04); beside('stone-home', 6, 230, 12, -0.06);
  // 섭지코지 들머리
  beside('stone-shop', 176, 218, 12, 0); beside('inn', 176, 312, 12.8, 0.05); beside('stone-home', 222, 322, 12, 0);

  // ---------------------------------------------------------------- 돌담과 볼거리
  item('jeongnang', 63.5, 47.5, EAST); item('hareubang', 66.5, 44.6, EAST); item('hareubang', 66.5, 50.6, EAST);
  for (const s of [-1, 1]) { item('hareubang', 157.5, -243 + s * 6.2, WEST); item('hareubang', 105, s * 40 - 5, EAST); }
  item('hareubang', -196.5, 134, EAST - 0.2); item('hareubang', 338, 291, WEST);
  item('bangsatap', 141.5, 106, 0.4); item('bangsatap', 254, 262, 0); item('bangsatap', 84, -140, 0);
  item('bulteok', 141, 88, 2.6); item('taewak-rack', 131.6, 123.4, EAST + 0.2); item('taewak-rack', 120.5, 101.5, EAST + 0.25); item('taewak-rack', 112, -396.5, 0.1);
  item('tangerine-stand', 86.2, 42.5, EAST);
  { const p = near(-60, -314); itemBeside('tangerine-stand', p, 6.4); } { const p = near(-140, 172); itemBeside('tangerine-stand', p, 6.4); } itemBeside('tangerine-stand', near(120, -148), -6.4);
  for (const [x, z, s] of [[62.5, 41, 1.1], [62, 54, 1], [57.5, 45.5, 0.9], [40, 47, 1.15], [36, 50.5, 0.95], [20, 48, 1.05], [66, 62, 1], [66.5, 24, 1.1], [138, -262, 1], [170, -258, 0.9]]) camellias.push([x, z, s]);

  // ---------------------------------------------------------------- 길가의 물건
  const poles = [], wires = [];
  const run = (list, side) => { const from = poles.length; for (const i of list) { const p = on(i, side); poles.push(items.length); item('utility-pole', p.x, p.z, Math.atan2(p.tx, p.tz)); } for (let k = from; k < poles.length - 1; k++) wires.push([poles[k], poles[k + 1]]); };
  const steps = (a, b, gap = 17) => { const from = near(...a), to = near(...b), length = ((to - from) % n + n) % n, count = Math.round(length / gap); return Array.from({ length: count + 1 }, (_, k) => from + (length * k) / count); };
  run(steps([98, 66], [96, -110], 18), -5.8); run(steps([112, -346], [-150, -240], 18), -5.8); run(steps([-160, 156], [40, 251], 18), 5.8);
  for (const z of [-40, -22, -4, 14, 32]) item('lamp-post', 110.6, z, WEST);
  for (const [a, b] of [[[144, -200], [118, -340]], [[60, -366], [-110, -276]], [[-240, -60], [-226, 74]], [[176, 302], [340, 304]], [[270, 244], [130, 160]]]) for (const i of steps(a, b, 15)) { const p = on(i, 5.4); item('lamp-post', p.x, p.z, p.toRoad); }
  for (const x of [92, 114, 152, 166]) item('lamp-post', x, -397.5, NORTH);
  for (const z of [-420, -442]) item('lamp-post', PIER.x + PIER.half - 0.8, z, WEST, { y: PIER.y });
  item('lamp-post', 164, -249.5, WEST); item('lamp-post', 48, 47, 0); item('lamp-post', 34, 47.5, 0); item('lamp-post', 356, 281, 0.5); item('lamp-post', 384, 292, 0.6);
  item('bus-stop', 108.8, 46.5, WEST); { const p = on(near(150, -232), 7); item('bus-stop', p.x, p.z, p.toRoad); }
  for (const [x, z, s] of [[96, -90, 5.4], [128, -160, -5.6], [40, -364, 5.4], [-216, -134, -5.4], [-60, 218, 5.4], [150, 196, 5.4]]) itemBeside('street-sign', near(x, z), s);
  for (const z of [-34, -13, 9.5, 24]) item('flower-box', 111.6, z, EAST);
  for (const [x, z] of [[107.5, -24.5], [108.6, -20.6], [133.6, 128.5], [136, 124]]) item('parasol-table', x, z, x);
  item('drying-rack', 100, -399, 0.08); item('net-pile', 158, -398.6, 0.4); item('net-pile', 88, -392, 1.8); item('crates', 146.5, -398, 0.2); item('crates', 120, -391.5, 1.1);
  // 산책로: 나무 바닥은 z = -98에서 78까지 4 m씩 잇는다.
  for (let z = -98; z <= 78; z += 4) item('boardwalk', 114, z, 0);
  const edge = 116.35;
  for (const z of [-32, -10, 6, 28]) { let x = edge + 0.1; while (x < 118.5 && heightAt(x, z) > heightAt(114, z) - 0.17) x += 0.05; item('stairs-beach', x, z, EAST); }
  const rails = [[-42, -34], [-30, -12], [-8, 4], [8, 26], [30, 36]];
  for (const [a, c] of rails) { for (let z = a + 1; z < c; z += 2) item('rail-post', edge - 0.25, z, EAST); colliders.push(box(edge - 0.25, (a + c) / 2, 0.08, (c - a) / 2)); }

  // ---------------------------------------------------------------- 장애물과 디딜 곳
  const turn = (o, x, z, s = 1) => { const c = Math.cos(o.heading), k = Math.sin(o.heading); return [o.x + (x * c + z * k) * s, o.z + (-x * k + z * c) * s]; };
  const norm = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  for (const o of [...buildings, ...items]) {
    const t = TYPES[o.type], s = o.scale ?? 1;
    for (const c of t.colliders) { const [x, z] = turn(o, c.x, c.z, s); colliders.push(c.type === 'circle' ? disc(x, z, c.r * s) : box(x, z, c.half[0] * s, c.half[1] * s, norm(o.heading + c.angle))); }
    for (const d of t.decks ?? []) { const [x, z] = turn(o, d.x, d.z, s); platforms.push({ x, z, half: d.half.map((v) => v * s), angle: norm(o.heading), y: d.y * s, over: [o.x, o.z], surface: d.surface }); }
    if (o.type !== 'boardwalk') for (const [lx, ly, lz, color] of o.type === 'lamp-post' ? [[...LAMP_LIGHT, '#ffc27c']] : t.lights ?? []) { const [x, z] = turn(o, lx, lz, s); lights.push({ x, z, y: ly * s + (o.y ?? 0), ...(o.y === undefined ? { over: [o.x, o.z] } : {}), color }); }
    for (const [lx, ly, lz] of t.smoke ?? []) { const [x, z] = turn(o, lx, lz, s); smoke.push({ x, z, y: ly * s, over: [o.x, o.z] }); }
  }
  // 안벽과 부두
  { const { x, half, z0, ramp, z1, y } = PIER, parts = 10;
    for (let k = 0; k < parts; k++) platforms.push({ x, z: z0 + ((ramp - z0) * (k + 0.5)) / parts, half: [half - 0.05, (z0 - ramp) / parts / 2 + 0.02], angle: 0, y: QUAY.y + ((y - QUAY.y) * (k + 0.5)) / parts, surface: 'rock' });
    platforms.push({ x, z: (ramp + z1) / 2, half: [half - 0.05, (ramp - z1) / 2], angle: 0, y, surface: 'rock' });
    for (const s of [-1, 1]) colliders.push(box(x + s * (half - 0.15), (z0 + z1) / 2 - 0.3, 0.14, (z0 - z1) / 2 - 0.3));
    colliders.push(box(x, z1 + 0.15, half, 0.14), disc(x, z1 + 1.8, 1.0), box(x - 2, -426, 0.25, 0.4));
    lights.push({ x, z: z1 + 1.8, y: y + 3.05, color: '#ff8a65', beacon: 'red' }); }
  // 꼭대기의 난간
  { const { x0, x1, z0, z1 } = SUMMIT; colliders.push(box((x0 + 6 + x1) / 2, z0 + 0.1, (x1 - x0 - 6) / 2, 0.1), box(x1 - 0.1, (z0 + z1) / 2, 0.1, (z1 - z0) / 2), box((x0 + 9 + x1) / 2, z1 - 0.1, (x1 - x0 - 9) / 2, 0.1)); }
  // 연대: 계단으로 올라간다.
  { const { half, h, steps: count, wide } = BEACON, at = (x, z, hx, hz, y) => { const [px, pz] = turn(BEACON, x, z); platforms.push({ x: px, z: pz, half: [hx, hz], angle: BEACON.heading, y, over: [BEACON.x, BEACON.z], surface: 'rock' }); }, run = 0.34;
    at(0, 0.17, half - 0.05, half + 0.16, h + 0.02);
    for (let i = 0; i < count; i++) at(0, half + 0.3 + run * (count - i - 0.5), wide / 2, run / 2 + 0.01, (h / count) * (i + 1));
    const block = (x, z, hx, hz) => { const [px, pz] = turn(BEACON, x, z); colliders.push(box(px, pz, hx, hz, BEACON.heading)); }, w = half - 0.3;
    block(-w - 0.1, 0, 0.4, half + 0.2); block(w + 0.1, 0, 0.4, half + 0.2); block(0, -w - 0.1, half, 0.4);
    for (const s of [-1, 1]) block(s * (half / 2 + wide / 4 + 0.2), w + 0.15, half / 2 - wide / 4 - 0.1, 0.45); }
  for (const [x, z, s] of turbines) colliders.push(disc(x, z, 2.7 * s));

  const notes = check(TYPES, { buildings, items, nearest, heightAt, spots, pouchSpots });
  const round = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(round) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, q]) => [k, round(q)])) : v);
  const used = new Set(buildings.map(({ type }) => type)), types = Object.fromEntries([...used].map((k) => [k, { half: TYPES[k].half, center: TYPES[k].center, height: TYPES[k].height }]));
  /** 땅을 고르고 나무와 밭을 비울 둥근 자리 */
  const pads = [{ x: 46, z: 48, r: 25 }, { x: BEACON.x, z: BEACON.z, r: 9 }, ...turbines.map(([x, z]) => ({ x, z, r: 6 })), { x: 128, z: 112, r: 8 }];
  return { data: round({ buildings, items, wires, wirePoints: WIRE_POINTS, colliders, platforms, lights, smoke, types, pads, camellias, turbines, fences }), notes };
}
