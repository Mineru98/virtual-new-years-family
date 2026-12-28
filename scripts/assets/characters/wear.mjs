/** 옷과 몸에 지니는 것. 좌표는 서 있는 자세의 미터 단위이고, 뼈의 비중은 가까운 옷에서 옮겨 온다. */
import { CatmullRomCurve3, Triangle } from 'three';
import { clip, ellipsoid, grid, mix, Piece, rad, seeded, smoothstep, subdivide, Surface, sweep, V, weld } from './sculpt.mjs';

const fold = (x) => { const m = ((x % 2) + 2) % 2; return m > 1 ? 2 - m : m; };

/** 원래 모델의 부분을 { points, extra: 뼈의 비중, tris }로 꺼낸다. */
export function clothOf(body, names) {
  const index = body.indexOf(names), seen = new Map(), points = [], extra = [];
  const count = body.boneNames.length;
  const tris = [];
  for (let i = 0; i < index.length; i += 3) tris.push([0, 1, 2].map((k) => {
    const v = index[i + k];
    if (!seen.has(v)) {
      seen.set(v, points.length);
      points.push(V(body.position[v * 3], body.position[v * 3 + 1], body.position[v * 3 + 2]));
      const w = new Array(count).fill(0);
      for (let j = 0; j < 4; j++) w[body.joints[v * 4 + j]] += body.weights[v * 4 + j];
      extra.push(w);
    }
    return seen.get(v);
  }));
  return weld({ points, extra, tris });
}

/** 원래 모델의 부분에서 겉으로 보이는 삼각형만 남긴다. 옷에 덮인 곳은 그리지 않는다. test(p, 팔의 비중) */
export function slice(body, name, test, options) {
  const index = body.indexOf([name]), piece = new Piece({ patch: 'whole', soft: options.band ? 0.25 : 1, ...options }), seen = new Map();
  const arms = new Set(['upper-arm-l', 'upper-arm-r', 'lower-arm-l', 'lower-arm-r'].map((bone) => body.boneNames.indexOf(bone)));
  piece.skinned = [];
  piece.normals = [];
  const point = (v) => V(body.position[v * 3], body.position[v * 3 + 1], body.position[v * 3 + 2]);
  const share = (v) => [0, 1, 2, 3].reduce((s, j) => s + (arms.has(body.joints[v * 4 + j]) ? body.weights[v * 4 + j] : 0), 0);
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (!t.some((v) => test(point(v), share(v)))) continue;
    piece.tris.push(t.map((v) => {
      if (!seen.has(v)) {
        seen.set(v, piece.add(point(v), body.uv[v * 2], body.uv[v * 2 + 1]));
        piece.skinned.push([0, 1, 2, 3].map((j) => [body.joints[v * 4 + j], body.weights[v * 4 + j]]).filter(([, w]) => w > 0));
        piece.normals.push(V(body.normal[v * 3], body.normal[v * 3 + 1], body.normal[v * 3 + 2]));
      }
      return seen.get(v);
    }));
  }
  return piece;
}

const smoothNormals = ({ points, tris }) => {
  const out = points.map(() => V(0, 0, 0));
  for (const [a, b, c] of tris) {
    const n = V(0, 0, 0).crossVectors(points[b].clone().sub(points[a]), points[c].clone().sub(points[a]));
    for (const v of [a, b, c]) out[v].add(n);
  }
  return out.map((n) => n.normalize());
};

const pairs = (weights) => weights.map((w, i) => [i, w]).filter(([, w]) => w > 0.01);

/** 가까운 옷의 비중을 그대로 따르는 bone 함수 */
export function follow(body, names, only = null) {
  const cloth = clothOf(body, names);
  const surface = new Surface(cloth.points.flatMap((p) => p.toArray()), cloth.tris.flat());
  const keep = only ? new Set(only.map((name) => body.boneNames.indexOf(name))) : null;
  return (p) => {
    const { faceIndex, point } = surface.closest(p);
    const t = cloth.tris[faceIndex], b = Triangle.getBarycoord(point, ...t.map((v) => cloth.points[v]), V(0, 0, 0)) ?? V(1, 0, 0);
    const mixed = cloth.extra[t[0]].map((w, i) => w * b.x + cloth.extra[t[1]][i] * b.y + cloth.extra[t[2]][i] * b.z);
    const list = pairs(mixed).filter(([i]) => !keep || keep.has(i));
    return list.length ? list : [[body.boneNames.indexOf('chest'), 1]];
  };
}

/**
 * 몸의 겉면을 한 꺼풀 떠서 옷을 만든다. keep(p, weights, names)이 0보다 작은 곳은 잘라 내고, 바깥으로 lift(p, n)만큼 부풀린다.
 * 잘린 가장자리에는 두께를 만들어 준다.
 */
export function peel(body, names, { keep = [], smoothing = 0, detail = 1, lift, uv, options, rim = 0.002 }) {
  let mesh = clothOf(body, names);
  const at = (name) => body.boneNames.indexOf(name);
  for (const test of keep) {
    let field = mesh.points.map((p, i) => test(p, (name) => mesh.extra[i][at(name)]));
    // 뼈의 비중으로 자르는 진동 둘레는 값이 들쭉날쭉하므로 이웃과 고르게 한다.
    if (test.length > 1) {
      const near = mesh.points.map(() => new Set());
      for (const t of mesh.tris) for (let k = 0; k < 3; k++) { near[t[k]].add(t[(k + 1) % 3]); near[t[(k + 1) % 3]].add(t[k]); }
      for (let pass = 0; pass < 4; pass++) field = field.map((v, i) => 0.4 * v + (0.6 * [...near[i]].reduce((s, j) => s + field[j], 0)) / (near[i].size || 1));
    }
    const values = new Map(mesh.points.map((p, i) => [p, field[i]]));
    mesh = clip(mesh, (p) => values.get(p));
  }
  for (let i = 0; i < detail; i++) mesh = subdivide(mesh);
  mesh = weld(mesh);
  // 나눈 면이 각져 보이지 않게 조금 고른다.
  const near = mesh.points.map(() => new Set());
  const edges = new Map();
  for (const t of mesh.tris) for (let k = 0; k < 3; k++) {
    const a = t[k], b = t[(k + 1) % 3];
    near[a].add(b); near[b].add(a);
    const id = a < b ? `${a},${b}` : `${b},${a}`;
    edges.set(id, edges.has(id) ? null : [a, b]);
  }
  const border = [...edges.values()].filter(Boolean), onBorder = new Set(border.flat());
  for (let pass = 0; pass < smoothing; pass++) {
    const next = mesh.points.map((p, i) => {
      const friends = [...near[i]].filter((j) => !onBorder.has(i) || onBorder.has(j));
      const middle = friends.reduce((s, j) => s.add(mesh.points[j]), V(0, 0, 0)).divideScalar(friends.length || 1);
      return friends.length ? p.clone().lerp(middle, 0.5) : p;
    });
    mesh.points = next;
  }
  const normals = smoothNormals(mesh);
  // 겨드랑이처럼 접힌 곳에서는 맞은편을 뚫고 나가지 않을 만큼만 부풀린다.
  const self = new Surface(mesh.points.flatMap((p) => p.toArray()), mesh.tris.flat());
  let room = mesh.points.map((p, i) => { const hit = self.hit(p.clone().addScaledVector(normals[i], 0.002), normals[i], false, 0.12); return hit ? hit.distanceTo(p) * 0.36 : 1; });
  for (let pass = 0; pass < 3; pass++) room = room.map((v, i) => Math.min(v, [...near[i]].reduce((s, j) => s + Math.min(room[j], 0.06), 0) / (near[i].size || 1) + 0.002));
  const piece = new Piece(options);
  piece.skinned = [];
  const outer = mesh.points.map((p, i) => { piece.skinned.push(pairs(mesh.extra[i])); return piece.add(p.clone().addScaledVector(normals[i], Math.min(room[i], lift(p, normals[i]))), ...uv(p).map(fold)); });
  for (const t of mesh.tris) piece.tris.push(t.map((v) => outer[v]));
  const inner = new Map();
  for (const v of onBorder) { piece.skinned.push(pairs(mesh.extra[v])); inner.set(v, piece.add(mesh.points[v].clone().addScaledVector(normals[v], rim), ...uv(mesh.points[v]).map(fold))); }
  for (const [a, b] of border) piece.quad(outer[b], outer[a], inner.get(a), inner.get(b));
  return piece;
}

/** 몸을 두르는 텍스처 좌표. size는 텍스처 한 장이 덮는 크기(m)이다. */
export const around = (width, height, y0 = 0) => (p) => [(Math.atan2(p.x, p.z) * 0.17) / width + 0.5, (y0 - p.y) / height];

const notArms = (limit) => (p, w) => limit - (w('upper-arm-l') + w('upper-arm-r') + w('lower-arm-l') + w('lower-arm-r') + 0.5 * (w('shoulder-l') + w('shoulder-r')));

/** 아빠의 패딩: 가로로 누빈 칸마다 솜이 부풀어 있다. */
export function pufferJacket(body) {
  const row = 0.074, y0 = 0.372;
  const gap = (y) => 0.034 + 0.03 * smoothstep(y, 0.5, 0.86);
  const vest = peel(body, ['sweater'], {
    keep: [(p) => p.y - y0, (p) => 0.872 - p.y, (p) => 0.372 - Math.abs(p.x), (p) => (p.z < 0 ? 1 : Math.abs(p.x) - gap(p.y))],
    detail: 2, smoothing: 2,
    lift: (p) => {
      // 소매는 팔의 방향을 따라 누빈다.
      const sleeve = smoothstep(Math.abs(p.x), 0.17, 0.215), along = sleeve > 0.5 ? (Math.abs(p.x) - 0.215) * 1.5 : p.y - y0;
      const k = (((along % row) + row) % row) / row, puff = Math.pow(Math.abs(Math.sin(k * Math.PI)), 0.5);
      const edge = p.z > 0 ? smoothstep(Math.abs(p.x) - gap(p.y), -0.002, 0.012) : 1;
      return 0.008 + mix(0.022, 0.017, sleeve) * puff * mix(0.35, 1, edge) * mix(1, 0.4, smoothstep(Math.abs(p.x), 0.345, 0.372));
    },
    uv: around(0.2, 0.3, 0.88),
    options: { dye: 'over', gloss: 0.2, soft: 1.4, keepAt: 1 },
  });
  // 목을 감싸며 서 있는 깃
  const bone = follow(body, ['sweater'], ['chest', 'neck', 'spine']);
  const collar = grid({ dye: 'over', bone, gloss: 0.2 }, 26, 8, (u, v) => {
    const a = rad(mix(24, 336, u)), out = v < 0.5, k = out ? v * 2 : (1 - v) * 2;
    const r = 0.158 + 0.012 * Math.sin(k * Math.PI) * (out ? 1 : -0.3) + (out ? 0.012 : -0.012);
    return V(Math.sin(a) * r * 1.04, 0.842 + k * 0.066 + 0.012 * Math.cos(a) * -1 + (k > 0.98 ? 0.004 : 0), Math.cos(a) * r * 0.94 - 0.004);
  }, { repeat: [5, 1] });
  // 지퍼와 주머니
  const face = body.surface(['sweater']);
  const zip = [1, -1].map((side) => sweep({ dye: 'metal', gloss: 0.6, bone, keepAt: 0 }, [0.38, 0.5, 0.62, 0.74, 0.85].map((y) => { const x = side * (gap(y) + 0.001); return face.hit(V(x, y, 0.5), V(0, 0, -1)).add(V(0, 0, 0.017)); }), 8, 4, () => [0.0035, 0.0028], () => V(0, 0, 1)));
  return [vest, collar, ...zip];
}

/** 할아버지의 누비 조끼: 마름모로 누비고 단추로 여몄다. */
export function quiltedVest(body) {
  const y0 = 0.388, cell = 0.062;
  const neck = (p) => (p.z > 0 ? Math.abs(p.x) - 0.1 * smoothstep(p.y, 0.64, 0.86) + (p.y < 0.64 ? 0.02 : 0) : 1);
  const vest = peel(body, ['sweater'], {
    keep: [(p) => p.y - y0, (p) => 0.868 - p.y, notArms(0.6), neck],
    detail: 2, smoothing: 2,
    lift: (p) => {
      const s = Math.atan2(p.x, p.z) * 0.19, a = Math.abs(Math.sin(((s + p.y) / cell) * Math.PI * 0.5)), b = Math.abs(Math.sin(((s - p.y) / cell) * Math.PI * 0.5));
      return 0.008 + 0.0085 * Math.pow(Math.min(a, b), 0.6);
    },
    uv: around(0.16, 0.24, 0.88),
    options: { dye: 'over', patch: 'twill', keepAt: 1 },
  });
  const bone = follow(body, ['sweater']);
  const face = body.surface(['sweater']);
  const front = (x, y, d) => face.hit(V(x, y, 0.5), V(0, 0, -1)).add(V(0, 0, d));
  const buttons = [0.6, 0.53, 0.46].map((y) => ellipsoid({ dye: 'leather', gloss: 0.5, bone, soft: 0.3 }, front(0.014, y, 0.019), V(0.0125, 0.0125, 0.006), 10, 6));
  // 여밈선과 목둘레의 단
  const trim = { dye: 'accent', patch: 'scarf', bone, keepAt: 1, soft: 0.6 };
  const line = sweep(trim, [0.39, 0.46, 0.54, 0.635].map((y) => front(0.0, y, 0.0165)), 10, 5, () => [0.0065, 0.004], () => V(0, 0, 1), { repeat: [1, 3] });
  const vee = [1, -1].map((side) => sweep(trim, [0.632, 0.68, 0.74, 0.8, 0.85].map((y) => { const x = side * 0.1 * smoothstep(y, 0.64, 0.86); return front(x || 0.001 * side, Math.min(y, 0.845), 0.013); }), 9, 5, () => [0.0085, 0.005], () => V(0, 0, 1), { repeat: [1, 3] }));
  return [vest, ...buttons, line, ...vee];
}

/** 할머니의 숄: 어깨와 팔을 덮고 앞에서 여며 브로치를 꽂았다. 끝에는 술이 달려 있다. */
export function shawl(body) {
  const surface = body.surface(['coat']);
  const steps = 48, rows = 12;
  const hem = (a) => {
    const front = Math.max(0, Math.cos(a)), back = Math.max(0, -Math.cos(a));
    return 0.575 - 0.13 * Math.pow(back, 1.6) - 0.03 * Math.pow(front, 6) + 0.006 * Math.sin(a * 9);
  };
  // 높이마다 팔까지 포함해서 가장 바깥쪽을 찾은 뒤, 이웃한 곳의 큰 값을 따라 천처럼 펴 준다.
  const reach = (a, y) => { const hit = surface.hit(V(0, y, -0.005), V(Math.sin(a), 0, Math.cos(a)), true, 0.4); return hit ? Math.hypot(hit.x, hit.z + 0.005) : 0.12; };
  const field = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2, v = j / rows, y = mix(0.83, hem(a), Math.pow(v, 0.9));
    let r = 0;
    for (const da of [-0.13, 0, 0.13]) for (const dy of [-0.012, 0.012]) r = Math.max(r, reach(a + da, Math.min(y + dy, 0.785)));
    return [y, v < 0.12 ? 0.128 + v * 0.35 : r + 0.012];
  }));
  for (let j = 1; j <= rows; j++) for (let i = 0; i < steps; i++) field[j][i][1] = Math.max(field[j][i][1], field[j - 1][i][1] + (j < 4 ? 0.012 : 0.002));
  for (let pass = 0; pass < 4; pass++) for (let j = 1; j <= rows; j++) {
    const row = field[j].map(([, r]) => r);
    field[j].forEach((cell, i) => { cell[1] = Math.max(0.25 * (row[(i + 1) % steps] + row[(i + steps - 1) % steps] + 2 * row[i]), cell[1] - 0.003); });
  }
  const at = (u, v) => {
    const x = u * steps, i = Math.floor(x) % steps, f = x - Math.floor(x), y = v * rows, j = Math.min(rows - 1, Math.floor(y)), g = y - j;
    const mixCell = (k) => { const c = [field[j][i][k], field[j][(i + 1) % steps][k], field[j + 1][i][k], field[j + 1][(i + 1) % steps][k]]; return mix(mix(c[0], c[1], f), mix(c[2], c[3], f), g); };
    const a = u * Math.PI * 2, wave = 0.005 * Math.sin(a * 11 + v * 3) * smoothstep(v, 0.35, 1);
    const r = mixCell(1) + wave;
    return V(Math.sin(a) * r, mixCell(0), Math.cos(a) * r - 0.005);
  };
  const bone = follow(body, ['coat']);
  const cloth = { dye: 'over', patch: 'hat', bone };
  const main = grid(cloth, 48, 14, (u, v) => at(u, v * 0.86), { wrap: true, repeat: [6, 1] });
  const border = grid({ ...cloth, dye: 'accent', patch: 'mitten' }, 48, 3, (u, v) => { const p = at(u, 0.86 + v * 0.14); return p.add(V(p.x, 0, p.z).normalize().multiplyScalar(0.003 * Math.sin(v * Math.PI) + 0.0015)); }, { wrap: true, repeat: [8, 1] });
  // 목을 감싸는 도톰한 깃
  const roll = sweep(cloth, new CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return V(Math.sin(a) * 0.137, 0.822 - 0.012 * Math.cos(a), Math.cos(a) * 0.126 - 0.004); }), true), 26, 7, () => [0.026, 0.034], (p) => V(p.x, 0, p.z).normalize(), { closed: true, repeat: [1, 5] });
  const front = (x, y, d) => { const a = Math.atan2(x, 0.2), v = Math.max(0, Math.min(1, (0.83 - y) / 0.29)); const p = at(((a / (Math.PI * 2)) + 1) % 1, v); return p.add(V(0, 0, d)); };
  const brooch = [ellipsoid({ dye: 'metal', gloss: 0.72, bone, soft: 0.3 }, front(0, 0.735, 0.006), V(0.021, 0.017, 0.009), 12, 7), ellipsoid({ dye: 'accent', gloss: 0.8, bone, keepAt: 1, soft: 0.3 }, front(0, 0.735, 0.012), V(0.012, 0.0095, 0.007), 10, 6)];
  const seam = [1, -1].map((side) => sweep({ ...cloth, dye: 'accent', patch: 'mitten' }, [0, 0.33, 0.66, 1].map((t) => front(side * mix(0.004, 0.075, t), mix(0.73, 0.565, t), 0.006)), 8, 5, () => [0.007, 0.0045], () => V(0, 0, 1)));
  // 술
  const random = seeded(9);
  const fringe = Array.from({ length: 46 }, (_, i) => {
    const u = (i + 0.5) / 46, p = at(u, 0.995), out = V(p.x, 0, p.z).normalize(), side = V(out.z, 0, -out.x), w = 0.0125, h = 0.042 + random() * 0.006;
    const t = grid({ dye: 'over', patch: 'card', cut: true, bone, keepAt: 1 }, 1, 1, (s, v) => p.clone().addScaledVector(side, (s * 2 - 1) * w).add(V(0, 0.004 - h * v, 0)).addScaledVector(out, 0.002 + 0.004 * v), { uv: (s, v) => [0.02 + (i % 4) * 0.25 + 0.2 * s, 0.45 + 0.54 * v] });
    t.normals = Array.from({ length: 4 }, () => out.clone());
    return t;
  });
  return [main, border, roll, ...brooch, ...seam, ...fringe];
}

/** 목에 건 카메라 */
export function camera(body, { y = 0.6, over = 0.034 } = {}) {
  const face = body.surface(['sweater']);
  const bone = [['chest', 0.35], ['spine', 0.65]], hold = () => bone;
  const z = face.hit(V(0, y, 0.5), V(0, 0, -1)).z + over;
  const box = (w, h, d, at, options) => {
    // 모서리가 둥근 상자
    const piece = ellipsoid({ bone: hold, crease: 50, soft: 0.4, ...options }, V(0, 0, 0), V(1, 1, 1), 20, 12);
    const e = 0.2, power = (v) => Math.sign(v) * Math.pow(Math.abs(v), e);
    return piece.move((p) => V(power(p.x) * w, power(p.y) * h, power(p.z) * d).add(at));
  };
  const lens = grid({ dye: 'frame', gloss: 0.45, bone: hold, crease: 40, soft: 0.3 }, 16, 6, (u, v) => {
    const a = u * Math.PI * 2, k = Math.round(v * 6);
    const [r, d] = [[0, 0.034], [0.017, 0.032], [0.019, 0.04], [0.026, 0.04], [0.026, 0.018], [0.03, 0.016], [0.03, 0]][k];
    return V(Math.sin(a) * r, y - 0.002 + Math.cos(a) * r, z + 0.024 + d);
  }, { wrap: true });
  const glass = ellipsoid({ dye: 'accent', gloss: 0.95, bone: hold, keepAt: 1, soft: 0.3 }, V(0, y - 0.002, z + 0.056), V(0.0165, 0.0165, 0.004), 12, 6);
  const parts = [
    box(0.062, 0.037, 0.024, V(0, y, z), { dye: 'frame', gloss: 0.3 }),
    box(0.063, 0.014, 0.0245, V(0, y + 0.026, z), { dye: 'cream', gloss: 0.5 }),
    box(0.02, 0.012, 0.018, V(0, y + 0.044, z), { dye: 'cream', gloss: 0.5 }),
    ellipsoid({ dye: 'metal', gloss: 0.6, bone: hold, keepAt: 0 }, V(0.044, y + 0.043, z), V(0.009, 0.005, 0.009), 8, 5),
    lens, glass,
  ];
  // 끈은 조끼 위를 지나 목 뒤로 넘어간다.
  const wrap = follow(body, ['sweater'], ['chest', 'neck', 'spine']);
  const strap = [1, -1].map((side) => sweep({ dye: 'leather', patch: 'leather', bone: wrap, soft: 0.4 }, [V(side * 0.062, y + 0.028, z), V(side * 0.082, y + 0.09, z + 0.004), V(side * 0.104, 0.77, 0.165), V(side * 0.118, 0.85, 0.108), V(side * 0.12, 0.888, 0.03)], 12, 5, () => [0.0085, 0.003], (p) => V(p.x, 0.02, p.z + 0.05).normalize(), { repeat: [1, 2] }));
  return [...parts, ...strap];
}

const throat = (p) => { const t = Math.min(1, Math.max(0, (p.y - 0.85) / 0.09)); return [['chest', (1 - t) * (1 - t)], ['neck', 2 * t * (1 - t)], ['head', t * t]]; };

/** 목도리를 두르지 않은 사람의 목. 고개를 들었을 때 깃 안이 비어 보이지 않게 한다. */
export const neck = () => grid({ dye: 'skin', patch: 'skin', keep: true, skin: true, bone: throat, floor: 0.4, soft: 1.5 }, 14, 4, (u, v) => { const a = u * Math.PI * 2, r = 0.08 + 0.012 * v; return V(Math.sin(a) * r, mix(0.83, 0.962, v), Math.cos(a) * r * 0.95 + 0.002); }, { wrap: true });

/** 아빠의 목폴라. 끝을 한 번 접었다. */
export const rollNeck = () => grid({ dye: 'main', patch: 'scarf', bone: throat, floor: 0.45 }, 24, 9, (u, v) => {
  const a = u * Math.PI * 2, fold = Math.sin(Math.min(1, v * 1.15) * Math.PI);
  const r = 0.112 + 0.02 * Math.pow(fold, 0.7) - 0.012 * v;
  return V(Math.sin(a) * r, mix(0.842, 0.925, v) - 0.008 * Math.cos(a), Math.cos(a) * r * 0.95 + 0.004);
}, { wrap: true, repeat: [6, 0.6] });

/** 삼촌의 후드: 등 뒤로 늘어진 모자와 앞의 끈 */
export function hood(body) {
  const bone = follow(body, ['sweater'], ['chest', 'neck', 'spine']);
  const cloth = { dye: 'main', patch: 'sweater', bone };
  // 목 둘레의 도톰한 접힘
  const ring = sweep(cloth, new CatmullRomCurve3(Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2, back = Math.max(0, -Math.cos(a)); return V(Math.sin(a) * (0.158 + 0.02 * back), 0.872 - 0.028 * Math.max(0, Math.cos(a)) + 0.012 * back, Math.cos(a) * 0.142 - 0.012 - 0.02 * back); }), true), 32, 8, (t) => { const back = Math.max(0, -Math.cos(t * Math.PI * 2)); return [0.034 + 0.022 * back, 0.034 + 0.012 * back]; }, (p) => V(p.x, 0.03, p.z).normalize(), { closed: true, repeat: [2, 6] });
  // 등에 늘어진 모자. 위는 벌어져 있고 아래는 둥글게 처진다.
  const sack = grid(cloth, 22, 13, (u, v) => {
    const a = u * Math.PI * 2, b = v * Math.PI, out = Math.sin(b);
    const x = Math.sin(a) * out * 0.152, z = Math.cos(a) * out * (Math.cos(a) > 0 ? 0.03 : 0.078);
    const y = 0.822 + Math.cos(b) * (Math.cos(b) > 0 ? 0.052 : 0.118) * (1 - 0.18 * (x / 0.152) ** 2);
    return V(x * (1 - 0.16 * smoothstep(v, 0.5, 1)), y + 0.02 * (x / 0.152) ** 2, -0.168 + z + 0.004 * Math.sin(x * 60 + v * 6) * out);
  }, { wrap: true, repeat: [4, 2] });
  const front = body.surface(['sweater']);
  const cords = [1, -1].map((side) => {
    const x = side * 0.052, end = front.hit(V(x * 1.15, 0.7 + side * 0.012, 0.5), V(0, 0, -1)).add(V(0, 0, 0.008));
    return [sweep({ dye: 'cream', patch: 'wool', bone }, [V(x, 0.846, 0.142), V(x * 1.05, 0.815, 0.158), V(x * 1.12, 0.755, end.z + 0.004), end], 9, 5, () => [0.0052, 0.0052], () => V(0, 0, 1)), sweep({ dye: 'metal', gloss: 0.6, bone, keepAt: 1 }, [end.clone().add(V(0, 0.006, 0.001)), end.clone().add(V(0, -0.02, 0.001))], 2, 6, () => [0.0068, 0.0068], () => V(0, 0, 1))];
  });
  // 배 앞의 주머니
  const pocket = grid({ ...cloth, bone: follow(body, ['sweater']) }, 12, 8, (u, v) => {
    const s = u * 2 - 1, wide = mix(0.075, 0.12, smoothstep(v, 0.15, 0.62)), x = s * wide, y = mix(0.545, 0.418, v);
    const p = front.hit(V(x, y, 0.5), V(0, 0, -1));
    const edge = Math.min(1, (1 - Math.abs(s)) * 7) * Math.min(1, Math.min(v, 1 - v) * 9);
    return p.add(V(0, 0, 0.002 + 0.0115 * Math.sqrt(edge)));
  }, { repeat: [1, 1] });
  return [ring, sack, pocket, ...cords.flat()];
}

/** 목에 걸친 헤드폰 */
export function headphones(body) {
  const bone = () => [['chest', 0.75], ['neck', 0.25]];
  const band = sweep({ dye: 'cream', gloss: 0.5, bone, soft: 0.4 }, Array.from({ length: 11 }, (_, i) => { const a = rad(mix(62, 298, i / 10)); return V(Math.sin(a) * 0.206, 0.9 + 0.014 * Math.cos(a) * -1, Math.cos(a) * 0.196 - 0.014); }), 20, 6, () => [0.0085, 0.015], (p) => V(0, 1, 0));
  const cup = [1, -1].map((side) => {
    const at = V(side * 0.158, 0.862, 0.128), n = V(side * 0.55, -0.1, 0.83).normalize();
    const disc = (r, from, to, options) => sweep({ bone, soft: 0.4, ...options }, [at.clone().addScaledVector(n, from), at.clone().addScaledVector(n, (from + to) / 2), at.clone().addScaledVector(n, to)], 4, 14, (t) => { const k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 4))); return [r * (0.8 + 0.2 * k), r * (0.8 + 0.2 * k)]; }, () => V(0, 1, 0));
    return [disc(0.05, -0.03, 0.0, { dye: 'frame', gloss: 0.25 }), disc(0.047, 0.0, 0.026, { dye: 'cream', gloss: 0.5 }), disc(0.026, 0.024, 0.031, { dye: 'accent', gloss: 0.5, keepAt: 1 })];
  });
  return [band, ...cup.flat()];
}

/** 등에 멘 작은 배낭과 어깨끈 */
export function backpack(body) {
  const back = body.surface(['sweater']);
  const bone = () => [['chest', 0.6], ['spine', 0.4]];
  const soft = (w, h, d, at, options, e = 0.55) => ellipsoid({ bone, ...options }, V(0, 0, 0), V(1, 1, 1), 18, 12, [3, 2]).move((p) => { const f = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k); return V(f(p.x, e) * w, f(p.y, e) * h, f(p.z, e) * d).add(at); });
  const cloth = { dye: 'over', patch: 'twill' };
  const parts = [
    soft(0.125, 0.15, 0.055, V(0, 0.575, -0.215), cloth),
    soft(0.09, 0.062, 0.022, V(0, 0.505, -0.268), { ...cloth }),
    soft(0.128, 0.05, 0.058, V(0, 0.695, -0.216), { dye: 'over', patch: 'twill', shade: 0.92 }, 0.6),
    soft(0.013, 0.045, 0.008, V(0.05, 0.655, -0.273), { dye: 'leather', patch: 'leather', keepAt: 1 }, 0.4),
    soft(0.013, 0.045, 0.008, V(-0.05, 0.655, -0.273), { dye: 'leather', patch: 'leather', keepAt: 1 }, 0.4),
    ellipsoid({ dye: 'accent', gloss: 0.4, bone, keepAt: 1 }, V(0.078, 0.485, -0.293), V(0.016, 0.016, 0.01), 10, 6),
  ];
  const skin = follow(body, ['sweater'], ['chest', 'spine', 'shoulder-l', 'shoulder-r']);
  // 어깨 안쪽에서 바깥으로 빛을 쏘아 만나는 겉면을 따라 끈을 두른다.
  const strap = [1, -1].map((side) => {
    const points = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, a = rad(mix(205, -52, t)), low = smoothstep(t, 0.55, 1), x = side * (0.098 + 0.062 * low);
      const from = V(x, 0.7, 0), d = V(0, Math.sin(a), Math.cos(a));
      const hit = back.hit(from, d, true, 0.3);
      if (hit) points.push(hit.addScaledVector(d, 0.009));
    }
    points.push(V(side * 0.186, 0.485, 0.02), V(side * 0.14, 0.465, -0.17));
    return sweep({ dye: 'over', patch: 'twill', bone: skin, shade: 0.95 }, points, 26, 6, () => [0.019, 0.0062], (p) => (p.y < 0.52 ? V(p.x, 0, p.z * 0.3) : p.clone().sub(V(p.x * 0.9, 0.7, 0))).normalize(), { repeat: [1, 4] });
  });
  return [...parts, ...strap];
}
