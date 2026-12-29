/** 살림집 네 채와 어구 창고: 민박, 기와집, 슬레이트집, 붉은 벽돌집, 창고 */
import { M, P, at, circle, clamp, fabric, glow, lerp, mat, noise, paint, plaster, prismGeometry, smooth, snowGeometry, tone, worn } from './lib.mjs';
import { text } from './letters.mjs';
import * as F from './fittings.mjs';

/** 골이 진 지붕판이나 벽판. from과 to는 [y, z], x0에서 x1까지. 물결은 x 방향으로 난다. */
function corrugated(b, material, x0, x1, from, to, { pitch = 0.27, amp = 0.028, rows = 2, under = null } = {}) {
  if (b.far) { b.patch(material, (u, v) => [lerp(x0, x1, u), lerp(from[0], to[0], v), lerp(from[1], to[1], v)], 2, 1, {}); if (under) b.patch(under, (u, v) => [lerp(x0, x1, u), lerp(from[0], to[0], v) - 0.035, lerp(from[1], to[1], v)], 1, 1, { flip: true }); return; }
  const waves = Math.max(1, Math.round((x1 - x0) / pitch)), dy = to[0] - from[0], dz = to[1] - from[1], l = Math.hypot(dy, dz), n = [-dz / l, dy / l];
  const f = (u, v) => { const s = amp * Math.sin(u * waves * Math.PI * 2 + 0.6); return [lerp(x0, x1, u), from[0] + dy * v + s * Math.abs(n[0]), from[1] + dz * v + s * n[1] * Math.sign(n[0] || 1) * Math.sign(-dz || 1)]; };
  b.patch(material, f, waves * 3, rows, {});
  if (under) { under = { ...under, bakeAO: false }; const g = (u, v) => [lerp(x0, x1, u), from[0] + dy * v - 0.035, from[1] + dz * v]; b.patch(under, g, 2, 1, { flip: true }); }
}

export function minbak(b, name = '바다민박') {
  const W = 7.4, D = 5.4, H = 2.62, wall = plaster('#dcd8cc'), mint = plaster('#a9c4b8', { base: 2.6, dirt: 0.14, blotch: 0.13 }), trim = M.concrete;
  const blue = paint('#4f7f95', 0.5);
  b.in(at(-0.45, 0, -0.75), () => {
    b.box(M.concreteDark, 0, 0, 0, W + 0.1, 0.24, D + 0.1, { bevel: 0.015, skip: 'y', maxEdge: 2.2 });
    F.facade(b, 'front', D / 2, wall, W, H, [
      { x: -1.95, y: 0.62, w: 2.3, h: 1.45, kind: 'slide', lit: ['warm', 'curtain'], snow: 1, seed: 2 },
      { x: 0.35, y: 0.22, w: 1.0, h: 1.9, door: 'steel', color: '#4b6f7f', light: true, lit: 'amber' },
      { x: 2.35, y: 0.8, w: 1.5, h: 1.2, kind: 'slide', lit: [null, null], bars: true },
    ]);
    F.facade(b, 'left', W / 2, wall, D, H, []);
    F.facade(b, 'right', W / 2, wall, D, H, [{ x: 1.6, y: 1.0, w: 1.0, h: 0.9, kind: 'slide', lit: null }]);
    F.facade(b, 'back', D / 2, wall, W, H, [{ x: -2.4, y: 0.2, w: 0.9, h: 1.85, door: 'steel', color: '#8a7a63' }, { x: 0.9, y: 1.05, w: 1.5, h: 0.95, kind: 'slide', lit: ['warm', null], bars: true }]);
    // 2층
    F.facade(b, 'front', D / 2, mint, W, H, [
      { x: -2.35, y: 0.22, w: 1.7, h: 1.8, kind: 'slide', lit: ['curtain', 'amber'], sill: false },
      { x: 0.1, y: 0.22, w: 1.7, h: 1.8, kind: 'slide', lit: [null, null], sill: false },
      { x: 2.5, y: 0.22, w: 1.7, h: 1.8, kind: 'slide', lit: ['warm', 'curtain'], sill: false },
    ], { y: H });
    F.facade(b, 'left', W / 2, mint, D, H, [{ x: 1.3, y: 0.95, w: 1.2, h: 0.95, kind: 'slide', lit: ['curtain', null], snow: 1, seed: 5 }], { y: H });
    F.facade(b, 'right', W / 2, mint, D, H, [{ x: 0.55, y: 0.12, w: 0.95, h: 1.85, door: 'steel', color: '#4b6f7f' }], { y: H });
    F.facade(b, 'back', D / 2, mint, W, H, [{ x: -2.2, y: 0.95, w: 1.2, h: 0.95, kind: 'slide', lit: null }, { x: 1.6, y: 0.95, w: 1.2, h: 0.95, kind: 'slide', lit: ['amber', null] }], { y: H });
    F.flatRoof(b, W, D, H * 2, { rise: 0.42, wallMat: mint });
    b.snow(0.2, H * 2, -0.2, W - 0.8, D - 0.7, { thick: 0.1, cover: 0.46, cell: 0.75, seed: 41 });
    // 앞 발코니
    const out = 1.15, z0 = D / 2;
    b.box(trim, 0, H - 0.12, z0 + out / 2, W + 0.1, 0.16, out, { bevel: 0.02, skip: 'z', maxEdge: 2.5 });
    for (const x of [-W / 2 + 0.14, W / 2 - 0.14]) b.box(wall, x, 0, z0 + out - 0.16, 0.24, H - 0.12, 0.24, { bevel: 0.02, skip: 'yY', maxEdge: 1.4 });
    F.railing(b, [[-W / 2 + 0.02, H + 0.04, z0 + 0.06], [-W / 2 + 0.02, H + 0.04, z0 + out - 0.05], [W / 2 - 0.02, H + 0.04, z0 + out - 0.05], [W / 2 - 0.02, H + 0.04, z0 + 0.06]], { h: 0.82, material: blue, gap: 0.21, post: 1.85 });
    b.snow(-1.2, H + 0.04, z0 + 0.7, 4.2, 0.7, { thick: 0.05, cover: 0.42, cell: 0.4, seed: 43, edge: 0.15 });
    // 간판
    b.in(at(-1.35, H + 0.18, z0 + out), () => {
      b.box(mat(worn('#e2dccb', { dirt: 0, blotch: 0.08 }), 0.5, P.paint), 0, 0, 0.03, 3.7, 0.62, 0.07, { bevel: 0.015 });
      text(b, name, mat('#2f6480', 0.45, P.paint, { emissive: 0.1 }), 0.32, 0.12, 0.065, 0.4, { depth: 0.035, side: paint('#234c62'), weight: 0.145, gap: 0.2, seg: 11 });
      const wave = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [-0.28 + t * 0.5, 0.05 * Math.sin(t * Math.PI * 4)]; });
      for (const dy of [0.2, 0.36]) b.prism(paint('#6ea3b4'), -1.4, dy, 0.065, [...wave, ...wave.map(([x, y]) => [x, y + 0.07]).reverse()], 0.012, { sides: false });
      b.prism(paint('#cf7a45', 0.5, { emissive: 0.1 }), -1.42, 0.47, 0.065, circle(0.1, 8, 0, 0, 0, Math.PI), 0.012, { sides: false });
    });
    // 오른쪽 바깥 계단: 앞에서 뒤로 올라간다.
    const steps = 13, run = 0.29, rise = (H + 0.04) / steps, sx = W / 2 + 0.55, front = 3.55;
    for (let i = 0; i < steps; i++) b.box(M.concrete, sx, rise * i + (i ? -0.06 : 0), front - run * (i + 0.5), 0.98, rise + (i ? 0.06 : 0), run + 0.04, { skip: i ? 'z' : 'yz' });
    const top = front - run * steps;
    const slab = [[front, 0], [front - 0.25, 0], [top, H - 0.28], [top, H - 0.12], [front - 0.02, 0.02]].map(([z, y]) => [-z, y]);
    b.prism(M.concrete, sx - 0.46, 0, 0, slab, 0.92, { ry: Math.PI / 2, back: true });
    b.box(M.concrete, sx, H - 0.12, (top - 1.9) / 2 - 0.0, 1.06, 0.16, 1.9 + top, { bevel: 0.015, maxEdge: 1.6 });
    b.box(wall, sx + 0.35, 0, -1.72, 0.22, H - 0.12, 0.22, { skip: 'yY', maxEdge: 1.4 });
    F.railing(b, [[sx + 0.46, 0.18, front - 0.12], [sx + 0.46, H + 0.02, top + 0.05], [sx + 0.46, H + 0.04, -1.86], [sx - 0.44, H + 0.04, -1.86]], { h: 0.82, material: blue, gap: 0.24, post: 1.3 });
    b.box(blue, sx - 0.02, H + 2.12, -0.55, 1.1, 0.05, 1.5, { bevel: 0.012, rz: -0.1 });
    b.snow(sx - 0.02, H + 2.17, -0.55, 1.0, 1.4, { thick: 0.06, cover: 0.25, cell: 0.3, seed: 6, rz: -0.1 });
    // 옥상: 물탱크와 이불 빨래
    F.waterTank(b, -2.6, H * 2, -1.6, { color: '#477592' });
    for (const x of [-0.6, 2.9]) { b.tube(M.steel, [[x, H * 2, 0.6], [x, H * 2 + 1.75, 0.6]], 0.02, { seg: 5 }); b.tube(M.steel, [[x, H * 2 + 1.7, 0.3], [x, H * 2 + 1.7, 0.9]], 0.014, { seg: 3 }); }
    for (const z of [0.35, 0.85]) b.tube(M.whitePaint, [[-0.6, H * 2 + 1.71, z], [1.1, H * 2 + 1.62, z], [2.9, H * 2 + 1.71, z]], 0.007, { seg: 3 });
    F.drape(b, fabric('#c98f86'), 0.35, H * 2 + 1.65, 0.85, 1.25, 1.05, { seed: 2 }); F.drape(b, fabric('#d8cfb9'), 1.85, H * 2 + 1.64, 0.85, 1.2, 0.9, { seed: 5 }); F.drape(b, fabric('#7d9aa6'), 1.0, H * 2 + 1.64, 0.35, 1.3, 1.1, { seed: 9 });
    F.antenna(b, 3.2, H * 2, -2.1, 1.5);
    // 벽에 붙은 것
    b.side('front', D / 2, () => { F.wallLamp(b, 1.12, 1.75); b.box(blue, 0.35, 2.2, 0.3, 1.5, 0.05, 0.6, { bevel: 0.01, rx: 0.12, skip: 'z' }); b.box(M.concrete, 0.35, 0, 0.35, 1.3, 0.2, 0.7, { bevel: 0.02, skip: 'yz' }); F.acUnit(b, -3.1, H + 0.08, { bracket: false, pipe: 1.0, w: 0.6, h: 0.45 }); });
    b.side('left', W / 2, () => {
      F.downpipe(b, -2.5, H * 2 - 0.05); F.gasMeter(b, -1.95, 0.95, 1.5);
      // 벽화: 해와 바다, 갈매기
      const layer = (color, pts, z) => b.prism(mat(worn(color, { dirt: 0.25, blotch: 0.12 }), 0.9, P.plaster), 0, 0, z, pts, 0, { sides: false, maxEdge: 1.2 });
      const wave = (y, a, k, p) => [[2.6, 0.26], ...Array.from({ length: 15 }, (_, i) => { const x = 2.6 - (i / 14) * 4.0; return [x, y + a * Math.sin(x * k + p)]; }), [-1.4, 0.26]];
      layer('#e0b088', circle(0.95, 16, 0.7, 1.2, 0, Math.PI), 0.006); layer('#d9804f', circle(0.7, 16, 0.7, 1.2, 0, Math.PI), 0.01);
      layer('#86aebb', wave(1.2, 0.07, 3.1, 0.4), 0.014); layer('#5b8fa5', wave(0.92, 0.08, 2.6, 1.7), 0.018); layer('#3f7087', wave(0.6, 0.07, 3.3, 3), 0.022);
      for (const [x, y, s] of [[-0.75, 2.0, 1], [-0.25, 2.22, 0.7], [2.15, 2.1, 0.8]]) b.prism(paint('#f0ece0', 0.9), x, y, 0.012, [[0, 0], [0.16, 0.13], [0.34, 0.1], [0.17, 0.07], [0, -0.04], [-0.17, 0.07], [-0.34, 0.1], [-0.16, 0.13]].map((p) => p.map((v) => v * s)), 0, { sides: false });
    });
    b.side('back', D / 2, () => { F.downpipe(b, 3.4, H * 2 - 0.05); F.flue(b, -0.9, 2.0); F.acUnit(b, 3.0, 0.35, { pipe: 2.4 }); F.vent(b, 2.35, 2.05); b.box(M.concrete, -2.4, 0, 0.35, 1.1, 0.18, 0.6, { bevel: 0.02, skip: 'yz' }); });
    // 문 앞
    F.pot(b, -0.55, z0 + 0.3, { r: 0.17, h: 0.3, seed: 3 }); F.pot(b, -0.95, z0 + 0.45, { r: 0.13, h: 0.24, seed: 5, plant: 'twig' });
    F.stool(b, 1.5, z0 + 0.55, '#a84b3c');
    b.in(at(-2.3, 0, z0 + 0.95), () => { for (let i = 0; i < 4; i++) b.box(M.wood, 0, 0.38, -0.27 + i * 0.18, 1.7, 0.04, 0.165, { skip: 'yz' }); for (const x of [-0.72, 0.72]) for (const z of [-0.26, 0.26]) b.box(M.woodDark, x, 0, z, 0.08, 0.38, 0.08, { skip: 'yY' }); b.box(M.woodDark, 0, 0.3, 0.3, 1.6, 0.08, 0.04, { skip: 'z' }); });
  });
}

/** 팔작지붕의 모양. t는 처마에서 안쪽으로 들어간 거리이다. */
function giwaRoof(b, { A, B, G, eave, rise, lift, sx = 0.3 }) {
  const tile = mat((x, y, z) => { const k = 0.75 + 0.5 * noise(x * 3.3, y * 3, z * 3.3); return [0.085 * k, 0.09 * k, 0.1 * k]; }, 0.62, P.plaster);
  const bed = mat((x, y, z) => { const k = 0.7 + 0.5 * noise(x * 2, y * 2, z * 2); return [0.052 * k, 0.055 * k, 0.062 * k]; }, 0.85, P.plaster), lime = mat(worn('#cfc9bc', { dirt: 0, blotch: 0.15 }), 0.95, P.plaster);
  if (b.far) bed.pattern = P.rooftile;
  const up = (x, z) => lift * Math.abs(x / A) ** 3.2 * Math.abs(z / B) ** 3.2;
  const push = (x, z) => 1 + 0.045 * Math.abs(x / A) ** 3 * Math.abs(z / B) ** 3;
  const height = (t) => { const k = clamp(t / B); return eave + rise * (0.72 * k + 0.28 * k * k); };
  const point = (x, z, t, raise = 0) => [x * push(x, z), height(t) + up(x, z) + raise, z * push(x, z)];
  const d = A - G; // 추녀마루까지의 거리. 옆지붕의 깊이와 같다.
  for (const s of [1, -1]) {
    // 앞뒤 지붕
    const cols = [-A, -G - d * 0.66, -G - d * 0.33, -G, -G / 3, G / 3, G, G + d * 0.33, G + d * 0.66, A];
    for (let i = 0; i < cols.length - 1; i++) { const [a, c] = [cols[i], cols[i + 1]], full = Math.max(Math.abs(a), Math.abs(c)) <= G + 1e-6; b.patch(bed, (u, v) => { const x = lerp(a, c, u), t = v * (full ? B : A - Math.abs(x)); return point(x, s * (B - t), t); }, 1, full ? 3 : 2, { flip: s < 0 }); }
    const n = Math.round((2 * A) / sx);
    for (let i = 1; i < n; i++) {
      const x = -A + (i * 2 * A) / n, T = Math.abs(x) <= G ? B : A - Math.abs(x);
      if (T < 0.18) continue;
      row(b, tile, (v) => point(x, s * (B + 0.02 - T * v), T * v, 0.01), [1, 0, 0], T > 1.4 ? 3 : T > 0.7 ? 2 : 1, s);
    }
    // 옆지붕
    for (let i = 0; i < 6; i++) { const a = lerp(-B, B, i / 6), c = lerp(-B, B, (i + 1) / 6); b.patch(bed, (u, v) => { const z = lerp(a, c, u), t = v * Math.min(d, B - Math.abs(z)); return point(s * (A - t), z, t); }, 1, 2, { flip: s > 0 }); }
    const m = Math.round((2 * B) / sx);
    for (let i = 1; i < m; i++) { const z = -B + (i * 2 * B) / m, T = Math.min(d, B - Math.abs(z)); if (T >= 0.18) row(b, tile, (v) => point(s * (A + 0.02 - T * v), z, T * v, 0.01), [0, 0, 1], T > 0.7 ? 2 : 1, -s); }
    // 합각
    const y0 = height(d) - 0.02, zg = B - d, y1 = height(B);
    b.in(at(s * (G - 0.02), 0, 0, (s * Math.PI) / 2), () => { b.prism(lime, 0, 0, 0, [[-zg, y0], [zg, y0], [0, y1]], 0, { sides: false }); b.box(M.woodDark, 0, y0 + 0.02, 0.01, zg * 1.5, 0.06, 0.03, { skip: 'z' }); b.box(M.woodDark, 0, y0, 0.01, 0.06, y1 - y0 - 0.1, 0.03, { skip: 'z' }); });
    // 내림마루와 추녀마루
    for (const q of [1, -1]) {
      ridge(b, tile, lime, Array.from({ length: 4 }, (_, i) => { const t = lerp(B - 0.1, d - 0.1, i / 3); return point(s * (G - 0.02), q * (B - t), t, 0.02); }), 0.13, 0.13);
      ridge(b, tile, lime, Array.from({ length: 5 }, (_, i) => { const t = lerp(d, 0.02, i / 4); return point(s * (A - t), q * (B - t), t, 0.02); }), 0.13, 0.13);
    }
  }
  // 용마루: 가운데가 살짝 처지고 끝이 들린다.
  ridge(b, tile, lime, Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1; return [u * (G + 0.12), height(B) - 0.05 + 0.16 * Math.abs(u) ** 2.4, 0]; }), 0.19, 0.27);
  for (const s of [-1, 1]) b.prism(tile, s * (G + 0.1), height(B) + 0.3, -0.07, [[0, 0], [s * 0.1, 0.02], [s * 0.15, 0.2], [s * 0.06, 0.3], [-s * 0.02, 0.18]], 0.14, { back: true });
  return { point, height };
}
/** 수키와 한 줄. 반원 모양의 골과 처마 끝의 막새 */
function row(b, material, path, across, segments, s) {
  if (b.far) return;
  const r = 0.072, a = [Math.PI, Math.PI * 0.667, Math.PI * 0.333, 0];
  const f = (u, v) => { const p = path(v), t = Math.PI * (1 - u); return [p[0] + across[0] * Math.cos(t) * r, p[1] + Math.sin(t) * r, p[2] + across[2] * Math.cos(t) * r]; };
  b.patch(material, f, 3, segments, { flip: s < 0 });
  const e = path(0), pts = a.map((t) => [Math.cos(t) * r, Math.sin(t) * r]);
  b.prism(tone(material, '#6d6f74'), e[0], e[1], e[2], [...pts, [0, -r * 0.7]], 0, { sides: false, ry: across[0] ? (s > 0 ? 0 : Math.PI) : (s > 0 ? -Math.PI / 2 : Math.PI / 2) });
}
/** 기와를 쌓은 마루. 아래에 흰 회반죽 띠가 있다. */
function ridge(b, tile, lime, points, w, h) {
  const last = points.length - 1;
  const dir = (i) => { const p = points[Math.max(0, i - 1)], q = points[Math.min(last, i + 1)], l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; return [(q[2] - p[2]) / l, -(q[0] - p[0]) / l]; };
  const shape = [[-w / 2, -0.06], [-w / 2, h * 0.72], [-w * 0.3, h], [w * 0.3, h], [w / 2, h * 0.72], [w / 2, -0.06]];
  const quadStrip = (k0, k1, m) => b.patch(m, (u, v) => { const i = clamp(Math.floor(v * last + 1e-6), 0, last - 1), t = v * last - i, n0 = dir(i), n1 = dir(i + 1), S = shape[k0], E = shape[k1], o = lerp(S[0], E[0], u), y = lerp(S[1], E[1], u); const a = points[i], c = points[i + 1]; return [lerp(a[0] + n0[0] * o, c[0] + n1[0] * o, t), lerp(a[1], c[1], t) + y, lerp(a[2] + n0[1] * o, c[2] + n1[1] * o, t)]; }, 1, last, {});
  quadStrip(0, 1, lime); quadStrip(1, 2, tile); quadStrip(2, 3, tile); quadStrip(3, 4, tile); quadStrip(4, 5, lime);
  for (const i of [0, last]) { const n = dir(i), p = points[i]; b.prism(tile, p[0], p[1], p[2], shape, 0, { sides: false, back: true, ry: Math.atan2(-n[1], n[0]) }); }
}

/** 창호지 문 두 짝이나 네 짝 */
function hanji(b, x, y, w, h, leaves, lit, r = 0.1) {
  const wood = tone(M.woodDark, M.woodDark.color), iw = w / leaves;
  b.in(at(x, y, -r), () => {
    F.frame(b, wood, 0, 0, 0, w, h, 0.06, 0.09, false);
    b.prism(wood, 0, h / 2, 0.006, F.rect(w, h), 0, { sides: false });
    for (let i = 0; i < leaves; i++) {
      const cx = -w / 2 + iw * (i + 0.5), pw = iw - 0.1, ph = h - 0.16, on = Array.isArray(lit) ? lit[i % lit.length] : lit;
      F.frame(b, wood, cx, 0.06, 0.02, iw - 0.05 + 0.02, h - 0.12, 0.05, 0.04, false);
      b.prism(mat(on ? '#ffd9a0' : '#b9ae97', 0.85, on ? P.fabric : P.fabric, on ? { emissive: on, bakeAO: false } : {}), cx, 0.08 + ph / 2, 0.025, F.rect(pw, ph), 0, { sides: false });
      if (b.far) continue;
      for (let k = 1; k < 4; k++) b.box(wood, cx - pw / 2 + (pw * k) / 4, 0.08, 0.04, 0.014, ph, 0.014, { skip: 'yYz' });
      for (const t of [0.1, 0.16, 0.47, 0.53, 0.84, 0.9]) b.box(wood, cx, 0.08 + ph * t, 0.04, pw, 0.014, 0.012, { skip: 'xXz' });
      if (i % 2 === 0) b.lathe(M.iron, cx + iw / 2 - 0.08, h * 0.45, 0.065, [[0.03, 0], [0.036, 0.012], [0.03, 0.024]], 6, { rx: Math.PI / 2 });
    }
  });
}

/** 돌담. 울퉁불퉁한 돌벽 위에 기와를 얹는다. x를 따라 가운데가 원점이다. */
function stoneWall(b, length, h = 0.95, seed = 1) {
  const t = 0.34, n = b.far ? 2 : Math.round(length / 0.46), v = b.far ? 1 : 3, tile = mat((x, y, z) => { const k = 0.7 + 0.55 * noise(x * 4, y * 4, z * 4); return [0.08 * k, 0.085 * k, 0.095 * k]; }, 0.66, P.plaster);
  const stone = mat((x, y, z) => { const k = 0.6 + 0.7 * noise(x * 3.1 + seed, y * 4.3, z * 3.1), w = noise(x * 1.3, y * 2, z + seed); const c = [0.3, 0.275, 0.24].map((q, i) => q * k * (1 + (w - 0.5) * [0.25, 0.05, -0.25][i])); return c.map((q) => q * lerp(0.62, 1, smooth(0, 0.4, y))); }, 0.95, P.stone);
  for (const s of [1, -1]) b.patch(stone, (u, w) => { const i = u * n, j = w * v, out = 0.05 * noise(i * 2.7 + seed, j * 3.1, s * 5 + seed); return [lerp(-length / 2, length / 2, u) + (i > 0 && i < n ? 0.12 * (noise(i * 3, j * 5, seed) - 0.5) : 0), w * h, s * (t / 2 + out - 0.02 + 0.03 * (1 - w))]; }, n, v, { flip: s < 0, flat: true });
  for (const s of [-1, 1]) b.box(stone, (s * (length - 0.02)) / 2, 0, 0, 0.02, h, t, { skip: s > 0 ? 'xyY' : 'XyY' });
  for (const s of [1, -1]) b.patch(tile, (u, w) => [lerp(-length / 2 - 0.05, length / 2 + 0.05, u), h + 0.17 - 0.16 * w, s * (0.02 + 0.28 * w)], 2, 1, { flip: s > 0 });
  b.box(tone(tile, '#3a3c40'), 0, h - 0.01, 0, length + 0.1, 0.02, 0.6, { skip: 'YxX' });
  const c = b.far ? -1 : Math.round(length / 0.31);
  for (let i = 0; i <= c; i++) { const x = lerp(-length / 2, length / 2, i / c); for (const s of [1, -1]) b.tube(tile, [[x, h + 0.16, 0], [x, h + 0.02, s * 0.31]], 0.05, { seg: 4 }); }
  b.tube(tile, [[-length / 2 - 0.06, h + 0.2, 0], [length / 2 + 0.06, h + 0.2, 0]], 0.075, { seg: 6, caps: 'se' });
  b.snow(0, h + 0.17, 0, length, 0.5, { thick: 0.1, cover: 0.5, cell: 0.4, seed, scale: 0.8, edge: 0.18 });
}

export function giwa(b) {
  const W = 7.4, D = 4.0, y0 = 0.38, H = 2.0;
  const clay = plaster('#d8cdb6', { base: 0.4, dirt: 0.35, blotch: 0.12 }), wood = M.woodDark;
  b.in(at(0.2, 0, -1.35), () => {
    b.box(M.stone, 0, 0, 0.1, W + 1.0, y0 - 0.06, D + 1.1, { bevel: 0.04, skip: 'y', maxEdge: 1.3 });
    b.box(M.stone, -1.2, 0, D / 2 + 0.95, 1.2, 0.18, 0.4, { bevel: 0.04, skip: 'y' });
    // 기둥과 도리
    const bays = [-W / 2, -W / 6 - 0.35, W / 6 + 0.1, W / 2], back = D / 2, inner = D / 2 - 0.95;
    const beside = (...xs) => xs.flatMap((x) => [x - 0.12, x + 0.12]);
    for (const x of bays) for (const z of [back, -back]) { b.box(wood, x, y0, z, 0.17, H + 0.05, 0.17, { bevel: 0.015, skip: 'yY', maxEdge: 1.1 }); b.cyl(M.stone, x, y0 - 0.09, z, 0.18, 0.1, { seg: 7, r1: 0.14 }); }
    for (const z of [back, -back]) b.box(wood, 0, y0 + H - 0.16, z, W + 0.5, 0.2, 0.15, { bevel: 0.015 });
    for (const x of [-W / 2, W / 2]) b.box(wood, x, y0 + H - 0.16, 0, 0.15, 0.2, D + 0.5, { bevel: 0.015 });
    // 앞쪽 왼편 두 칸은 툇마루가 있어 벽이 안으로 들어간다.
    const wL = bays[2] - bays[0], cL = (bays[2] + bays[0]) / 2, wR = bays[3] - bays[2], cR = (bays[3] + bays[2]) / 2;
    b.side('front', inner, () => {
      b.wall(clay, wL, H, [{ x: -1.25, y: 0.3, w: 1.35, h: 1.45, r: 0.09 }, { x: 1.2, y: 0.12, w: 1.95, h: 1.68, r: 0.09 }], { lines: [1.2], step: 2 });
      hanji(b, -1.25, 0.3, 1.35, 1.45, 2, [0.55, 0.75], 0.09); hanji(b, 1.2, 0.12, 1.95, 1.68, 3, [0.7, 0.6, 0.45], 0.09);
      b.box(wood, 0, 1.86, 0.015, wL, 0.09, 0.05, { skip: 'zxX' }); b.box(wood, -0.18, 0.05, 0.015, 0.1, H, 0.05, { skip: 'zyY' });
    }, cL, y0);
    b.side('front', back, () => {
      b.wall(clay, wR, H, [{ x: 0.1, y: 0.05, w: 1.15, h: 1.7, r: 0.1 }], { lines: [1.2], columns: beside(-wR / 2, wR / 2), step: 2 });
      b.in(at(0.1, 0.05, 0), () => { F.frame(b, wood, 0, 0, -0.1, 1.15, 1.7, 0.06, 0.12, false); for (const s of [-1, 1]) { b.box(M.wood, s * 0.26, 0.05, -0.05, 0.5, 1.6, 0.04, { skip: 'yYz' }); for (const y of [0.3, 1.3]) b.box(wood, s * 0.26, y, -0.02, 0.5, 0.06, 0.03, { skip: 'z' }); b.lathe(M.iron, s * 0.07, 0.85, -0.02, [[0.035, 0], [0.04, 0.012], [0.035, 0.024]], 6, { rx: Math.PI / 2 }); } });
      for (const y of [0.55, 1.86]) b.box(wood, 0, y, 0.01, wR, 0.09, 0.04, { skip: 'zxX' });
    }, cR, y0);
    b.side('right', bays[2], () => b.wall(clay, 0.95, H, [], { lines: [] }), 0, y0);
    b.in(at(bays[2], y0, (back + inner) / 2, -Math.PI / 2), () => b.wall(clay, 0.95, H, [], { lines: [] }));
    F.facade(b, 'left', W / 2, clay, D - 0.95, H, [{ x: 0.1, y: 0.65, w: 0.9, h: 0.75, r: 0.09, fit: false }], { shift: -0.475, y: y0, lines: [1.2], columns: beside(-(D - 0.95) / 2, (D - 0.95) / 2), step: 2 });
    b.side('left', W / 2, () => { hanji(b, -0.375, y0 + 0.65, 0.9, 0.75, 2, 0.5, 0.09); for (const y of [0.45, 1.6]) b.box(wood, -0.475, y0 + y, 0.01, D - 0.95, 0.08, 0.04, { skip: 'zxX' }); b.box(wood, 0.95 / 2 + 1.05 - 0.475, y0, 0, 0.14, H, 0.12, { skip: 'yYz' }); });
    F.facade(b, 'right', W / 2, clay, D, H, [{ x: 0.5, y: 1.1, w: 0.8, h: 0.5, r: 0.09, kind: 'fixed', cols: 5, lit: null, metal: wood, sill: false }], { y: y0, lines: [1.2], columns: beside(-D / 2, D / 2), step: 2 });
    F.facade(b, 'back', D / 2, clay, W, H, [{ x: -1.9, y: 0.6, w: 1.0, h: 0.9, r: 0.09, fit: false }, { x: 1.7, y: 0.7, w: 1.0, h: 0.8, r: 0.09, kind: 'slide', lit: null, metal: wood, sill: false }], { y: y0, lines: [1.2], columns: beside(...bays.map((x) => -x)), step: 2 });
    b.side('back', D / 2, () => { hanji(b, -1.9, y0 + 0.6, 1.0, 0.9, 2, 0.4, 0.09); for (const y of [0.45, 1.65]) b.box(wood, 0, y0 + y, 0.01, W, 0.08, 0.04, { skip: 'zxX' }); });
    b.side('right', W / 2, () => { for (const y of [0.45, 1.65]) b.box(wood, 0, y0 + y, 0.01, D, 0.08, 0.04, { skip: 'zxX' }); });
    // 툇마루
    b.box(M.planks, cL, y0 + 0.02, inner + 0.48, wL - 0.05, 0.05, 0.94, { skip: 'xXyzZ', maxEdge: 1.6 });
    b.box(M.wood, cL, y0 - 0.06, back - 0.02, wL - 0.1, 0.1, 0.05, { skip: 'z' });
    // 고무신 두 켤레
    for (const [i, x] of [-1.42, -1.33, -1.08, -0.99].entries()) b.lathe(mat(i < 2 ? '#d8d4ca' : '#41474d', 0.5), x, 0.2, D / 2 + 0.95, [[0.035, 0], [0.04, 0.03], [0, 0.045]], 6, { s: [0.9, 1, 2.1] });
    // 서까래와 지붕
    const A = W / 2 + 0.95, B = D / 2 + 0.95, G = A - 1.25, eave = y0 + H + 0.12;
    const { point } = giwaRoof(b, { A, B, G, eave, rise: 1.62, lift: 0.42, sx: 0.36 });
    const soffit = mat(worn('#b39d7d', { dirt: 0 }), 0.9, P.plaster);
    b.prism(M.woodDark, 0, y0 + H - 0.02, 0, F.rect(W, D), 0, { sides: false, rx: Math.PI / 2 });
    for (const s of [1, -1]) {
      b.patch(soffit, (u, v) => { const x = lerp(-A, A, u), z = s * lerp(B - 0.03, D / 2 - 0.1, v), p = point(x, s * (B - 0.03), 0.02); return [lerp(p[0], clamp(x, -W / 2 - 0.05, W / 2 + 0.05), v), lerp(p[1] - 0.09, y0 + H + 0.07, v), lerp(p[2], z, v)]; }, 8, 1, { flip: s > 0 });
      b.patch(soffit, (u, v) => { const z = lerp(-B, B, u), x = s * lerp(A - 0.03, W / 2 - 0.1, v), p = point(s * (A - 0.03), z, 0.02); return [lerp(p[0], x, v), lerp(p[1] - 0.09, y0 + H + 0.07, v), lerp(p[2], clamp(z, -D / 2 - 0.05, D / 2 + 0.05), v)]; }, 6, 1, { flip: s < 0 });
      const n = b.far ? -1 : 17; for (let i = 0; i <= n; i++) { const x = lerp(-A + 0.12, A - 0.12, i / n), q = point(x, s * (B - 0.1), 0.05), e = [clamp(x, -W / 2, W / 2), y0 + H + 0.03, s * (D / 2 - 0.05)]; b.tube(M.wood, [[e[0], e[1], e[2]], [q[0], q[1] - 0.135, q[2]]], 0.045, { seg: 3, caps: 'e' }); }
      const m = b.far ? 0 : 8; for (let i = 1; i < m; i++) { const z = lerp(-B + 0.12, B - 0.12, i / m), q = point(s * (A - 0.1), z, 0.05); b.tube(M.wood, [[s * (W / 2 - 0.05), y0 + H + 0.03, clamp(z, -D / 2, D / 2)], [q[0], q[1] - 0.135, q[2]]], 0.045, { seg: 3, caps: 'e' }); }
      // 처마 끝을 막는 평고대
      b.patch(wood, (u, v) => { const p = point(lerp(-A, A, u), s * B, 0); return [p[0], p[1] - 0.1 * v, p[2]]; }, 10, 1, { flip: s > 0 }); b.patch(wood, (u, v) => { const p = point(s * A, lerp(-B, B, u), 0); return [p[0], p[1] - 0.1 * v, p[2]]; }, 8, 1, { flip: s < 0 });
    }
    // 북쪽 지붕에 남은 눈
    const snowOn = (x0, x1, t0, t1, seed, s, cover) => {
      const g = snowGeometry(x1 - x0, t1 - t0, { thick: 0.1, cover, cell: 0.42, seed, edge: 0.45, scale: 0.8 }), pos = g.attributes.position, nor = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        const x = (x0 + x1) / 2 + pos.getX(i) * s, t = (t0 + t1) / 2 - pos.getZ(i), p = point(x, s * (B - t), t), q = point(x, s * (B - t - 0.05), t + 0.05), tilt = Math.atan2(q[1] - p[1], 0.05), c = Math.cos(tilt), k = Math.sin(tilt), [nx, ny, nz] = [nor.getX(i), nor.getY(i), nor.getZ(i)];
        pos.setXYZ(i, p[0], p[1] + 0.035 + pos.getY(i), p[2]);
        nor.setXYZ(i, nx * s, ny * c - nz * k, s * (ny * k + nz * c));
      }
      b.put(g, M.snow);
    };
    snowOn(-3.4, 3.4, 0.25, 2.8, 3, -1, 0.3); snowOn(-3.7, -0.2, 0.1, 1.7, 8, 1, 0.42); snowOn(0.3, 3.4, 0.9, 2.8, 14, 1, 0.4);
    // 굴뚝
    b.box(mat(worn('#a07a60', { blotch: 0.2, scale: 3 }), 0.95, P.brick), W / 2 + 0.75, 0, -1.6, 0.44, 1.7, 0.44, { bevel: 0.015, skip: 'y', maxEdge: 0.9 }); b.box(M.stone, W / 2 + 0.75, 1.7, -1.6, 0.56, 0.07, 0.56, { bevel: 0.015 }); b.cyl(M.terracotta, W / 2 + 0.75, 1.77, -1.6, 0.11, 0.24, { seg: 8 });
    // 처마 끝 전등과 마른 곶감
    b.lathe(glow('#ffc27a', 1), cL + 0.1, y0 + H - 0.3, D / 2 - 0.35, [[0, 0], [0.05, 0.04], [0.02, 0.1]], 7); b.tube(M.black, [[cL + 0.1, y0 + H - 0.2, D / 2 - 0.35], [cL + 0.1, y0 + H + 0.05, D / 2 - 0.35]], 0.008, { seg: 3 });
    for (let k = 0; k < 4; k++) { const x = bays[0] + 0.45 + k * 0.18; b.tube(mat('#b9a67d', 0.95, P.rope), [[x, y0 + H - 0.16, D / 2 + 0.09], [x, y0 + H - 0.75, D / 2 + 0.09]], 0.006, { seg: 3 }); for (let j = 0; j < 3; j++) b.lathe(mat('#a4532a', 0.6), x, y0 + H - 0.4 - j * 0.17, D / 2 + 0.09, [[0, 0], [0.036, 0.016], [0.04, 0.05], [0, 0.082]], 5, { crease: 3 }); }
  });
  // 마당: 장독대와 돌담
  b.in(at(3.6, 0, 1.6), () => { b.box(M.stone, 0.1, 0, 0, 1.7, 0.16, 1.3, { bevel: 0.03, skip: 'y' }); F.jar(b, -0.35, -0.25, 0.27, { y: 0.16 }); F.jar(b, 0.3, -0.28, 0.23, { y: 0.16 }); F.jar(b, -0.1, 0.27, 0.18, { y: 0.16 }); });
  b.in(at(-3.2, 0, 3.55), () => stoneWall(b, 3.6, 0.92, 2));
  b.in(at(3.35, 0, 3.55), () => stoneWall(b, 3.3, 0.92, 5));
  b.in(at(-4.92, 0, 1.38, Math.PI / 2), () => stoneWall(b, 4.7, 0.92, 9));
}

export function slate(b) {
  const W = 7.0, D = 4.4, H = 2.15, ridgeY = 3.55, wall = plaster('#ddd8cb', { blotch: 0.13 }), band = mat(worn('#7fa3ad', { dirt: 0.5, blotch: 0.14 }), 0.8, P.paint);
  const roof = mat((x, y, z) => { const c = F.tint('#557f93'), k = 0.72 + 0.5 * noise(x * 1.1, y * 1.2, z * 1.4), rust = smooth(0.66, 0.85, noise(x * 1.9 + 4, y * 2, z * 1.9)); return c.map((v, i) => lerp(v * k, F.tint('#7a4a33')[i], rust * 0.75)); }, 0.62, P.metal, { metal: 0.12 });
  b.in(at(0.45, 0, -0.6), () => {
    b.box(M.concrete, 0, 0, 0.12, W + 0.5, 0.2, D + 0.75, { bevel: 0.025, skip: 'y', maxEdge: 2 });
    // 앞쪽: 알루미늄 유리문을 단 마루와 나무문
    F.facade(b, 'front', D / 2, wall, W, H, [
      { x: -0.75, y: 0.24, w: 3.3, h: 1.72, r: 0.12, door: 'slide', sashes: 4, lit: ['warm', 'curtain', 'warm', null], pulls: [-0.08, 0.08] },
      { x: 2.15, y: 0.2, w: 0.92, h: 1.75, door: 'wood', color: '#5d7f86', lit: 'amber' },
    ]);
    F.facade(b, 'left', W / 2, wall, D, H, [{ x: 0.6, y: 0.85, w: 1.2, h: 0.9, kind: 'slide', lit: null, metal: M.wood }]);
    F.facade(b, 'right', W / 2, wall, D, H, [{ x: -0.4, y: 0.9, w: 1.0, h: 0.8, kind: 'case', cols: 2, rows: 2, lit: ['amber', null], metal: paint('#5d7f86'), snow: 1, seed: 3 }]);
    F.facade(b, 'back', D / 2, wall, W, H, [{ x: -1.9, y: 0.95, w: 1.1, h: 0.8, kind: 'slide', lit: ['curtain', null], bars: true }, { x: 1.6, y: 0.2, w: 0.85, h: 1.7, door: 'wood', color: '#75675a', light: false }]);
    for (const [side, d, w, list] of [['front', D / 2, W, [[-2.95, 1.1], [1.3, 0.76], [3.06, 0.88]]], ['right', W / 2, D, [[0, D]]], ['left', W / 2, D, [[0, D]]]]) b.side(side, d, () => { void w; for (const [x, l] of list) b.box(band, x, 0.18, 0.006, l, 0.52, 0.012, { skip: 'yzxX', maxEdge: 1.6 }); });
    // 박공벽과 지붕
    for (const s of ['right', 'left']) b.side(s, W / 2, () => { b.prism(wall, 0, 0, 0, [[-D / 2, H], [D / 2, H], [0, ridgeY - 0.06]], 0, { sides: false, maxEdge: 1.6 }); F.vent(b, 0, H + 0.45, 0.24); });
    const over = 0.55, z1 = D / 2 + over, x1 = W / 2 + 0.38, soffit = mat('#6d655a', 0.95);
    for (const s of [1, -1]) {
      b.in(at(0, 0, 0, s > 0 ? 0 : Math.PI), () => {
        const slope = (ridgeY - H) / (D / 2), ey = H - over * slope + 0.05;
        corrugated(b, roof, -x1, x1, [ey, z1], [ridgeY, 0], { pitch: 0.28, rows: 3, under: soffit });
        b.box(M.wood, 0, ey - 0.13, z1 - 0.05, x1 * 2, 0.1, 0.035, { skip: 'zY' });
        F.gutter(b, -x1, x1, ey - 0.05, z1 + 0.05, { material: M.pvcGrey });
      });
    }
    const drop = H - over * ((ridgeY - H) / (D / 2)) + 0.05;
    for (const q of ['left', 'right']) b.side(q, x1 - 0.02, () => b.prism(paint('#cfc9ba', 0.7), 0, 0, 0, [[-z1, drop - 0.13], [0, ridgeY - 0.13], [z1, drop - 0.13], [z1, drop + 0.02], [0, ridgeY + 0.02], [-z1, drop + 0.02]], 0.035, { back: true }));
    b.box(roof, 0, ridgeY - 0.04, 0, x1 * 2 + 0.04, 0.09, 0.32, { bevel: 0.035, skip: 'y' });
    // 지붕에 남은 눈과 지붕을 누르는 타이어
    const slope = Math.atan2(ridgeY - H, D / 2);
    b.in(at(-1.0, (H + ridgeY) / 2 + 0.03, -D / 4 - 0.05, 0, 1, 1, 1, -slope), () => b.snow(0.8, 0.005, 0.02, 7.2, 2.75, { thick: 0.1, cover: 0.42, cell: 0.42, seed: 57, edge: 0.35, scale: 0.85 }));
    b.in(at(1.2, (H + ridgeY) / 2 + 0.03, D / 4 + 0.05, 0, 1, 1, 1, slope), () => b.snow(0.1, 0.005, 0, 5.0, 2.7, { thick: 0.08, cover: 0.57, cell: 0.4, seed: 53, edge: 0.3, scale: 0.95 }));
    b.in(at(-2.1, (H + ridgeY) / 2 + 0.05, D / 4, 0, 1, 1, 1, slope), () => b.lathe(M.rubber, 0, 0, 0, [[0.17, 0.02], [0.27, 0], [0.31, 0.07], [0.27, 0.14], [0.17, 0.12], [0.17, 0.02]], 10, { crease: 2 }));
    // 굴뚝
    b.box(mat(worn('#96543f', { blotch: 0.2, scale: 3 }), 0.95, P.brick), W / 2 + 0.24, 0, -1.3, 0.42, 3.35, 0.42, { skip: 'y', maxEdge: 1.7 }); b.box(M.concrete, W / 2 + 0.24, 3.35, -1.3, 0.54, 0.08, 0.54, { bevel: 0.015 }); b.cyl(M.terracotta, W / 2 + 0.24, 3.43, -1.3, 0.11, 0.26, { seg: 8 });
    b.side('front', D / 2, () => {
      F.wallLamp(b, 1.42, 1.72); F.gasMeter(b, -3.05, 0.85, 1.0); b.box(M.concrete, 2.15, 0, 0.62, 1.1, 0.14, 0.4, { bevel: 0.02, skip: 'y' });
      // 문패와 우편함
      b.box(M.wood, 2.86, 1.35, 0.01, 0.1, 0.28, 0.02, { skip: 'z' }); b.box(paint('#a5432f', 0.5), 3.12, 1.05, 0.09, 0.24, 0.3, 0.16, { bevel: 0.02, skip: 'z' }); b.box(M.black, 3.12, 1.24, 0.172, 0.16, 0.02, 0.004, { skip: 'z' });
      // 벽에 건 부표와 밧줄
      F.buoy(b, -2.72, 1.35, 0.14, 0.13, '#c9672f'); F.buoy(b, -2.95, 1.1, 0.14, 0.12, '#d8d2c2', { rope: 0.35 });
    });
    b.side('left', W / 2, () => {
      // 장작과 연탄
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - (j % 2); i++) b.cyl(i % 3 ? M.wood : M.woodGrey, -1.75 + i * 0.17 + (j % 2) * 0.085, 0.1 + j * 0.145, 0.05, 0.082, 0.5, { rx: Math.PI / 2, seg: 5, caps: 't', turn: i + j });
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - (j === 2 ? 1 : 0); i++) b.cyl(mat(j === 2 ? '#a48e78' : i === 1 ? '#c1a68c' : '#2c2a2a', 0.98), -0.35 + i * 0.27, j * 0.2, 0.26, 0.125, 0.195, { seg: 8 });
    });
    b.side('right', W / 2, () => { F.gasTank(b, 1.35, 0.25); F.gasTank(b, 1.72, 0.25, { h: 0.8 }); });
    b.side('back', D / 2, () => { F.flue(b, 0.2, 1.7, 1.3); F.downpipe(b, 3.35, H - 0.2, { from: 0.5 }); });
    // 앞마당
    const z = D / 2 + 1.0;
    F.jar(b, 3.35, z + 0.1, 0.22); F.jar(b, 2.95, z + 0.35, 0.17, { snow: false });
    F.pot(b, -2.6, z - 0.2, { r: 0.17, h: 0.26, material: M.rubberBasin, seed: 7 }); F.pot(b, -3.0, z + 0.05, { r: 0.13, h: 0.3, material: mat('#8c8a80', 0.8), seed: 3, plant: 'twig' });
    F.bucket(b, 1.15, z + 0.2, 0.3, 0.2, M.rubberBasin); F.ropeCoil(b, 0.35, 0, z + 0.45, 0.22, 3); F.trap(b, -1.9, 0, z + 0.5, {}); F.trap(b, -1.85, 0.22, z + 0.52, { ry: 1 });
    // 평상 겸 의자
    b.box(M.woodGrey, -0.6, 0.32, z + 0.05, 1.3, 0.05, 0.36, { bevel: 0.012 }); for (const x of [-1.1, -0.1]) b.box(M.woodGrey, x, 0, z + 0.05, 0.07, 0.32, 0.3, { skip: 'yY' });
  });
  // 옆에 붙은 창고
  b.in(at(-3.75, 0, -1.0), () => {
    const old = mat(worn('#a89d8a', { blotch: 0.18, dirt: 0.5 }), 0.95, P.plaster), w = 1.5, d = 3.0;
    F.facade(b, 'front', d / 2, old, w, 1.8, [{ x: 0, y: 0.05, w: 0.8, h: 1.55, door: 'wood', color: '#7b7062', light: false }], { lines: [] });
    F.facade(b, 'left', w / 2, old, d, 1.55, [], {}); F.facade(b, 'back', d / 2, old, w, 1.8, [], {});
    b.in(at(0, 0, 0, -Math.PI / 2), () => corrugated(b, roof, -d / 2 - 0.25, d / 2 + 0.25, [1.62, w / 2 + 0.25], [2.02, -w / 2 - 0.05], { pitch: 0.3, rows: 1, under: mat('#5d564c', 0.95) }));
  });
}

export function brick(b) {
  const W = 7.0, D = 6.0, H = 2.62, red = mat(worn('#93594a', { blotch: 0.18, scale: 1.3, dirt: 0.35 }), 0.93, P.brick), band = mat(worn('#d2ccbf', { dirt: 0.3, blotch: 0.1 }), 0.9, P.concrete);
  const steel = paint('#50605c', 0.5, { metal: 0.3 });
  b.in(at(0, 0, -0.7), () => {
    b.box(M.concrete, 0, 0, 0, W + 0.12, 0.34, D + 0.12, { bevel: 0.02, skip: 'y', maxEdge: 2 });
    // 1층은 오른쪽 앞이 들어간 현관이다.
    F.facade(b, 'front', D / 2, red, W, H, [
      { x: -1.75, y: 0.75, w: 2.4, h: 1.35, kind: 'slide', lit: ['warm', 'curtain'], sill: band, snow: 1, seed: 1 },
      { x: 1.75, y: 0.3, w: 1.9, h: 2.02, r: 0.95, fit: false },
    ]);
    b.side('front', D / 2, () => {
      b.in(at(1.75, 0.3, -0.95), () => { b.wall(red, 1.9, 2.02, [{ x: -0.3, y: 0.0, w: 0.98, h: 1.82, r: 0.05 }], { lines: [], band: 0.1 }); b.in(at(-0.3, 0, 0), () => F.doorUnit(b, { w: 0.98, h: 1.82, r: 0.05, style: 'wood', color: '#6b412c', lit: 'amber' })); });
      b.box(M.concrete, 1.75, 0.28, -0.45, 1.9, 0.02, 1.0, { skip: 'yxXzZ' });
      // 아치
      const arch = [[-0.95, 0.5], [-0.95, -0.02], ...Array.from({ length: 9 }, (_, i) => { const a = Math.PI - (i / 8) * Math.PI; return [Math.cos(a) * 0.86, Math.sin(a) * 0.4 - 0.02]; }), [0.95, -0.02], [0.95, 0.5]];
      b.prism(red, 1.75, 1.82, -0.2, arch, 0.2, { back: false });
      const trimArch = Array.from({ length: 9 }, (_, i) => { const a = Math.PI - (i / 8) * Math.PI; return [Math.cos(a) * 0.86, Math.sin(a) * 0.4]; });
      b.prism(band, 1.75, 1.8, 0, [...trimArch, ...trimArch.map(([x, y]) => [x * 1.13, y * 1.24]).reverse()], 0.035);
      for (let i = 0; i < 2; i++) b.box(M.concrete, 1.75, 0, 0.25 + i * -0.0 + (1 - i) * 0.28, 1.7, 0.15 * (i + 1), i ? 0.5 : 0.3, { bevel: 0.015, skip: 'yz' });
      b.lathe(glow('#ffc98a', 0.95), 1.75 + 0.55, 2.0, -0.5, [[0, -0.1], [0.07, -0.07], [0.08, 0]], 8);
    });
    F.facade(b, 'right', W / 2, red, D, H, [{ x: -0.8, y: 0.95, w: 1.5, h: 1.05, kind: 'slide', lit: ['amber', null], bars: true, sill: band }]);
    F.facade(b, 'left', W / 2, red, D, H, [{ x: 1.2, y: 0.95, w: 1.5, h: 1.05, kind: 'slide', lit: null, sill: band, snow: 1, seed: 4 }]);
    F.facade(b, 'back', D / 2, red, W, H, [{ x: -2.2, y: 0.3, w: 0.9, h: 1.8, door: 'steel', color: '#6f7f7a' }, { x: 1.2, y: 1.1, w: 1.4, h: 0.9, kind: 'slide', lit: ['warm', null], bars: true, sill: band }]);
    // 2층
    F.facade(b, 'front', D / 2, red, W, H, [
      { x: -1.75, y: 0.72, w: 2.4, h: 1.3, kind: 'slide', lit: [null, 'curtain'], sill: band, snow: 1, seed: 6 },
      { x: 1.75, y: 0.16, w: 1.8, h: 1.86, kind: 'slide', lit: ['amber', 'warm'], sill: false },
    ], { y: H });
    F.facade(b, 'right', W / 2, red, D, H, [{ x: 1.0, y: 0.9, w: 1.3, h: 1.0, kind: 'slide', lit: null, sill: band }], { y: H });
    F.facade(b, 'left', W / 2, red, D, H, [{ x: -0.3, y: 0.9, w: 1.5, h: 1.0, kind: 'slide', lit: ['curtain', null], sill: band }], { y: H });
    F.facade(b, 'back', D / 2, red, W, H, [{ x: -1.6, y: 0.9, w: 1.4, h: 1.0, kind: 'slide', lit: ['amber', null], sill: band }, { x: 1.7, y: 1.1, w: 0.7, h: 0.6, kind: 'slide', lit: null, sill: band }], { y: H });
    // 층 사이의 흰 띠와 창 위 인방
    b.put(prismGeometry(F.rect(W + 0.1, D + 0.1), 0.2, { holes: [F.rect(W - 0.02, D - 0.02)], back: true }), band, 0, H - 0.1, 0, { rx: -Math.PI / 2 });
    b.side('front', D / 2, () => { for (const y of [2.12, H + 2.04]) b.box(band, -1.75, y, 0.02, 2.7, 0.14, 0.07, { bevel: 0.012, skip: 'z' }); });
    // 발코니: 콘크리트 난간동자
    b.side('front', D / 2, () => {
      b.box(band, 1.75, H - 0.1, 0.55, 2.7, 0.2, 1.1, { bevel: 0.02, skip: 'z', maxEdge: 1.6 });
      const rail = [[0.44, 0.06], [0.44, 1.02], [3.06, 1.02], [3.06, 0.06]];
      for (let k = 0; k < 3; k++) { const p = rail[k], q = rail[k + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(l / 0.21); b.box(band, (p[0] + q[0]) / 2, H + 0.7, (p[1] + q[1]) / 2, k === 1 ? l + 0.14 : 0.13, 0.09, k === 1 ? 0.13 : l + 0.1, { bevel: 0.015 }); for (let i = 1; i < n; i++) b.lathe(band, lerp(p[0], q[0], i / n), H + 0.1, lerp(p[1], q[1], i / n), [[0.035, 0], [0.058, 0.18], [0.032, 0.42], [0.05, 0.6]], 5, { crease: 2 }); }
      for (const [x, z] of rail.slice(1, 3)) b.box(band, x, H + 0.08, z, 0.15, 0.78, 0.15, { bevel: 0.015, skip: 'y' });
      F.pot(b, 0.75, 0.85, { y: H + 0.1, r: 0.12, h: 0.2, seed: 4 });
    });
    // 옥상 난간과 기와 장식
    F.flatRoof(b, W, D, H * 2, { rise: 0.26, wallMat: red, coping: band, over: 0.1 });
    F.railing(b, [[-W / 2 + 0.08, H * 2 + 0.33, -D / 2 + 0.08], [-W / 2 + 0.08, H * 2 + 0.33, D / 2 - 0.08], [W / 2 - 0.08, H * 2 + 0.33, D / 2 - 0.08], [W / 2 - 0.08, H * 2 + 0.33, -D / 2 + 0.08]], { h: 0.5, material: steel, gap: 0, mid: 1, post: 1.5 });
    const roofTile = mat(worn('#8d5138', { dirt: 0, blotch: 0.2, scale: 2 }), 0.7, P.plaster);
    b.side('front', D / 2, () => { corrugated(b, roofTile, -W / 2 - 0.12, W / 2 + 0.12, [H * 2 - 0.22, 0.5], [H * 2 + 0.2, 0.02], { pitch: 0.24, amp: 0.035, rows: 1, under: band }); b.box(band, 0, H * 2 - 0.3, 0.44, W + 0.24, 0.08, 0.08, { skip: 'Y' }); b.snow(-0.9, H * 2 + 0.035, 0.27, 5.0, 0.56, { rx: 0.72, thick: 0.07, cover: 0.42, cell: 0.28, seed: 61, edge: 0.14 }); });
    b.snow(0.3, H * 2, -0.3, W - 0.7, D - 0.7, { thick: 0.1, cover: 0.44, cell: 0.75, seed: 63 });
    F.waterTank(b, -2.3, H * 2, -1.7, { color: '#bf9b45', r: 0.58, h: 1.05, stand: 0.45 });
    // 옥탑
    b.in(at(1.9, H * 2, -1.65), () => { F.facade(b, 'front', 1.0, red, 2.1, 1.95, [{ x: 0, y: 0.05, w: 0.8, h: 1.65, door: 'steel', color: '#59757a' }], { lines: [] }); F.facade(b, 'left', 1.05, red, 2, 1.95, [], { lines: [] }); F.facade(b, 'right', 1.05, red, 2, 1.95, [], { lines: [] }); F.facade(b, 'back', 1.0, red, 2.1, 1.95, [], { lines: [] }); b.box(band, 0, 1.93, 0, 2.5, 0.12, 2.4, { bevel: 0.02 }); b.snow(0, 2.05, 0, 2.3, 2.2, { thick: 0.09, cover: 0.3, cell: 0.5, seed: 65 }); });
    F.antenna(b, 0.4, H * 2, -2.4, 2.1, 0.2); F.jar(b, 0.1, 1.9, 0.0001 + 0.2, { y: H * 2 }); F.jar(b, -0.4, 2.1, 0.16, { y: H * 2 });
    b.side('right', W / 2, () => { F.gasMeter(b, 1.9, 0.95, 3.6); F.acUnit(b, 0.9, 0.45, { pipe: 3.4 }); F.downpipe(b, -2.75, H * 2 - 0.05); F.flue(b, 2.45, 2.0, 0.9); });
    b.side('left', W / 2, () => { F.downpipe(b, 2.75, H * 2 - 0.05); F.vent(b, -1.2, 2.15); F.dish(b, -1.6, H + 1.5, 0.12, 0.3); });
    b.side('back', D / 2, () => { b.box(M.concrete, -2.2, 0, 0.35, 1.1, 0.28, 0.6, { bevel: 0.02, skip: 'yz' }); F.flue(b, 0.0, 2.1); });
  });
  // 낮은 벽돌 담과 쪽문
  const cap = (x, z, l, ry = 0) => b.in(at(x, 0, z, ry), () => { b.box(red, 0, 0, 0, l, 0.85, 0.18, { skip: 'yY', maxEdge: 1.6 }); b.box(band, 0, 0.85, 0, l + 0.06, 0.08, 0.28, { bevel: 0.015 }); });
  cap(-1.7, 3.6, 3.7); cap(3.2, 3.6, 0.7); cap(-3.5, 2.95, 1.1, Math.PI / 2);
  for (const x of [0.25, 2.75]) { b.box(red, x, 0, 3.6, 0.32, 1.25, 0.32, { skip: 'yY', maxEdge: 1 }); b.box(band, x, 1.25, 3.6, 0.42, 0.1, 0.42, { bevel: 0.02 }); b.lathe(glow('#ffd2a0', 0.8), x, 1.35, 3.6, [[0.05, 0], [0.1, 0.07], [0.08, 0.17], [0, 0.21]], 8); }
  b.in(at(0.42, 0.08, 3.6, -1.15), () => { F.frame(b, steel, 0.55, 0, 0, 1.1, 0.95, 0.04, 0.03); for (let i = 1; i < 7; i++) b.box(steel, i * 0.157, 0.03, 0.015, 0.02, 0.9, 0.02, { skip: 'yY' }); b.box(steel, 0.55, 0.45, 0.02, 1.05, 0.04, 0.02); });
  F.pot(b, -2.9, 3.2, { r: 0.18, h: 0.3, seed: 12 }); F.pot(b, -2.35, 3.15, { r: 0.14, h: 0.26, seed: 14, plant: 'twig' });
}

export function shed(b) {
  const W = 5.8, D = 7.2, H = 2.5, top = 3.95;
  const sheet = mat((x, y, z) => { const c = F.tint('#6e9088'), k = 0.72 + 0.45 * noise(x * 0.9, y * 1.1, z * 0.9), rust = smooth(0.62, 0.86, noise(x * 1.7 + 9, y * 1.4, z * 1.7) + 0.2 * (1 - smooth(0, 0.8, y))); return c.map((v, i) => lerp(v * k, F.tint('#7a4a33')[i], rust * 0.85)); }, 0.6, P.metal, { metal: 0.2 });
  const roof = mat((x, y, z) => { const c = F.tint('#8c4a37'), k = 0.7 + 0.5 * noise(x * 1.1, y * 1.2, z * 1.1); return c.map((v) => v * k); }, 0.65, P.metal, { metal: 0.12 });
  // 세로 골이 있는 벽판. 구멍은 피해서 붙인다.
  const cladding = (x0, x1, y0, y1, slope = null) => { if (b.far) { b.patch(sheet, (u, v) => { const x = lerp(x0, x1, u); return [x, lerp(y0, slope ? slope(x) : y1, v), 0]; }, x0 * x1 < 0 ? 2 : 1, 1, {}); return; } const n = Math.max(1, Math.round((x1 - x0) / 0.27)), f = (u, v) => { const x = lerp(x0, x1, u); return [x, lerp(y0, slope ? slope(x) : y1, v), 0.02 * Math.sin(u * n * Math.PI * 2 + 0.6)]; }; b.patch(sheet, f, n * 3, 2, {}); };
  const gable = (x) => lerp(top, H, Math.abs(x) / (W / 2)) - 0.03;
  b.in(at(0, 0, -0.45), () => {
    b.box(M.concrete, 0, 0, 0.15, W + 0.3, 0.12, D + 0.6, { bevel: 0.02, skip: 'y', maxEdge: 2.2 });
    b.side('front', D / 2, () => { cladding(-W / 2, -1.45, 0.1, 0, gable); cladding(1.45, W / 2, 0.1, 0, gable); cladding(-1.45, 1.45, 2.2, 0, gable); });
    b.side('back', D / 2, () => { cladding(-W / 2, W / 2, 0.1, 0, gable); b.in(at(1.2, 1.25, 0.03), () => F.windowUnit(b, { w: 1.1, h: 0.7, r: 0.02, kind: 'slide', lit: null })); });
    for (const s of ['left', 'right']) b.side(s, W / 2, () => { cladding(-D / 2, D / 2, 0.1, H); b.in(at(s === 'left' ? 1.4 : -1.6, 1.2, 0.03), () => F.windowUnit(b, { w: 1.3, h: 0.75, r: 0.02, kind: 'case', cols: 2, rows: 2, lit: s === 'left' ? null : ['amber', null], metal: M.wood, y: 1.2 })); });
    for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) b.box(M.zinc, x, 0.1, z, 0.1, H - 0.1, 0.1, { skip: 'yY' });
    // 지붕
    const slope = (top - H) / (W / 2), over = 0.4, z1 = D / 2 + 0.35;
    for (const s of [1, -1]) b.in(at(0, 0, 0, (s * Math.PI) / 2), () => { const ex = W / 2 + over, ey = H - over * slope + 0.04; corrugated(b, roof, -z1, z1, [ey, ex], [top + 0.04, 0], { pitch: 0.28, rows: 2, under: mat('#5c5248', 0.95) }); F.gutter(b, -z1, z1, ey - 0.05, ex + 0.04, { material: M.zinc }); });
    b.box(roof, 0, top, 0, 0.36, 0.08, z1 * 2 + 0.05, { bevel: 0.03, skip: 'y' });
    const tilt = Math.atan(slope);
    b.in(at(-W / 4 - 0.1, (H + top) / 2 + 0.05, -0.5, 0, 1, 1, 1, 0, tilt), () => b.snow(0, 0.005, 0.3, 3.3, 7.3, { thick: 0.1, cover: 0.44, cell: 0.42, seed: 71, edge: 0.35, scale: 0.85 }));
    b.in(at(W / 4 + 0.1, (H + top) / 2 + 0.05, -1.3, 0, 1, 1, 1, 0, -tilt), () => b.snow(0, 0.005, 0.8, 3.2, 6.8, { thick: 0.08, cover: 0.52, cell: 0.42, seed: 73, edge: 0.3, scale: 0.9 }));
    for (const s of [-1, 1]) for (const q of [-1, 1]) b.in(at(q * W / 4 + q * 0.1, (H + top) / 2 - 0.06, s * (z1 - 0.02), 0, 1, 1, 1, 0, -q * tilt), () => b.box(M.woodGrey, 0, 0, 0, W / 2 / Math.cos(tilt) + 0.45, 0.14, 0.035, { skip: 'yY' }));
    // 열린 문 안: 어두운 창고와 걸린 그물
    b.in(at(0, 0, D / 2 - 0.02), () => {
      const inside = mat('#4a3322', 0.98, P.none, { emissive: 0.1 });
      b.box(mat('#3a352f', 0.98, P.concrete), 0, 0.09, -1.5, 2.9, 0.04, 3.0, { skip: 'yxXzZ' });
      b.prism(inside, 0, 0.1, -3.0, [[-1.6, 0], [1.6, 0], [1.6, 2.2], [-1.6, 2.2]], 0, { sides: false });
      for (const s of [-1, 1]) b.prism(inside, s * 1.6, 0.1, -1.5, [[-1.5, 0], [1.5, 0], [1.5, 2.2], [-1.5, 2.2]], 0, { sides: false, ry: (-s * Math.PI) / 2 });
      b.prism(inside, 0, 2.25, -1.5, F.rect(3.2, 3.0), 0, { sides: false, rx: Math.PI / 2 });
      b.lathe(glow('#ffbf73', 1), 0.35, 1.8, -1.2, [[0, 0], [0.055, 0.05], [0.02, 0.12]], 7); b.lathe(M.iron, 0.35, 1.9, -1.2, [[0.16, 0], [0.03, 0.1]], 8);
      F.netCurtain(b, -0.5, 1.98, -1.6, 1.7, 1.5, '#4f7a70', { seed: 3 }); F.netCurtain(b, 1.0, 1.92, -2.1, 1.2, 1.3, '#94754a', { seed: 6, folds: 4 }); b.tube(M.wood, [[-1.5, 2.0, -1.6], [0.4, 2.0, -1.6]], 0.025, { seg: 4 });
      for (const [x, y, c] of [[0.2, 0.32, '#c9672f'], [0.62, 0.3, '#c9672f'], [0.42, 0.62, '#d8d2c2']]) F.buoy(b, x, y, -1.7, 0.2, c, { rope: 0 });
      // 미닫이 문짝과 레일
      b.box(M.steel, 0.6, 2.22, 0.1, 4.6, 0.07, 0.07, { skip: 'z' });
      for (const [x, z] of [[-0.98, 0.1], [2.15, 0.16]]) { b.box({ ...M.woodGrey, pattern: P.wood }, x, 0.14, z, 1.45, 2.08, 0.045, { skip: 'yz' }); for (const y of [0.2, 1.1, 2.0]) b.box(M.wood, x, y, z + 0.03, 1.42, 0.1, 0.03, { skip: 'z' }); b.box(M.wood, x, 0.2, z + 0.034, 0.09, 1.9, 0.026, { skip: 'yYz', rz: 0 }); }
      b.box(M.steel, -0.36, 1.0, 0.16, 0.03, 0.26, 0.03, { skip: 'z' });
      // 이름판
      b.box(mat(worn('#cfc4aa', { dirt: 0, blotch: 0.12 }), 0.85), 0, 2.45, 0.05, 1.9, 0.42, 0.05, { bevel: 0.012, skip: 'z' });
      text(b, '어구창고', mat('#33484c', 0.8), 0, 2.53, 0.078, 0.27, { depth: 0.002, weight: 0.12, gap: 0.24, seg: 9 });
      F.gooseneck(b, 0, 3.0, { reach: 0.5, size: 0.9 });
    });
    // 바깥에 쌓아 둔 어구
    const z = D / 2;
    b.side('right', W / 2, () => {
      for (const [x, y, r, c] of [[1.2, 1.55, 0.18, '#c9672f'], [1.5, 1.3, 0.17, '#d8d2c2'], [1.75, 1.62, 0.16, '#2f3336'], [1.42, 0.92, 0.18, '#c9672f'], [1.85, 1.15, 0.15, '#b98a2e']]) F.buoy(b, x, y, 0.2, r, c, { rope: 0.2 });
      b.box(M.steel, 1.5, 1.86, 0.08, 1.2, 0.04, 0.16, { skip: 'z' });
      for (const s of [-1, 1]) b.tube(M.wood, [[2.5 + s * 0.12, 0.05, 0.35], [2.5 + s * 0.05, 2.3, 0.08]], 0.028, { seg: 5 });
      for (let k = 0; k < 4; k++) F.trap(b, -0.35 + (k % 2) * 0.05, k * 0.2, 0.36, { ry: k });
      for (let k = 0; k < 2; k++) F.trap(b, 0.32, k * 0.2, 0.38 + k * 0.03, { ry: k * 2 });
      F.trap(b, 0.98, 0.27, 0.34, { rx: 1.25 });
    });
    F.ropeCoil(b, 1.95, 0.1, z + 0.4, 0.26, 4, '#4f7f86'); F.ropeCoil(b, 2.45, 0.1, z + 0.5, 0.2, 3);
    F.crate(b, -2.2, 0.1, z + 0.38, '#a8553d', { ry: 0.1 }); F.crate(b, -2.2, 0.38, z + 0.38, '#4d7a86', { ry: -0.1 }); F.crate(b, -1.62, 0.1, z + 0.5, '#4c7a6a', { ry: 0.3 });
    b.lathe(mat(worn('#3f6b82', { rust: 0.45, blotch: 0.2 }), 0.6, P.paint, { metal: 0.2 }), 2.45, 0, z - 0.75 + 1.75, [[0.28, 0], [0.28, 0.27], [0.295, 0.28], [0.28, 0.3], [0.28, 0.56], [0.295, 0.57], [0.28, 0.59], [0.28, 0.84], [0.255, 0.82], [0, 0.82]], 10);
  });
}
