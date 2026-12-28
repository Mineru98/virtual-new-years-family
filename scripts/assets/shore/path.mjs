/**
 * 광안리 산책로의 좌표계. s는 해변 도로를 따라 북쪽(-)에서 남쪽(+)으로 잰 길이(m)이고 z = 0에서 0이다.
 * d는 도로 중심에서 바다 쪽으로 잰 거리(m)이다.
 */
import { gwangalli as map } from '../../../src/world/maps/gwangalli.ts';
import { spline } from '../../world/field.mjs';

export { map };
export const spots = map.spots;

/** 산책로의 단면. 도로 중심에서 바다 쪽으로 잰 거리(m) */
export const D = {
  /** 도시가 만드는 보도의 끝이자 산책로의 시작 */
  land: 5.8,
  /** 화단과 현수기가 서는 줄 */
  plant: 7.6,
  /** 물결무늬가 지나가는 넓은 길 */
  walk: [9.6, 15.6],
  /** 벤치와 가로등이 서는 줄 */
  edge: 16.4,
  /** 돌바닥이 끝나고 나무 마루가 시작하는 곳 */
  stone: 17.05,
  /** 맨 위 마루의 끝. 여기서부터 모래까지 앉는 단이 내려간다. 지형의 비탈(18..23.2)이 단 밑에 숨도록 조금 앞으로 내밀었다. */
  sea: 18.7,
};
export const LEVEL = 5;

const road = spline(map.road, 2, true);

/** 도로의 해변 구간을 북쪽에서 남쪽으로 다시 늘어놓고 길이를 잰다. */
const line = (() => {
  const n = road.length;
  const near = (x, z) => road.reduce((best, p, i) => { const e = Math.hypot(p[0] - x, p[1] - z); return e < best[0] ? [e, i] : best; }, [Infinity, 0])[1];
  const from = near(130, -266), to = near(134, 270), out = [];
  // map.road는 남쪽에서 북쪽으로 해변을 지난다.
  for (let i = from; ; i = (i - 1 + n) % n) { out.push(road[i]); if (i === to) break; }
  let s = 0;
  const list = out.map(([x, z, y], i) => { if (i) s += Math.hypot(x - out[i - 1][0], z - out[i - 1][1]); return { x, z, y, s }; });
  const k = list.findIndex((p) => p.z > 0), a = list[k - 1], b = list[k], zero = a.s + ((0 - a.z) / (b.z - a.z)) * (b.s - a.s);
  for (const p of list) p.s -= zero;
  return list;
})();

/** 길이 s에서의 도로 중심과 진행 방향(tx, tz), 바다 방향(nx, nz) */
export function frame(s) {
  let lo = 0, hi = line.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m].s <= s) lo = m; else hi = m; }
  const at = (i) => line[Math.max(0, Math.min(line.length - 1, i))];
  const a = at(lo), b = at(lo + 1), t = (s - a.s) / (b.s - a.s || 1);
  const dir = (i) => { const p = at(i - 1), q = at(i + 1), l = Math.hypot(q.x - p.x, q.z - p.z); return [(q.x - p.x) / l, (q.z - p.z) / l]; };
  const [ax, az] = dir(lo), [bx, bz] = dir(lo + 1), x = ax + (bx - ax) * t, z = az + (bz - az) * t, l = Math.hypot(x, z);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, tx: x / l, tz: z / l, nx: z / l, nz: -x / l };
}
/** 산책로 좌표를 월드 좌표로 바꾼다. sea는 바다를 바라보는 방향(heading)이다. */
export function at(s, d) {
  const f = frame(s);
  return { x: f.x + f.nx * d, z: f.z + f.nz * d, sea: Math.atan2(f.nx, f.nz), f };
}
/** 월드 좌표에 가장 가까운 산책로 좌표 */
export function locate(x, z) {
  let best = [Infinity, 0];
  for (const p of line) { const e = Math.hypot(p.x - x, p.z - z); if (e < best[0]) best = [e, p.s]; }
  let s = best[1];
  for (let i = 0; i < 6; i++) { const f = frame(s); s += (x - f.x) * f.tx + (z - f.z) * f.tz; }
  const f = frame(s);
  return { s, d: (x - f.x) * f.nx + (z - f.z) * f.nz };
}
/** 산책로가 시작하고 끝나는 길이 */
export const NORTH = locate(84, -190).s;
export const SOUTH = locate(92, 194).s;
