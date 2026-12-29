/** 제주의 재질과 지붕: 구멍이 숭숭한 현무암, 띠를 엮어 줄로 묶은 초가지붕, 낮은 모임지붕 */
import { M, P, clamp, lerp, mat, noise, patchGeometry, smooth, worn } from '../village/lib.mjs';

/** 이끼가 낀 검은 현무암 */
export const basalt = (seed = 0, shade = 1) => mat((x, y, z) => {
  const k = shade * (0.6 + 0.66 * noise(x * 3.3 + seed, y * 4.1, z * 3.3)), warm = noise(x * 1.1, y * 1.7, z * 1.1 + seed), moss = smooth(0.6, 0.9, noise(x * 1.3 + 9, y * 1.5, z * 1.3)) * 0.4;
  return [0.155, 0.143, 0.133].map((c, i) => lerp(c * k * (1 + (warm - 0.5) * [0.36, 0.1, -0.2][i]), [0.1, 0.115, 0.055][i], moss));
}, 0.96, P.stone);
/** 다듬지 않은 돌 하나하나. 무늬 대신 모양으로 돌을 만들 때 쓴다. */
export const lump = (seed = 0, shade = 1) => ({ ...basalt(seed, shade), pattern: P.concrete });
export const straw = mat((x, y, z) => {
  const k = 0.72 + 0.5 * noise(x * 5.3, y * 1.4, z * 5.3), old = smooth(0.45, 0.85, noise(x * 0.8 + 3, y, z * 0.8));
  return [0.33, 0.245, 0.13].map((c, i) => lerp(c, [0.2, 0.175, 0.13][i], old * 0.7) * k);
}, 0.96, P.rope);
const rope = mat('#8f8060', 0.95, P.rope);

/**
 * 초가지붕. 용마루 없이 둥글고, 바람에 날리지 않게 줄을 바둑판처럼 엮어 맨다. A와 B는 처마까지의 반폭과 반깊이이다.
 */
export function thatch(b, A, B, eave, rise, { net = 0.52 } = {}) {
  const n = 2.7, G = A - B;
  const reach = (x, z) => (Math.abs((x - clamp(x, -G, G)) / B) ** n + Math.abs(z / B) ** n) ** (1 / n);
  const height = (d) => eave + rise * Math.max(0, 1 - clamp(d) ** 2.3) ** 0.74;
  // 처마의 둘레: 오른쪽 끝을 돌아 뒤로, 왼쪽 끝을 돌아 앞으로 온다.
  const end = b.far ? 6 : 10, side = b.far ? 1 : 4, edge = [];
  for (const s of [1, -1]) {
    for (let i = 0; i <= end; i++) {
      const a = Math.PI / 2 - (Math.PI * i) / end, c = Math.cos(a), t = Math.sin(a), r = (Math.abs(c) ** n + Math.abs(t) ** n) ** (-1 / n);
      edge.push([s * (G + B * c * r), s * B * t * r]);
    }
    for (let i = 1; i < side; i++) edge.push([s * lerp(G, -G, i / side), -s * B]);
  }
  const m = edge.length, at = (u) => { const t = u * m, i = Math.floor(t + 1e-6) % m, f = t - Math.floor(t + 1e-6), p = edge[i], q = edge[(i + 1) % m]; return [lerp(p[0], q[0], f), lerp(p[1], q[1], f)]; };
  const rows = b.far ? [0, 0.55, 0.86, 1] : [0, 0.34, 0.6, 0.79, 0.91, 0.98, 1];
  b.patch(straw, (u, v) => {
    const [x, z] = at(u), t = v * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(t + 1e-6)), d = lerp(rows[i], rows[i + 1], t - i), c = clamp(x, -G, G);
    return [c + (x - c) * d, height(d) + 0.02 * noise(x * 2, d * 4, z * 2), z * d];
  }, m, rows.length - 1, { flip: true });
  // 잘라 낸 처마의 두께와 밑면
  const lip = { ...straw, color: (x, y, z) => straw.color(x * 3, y * 4, z * 3).map((v) => v * 0.7) };
  b.patch(lip, (u, v) => { const [x, z] = at(u), k = 1 - 0.05 * v; return [x * k, eave - 0.24 * v, z * k]; }, m, 1, { flip: true });
  b.patch(M.woodDark, (u, v) => { const [x, z] = at(u), k = 0.95 - 0.25 * v; return [x * k, eave - 0.24 + 0.08 * v, z * k]; }, m, 1, { flip: true });
  if (b.far) return;
  const line = (point, half) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const [x, z] = point(half * Math.sin((i / 5 - 1) * (Math.PI / 2))); pts.push([x, height(reach(x, z)) + 0.035, z]); }
    pts[0][1] = pts[10][1] = eave - 0.06;
    b.tube(rope, pts, 0.021, { seg: 3 });
  };
  const count = Math.round((A * 2) / net), deep = Math.round((B * 2) / net);
  for (let i = 1; i < count; i++) { const x = lerp(-A, A, i / count), c = Math.max(0, Math.abs(x) - G) / B; line((t) => [x, t], B * (1 - c ** n) ** (1 / n)); }
  for (let i = 1; i < deep; i++) { const z = lerp(-B, B, i / deep); line((t) => [t, z], G + B * (1 - Math.abs(z / B) ** n) ** (1 / n)); }
  // 줄 끝을 묶는 긴 장대
  for (const s of [1, -1]) b.tube(M.woodGrey, [[-G - B * 0.45, eave - 0.1, s * B * 1.0], [G + B * 0.45, eave - 0.1, s * B * 1.0]], 0.035, { seg: 4 });
}

/** 바람을 덜 타는 낮은 모임지붕 */
export function hip(b, material, A, B, eave, rise, { trim = M.whitePaint } = {}) {
  const G = A - B, k = 0.1;
  for (const s of [1, -1]) {
    b.patch(material, (u, v) => { const w = lerp(A, G, v); return [lerp(-w, w, u), eave + rise * v, s * B * (1 - v)]; }, 6, 2, { flip: s < 0 });
    b.patch(material, (u, v) => { const w = B * (1 - v); return [s * lerp(A, G, v), eave + rise * v, lerp(w, -w, u) * s]; }, 4, 2, {});
    b.box(trim, 0, eave - k - 0.05, s * (B - 0.03), A * 2, k + 0.05, 0.05, { skip: 'xX' });
    b.box(trim, s * (A - 0.03), eave - k - 0.05, 0, 0.05, k + 0.05, B * 2, { skip: 'zZ' });
    for (const q of [1, -1]) b.tube({ ...material, pattern: P.plaster }, [[s * A, eave + 0.03, q * B], [s * G, eave + rise + 0.03, 0]], 0.07, { seg: 5 });
  }
  b.patch(mat('#6d655a', 0.95), (u, v) => [lerp(-A, A, u), eave - 0.04, lerp(-B, B, v)], 2, 1, { flip: false });
  b.tube({ ...material, pattern: P.plaster }, [[-G - 0.05, eave + rise + 0.03, 0], [G + 0.05, eave + rise + 0.03, 0]], 0.09, { seg: 5, caps: 'se' });
}
export const slateRoof = (hex) => mat(worn(hex, { dirt: 0, blotch: 0.16, scale: 1.2, fade: 0.14 }), 0.72, P.rooftile);

/** 다듬지 않은 돌을 허튼층으로 쌓은 돌담 한 토막. x를 따라 길이 l, 높이 h */
export function wall(b, l, h, t = 0.42, seed = 1, { cols = Math.round(l / 0.42), rows = 3 } = {}) {
  if (b.far) { b.box(lump(seed, 0.55), 0, -0.1, 0, l, h + 0.12, t, { skip: 'y' }); return; }
  // 돌 틈으로 보이는 어두운 속
  b.box(lump(seed, 0.4), 0, 0, 0, l - 0.04, h * 0.9, t * 0.5, { skip: 'y' });
  const stones = [0.8, 1, 1.2].map((k, i) => lump(seed + i * 5, k)), ry = h / rows / 2;
  for (let j = 0; j <= rows; j++) {
    const last = j === rows, n = cols + (j % 2 ? 0 : 1);
    for (let i = 0; i < n; i++) {
      const x = clamp((i + (j % 2 ? 0.5 : 0)) / cols, 0.06, 0.94) * l - l / 2, w = noise(i * 3.1 + seed, j * 5.7, seed);
      if (last && w < 0.3) continue;
      b.put(stoneGeometry((l / cols) * 0.7, ry * (1.24 + 0.3 * w), t * (0.52 + 0.14 * noise(i, j * 2, seed + 9)), seed * 7 + i * 3 + j * 11, 5), stones[Math.floor(w * 29) % 3], x, last ? h - ry * 0.2 : ry * (2 * j + 1) + (w - 0.5) * 0.06, (noise(j, i, seed) - 0.5) * 0.06, { ry: (w - 0.5) * 0.7 });
    }
  }
}

/** 둥글고 울퉁불퉁한 돌. 가운데 높이가 원점이다. */
export function stoneGeometry(rx, ry, rz, seed = 0, seg = 6) {
  return patchGeometry((u, v) => {
    const a = u * Math.PI * 2, e = (v - 0.5) * Math.PI, c = Math.cos(e), d = [Math.sin(a) * c, Math.sin(e), Math.cos(a) * c], k = 0.82 + 0.34 * noise(d[0] * 1.7 + seed * 1.3 + 5, d[1] * 1.7 + 5, d[2] * 1.7 + 5);
    return [d[0] * rx * k, d[1] * ry * k, d[2] * rz * k];
  }, seg, 3, {});
}
