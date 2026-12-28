/**
 * 광안리 시가지의 배치. 해변 도로를 따라 잰 길이 s(남쪽 -, 북쪽 +)와 도로 중심에서 내륙 쪽으로 잰 거리 d로 자리를 정한다.
 * 건물의 방향은 캐릭터의 heading과 같다: 0이면 +z, 바다(+x)를 보면 π/2
 */
import { random } from '../kit.mjs';
import { spline } from '../../world/field.mjs';
import { gwangalli as map } from '../../../src/world/maps/gwangalli.ts';

const rand = random(20270102);
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (a, b) => a + rand() * (b - a);
const r2 = (v) => Math.round(v * 100) / 100;
const { spots } = map;

// ───── 도로를 따라가는 좌표 ─────
const road = spline(map.road, 2, true);
const nearest = (x, z) => road.reduce((best, p, i) => { const e = Math.hypot(p[0] - x, p[1] - z); return e < best[0] ? [e, i] : best; }, [Infinity, 0])[1];
const line = (() => {
  // map.road는 남쪽에서 북쪽으로 해변을 지난다.
  const from = nearest(396, 409), to = nearest(372, -412), out = [];
  let s = 0;
  for (let i = from; ; i = (i + 1) % road.length) {
    const [x, z] = road[i];
    if (out.length) s += Math.hypot(x - out.at(-1).x, z - out.at(-1).z);
    out.push({ x, z, s });
    if (i === to) break;
  }
  const k = out.findIndex((p) => p.z < 0), zero = out[k].s;
  for (const p of out) p.s -= zero;
  return out;
})();
export function frame(s) {
  let lo = 0, hi = line.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m].s <= s) lo = m; else hi = m; }
  const a = line[lo], b = line[hi], t = (s - a.s) / (b.s - a.s);
  const p = line[Math.max(0, lo - 2)], q = line[Math.min(line.length - 1, hi + 2)], l = Math.hypot(q.x - p.x, q.z - p.z);
  const tx = (q.x - p.x) / l, tz = (q.z - p.z) / l;
  // 북쪽으로 갈 때 왼쪽이 내륙이다.
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx, tz, nx: tz, nz: -tx };
}
export const at = (s, d) => { const f = frame(s); return [f.x + f.nx * d, f.z + f.nz * d]; };
const locate = (x, z) => line.reduce((best, p) => { const e = Math.hypot(p.x - x, p.z - z); return e < best[0] ? [e, p.s] : best; }, [Infinity, 0])[1];
/** d만큼 들어간 곳에서 s가 1 늘어날 때의 실제 길이 */
const spread = (s, d) => { const a = at(s - 1.5, d), b = at(s + 1.5, d); return Math.hypot(b[0] - a[0], b[1] - a[1]) / 3; };
const headingAt = (s) => { const f = frame(s); return Math.atan2(-f.nx, -f.nz); };
/** 도로에서 산 쪽에 있는지 */
const inland = (x, z) => { const f = frame(locate(x, z)); return (x - f.x) * f.nx + (z - f.z) * f.nz > 0; };
const roadGap = (x, z) => Math.min(...road.map((p) => Math.hypot(p[0] - x, p[1] - z)));

// ───── 겹치지 않게 놓기 ─────
const placed = [];
const corners = ({ x, z, hx, hz, a }, grow = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => { const u = i * (hx + grow), v = k * (hz + grow); return [x + u * Math.cos(a) + v * Math.sin(a), z - u * Math.sin(a) + v * Math.cos(a)]; });
const overlaps = (p, q, gap) => {
  if (Math.hypot(p.x - q.x, p.z - q.z) > Math.hypot(p.hx, p.hz) + Math.hypot(q.hx, q.hz) + gap) return false;
  const A = corners(p, gap / 2), B = corners(q, gap / 2);
  for (const a of [p.a, q.a]) for (const [nx, nz] of [[Math.cos(a), -Math.sin(a)], [Math.sin(a), Math.cos(a)]]) {
    const span = (list) => { const v = list.map(([x, z]) => x * nx + z * nz); return [Math.min(...v), Math.max(...v)]; };
    const [a0, a1] = span(A), [b0, b1] = span(B);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
};
/** 상자의 바깥까지의 거리 */
const outside = ({ x, z, hx, hz, a }, px, pz) => {
  const dx = px - x, dz = pz - z, lx = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - hx, lz = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - hz;
  return Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
};
/** 새해 종각에서 다리를 바라보는 시야와, 종각으로 오르는 길 */
const bell = spots.bell;
const stairs = spline([[97, 221], [90, 229], [82.6, 238.4], [80.2, 247.2], [75, 254.2], [67.9, 258.6]], 2);
const seen = (b) => corners(b).concat([[b.x, b.z]]).some(([x, z]) => { const dx = x - bell.x, dz = z - bell.z, a = Math.atan2(dz, dx); return dx > 0 && a > -1.14 && a < 0.36; });
function blocked(b, land, { slope = 3.2, low = 3, high = 80, road: keep = 9.2 } = {}) {
  for (const s of Object.values(spots)) if (outside(b, s.x, s.z) < 12) return true;
  for (const p of map.pouches) if (outside(b, p.x, p.z) < 3.5) return true;
  if (outside(b, bell.x, bell.z) < 34 || stairs.some(([x, z]) => outside(b, x, z) < 4) || seen(b)) return true;
  if (Math.max(Math.abs(b.x), Math.abs(b.z)) > 505) return true;
  const ring = corners(b), y = ring.map(([x, z]) => land.heightAt(x, z));
  if (Math.max(...y) - Math.min(...y) > slope || Math.min(...y) < low || Math.max(...y) > high) return true;
  return [...ring, [b.x, b.z], ...ring.map(([x, z], i) => [(x + ring[(i + 1) % 4][0]) / 2, (z + ring[(i + 1) % 4][1]) / 2])].some(([x, z]) => roadGap(x, z) < keep);
}
const fits = (b, gap = 1) => !placed.some((q) => overlaps(b, q, gap));

// ───── 해변 도로에 면한 첫째 줄 ─────
/** [종류, 폭, 층수, 깊이, 가게들, 덧붙임]. '|'은 골목이고 남쪽에서 북쪽으로 늘어놓는다. */
const FRONT = [
  ['cafe', 12, 4, 13, ['cafe:카페']],
  ['food', 13, 6, 14, ['seafood:조개구이', 'diner:해물칼국수']],
  ['hotel', 16, 14, 15, ['lobby:호텔', 'cafe:커피'], { roof: '바다전망' }],
  '|',
  ['old', 10, 3, 12, ['flower:사진관']],
  ['stay', 11, 9, 13, ['mart:마트'], { tall: '민박' }],
  ['mixed', 15, 8, 14, ['diner:돼지국밥', 'bakery:빵집'], { tall: '치과의원' }],
  ['cafe', 14, 4, 14, ['cafe:카페']],
  '|',
  ['tower', 14, 18, 15, ['mart:마트', 'cafe:커피']],
  ['food', 13, 7, 14, ['seafood:횟집', 'diner:대구탕'], { tall: '노래방' }],
  ['old', 9, 4, 12, ['flower:꽃집']],
  ['hotel', 18, 11, 15, ['lobby:호텔', 'bakery:빵집'], { roof: '호텔' }],
  '|',
  ['food', 16, 8, 14, ['diner:해장국', 'seafood:물회', 'lounge:노래방'], { tall: '횟집' }],
  ['cafe', 12, 3, 13, ['cafe:카페']],
  ['stay', 12, 10, 13, ['bakery:아이스크림', 'mart:약국'], { tall: '게스트하우스' }],
  ['mixed', 14, 12, 14, ['cafe:커피', 'flower:서점'], { tall: '학원' }],
  '|',
  ['cafe', 15, 5, 14, ['cafe:카페', 'bakery:빵집'], { roof: '루프탑' }],
  ['hotel', 20, 19, 16, ['lobby:호텔', 'cafe:커피', 'lounge:루프탑'], { roof: '바다호텔' }],
  ['food', 13, 6, 14, ['seafood:횟집', 'diner:밀면'], { tall: '해물칼국수' }],
  '|',
  ['old', 10, 4, 12, ['mart:문구', 'flower:사진관']],
  ['mixed', 15, 9, 14, ['diner:만두', 'cafe:커피'], { tall: '노래방' }],
  ['cafe', 12, 5, 13, ['cafe:카페']],
  ['tower', 13, 20, 15, ['mart:마트', 'bakery:아이스크림']],
  '|',
  ['food', 15, 7, 14, ['seafood:조개구이', 'diner:곰장어', 'diner:떡볶이'], { tall: '조개구이' }],
  ['stay', 11, 8, 13, ['lobby:민박'], { tall: '바다전망' }],
  ['cafe', 13, 3, 13, ['cafe:카페']],
  '|',
  ['hotel', 17, 13, 15, ['lobby:호텔', 'bakery:빵집'], { roof: '바다전망' }],
  ['mixed', 14, 7, 14, ['mart:약국', 'diner:우동'], { tall: '의원' }],
  ['food', 12, 5, 13, ['seafood:횟집', 'diner:물회']],
  '|',
  // 민락동 횟집 거리
  ['food', 22, 10, 16, ['seafood:횟집', 'seafood:생선구이', 'seafood:횟집', 'seafood:물회'], { roof: '민락횟집', tall: '횟집' }],
  ['old', 10, 3, 12, ['diner:대구탕']],
  ['food', 14, 5, 13, ['seafood:조개구이', 'diner:해장국'], { tall: '횟집' }],
  ['stay', 12, 7, 13, ['mart:마트'], { tall: '민박' }],
  '|',
  ['food', 15, 6, 14, ['seafood:횟집', 'seafood:곰장어'], { tall: '생선구이' }],
  ['mixed', 14, 10, 14, ['cafe:커피', 'mart:약국']],
  ['cafe', 12, 4, 13, ['cafe:카페']],
  ['food', 14, 5, 13, ['diner:돼지국밥', 'seafood:횟집']],
];
const FACE = 9.5;
const STREET = 6.6;

/** 뒤쪽 줄 [시작하는 d, 깊이, 바라보는 쪽(1은 바다, -1은 산), 층수의 범위] */
const ROWS = [
  [32.5, 13, 1, [3, 9]], [47.5, 13, -1, [4, 13]], [68, 14, 1, [4, 15]], [84, 13, -1, [4, 12]], [105, 14, 1, [3, 11]], [121, 13, -1, [3, 9]],
];
const MID = ['mixed', 'stay', 'old', 'food', 'villa', 'villa', 'tower'];
const SHOPS = ['cafe:카페', 'diner:분식', 'diner:치킨', 'lobby:세탁소', 'flower:미용실', 'lobby:부동산', 'diner:식당', 'mart:마트', 'lounge:노래방', 'flower:안경', 'bakery:빵집', 'diner:돼지국밥', 'seafood:횟집', 'lobby:학원', 'flower:꽃집', 'diner:밀면'];

export function layout(land) {
  const out = { front: [], mid: [], blocks: [], houses: [], towers: [], far: [], lanes: [], lamps: [], trees: [], crosswalks: [], signals: [], cars: [], poles: [], boxes: [], stops: [], yard: [] };
  const start = locate(86, 192);
  let s = start;
  const streets = [];
  for (const item of FRONT) {
    if (item === '|') {
      streets.push(s + STREET / 2);
      s += STREET + 0.4;
      continue;
    }
    const [style, w, floors, d, shops, more = {}] = item;
    const mid = s + w / 2, a = headingAt(mid), [x, z] = at(mid, FACE + d / 2);
    const b = { x, z, hx: w / 2, hz: d / 2, a };
    placed.push(b);
    out.front.push({ ...b, style, floors, shops, ...more, s: mid });
    s += w + (rand() < 0.4 ? 0.35 : between(0.6, 1.3));
  }
  const end = s;
  streets.unshift(start - STREET / 2 - 0.4);
  streets.push(end + STREET / 2);

  // 뒤쪽 줄: 골목 사이의 칸을 채운다.
  for (const [r, [d0, depth, face, [low, high]]] of ROWS.entries()) {
    for (let k = 0; k < streets.length - 1; k++) {
      const scale = spread((streets[k] + streets[k + 1]) / 2, d0);
      let from = streets[k] + (STREET / 2 + 0.6) / scale;
      const to = streets[k + 1] - (STREET / 2 + 0.6) / scale;
      while (to - from > 8 / scale) {
        const room = (to - from) * scale;
        let w = between(9, 16);
        if (room - w < 9) w = Math.min(room, 19);
        const mid = from + w / 2 / scale, deep = depth - rand() * 1.5;
        const [x, z] = at(mid, d0 + (face > 0 ? deep / 2 : depth - deep / 2));
        const b = { x, z, hx: w / 2 - 0.25, hz: deep / 2, a: headingAt(mid) + (face > 0 ? 0 : Math.PI) };
        from += (w + between(0.5, 1.6)) / scale;
        if (blocked(b, land) || !fits(b, 0.4)) continue;
        placed.push(b);
        let style = pick(MID);
        let floors = Math.round(between(low, high));
        if (style === 'villa') floors = Math.min(floors, 5);
        if (style === 'old') floors = Math.min(floors, 4);
        if (style === 'food') floors = Math.min(floors, 7);
        if (style === 'tower') floors = Math.max(12, floors + 5);
        // 스카이라인의 봉우리
        if (r >= 2 && rand() < 0.13) [style, floors] = ['tower', Math.round(between(20, 28))];
        const units = style === 'villa' ? [] : Array.from({ length: Math.max(1, Math.round(w / 6)) }, () => pick(SHOPS));
        out.mid.push({ ...b, style, floors, shops: units, s: mid });
      }
    }
  }

  // ───── 아파트 단지 ─────
  /** [가운데 x, z, 방향, 동 수(줄, 칸), 간격, 층수, 판상형인지] */
  const estate = (cx, cz, a, rows, columns, [gapU, gapV], [low, high], slab, first) => {
    let number = first;
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const u = (c - (columns - 1) / 2) * gapU + (r % 2) * gapU * 0.18, v = (r - (rows - 1) / 2) * gapV;
      const b = { x: cx + u * Math.cos(a) + v * Math.sin(a), z: cz - u * Math.sin(a) + v * Math.cos(a), hx: slab ? between(17, 23) : between(11, 13), hz: slab ? 6 : between(10, 11.5), a: a + (slab ? 0 : (r + c) % 2 ? 0.25 : -0.1) };
      if (blocked(b, land, { slope: 7, road: 10 }) || !fits(b, 5)) continue;
      placed.push(b);
      out.blocks.push({ ...b, slab: slab ? 1 : 0, floors: Math.round(between(low, high)), number: number++, estate: first });
    }
  };
  // 남천동
  estate(-34, 322, 0.32, 5, 3, [54, 38], [15, 21], true, 101);
  estate(36, 392, 0.2, 2, 3, [42, 46], [22, 29], false, 201);
  estate(-150, 262, 0.55, 4, 2, [52, 38], [14, 19], true, 301);
  // 민락동
  estate(20, -330, -0.42, 5, 3, [52, 38], [15, 22], true, 101);
  estate(136, -404, -0.5, 3, 3, [40, 44], [23, 30], false, 501);
  estate(-126, -262, -0.5, 4, 2, [52, 38], [14, 18], true, 701);
  // 산자락에 줄지어 선 아파트
  estate(-196, 20, Math.PI / 2 + 0.02, 1, 4, [58, 40], [16, 21], true, 801);

  // ───── 단지와 골목 사이의 낮은 건물, 산비탈의 집 ─────
  const slopeHeading = (x, z) => { const e = 7; return Math.atan2(land.heightAt(x - e, z) - land.heightAt(x + e, z), land.heightAt(x, z - e) - land.heightAt(x, z + e)); };
  let tries = 0;
  while (tries++ < 5200 && out.houses.length < 330) {
    const x = between(-345, 130), z = between(-470, 440);
    const y = land.heightAt(x, z);
    if (y < 5 || y > 66) continue;
    // 산비탈은 높아질수록 성기다.
    if (x < -210 && rand() < (y - 22) / 60) continue;
    if (x > 40 && z > 200 && Math.hypot(x - bell.x, z - bell.z) < 60) continue;
    if (!inland(x, z)) continue;
    const low = x < -200 || rand() < 0.5;
    const w = low ? between(7.5, 11) : between(9.5, 14), d = low ? between(6.5, 8.5) : between(8.5, 11);
    const a = x < -200 ? slopeHeading(x, z) + between(-0.2, 0.2) : headingAt(Math.max(start, Math.min(end, locate(x + 60, z)))) + pick([0, Math.PI / 2, Math.PI]) + between(-0.05, 0.05);
    const b = { x, z, hx: w / 2, hz: d / 2, a };
    if (!fits(b, 3.2) || blocked(b, land, { slope: 3.6, road: 9.5 })) continue;
    placed.push(b);
    out.houses.push({ ...b, floors: low ? (rand() < 0.45 ? 1 : 2) : Math.round(between(2, 4)), low: low ? 1 : 0 });
  }

  // 집 사이의 나무와, 골목의 주황색 보안등
  for (let n = 0; n < 6000 && out.yard.length < 210; n++) {
    const x = between(-350, 130), z = between(-480, 445), y = land.heightAt(x, z);
    if (y < 5 || y > 62 || !inland(x, z) || Math.hypot(x - bell.x, z - bell.z) < 44) continue;
    if (placed.some((b) => { const d = outside(b, x, z); return d < 2; }) || !placed.some((b) => outside(b, x, z) < 9)) continue;
    if (out.yard.some((t) => Math.hypot(t[0] - x, t[1] - z) < 6) || roadGap(x, z) < 9) continue;
    if (map.pouches.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
    // 0 상록수, 1 보안등
    out.yard.push([r2(x), r2(z), x < -120 || Math.abs(z) > 215 ? (out.yard.length % 5 < 2 ? 1 : 0) : 0, r2(between(0.8, 1.35))]);
  }

  // ───── 마린시티: 매끈한 유리 탑. [x, z, 반지름, 높이, 방향, 납작한 정도, 위로 갈수록 좁아지는 정도, 비틀림, 꼭대기의 기울기] ─────
  for (const [x, z, r, h, a, flat, taper, twist, cut] of [
    [318, -440, 12.5, 78, 0.3, 0.62, 0.94, 0, 10], [342, -462, 13.5, 104, 0.7, 0.6, 0.86, 0.16, 16], [368, -441, 11.5, 88, -0.2, 0.7, 0.92, 0, 8],
    [386, -470, 15, 135, 0.35, 0.58, 0.78, 0.3, 22], [410, -446, 12.5, 112, 0.6, 0.6, 0.82, 0.22, 18], [434, -474, 14, 126, -0.3, 0.62, 0.8, -0.26, 20],
    [452, -442, 11.5, 94, 0.2, 0.66, 0.9, 0, 12], [478, -466, 13, 108, 0.8, 0.6, 0.84, 0.2, 16], [494, -438, 11, 74, -0.1, 0.7, 0.95, 0, 7],
    [356, -492, 12, 72, 0.1, 0.72, 0.96, 0, 5], [416, -496, 12.5, 82, 0.5, 0.7, 0.95, 0, 6], [322, -482, 11.5, 70, -0.4, 0.72, 0.96, 0, 5],
  ]) {
    const b = { x, z, hx: r, hz: r * flat, a };
    placed.push(b);
    out.towers.push({ ...b, height: h, taper, twist, cut });
  }
  // 마린시티로 가는 길가의 낮은 상가
  for (let u = locate(232, -362); u < locate(372, -412) - 4; u += 17) {
    const w = between(11, 14.5), d = 11, [x, z] = at(u, FACE + 0.6 + d / 2), b = { x, z, hx: w / 2, hz: d / 2, a: headingAt(u) };
    if (blocked(b, land, { slope: 4 }) || !fits(b, 1.2)) continue;
    placed.push(b);
    out.mid.push({ ...b, style: pick(['cafe', 'mixed', 'old', 'stay']), floors: Math.round(between(2, 6)), shops: Array.from({ length: 2 }, () => pick(SHOPS)), s: u });
  }

  // ───── 골목과 길거리 ─────
  const stop = (x, z) => placed.some((b) => outside(b, x, z) < STREET / 2 - 0.4);
  for (const u of streets) {
    const points = [];
    for (let d = 3.3; d <= 139; d += 4) {
      const [x, z] = at(u, d);
      if (d > 26 && (stop(x, z) || Math.hypot(x - bell.x, z - bell.z) < 38)) break;
      points.push([r2(x), r2(z)]);
    }
    if (points.length > 2) out.lanes.push({ w: STREET, points });
  }
  for (const [d, w] of [[29.8, 4.6], [64.4, 6.6], [101.2, 6.6], [137, 6]]) {
    let points = [];
    const flush = () => { if (points.length > 3) out.lanes.push({ w, points }); points = []; };
    for (let u = streets[0]; u <= streets.at(-1); u += 5) {
      const [x, z] = at(u, d);
      if (land.heightAt(x, z) > 40 || Math.hypot(x - bell.x, z - bell.z) < 38 || placed.some((b) => outside(b, x, z) < w / 2 - 0.7)) flush();
      else points.push([r2(x), r2(z)]);
    }
    flush();
  }
  const inStreet = (u, gap) => streets.some((q) => Math.abs(q - u) < gap);
  for (let u = line[0].s + 12; u < line.at(-1).s - 6; u += 27) {
    let v = u;
    while (inStreet(v, 4)) v += 1;
    const [x, z] = at(v, 4.25);
    out.lamps.push([r2(x), r2(z), r2(headingAt(v))]);
  }
  for (let u = start - 4; u < locate(100, -216); u += 8.6) {
    if (inStreet(u, 4.4) || out.lamps.some(([x, z]) => { const p = at(u, 4.4); return Math.hypot(p[0] - x, p[1] - z) < 2.6; })) continue;
    const [x, z] = at(u, 4.45);
    out.trees.push([r2(x), r2(z), r2(rand() * 6.28), r2(between(0.88, 1.16)), Math.floor(rand() * 4)]);
  }
  for (const k of [2, 4, 6, 8]) {
    const u = streets[k] - STREET / 2 - 2.6, f = frame(u);
    out.crosswalks.push([r2(f.x), r2(f.z), r2(headingAt(u))]);
    for (const [du, d, turn] of [[-2.6, 4.2, 0], [2.6, -4.2, Math.PI]]) {
      const [x, z] = at(u + du, d);
      out.signals.push([r2(x), r2(z), r2(headingAt(u) + turn)]);
    }
  }
  for (const [k, d, side, type] of [[0, 14, 1, 0], [1, 17, -1, 1], [1, 44, 1, 2], [2, 13, 1, 2], [3, 19, -1, 0], [4, 15, 1, 1], [4, 38, -1, 0], [5, 18, 1, 0], [5, 50, -1, 1], [6, 14, -1, 2], [7, 20, 1, 1], [8, 16, -1, 0], [8, 42, 1, 0], [9, 15, 1, 2]]) {
    if (!streets[k]) continue;
    const u = streets[k] + (side * (STREET / 2 - 1.05)) / spread(streets[k], d), [x, z] = at(u, d);
    out.cars.push([r2(x), r2(z), r2(headingAt(u) + (rand() < 0.5 ? 0 : Math.PI)), type, Math.floor(rand() * 7)]);
  }
  for (const [k, u] of streets.entries()) {
    const line = [];
    for (let d = 12.5; d < 134; d += 23) {
      const side = k % 2 ? 1 : -1, [x, z] = at(u + (side * (STREET / 2 + 0.05)) / spread(u, d), d);
      if (Math.hypot(x - bell.x, z - bell.z) < 40) break;
      line.push([r2(x), r2(z), r2(headingAt(u))]);
    }
    if (line.length > 1) out.poles.push(line);
  }
  for (const u of streets.slice(0, -1)) {
    const [x, z] = at(u + STREET / 2 + 3.2, 5.35);
    out.boxes.push([r2(x), r2(z), r2(headingAt(u))]);
  }
  for (const [x, z] of [[14, -70], [30, 94]]) {
    let u = locate(x, z);
    while (inStreet(u, 9)) u += 1;
    const p = at(u, 5.1);
    out.stops.push([r2(p[0]), r2(p[1]), r2(headingAt(u))]);
    out.trees = out.trees.filter(([tx, tz]) => Math.hypot(tx - p[0], tz - p[1]) > 4.4);
    out.lamps = out.lamps.map(([lx, lz, a]) => (Math.hypot(lx - p[0], lz - p[1]) < 3 ? [...at(locate(lx, lz) + 4.5, 4.25).map(r2), a] : [lx, lz, a]));
  }
  // ───── 지도 바깥의 해안을 따라 선 건물: 북쪽은 해운대와 달맞이 언덕, 남쪽은 용호동 ─────
  const shore = (points) => (x) => { let i = 0; while (i < points.length - 2 && points[i + 1][0] < x) i++; const [a, b] = [points[i], points[i + 1]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); };
  const north = shore([[512, -372], [640, -404], [745, -452], [830, -560], [1050, -700], [1500, -860], [1950, -960], [2300, -1130], [2560, -1420]]);
  const put = (x, z, w, d, a, h, kind) => out.far.push([Math.round(x), Math.round(z), r2(w), r2(d), r2(a), Math.round(h), kind]);
  for (let x = 535; x < 700; x += 26) put(x, north(x) - between(70, 150), between(11, 15), between(9, 12), between(-0.4, 0.6), between(60, 122), 1);
  for (let x = 850; x < 2250; x += between(17, 34)) {
    const core = Math.exp(-(((x - 1180) / 330) ** 2)), back = between(34, 210);
    put(x, north(x) - back, between(12, 24), between(9, 13), between(-0.5, 0.5), 32 + core * between(30, 105) + between(0, 34), pick([0, 0, 1, 2, 3]));
  }
  // 바닷가에 우뚝 선 세 동
  for (const [x, h] of [[1420, 235], [1462, 262], [1508, 228]]) put(x, north(x) - 60, 19, 17, 0.35, h, 1);
  for (const [x, z, h] of [[566, 452, 118], [598, 470, 146], [634, 486, 134], [664, 512, 112], [560, 500, 84], [610, 520, 92]]) put(x, z, 13, 12, between(0, 0.8), h, 1);
  for (let x = 700; x < 960; x += between(26, 44)) put(x, 560 + (x - 700) * 1.1 + between(-20, 60), between(14, 22), 9, between(-0.4, 0.9), between(34, 62), 0);
  return out;
}
