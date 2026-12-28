/** 가족 버스 차체의 수학적 모양. 단위 mm, Z가 위, 앞쪽이 -Y. 몸통은 음함수로, 펜더는 단면을 이어서 정의한다. */
import { spline, clamp, smooth } from '../../car/generator/shape.mjs';
import { lerp, spow, unit, add, sub } from '../../car/generator/lib.mjs';
export { spline, clamp, smooth };
const { abs, max, min, PI, sin, cos, hypot, sqrt } = Math;
export const seq = (n, f) => Array.from({ length: n }, (_, i) => f(n === 1 ? 0 : i / (n - 1), i));

const and = (a, b, r, p = 2.35) => { const u = max(a + r, 0), v = max(b + r, 0); return min(max(a, b) + r, 0) + (u ** p + v ** p) ** (1 / p) - r; };

export const BOTTOM = 250;
/** 앞에서 뒤로 네 줄. y는 자리의 가운데, seat은 앉는 면, floor는 그 줄의 바닥 */
export const ROWS = [[-1550, 800], [-470, 900], [610, 1000], [1690, 1100]].map(([y, seat]) => ({ y, seat, floor: seat - 270 }));
export const HUB = { x: 900, y: 1750, z: 380 }, ARCH = { r: 400, z: 384 };

// ── 몸통 ────────────────────────────────────────────────
const halfWidth = spline([[-3000, 940], [-2500, 984], [-1800, 1000], [0, 1004], [1800, 1000], [2500, 982], [3000, 930]]);
export const spineZ = spline([[-3000, 1085], [-2800, 1130], [-2600, 1165], [-2400, 1190], [-2200, 1220], [-1900, 1360], [-1500, 1500], [0, 1570], [1400, 1570], [1800, 1500], [2060, 1438], [2300, 1412], [2600, 1352], [2850, 1270], [3000, 1200]]);
const crown = spline([[-3000, 60], [-2300, 40], [-1500, 10], [1500, 10], [2100, 34], [3000, 70]]);
const shoulder = spline([[-3000, 230], [-2500, 175], [-2200, 110], [-1700, 60], [1700, 60], [2060, 95], [2400, 180], [3000, 260]]);
export const beltZ = spline([[-3050, 938], [-1750, 952], [0, 990], [1750, 1032], [3050, 1040]]);
export function field(x, y, z) {
  x = abs(x);
  let w = halfWidth(y);
  if (z < 560) w -= 0.00038 * (560 - z) ** 2;
  if (z > 900) w -= 0.0001 * (z - 900) ** 2;
  const side = x - w;
  const top = z - (spineZ(y) - crown(y) * (x / 1000) ** 2);
  const front = -2962 + 0.00013 * x * x + (z > 640 ? 0.00072 : 0.00036) * (z - 640) ** 2 - y;
  const rear = y - (2985 - 0.00012 * x * x - (z > 700 ? 0.00042 : 0.0003) * (z - 700) ** 2);
  const hull = and(and(side, front, 360), rear, 380);
  return and(hull, top, shoulder(y));
}
export function hit(o, d, f = field) {
  let a = 0, b = 60;
  const at = (t) => f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
  while (at(b) < 0 && b < 4000) { a = b; b += 40; }
  for (let i = 0; i < 46; i++) { const m = (a + b) / 2; if (at(m) < 0) a = m; else b = m; }
  const t = (a + b) / 2;
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}
export const sideAt = (y, z) => hit([300, y, z], [1, 0, 0])[0];
export const topAt = (x, y) => hit([x, y, 800], [0, 0, 1])[2];
export const frontAt = (x, z) => hit([x, -2000, z], [0, -1, 0])[1];
export const rearAt = (x, z) => hit([x, 2000, z], [0, 1, 0])[1];
export function normalAt(p, f = field) {
  const e = 0.05, g = [0, 1, 2].map((k) => { const a = [...p], b = [...p]; a[k] += e; b[k] -= e; return f(...a) - f(...b); });
  return unit(g);
}
/** 높이 z에서 몸통의 앞(end -1)이나 뒤(end 1)를 감싸는 선. 부채꼴로 광선을 쏜다. */
export function around(end, z, n, spread = 1.5) {
  return seq(n, (t) => { const a = (t * 2 - 1) * spread, s = Math.sign(a), q = abs(a) / spread; const o = [s * 480 * min(1, q * 1.7), end * 2300, z]; return hit(o, unit([s * sin(abs(a)) ** 1.6, end * max(cos(a), 0.0001), 0])); });
}

const IN = { x: 560, f: -2540, r: 2560, split: 0.62 };
const pow = (v, k) => Math.sign(v) * abs(v) ** k;
function ray(face, u, v) {
  let a, b, c;
  if (face === 'top') [a, b, c] = [u, v, 1];
  if (face === 'left') [a, b, c] = [1, u, v];
  if (face === 'right') [a, b, c] = [-1, u, v];
  if (face === 'front') [a, b, c] = [u, -1, v];
  if (face === 'back') [a, b, c] = [u, 1, v];
  const y = IN.f + ((b + 1) / 2) * (IN.r - IN.f), s = IN.split, zc = beltZ(y), zi = max(zc + 20, spineZ(y) - 190);
  const z = c <= s ? BOTTOM + (c / s) * (zc - BOTTOM) : zc + ((c - s) / (1 - s)) * (zi - zc);
  const lift = c <= s ? 0 : ((c - s) / (1 - s)) ** 1.5;
  const d = [face === 'left' || face === 'right' ? a : pow(a, 3), abs(b) === 1 ? b : pow(b, 13), face === 'top' ? 1 : lift];
  return { o: [a * IN.x, y, face === 'top' ? zi : z], d: unit(d) };
}
export const spaced = (n, e = 0.35) => seq(n, (t) => t - (e / (2 * PI)) * sin(2 * PI * t));
export function patches({ nx = 21, ny = 49, lo = 7, up = 8 } = {}) {
  const s = IN.split, U = spaced(nx, 0.6).map((t) => t * 2 - 1), V = spaced(ny, 0.55).map((t) => t * 2 - 1);
  const L = spaced(lo, 0.2).map((t) => t * s), P = spaced(up, 0.5).map((t) => s + t * (1 - s));
  const at = (face, u, v) => { const r = ray(face, u, v); return hit(r.o, r.d); };
  const out = { top: V.map((v) => U.map((u) => at('top', u, v))) };
  for (const f of ['front', 'back']) { out[`${f}_low`] = L.map((v) => U.map((u) => at(f, u, v))); out[`${f}_high`] = P.map((v) => U.map((u) => at(f, u, v))); }
  for (const f of ['left', 'right']) { out[`${f}_low`] = L.map((v) => V.map((u) => at(f, u, v))); out[`${f}_high`] = P.map((v) => V.map((u) => at(f, u, v))); }
  return out;
}

// ── 옆선: 네 번의 파도 ─────────────────────────────────────
// [y, z, 모서리 반지름]. 줄마다 팔걸이에서 등받이 높이까지 물결처럼 오르고, 다음 줄의 입구로 내려간다.
export const WAVE = [
  [-2230, 1150, 0], [-2080, 992, 170], [-1500, 972, 260], [-1300, 1150, 120], [-1150, 1150, 72], [-1150, ROWS[1].floor, 90],
  [-540, ROWS[1].floor, 90], [-540, 1068, 95], [-385, 1068, 118], [-215, 1250, 120], [-70, 1250, 72], [-70, ROWS[2].floor, 90],
  [540, ROWS[2].floor, 90], [540, 1168, 95], [695, 1168, 118], [865, 1350, 120], [1010, 1350, 72], [1010, 868, 90],
  [1620, 868, 90], [1620, 1266, 95], [1775, 1266, 175], [1960, 1392, 200], [2060, 1400, 0],
];
/** WAVE의 모서리를 둥글린 점들 */
export function waveLine(step = 90, arc = 5) {
  const out = [], n = WAVE.length;
  WAVE.forEach(([y, z, r0], i) => {
    if (i === 0 || i === n - 1) { out.push([y, z]); return; }
    const p = [y, z], a = unit(sub(WAVE[i - 1].slice(0, 2), p)), b = unit(sub(WAVE[i + 1].slice(0, 2), p)), h = Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1)) / 2, t = r0 / Math.tan(h), c = add(p, unit(add(a, b)), r0 / sin(h));
    const s = sub(add(p, a, t), c), e = sub(add(p, b, t), c), w = Math.acos(clamp((s[0] * e[0] + s[1] * e[1]) / r0 ** 2, -1, 1)), m = max(2, Math.ceil((w / (PI / 2)) * arc));
    const last = out.at(-1), len = hypot(...sub(add(p, a, t), last)), k = Math.floor(len / step);
    for (let q = 1; q < k; q++) out.push(lerp(last, add(p, a, t), q / k));
    for (let q = 0; q <= m; q++) { const v = q / m; out.push([0, 1].map((j) => c[j] + (s[j] * sin((1 - v) * w) + e[j] * sin(v * w)) / sin(w))); }
  });
  return out;
}

// ── 펜더 ────────────────────────────────────────────────
const F = {
  front: { tip: -2952, back: -1125, cap: 330, cx: 800, cz: 712, aIn: 200,
    top: spline([[-2960, 872], [-2700, 886], [-2300, 905], [-1950, 910], [-1700, 890], [-1500, 806], [-1340, 650], [-1220, 480], [-1125, 374]]),
    out: spline([[-2960, 1000], [-2700, 1050], [-2300, 1088], [-1750, 1098], [-1300, 1096], [-1125, 1094]]),
    low: spline([[-2960, 340], [-2300, 292], [-1125, 268]]) },
  rear: { tip: 2968, back: 1125, cap: 520, cx: 806, cz: 690, aIn: 190,
    top: spline([[1125, 374], [1220, 480], [1340, 655], [1500, 820], [1720, 924], [2000, 952], [2350, 930], [2700, 868], [2970, 800]]),
    out: spline([[1125, 1094], [1300, 1096], [1750, 1098], [2300, 1080], [2700, 1020], [2970, 940]]),
    low: spline([[1125, 268], [2200, 290], [2970, 350]]) },
};
/** 펜더의 단면(닫힌 고리). s는 왼쪽 1, 오른쪽 -1 */
export function fenderLoop(which, s, y, n = 26) {
  const f = F[which], e = which === 'front' ? -1 : 1, d = e * (f.tip - y); // 끝에서 안쪽으로 들어온 거리
  const q = 1 - smooth(260, 690, d), k = d < f.cap ? max(0.02, 1 - (1 - d / f.cap) ** 2.35) ** (1 / 2.35) : 1;
  const xm = lerp(957, f.cx, q), aIn = lerp(5, f.aIn, q) * k, aOut = (f.out(y) - xm) * k;
  const top = f.top(y), low = f.low(y), zm = lerp(max(low + 30, top - 300), f.cz, q), hT = (top - zm) * k, hB = (zm - low) * k;
  const nT = lerp(2.25, 2.3, q), nB = lerp(10, 2.5, 1 - smooth(60, 380, d));
  const l = seq(n + 1, (t) => { const a = t * 2 * PI + PI, c = cos(a), v = sin(a), N = v > 0 ? nT : nB, ax = c > 0 ? aOut : aIn, h = v > 0 ? hT : hB; return [s * (xm + ax * spow(c, 2 / N)), y, zm + h * spow(v, 2 / N)]; });
  l[n] = l[0];
  return l;
}
export const fenderY = { front: [-2951, -2946, -2934, -2912, -2880, -2838, -2784, -2716, -2630, -2520, -2400, -2270, -2130, -1990, -1860, -1740, -1630, -1530, -1440, -1360, -1290, -1225, -1170, -1125], rear: [1125, 1170, 1225, 1290, 1360, 1440, 1530, 1640, 1760, 1900, 2050, 2200, 2340, 2470, 2590, 2690, 2775, 2845, 2900, 2938, 2958, 2966] };
/** 펜더의 겉면을 재는 자리. y에서 안쪽 점(cx, z)부터 바깥으로 나간 x */
export function fenderOut(which, y, z) {
  const l = fenderLoop(which, 1, y, 96); let best = 0;
  for (let i = 0; i < 96; i++) { const a = l[i], b = l[i + 1]; if ((a[2] - z) * (b[2] - z) <= 0 && a[2] !== b[2]) best = max(best, lerp(a[0], b[0], (z - a[2]) / (b[2] - a[2]))); }
  return best;
}
