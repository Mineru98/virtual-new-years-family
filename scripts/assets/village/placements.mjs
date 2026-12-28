/** 마을의 배치를 만든다. 도로를 따라 거리와 방향을 정하고 겹치거나 도로를 막는 것이 없는지 확인한다. */
import { CatmullRomCurve3, Vector3 } from 'three';
import { pouchSpots, roadLoop, spots } from '../../../src/world/layout.ts';
import { BOARDWALK_LAMP, PIER, SLIP, TOWER, bridgeRoad, breakwaterPath, tetrapodPlaces } from './coast.mjs';
import { LAMP_LIGHT, WIRE_POINTS } from './props.mjs';

const EAST = Math.PI / 2, WEST = -Math.PI / 2, TAU = Math.PI * 2;
const box = (x, z, hx, hz, angle = 0) => ({ type: 'box', x, z, half: [hx, hz], angle });
const disc = (x, z, r) => ({ type: 'circle', x, z, r });

/**
 * 종류마다 원점을 기준으로 한 값. 좌표는 모델 좌표이다.
 * half와 center는 터의 크기, colliders는 장애물, decks는 올라설 수 있는 바닥, smoke는 굴뚝 끝, lights는 불빛의 자리이다.
 */
export const TYPES = {
  cafe: { half: [4.3, 4.6], center: [0, 0], height: 6.5, colliders: [box(0, -1.35, 4.26, 3.06), box(-1.4, 4.33, 2.55, 0.06), box(-3.88, 3.1, 0.06, 1.3), box(3.6, 4.33, 0.28, 0.06), box(3.88, 3.1, 0.06, 1.3), disc(-2.75, 3.16, 0.5), disc(-0.35, 3.31, 0.5), disc(0.95, 4.96, 0.3)], decks: [{ x: 0, z: 3.05, half: [3.95, 1.4], y: 0.3, surface: 'wood' }, { x: 2.25, z: 4.65, half: [0.85, 0.22], y: 0.15, surface: 'wood' }], smoke: [[-3.2, 6.45, -3.2]], lights: [[0, 2.2, 2.6, '#ffc98a'], [2.7, 4.7, 0, '#ffc27a']] },
  seafood: { half: [4.6, 3.9], center: [0, -0.1], height: 6.7, colliders: [box(0, -0.75, 4.52, 3.02), box(-2.95, 2.67, 1.45, 0.36), disc(4.05, 2.77, 0.36), disc(-1.1, 3.17, 0.3)], lights: [[-2.95, 1.2, 3.2, '#8fd6d6'], [0.6, 2.1, 3.1, '#ffe2b8']] },
  mart: { half: [3.85, 3.6], center: [0, -0.1], height: 5.2, colliders: [box(0, -0.75, 3.72, 2.62), box(-2.55, 2.37, 0.72, 0.34), box(3.28, 2.17, 0.33, 0.27), box(2.1, 2.97, 0.88, 0.42), box(-1.47, 2.4, 0.3, 0.5)], lights: [[0.35, 2.0, 2.9, '#f4ead8'], [3.28, 1.2, 2.7, '#ffe6c0']] },
  minbak: { half: [4.35, 3.65], center: [0, 0], height: 7, colliders: [box(-0.45, -0.75, 3.72, 2.72), box(3.8, 0.9, 0.52, 1.95), disc(-4.01, 2.94, 0.17), disc(3.11, 2.94, 0.17), disc(3.98 + 0.17, -2.47, 0.16), box(-2.75, 2.9, 0.86, 0.34)], lights: [[0.7, 1.75, 2.3, '#ffc98a']] },
  giwa: { half: [5.15, 4.0], center: [0, -0.2], height: 4.7, colliders: [box(0.2, -1.35, 4.2, 2.55), box(-3.2, 3.55, 1.8, 0.24), box(3.35, 3.55, 1.65, 0.24), box(-4.92, 1.38, 0.24, 2.35), box(3.7, 1.6, 0.86, 0.66), box(4.65, -2.95, 0.26, 0.26)], smoke: [[4.65, 2.05, -2.95]], lights: [[-1, 1.7, 0.6, '#ffc27a']] },
  slate: { half: [4.6, 3.5], center: [0, 0.1], height: 3.7, colliders: [box(0.45, -0.6, 3.62, 2.32), box(-3.75, -1.0, 0.76, 1.52), box(4.19, -1.9, 0.22, 0.22), disc(3.8, 2.7, 0.24), disc(-1.45, 3.1, 0.3), box(-0.15, 2.65, 0.66, 0.2)], smoke: [[4.19, 3.75, -1.9]], lights: [[1.87, 1.7, 1.8, '#ffc98a']] },
  brick: { half: [3.75, 4.05], center: [0, -0.05], height: 7.4, colliders: [box(0, -0.7, 3.56, 3.06), box(-1.7, 3.6, 1.88, 0.15), box(3.1, 3.6, 0.52, 0.16), disc(0.25, 3.6, 0.2), disc(2.75, 3.6, 0.2), box(-3.5, 2.95, 0.14, 0.6), box(0.6, 3.1, 0.06, 0.5, -1.15 + EAST)], smoke: [[-2.45 + 6.2, 3.0, -2.4]], lights: [[2.3, 2.0, 1.9, '#ffc98a']] },
  shed: { half: [3.4, 4.3], center: [0, -0.2], height: 4.1, colliders: [box(0, -0.45, 2.95, 3.65), box(-2.0, 3.6, 0.6, 0.32), disc(2.45, 4.15, 0.3), disc(3.28, -0.25, 0.3)], lights: [[0.35, 1.8, 2.0, '#ffbf73']] },
  'lamp-post': { colliders: [disc(0, 0, 0.18)], lights: [[...LAMP_LIGHT, '#ffc27c']] },
  'utility-pole': { colliders: [disc(0, 0, 0.22)] },
  'street-sign': { colliders: [disc(0, 0, 0.1)] },
  'flower-box': { colliders: [box(0, 0, 0.66, 0.22)] },
  'parasol-table': { colliders: [disc(0, 0, 0.5)] },
  crates: { colliders: [box(0.03, 0, 0.98, 0.3)] },
  'net-pile': { colliders: [disc(0, 0, 0.85)] },
  'drying-rack': { colliders: [box(0, 0, 2.0, 0.45)] },
  'bus-stop': { colliders: [box(0, -0.62, 1.6, 0.14), box(-1.52, 0, 0.1, 0.75), box(1.52, 0, 0.1, 0.75), disc(2.05, 0.8, 0.12)], decks: [{ x: 0, z: 0.12, half: [1.75, 1.02], y: 0.12, surface: 'rock' }], lights: [[0, 2.1, 0, '#ffcd8f']] },
  guardrail: { colliders: [] },
  'rail-post': { colliders: [] },
  'stairs-beach': { colliders: [] },
  'hay-bale': { colliders: [disc(0, 0, 0.6)] },
  boardwalk: { colliders: [], decks: [{ x: 0, z: 0, half: [1.2, 2], y: 0.06, surface: 'wood' }], lights: [[...BOARDWALK_LAMP, '#ffc27c']] },
};

export function place(terrain) {
  const road = terrain?.road ?? (() => { const c = new CatmullRomCurve3(roadLoop.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal'), n = Math.round(c.getLength() / 2); return Array.from({ length: n }, (_, i) => { const p = c.getPointAt(i / n); return [p.x, p.z, 4, 0]; }); })();
  const n = road.length, heightAt = terrain?.heightAt ?? (() => 3);
  /** 도로의 i번째 점(2 m 간격)과 진행 방향. 소수도 된다. side가 양수이면 바다와 항구 쪽이다. */
  const on = (i, side = 0) => {
    const k = Math.floor(i), f = i - k, a = road[((k % n) + n) % n], b = road[(((k + 1) % n) + n) % n], p = road[(((k - 2) % n) + n) % n], q = road[(((k + 3) % n) + n) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
    return { x: a[0] + (b[0] - a[0]) * f - tz * side, z: a[1] + (b[1] - a[1]) * f + tx * side, tx, tz, toRoad: Math.atan2(tz * Math.sign(side || 1), -tx * Math.sign(side || 1)) };
  };
  const nearest = (x, z) => road.reduce((best, p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); return d < best[0] ? [d, i] : best; }, [Infinity, 0]);

  const buildings = [], items = [];
  const build = (type, x, z, heading, scale = 1) => buildings.push({ type, x, z, heading, scale });
  /** 도로에서 distance만큼 떨어져 길을 바라보게 놓는다. */
  const beside = (type, i, side, turn = 0, scale = 1) => { const p = on(i, side); build(type, p.x, p.z, p.toRoad + turn, scale); };
  const item = (type, x, z, heading = 0, extra = {}) => items.push({ type, x, z, heading, ...extra });
  const itemBeside = (type, i, side, turn = 0) => { const p = on(i, side); item(type, p.x, p.z, p.toRoad + turn); };

  // ---------------------------------------------------------------- 건물
  // 안쪽 길가: 바다와 해를 바라보는 가게와 집
  beside('giwa', 83, -13.5, 0.06);
  beside('mart', 94, -11.3, -0.05);
  beside('slate', 102.2, -12.4, 0.09);
  beside('cafe', 110.6, -12.6, -0.03);
  beside('seafood', 119, -12.2, 0.02);
  beside('minbak', 127.1, -12.4, 0.05);
  beside('brick', 134.9, -12.8, -0.06);
  // 골목 안쪽 둘째 줄
  beside('brick', 97.4, -27.5, 0.1);
  beside('slate', 106.8, -28.5, -0.14);
  beside('giwa', 116.4, -29.5, 0.08);
  beside('slate', 130.6, -28.8, 0.2);
  // 항구 옆 창고
  build('shed', 121.5, -289.5, EAST + 0.04);
  build('shed', 122.6, -299.6, EAST - 0.07);
  build('shed', 122.4, -198.6, EAST - 0.45, 0.94);
  // 북쪽 언덕길: 남쪽을 바라보는 집들
  beside('brick', 156.5, 13.6, 0.08);
  beside('slate', 163.8, 13.0, -0.1);
  beside('giwa', 174, 14.6, 0.05);
  beside('slate', 191, 13.4, 0.12);
  beside('brick', 199.5, 13.4, -0.05);
  beside('slate', 220, 13.2, 0.04);
  beside('slate', 166.5, -13.6, -0.12);
  beside('shed', 178.5, -12.6, 0.06, 0.95);
  beside('giwa', 205, -14.2, -0.05);
  // 갈대밭과 솔숲 가의 외딴집
  build('giwa', 62, 124, -2.2);
  build('slate', 78, 106, -2.55);

  // ---------------------------------------------------------------- 길가의 물건
  const POLE_SIDE = -5.6;
  const poles = [];
  const pole = (i, side = POLE_SIDE) => { const p = on(i, side); poles.push(items.length); item('utility-pole', p.x, p.z, Math.atan2(p.tx, p.tz)); };
  const wires = [];
  const run = (list, side) => { const from = poles.length; for (const i of list) pole(i, side); for (let k = from; k < poles.length - 1; k++) wires.push([poles[k], poles[k + 1]]); };
  run([-31, -14, 3, 20, 37, 54, 72, 89, 106.4, 122.7, 139.5, 155, 171.5, 187, 212.5, 229, 246], POLE_SIDE);
  const reed = nearest(-60, 213)[1];
  run([reed, reed + 16, reed + 34, reed + 66, reed + 83, reed + 100, reed + 117], 5.6);

  const inwards = (i) => { const p = on(i, 5.3); item('lamp-post', p.x, p.z, p.toRoad); };
  for (const z of [-40, -22, -4, 14, 32]) item('lamp-post', 110.9, z, WEST);
  for (const i of [75, 88, 99.5, 122, 133, 145, 158, 171, 186, 201, 217]) inwards(i);
  for (const z of [-308, -283, -254, -231, -207]) item('lamp-post', 135.6, z, WEST);
  for (const [x, z, h] of [[347, 291.5, 1.2], [374, 283, 2.6], [386, 289, 0.6], [330.5, 246.5, 0.4]]) item('lamp-post', x, z, h);
  for (const x of [156.2, 174.5, 192.8]) item('lamp-post', x, PIER.z - PIER.half + 0.75, 0, { y: PIER.y });
  for (const i of [5, 11, 17, 23, 29]) { const p = breakwaterPath[i]; item('lamp-post', p.x + p.tz * 0.85, p.z - p.tx * 0.85, Math.atan2(-p.tz, p.tx), { y: 2.4 }); }

  itemBeside('street-sign', 67, 5.4); itemBeside('street-sign', 149, -5.6); itemBeside('street-sign', 20, 5.4); itemBeside('street-sign', reed + 26, -5.4);
  { const p = nearest(300, 324)[1]; itemBeside('street-sign', p, -5.4); }
  { const p = on(114.5, 7.0); item('bus-stop', p.x, p.z, p.toRoad); }
  item('bus-stop', 109.2, 46.5, WEST);

  for (const [i, side] of [[106.2, -8.2], [115, -8.4], [130, -8.4], [90.6, -8.6]]) itemBeside('flower-box', i, side);
  for (const z of [-34, -13, 9.5, 24]) item('flower-box', 111.6, z, EAST);
  item('parasol-table', 107.5, -24.5); item('parasol-table', 108.6, -20.6, 0.6);
  for (const [i, side] of [[117.2, 8.2], [120.4, 8.6]]) { const p = on(i, side); item('parasol-table', p.x, p.z, i); }

  // 항구 마당
  item('drying-rack', 127.5, -218.5, EAST + 0.08); item('drying-rack', 127.9, -223.6, EAST - 0.04); item('drying-rack', 124.6, -228.4, EAST + 0.3); item('drying-rack', 131.4, -315.5, 0.2);
  item('net-pile', 132.6, -279.6, 0.4); item('net-pile', 128.4, -304.4, 1.8); item('net-pile', 133.4, -259, 2.6); item('net-pile', 132.4, -203.2, 0.9);
  item('crates', 134.6, -261.8, EAST + 0.1); item('crates', 134.8, -285.6, WEST + 0.2); item('crates', 129.2, -294.6, 1.1); item('crates', 130.2, -209.4, -0.4);

  // 산책로: 나무 바닥은 z = -100에서 80까지 4 m씩 잇는다.
  for (let z = -98; z <= 78; z += 4) item('boardwalk', 114, z, 0);
  const steps = [-32, -10, 6, 28], edge = 116.35;
  // 산책로가 끝나고 모래 언덕이 내려가기 시작하는 곳을 찾는다.
  for (const z of steps) { let x = edge + 0.1; while (x < 118.5 && heightAt(x, z) > heightAt(114, z) - 0.17) x += 0.05; item('stairs-beach', x, z, EAST); }
  const rails = [[-42, -34], [-30, -12], [-8, 4], [8, 26], [30, 36]];
  for (const [a, c] of rails) for (let z = a + 1; z < c; z += 2) item('rail-post', edge - 0.25, z, EAST);

  // 곶의 가드레일: 땅이 떨어지는 바깥쪽에만 세우고, 그네와 등대로 가는 길은 비워 둔다.
  const guard = [];
  for (let i = 0; i < n; i++) {
    const [x, z, y] = road[i];
    if (!(z > 230 && x > 180)) continue;
    const far = [9, 13, 18].map((d) => { const q = on(i, d); return heightAt(q.x, q.z) - y; });
    const open = [[322, 244, 10], [366, 282, 9], [384, 262, 12]].some(([a, c, r]) => Math.hypot(x - a, z - c) < r);
    if (terrain && Math.min(...far) > -0.55 || open) { guard.push(null); continue; }
    guard.push(i);
  }
  const runs = [[]];
  for (const i of guard) { if (i === null || (runs.at(-1).length && i !== runs.at(-1).at(-1) + 1)) runs.push([]); if (i !== null) runs.at(-1).push(i); }
  const railRuns = runs.filter((r) => r.length >= 5);
  for (const r of railRuns) for (const i of r) { const p = on(i, 4.95); item('guardrail', p.x, p.z, p.toRoad); }

  // 겨울 논의 볏짚 뭉치
  for (const [x, z, h] of [[47, 141, 0.3], [49.5, 143.4, 1.2], [44.6, 145.2, 2.2], [52.8, 139.6, 0.1], [56.5, 147.5, 1.9], [40.8, 139.2, 0.8]]) item('hay-bale', x, z, h);

  // ---------------------------------------------------------------- 장애물과 디딜 곳
  const colliders = [], platforms = [], lights = [], smoke = [];
  const turn = (o, x, z, s = 1) => { const c = Math.cos(o.heading), k = Math.sin(o.heading); return [o.x + (x * c + z * k) * s, o.z + (-x * k + z * c) * s]; };
  const norm = (a) => { const v = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; return v; };
  for (const o of [...buildings, ...items]) {
    const t = TYPES[o.type], s = o.scale ?? 1;
    for (const c of t.colliders) { const [x, z] = turn(o, c.x, c.z, s); colliders.push(c.type === 'circle' ? { type: 'circle', x, z, r: c.r * s } : { type: 'box', x, z, half: c.half.map((v) => v * s), angle: norm(o.heading + c.angle) }); }
    for (const d of t.decks ?? []) { const [x, z] = turn(o, d.x, d.z, s); platforms.push({ x, z, half: d.half.map((v) => v * s), angle: norm(o.heading), y: d.y * s, over: [o.x, o.z], surface: d.surface }); }
    if (o.type !== 'boardwalk') for (const [lx, ly, lz, color] of t.lights ?? []) { const [x, z] = turn(o, lx, lz, s); lights.push({ x, z, y: ly * s + (o.y ?? 0), ...(o.y === undefined ? { over: [o.x, o.z] } : {}), color }); }
    for (const [lx, ly, lz] of t.smoke ?? []) { const [x, z] = turn(o, lx, lz, s); smoke.push({ x, z, y: ly * s, over: [o.x, o.z] }); }
  }
  // 이어진 난간은 하나의 긴 상자로 막는다.
  for (const [a, c] of rails) colliders.push(box(edge - 0.25, (a + c) / 2, 0.08, (c - a) / 2));
  for (const r of railRuns) for (let k = 0; k < r.length - 1; k += 3) { const a = on(r[k], 4.95), c = on(r[Math.min(r.length - 1, k + 3)], 4.95); colliders.push(box((a.x + c.x) / 2, (a.z + c.z) / 2, Math.hypot(c.x - a.x, c.z - a.z) / 2 + 0.5, 0.1, Math.atan2(-(c.z - a.z), c.x - a.x))); }
  // 부두
  const { x0, ramp, x1, z, half, y } = PIER;
  for (let k = 0; k < 12; k++) platforms.push({ x: x0 - 0.4 + ((ramp - x0 + 0.4) * (k + 0.5)) / 12, z, half: [(ramp - x0 + 0.4) / 24 + 0.02, half - 0.05], angle: 0, y: 2.42 + ((y - 2.42) * (k + 0.5)) / 12, surface: 'rock' });
  platforms.push({ x: (ramp + x1) / 2, z, half: [(x1 - ramp) / 2, half - 0.05], angle: 0, y, surface: 'rock' });
  for (const s of [-1, 1]) colliders.push(box((x0 + 0.6 + x1) / 2, z + s * (half - 0.15), (x1 - x0 - 0.6) / 2, 0.14));
  colliders.push(box(x1 - 0.15, z, 0.14, half), disc(x1 - 1.7, z, 1.0), box(166.4, z - 2.08, 0.65, 0.25), disc(160, z - half + 0.35, 0.3), disc(188, z + half - 0.35, 0.3));
  // 방파제
  breakwaterPath.slice(0, -1).forEach((p, i) => {
    const q = breakwaterPath[i + 1], cx = (p.x + q.x) / 2, cz = (p.z + q.z) / 2, l = Math.hypot(q.x - p.x, q.z - p.z), tx = (q.x - p.x) / l, tz = (q.z - p.z) / l, angle = Math.atan2(-tz, tx), out = (o) => [cx + tz * o, cz - tx * o];
    const [mx, mz] = out(-0.4); platforms.push({ x: mx, z: mz, half: [l / 2 + 0.25, 1.75], angle, y: 2.4, surface: 'rock' });
    if (i > 0) { const [ax, az] = out(1.85); colliders.push(box(ax, az, l / 2 + 0.2, 0.45, angle)); const [ex, ez] = out(-2.25); colliders.push(box(ex, ez, l / 2 + 0.2, 0.12, angle)); }
  });
  const e = breakwaterPath.at(-1), head = [e.x + e.tx * 2.1 + e.tz * 0.3, e.z + e.tz * 2.1 - e.tx * 0.3], ha = Math.atan2(-e.tz, e.tx);
  platforms.push({ x: head[0], z: head[1], half: [4.2, 3.0], angle: ha, y: 2.41, surface: 'rock' }, { x: head[0], z: head[1], half: [3.0, 4.2], angle: ha, y: 2.41, surface: 'rock' });
  colliders.push(disc(head[0], head[1], 2.05));
  for (let k = 0; k < 14; k++) { const a = ha + 1.0 + (k / 13) * 4.6, lx = -Math.cos(a - ha), lz = Math.sin(a - ha), c = Math.cos(ha), s = Math.sin(ha); if (lx > -0.86) colliders.push(disc(head[0] + (lx * c + lz * s) * 4.75, head[1] + (-lx * s + lz * c) * 4.75, 0.55)); }
  lights.push({ x: head[0], z: head[1], y: 2.4 + TOWER.light - 0.2, color: '#ff7a55', beacon: 'red' }, { x: x1 - 1.7, z, y: y + 3.05, color: '#8fe0b0', beacon: 'green' });
  // 배 올리는 비탈: 물가까지 내려갈 수 있다. 양옆 벽은 막는다.
  for (const s of [-1, 1]) colliders.push(box((SLIP.x0 + SLIP.x1) / 2, SLIP.z + s * (SLIP.half + 0.18), (SLIP.x1 - SLIP.x0) / 2, 0.2));
  colliders.push(box(SLIP.x0 - 3.4, SLIP.z, 0.7, 1.0));
  for (let k = 0; k < 16; k++) { const y1 = SLIP.top + ((SLIP.low - SLIP.top) * (k + 0.5)) / 24, w = (SLIP.x1 - SLIP.x0) / 24; platforms.push({ x: SLIP.x0 + w * (k + 0.5), z: SLIP.z, half: [w / 2 + 0.02, SLIP.half], angle: 0, y: y1, surface: y1 < 0.5 ? 'wet' : 'rock' }); }
  // 다리 난간
  const bp = bridgeRoad(terrain?.road, roadLoop);
  for (const s of [-1, 1]) for (let i = 0; i < bp.length - 1; i += 4) { const a = bp[i], c = bp[Math.min(bp.length - 1, i + 4)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.1) continue; const tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l; colliders.push(box((a[0] + c[0]) / 2 + tz * s * 3.95, (a[1] + c[1]) / 2 - tx * s * 3.95, l / 2 + 0.1, 0.2, Math.atan2(-tz, tx))); }

  const notes = check({ buildings, items, road, nearest, heightAt });
  const round = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(round) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, q]) => [k, round(q)])) : v);
  const types = Object.fromEntries(Object.entries(TYPES).map(([k, { half: h, center, height }]) => [k, h ? { half: h, center, height } : null]).filter(([, v]) => v));
  return { data: round({ buildings, items, tetrapods: tetrapodPlaces(), wires, wirePoints: WIRE_POINTS, colliders, platforms, lights, smoke, types }), notes };
}

/** 겹침, 도로와의 거리, 터의 기울기, 놀거리 자리를 확인한다. */
function check({ buildings, items, nearest, heightAt }) {
  const notes = [], corners = (b, grow = 0) => { const t = TYPES[b.type], s = b.scale ?? 1, c = Math.cos(b.heading), k = Math.sin(b.heading); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = (t.center[0] + u * (t.half[0] + grow)) * s, z = (t.center[1] + v * (t.half[1] + grow)) * s; return [b.x + x * c + z * k, b.z - x * k + z * c]; }); };
  const apart = (A, B) => [A, B].some((P) => P.some((p, i) => { const q = P[(i + 1) % 4], ax = q[1] - p[1], az = p[0] - q[0], f = (M) => M.map(([x, z]) => x * ax + z * az), a = f(A), b = f(B); return Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a); }));
  const inside = (b, x, z, grow) => { const t = TYPES[b.type], c = Math.cos(b.heading), k = Math.sin(b.heading), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * k - t.center[0], lz = dx * k + dz * c - t.center[1]; return Math.abs(lx) < t.half[0] + grow && Math.abs(lz) < t.half[1] + grow; };
  buildings.forEach((b, i) => {
    const P = corners(b), name = `${b.type}#${i} (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`;
    buildings.slice(i + 1).forEach((o, j) => { if (!apart(corners(b, 0.7), corners(o, 0.7))) notes.push(`${name}와 ${o.type}#${i + 1 + j}가 가깝다`); });
    const edge = Math.min(...P.map(([x, z], k) => { const q = P[(k + 1) % 4]; return Math.min(...[0, 0.25, 0.5, 0.75].map((t) => nearest(x + (q[0] - x) * t, z + (q[1] - z) * t)[0])); }));
    if (edge < 6) notes.push(`${name} 도로 중심에서 ${edge.toFixed(1)} m`);
    const h = P.map(([x, z]) => heightAt(x, z)), rough = Math.max(...h) - Math.min(...h);
    if (rough > 2.2) notes.push(`${name} 터의 높이 차 ${rough.toFixed(1)} m`);
    if (Math.min(...h) < 1.2) notes.push(`${name} 물가 ${Math.min(...h).toFixed(1)} m`);
    for (const s of [...Object.entries(spots), ...pouchSpots.map((p, k) => [`복주머니${k + 1}`, p])]) if (inside(b, s[1].x, s[1].z, 2)) notes.push(`${name}가 ${s[0]}을 막는다`);
    items.forEach((o) => { if (inside(b, o.x, o.z, o.type === 'flower-box' ? -0.1 : 0.25)) notes.push(`${name} 안에 ${o.type} (${o.x.toFixed(0)}, ${o.z.toFixed(0)})`); });
  });
  items.forEach((o) => {
    const d = nearest(o.x, o.z)[0];
    if (d < 4.7 && !['boardwalk'].includes(o.type) && o.y === undefined) notes.push(`${o.type} (${o.x.toFixed(0)}, ${o.z.toFixed(0)}) 도로 중심에서 ${d.toFixed(1)} m`);
    if (o.y === undefined && heightAt(o.x, o.z) < 0.4) notes.push(`${o.type} (${o.x.toFixed(0)}, ${o.z.toFixed(0)}) 물속`);
    if (!['boardwalk', 'rail-post'].includes(o.type)) for (const [k, s] of Object.entries(spots)) if (Math.hypot(s.x - o.x, s.z - o.z) < 2.4) notes.push(`${o.type}가 ${k}과 가깝다`);
  });
  return notes;
}
