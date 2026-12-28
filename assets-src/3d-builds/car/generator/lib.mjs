/** Partdown 글을 만드는 작은 도구 */
export const mm = (v) => (Math.abs(v) < 0.005 ? '0' : `${+v.toFixed(2)} mm`);
export const pt = (p) => `[${p.map(mm).join(', ')}]`;
export const pts = (l) => `[${l.map(pt).join(', ')}]`;
export const dir = (p) => { const l = Math.hypot(...p); return `[${p.map((v) => +(v / l).toFixed(6)).join(', ')}]`; };
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
export const lerp = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
export const flipX = (l) => l.map((p) => [-p[0], p[1], p[2]]);
export const spow = (v, k) => Math.sign(v) * Math.abs(v) ** k;
/** 꺾은선을 같은 간격의 점 n개로 다시 나눈다 */
export function resample(l, n) {
  const d = [0];
  for (let i = 1; i < l.length; i++) d.push(d[i - 1] + Math.hypot(...sub(l[i], l[i - 1])));
  return Array.from({ length: n }, (_, k) => { const t = (d.at(-1) * k) / (n - 1); let i = 1; while (i < l.length - 1 && d[i] < t) i++; return lerp(l[i - 1], l[i], (t - d[i - 1]) / (d[i] - d[i - 1] || 1)); });
}
/** 모서리가 둥근 닫힌 다각형 위의 점(평면) */
export function rounded(poly, radii, step = 30) {
  const out = [], n = poly.length;
  poly.forEach((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n], r = Array.isArray(radii) ? radii[i] : radii;
    const u = unit(sub(a, p)), v = unit(sub(b, p)), s = add(p, u, r), e = add(p, v, r);
    for (let k = 0; k <= 6; k++) { const t = k / 6; out.push([0, 1].map((j) => (1 - t) ** 2 * s[j] + 2 * t * (1 - t) * p[j] + t * t * e[j])); }
    const next = add(b, unit(sub(p, b)), Array.isArray(radii) ? radii[(i + 1) % n] : radii);
    const len = Math.hypot(...sub(next, e)), m = Math.floor(len / step);
    for (let k = 1; k < m; k++) out.push(lerp(e, next, k / m));
  });
  return out;
}
export class PartFile {
  constructor(file, title, material, color) { Object.assign(this, { file, title, lines: [], material, color, n: 0, made: 'form' }); }
  raw(...l) { this.lines.push(...l); return this; }
  note(t) { this.lines.push('', `  // ${t}`); return this; }
  /** 점들의 격자를 이어 만든 입체 */
  sew(name, patches, op = '') { this.lines.push(`  ${name} = ${op ? 'cut(sew: ' : 'sew('}[\n${patches.map((rows) => `    [${rows.map(pts).join(',\n     ')}]`).join(',\n')}\n  ])`); return this; }
  tube(name, points, d, { closed = false, wall = 0 } = {}) { const l = closed ? [...points, points[0]] : points; this.lines.push(`  ${name} = tube(along: spline(${pts(l)}), d: ${mm(d)}${wall ? `, wall: ${mm(wall)}` : ''})`); return this; }
  pipe(name, points, d, bend) { this.lines.push(`  ${name} = tube(along: ${pts(points)}, d: ${mm(d)}, bend: ${mm(bend)})`); return this; }
  groove(name, points, d, closed) { const l = closed ? [...points, points[0]] : points; this.lines.push(`  ${name} = cut(along: spline(${pts(l)}), d: ${mm(d)})`); return this; }
  /** axis 방향을 축으로 [반지름, 높이] 윤곽을 돌린다 */
  rev(name, origin, axis, profile, { cut = false } = {}) {
    const n = unit(axis), h = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const e1 = unit(cross(h, n)), z = cross(e1, n);
    this.lines.push(`  frame ${name}_seat = place(origin: ${pt(origin)}, z: ${dir(z)}, x: ${dir(e1)})`);
    const body = typeof profile === 'string' ? profile : `polygon(${pts(profile)})`;
    this.lines.push(`  sketch ${name}_half on ${name}_seat { half = ${body} }`, `  ${name} = ${cut ? 'cut' : 'revolve'}(${name}_half, axis: y)`);
    return this;
  }
  /** 자리(place) 위의 평면 그림을 두께만큼 밀어낸 판 */
  plate(name, origin, z, x, shape, t, { cut = false } = {}) {
    this.lines.push(`  frame ${name}_seat = place(origin: ${pt(origin)}, z: ${dir(z)}, x: ${dir(x)})`, `  sketch ${name}_plan on ${name}_seat { area = ${shape} }`, `  ${name} = ${cut ? 'cut' : 'extrude'}(${name}_plan, ${cut ? 'depth: ' : ''}${mm(t)})`);
    return this;
  }
  toString() {
    return `partdown 3\npart "${this.title}" {\n  material "${this.material}"\n  color "${this.color}"\n  made by ${this.made}\n${this.lines.join('\n')}\n\n  frame origin = place(origin: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0])\n}\n`;
  }
}
