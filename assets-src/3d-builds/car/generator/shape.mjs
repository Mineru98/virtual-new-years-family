/** 오픈카 차체의 수학적 모양. 단위 mm, Z가 위, 앞쪽이 -Y. 부드러운 음함수(field)를 정의하고 광선으로 표면의 점을 찾는다. */
export function spline(pts) {
  const n = pts.length, x = pts.map((p) => p[0]), y = pts.map((p) => p[1]);
  const h = [], a = [0], l = [1], mu = [0], z = [0], c = Array(n).fill(0), b = [], d = [];
  for (let i = 0; i < n - 1; i++) h.push(x[i + 1] - x[i]);
  for (let i = 1; i < n - 1; i++) a.push((3 / h[i]) * (y[i + 1] - y[i]) - (3 / h[i - 1]) * (y[i] - y[i - 1]));
  for (let i = 1; i < n - 1; i++) { l.push(2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1]); mu.push(h[i] / l[i]); z.push((a[i] - h[i - 1] * z[i - 1]) / l[i]); }
  for (let j = n - 2; j >= 0; j--) { c[j] = (z[j] ?? 0) - (mu[j] ?? 0) * c[j + 1]; b[j] = (y[j + 1] - y[j]) / h[j] - (h[j] * (c[j + 1] + 2 * c[j])) / 3; d[j] = (c[j + 1] - c[j]) / (3 * h[j]); }
  const end = b[n - 2] + 2 * c[n - 2] * h[n - 2] + 3 * d[n - 2] * h[n - 2] ** 2;
  return (t) => {
    if (t <= x[0]) return y[0] + b[0] * (t - x[0]);
    if (t >= x[n - 1]) return y[n - 1] + end * (t - x[n - 1]);
    let i = 0; while (t > x[i + 1]) i++;
    const s = t - x[i];
    return y[i] + b[i] * s + c[i] * s * s + d[i] * s ** 3;
  };
}
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const and = (a, b, r, p = 2.35) => { const u = Math.max(a + r, 0), v = Math.max(b + r, 0); return Math.min(Math.max(a, b) + r, 0) + (u ** p + v ** p) ** (1 / p) - r; };
const or = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h ** 3 * k) / 6; };

export const BOTTOM = 172;
// 앞에서 뒤로 가는 선들: [y, 값]
const halfWidth = spline([[-1700, 722], [-1400, 752], [-1125, 774], [-700, 799], [-150, 816], [450, 820], [900, 817], [1200, 806], [1450, 780], [1750, 722]]);
const spineZ = spline([[-1750, 588], [-1600, 640], [-1400, 686], [-1125, 724], [-800, 754], [-450, 780], [-150, 784], [200, 772], [600, 786], [900, 800], [1200, 786], [1450, 738], [1650, 676], [1800, 612]]);
const crownX = spline([[-1700, 50], [-1100, 44], [-400, 26], [100, 10], [700, 22], [1100, 40], [1700, 60]]);
const shoulder = spline([[-1750, 150], [-1300, 130], [-800, 95], [-300, 52], [400, 46], [800, 70], [1200, 110], [1700, 150]]);
export const creaseZ = spline([[-1800, 570], [-1400, 584], [-1000, 596], [-600, 602], [0, 601], [600, 606], [1100, 616], [1500, 612], [1800, 596]]);
const creaseK = (y) => 0.2 * smooth(-1500, -1000, y) * (1 - smooth(1150, 1660, y));
const bonnetK = (y) => 0.12 * smooth(-1640, -1300, y) * (1 - smooth(-520, -380, y));
const ridge = (t, l) => (t < l ? ((1 - t / l) ** 3 * l) / 3 : 0);
// 앞뒤 펜더: 등뼈의 x, 등뼈의 z, 반지름
const fender = {
  front: { from: -1600, to: 100, x: spline([[-1600, 572], [-1400, 610], [-1125, 655], [-800, 658], [-300, 622], [100, 580]]), z: spline([[-1600, 596], [-1400, 614], [-1125, 622], [-800, 606], [-300, 556], [100, 500]]), r: spline([[-1600, 122], [-1400, 146], [-1125, 174], [-800, 174], [-300, 160], [100, 140]]) },
  rear: { from: -100, to: 1660, x: spline([[-100, 580], [300, 622], [700, 656], [1100, 656], [1400, 614], [1660, 570]]), z: spline([[-100, 520], [300, 575], [700, 624], [1050, 640], [1400, 618], [1660, 574]]), r: spline([[-100, 130], [300, 156], [700, 176], [1100, 178], [1400, 152], [1660, 112]]) },
};
export const FY = -1568, RY = 1640; // 펜더 끝의 둥근 부분이 시작되는 곳

export function field(x, y, z, crease = 0) {
  x = Math.abs(x);
  const zc = creaseZ(y);
  let w = halfWidth(y);
  if (z < 340) w -= 0.0019 * (340 - z) ** 2;
  if (z > 560) w -= 0.00075 * (z - 560) ** 2;
  const side = x - w;
  const top = z - (spineZ(y) - crownX(y) * (x / 800) ** 2);
  const front = -1692 + 0.00026 * x * x + (z > 470 ? 0.0011 : 0.0008) * (z - 470) ** 2 - y;
  const rear = y - (1742 - 0.00024 * x * x - (z > 520 ? 0.0011 : 0.0006) * (z - 520) ** 2);
  let hull = and(and(side, front, 270), rear, 250);
  hull = and(hull, top, shoulder(y));
  // 펜더: 위는 둥글고 아래로는 곧게 내려가는 기둥 모양. 끝은 둥글게 닫힌다.
  const tube = (f, end, dir, tuck) => {
    const yy0 = clamp(dir * Math.min(dir * y, dir * end), f.from, f.to), zs = f.z(yy0);
    const low = Math.max(zs - z, 0);
    const e = Math.max(dir * (y - end) + tuck * (low * low) / (low + 120), 0) + Math.max(f.from - y, 0) * (dir > 0) + Math.max(y - f.to, 0) * (dir < 0);
    const p = 2.3, dx = Math.abs(x - f.x(yy0) + 0.0003 * low * low), dz = Math.max(z - zs, 0);
    return (dx ** p + dz ** p + e ** p) ** (1 / p) - f.r(yy0);
  };
  let d = or(hull, tube(fender.front, FY, -1, 0.5), 110);
  d = or(d, tube(fender.rear, RY, 1, 0.5), 120);
  // 옆면의 캐릭터 라인과 보닛 가운데의 능선. crease는 능선의 어느 쪽 면인지 나타낸다.
  const t = crease === 0 ? Math.abs(z - zc) : Math.max(crease * (z - zc), 0);
  d -= creaseK(y) * ridge(t, 150) * smooth(300, 600, x);
  if (y < -300) d -= bonnetK(y) * ridge(x, 110) * smooth(450, 620, z);
  return d;
}

/** 안쪽 점 o에서 방향 d로 나가 표면에 닿는 점 */
export function hit(o, d, crease = 0) {
  let a = 0, b = 60;
  const f = (t) => field(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t, crease);
  while (f(b) < 0 && b < 2000) { a = b; b += 40; }
  for (let i = 0; i < 46; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; }
  const t = (a + b) / 2;
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}
export const sideAt = (y, z) => hit([300, y, z], [1, 0, 0])[0];
export const topAt = (x, y) => hit([x, y, 400], [0, 0, 1])[2];
export const frontAt = (x, z) => hit([x, -1000, z], [0, -1, 0])[1];
export const rearAt = (x, z) => hit([x, 1000, z], [0, 1, 0])[1];
export function normalAt(p, crease = 0) {
  const e = 0.05, g = [0, 1, 2].map((k) => { const a = [...p], b = [...p]; a[k] += e; b[k] -= e; return field(...a, crease) - field(...b, crease); });
  const l = Math.hypot(...g);
  return g.map((v) => v / l);
}

// 안쪽 상자에서 나가는 광선. a, b, c는 정육면체의 좌표(-1..1), 이웃한 면의 광선이 모서리에서 같다.
const IN = { x: 560, f: -1380, r: 1420, z: 560 };
const pow = (v, k) => Math.sign(v) * Math.abs(v) ** k;
export function ray(face, u, v) {
  // u: 옆으로(-1..1) 또는 앞뒤로(-1 앞, 1 뒤), v: 아래에서 위로 (0..1) 또는 윗면에서는 앞뒤로
  let a, b, c;
  if (face === 'top') [a, b, c] = [u, v, 1];
  if (face === 'left') [a, b, c] = [1, u, v];
  if (face === 'right') [a, b, c] = [-1, u, v];
  if (face === 'front') [a, b, c] = [u, -1, v];
  if (face === 'back') [a, b, c] = [u, 1, v];
  const y = IN.f + ((b + 1) / 2) * (IN.r - IN.f);
  const split = 0.62; // 이 아래는 허리선까지, 위는 어깨까지
  const zc = creaseZ(y);
  const z = c <= split ? BOTTOM + (c / split) * (zc - BOTTOM) : zc + ((c - split) / (1 - split)) * (IN.z + 40 - zc);
  const lift = c <= split ? 0 : ((c - split) / (1 - split)) ** 1.5;
  const d = [face === 'left' || face === 'right' ? a : pow(a, 3), Math.abs(b) === 1 ? b : pow(b, 9), face === 'top' ? 1 : lift];
  const l = Math.hypot(...d);
  return { o: [a * IN.x, y, face === 'top' ? IN.z + 40 : z], d: d.map((q) => q / l), split };
}
/** 양끝으로 갈수록 촘촘한 간격 */
export const spaced = (n, e = 0.35) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return t - (e / (2 * Math.PI)) * Math.sin(2 * Math.PI * t) * 1; });
export function patches({ nx = 33, ny = 73, lo = 11, up = 13, ridges = false } = {}) {
  const U = spaced(nx, 0.6).map((t) => t * 2 - 1), V = spaced(ny, 0.55).map((t) => t * 2 - 1), s = 0.62;
  const L = spaced(lo, 0.3).map((t) => t * s), P = spaced(up, 0.5).map((t) => s + t * (1 - s));
  const at = (face, u, v, crease) => { const r = ray(face, u, v); return hit(r.o, r.d, crease); };
  const out = {};
  out.top = V.map((v) => U.map((u) => at('top', u, v, 1)));
  for (const f of ['front', 'back']) { out[`${f}_low`] = L.map((v) => U.map((u) => at(f, u, v, -1))); out[`${f}_high`] = P.map((v) => U.map((u) => at(f, u, v, 1))); }
  for (const f of ['left', 'right']) { out[`${f}_low`] = L.map((v) => V.map((u) => at(f, u, v, -1))); out[`${f}_high`] = P.map((v) => V.map((u) => at(f, u, v, 1))); }
  for (const f of ['front', 'back', 'left', 'right']) out[`${f}_low`][lo - 1] = out[`${f}_high`][0];
  // 보닛 가운데의 능선이 부드럽게 뭉개지지 않도록 가운데 점을 두 번 적는다.
  const mid = (nx - 1) / 2;
  if (ridges) for (const f of ['top', 'front_low', 'front_high', 'back_low', 'back_high']) out[f] = out[f].map((r) => [...r.slice(0, mid + 1), r[mid], ...r.slice(mid + 1)]);
  return out;
}
