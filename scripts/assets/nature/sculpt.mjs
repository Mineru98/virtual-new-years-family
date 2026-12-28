/** 거리장(SDF)으로 바위를 깎아 삼각형으로 바꾸는 도구 */
import { MeshoptSimplifier } from 'meshoptimizer';
import { add, cross, dot, length, Mesh, mul, sub, unit } from './mesh.mjs';
import { clamp } from './noise.mjs';

const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

/**
 * 절리를 따라 쪼개진 돌덩이. 기울어진 상자에서 모서리 몇 곳을 평면으로 잘라 낸 볼록한 모양이다.
 * tilt는 층이 기운 방향, taper는 위로 갈수록 좁아지는 정도, cuts는 잘라 내는 평면의 수, round는 모서리가 닳은 정도(m)이다.
 */
export function block(rnd, center, half, { yaw = 0, tilt = [0, 0], cuts = 5, round = 0.12, chip = 0.24, taper = 0 } = {}) {
  const planes = [];
  const up = unit([tilt[0] + (rnd() - 0.5) * 0.1, 1, tilt[1] + (rnd() - 0.5) * 0.1]);
  planes.push([up, half[1]], [mul(up, -1), half[1]]);
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i * Math.PI) / 2 + (rnd() - 0.5) * 0.35;
    planes.push([unit([Math.cos(a), (rnd() - 0.5) * 0.26 + taper, Math.sin(a)]), (i % 2 ? half[2] : half[0]) * (0.88 + rnd() * 0.24)]);
  }
  for (let i = 0; i < cuts; i++) {
    const a = yaw + Math.PI / 4 + (Math.floor(rnd() * 4) * Math.PI) / 2 + (rnd() - 0.5) * 0.7;
    const n = unit([Math.cos(a) / half[0], ((rnd() - 0.35) * 1.5) / half[1], Math.sin(a) / half[2]]);
    const corner = Math.abs(n[0]) * half[0] + Math.abs(n[1]) * half[1] + Math.abs(n[2]) * half[2];
    planes.push([n, corner * (1 - chip * (0.5 + rnd()))]);
  }
  const radius = length(half) * 1.15;
  return { center, radius, distance: (p) => {
    const q = sub(p, center), far = length(q) - radius;
    if (far > 1.2) return far;
    let d = -1e9;
    for (const [n, h] of planes) d = d < -1e8 ? dot(q, n) - h : smax(d, dot(q, n) - h, round);
    return d;
  } };
}

/** 격자에서 거리장을 읽어 표면을 만든다(surface nets). */
export function polygonize(field, min, max, step) {
  const n = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / step) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const value = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) value[at(i, j, k)] = field([min[0] + i * step, min[1] + j * step, min[2] + k * step]);
  const ids = new Int32Array(value.length).fill(-1), position = [], index = [];
  const corners = Array.from({ length: 8 }, (_, c) => [c & 1, (c >> 1) & 1, c >> 2]);
  const edges = [];
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) if ([1, 2, 4].includes(a ^ b)) edges.push([a, b]);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const v = corners.map(([a, b, c]) => value[at(i + a, j + b, k + c)]);
    const inside = v.filter((x) => x < 0).length;
    if (inside === 0 || inside === 8) continue;
    const p = [0, 0, 0]; let count = 0;
    for (const [a, b] of edges) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      for (let q = 0; q < 3; q++) p[q] += corners[a][q] + (corners[b][q] - corners[a][q]) * t;
      count++;
    }
    ids[at(i, j, k)] = position.length / 3;
    position.push(min[0] + (i + p[0] / count) * step, min[1] + (j + p[1] / count) * step, min[2] + (k + p[2] / count) * step);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = value[at(i, j, k)] < 0;
    if (s !== value[at(i + 1, j, k)] < 0) quad(ids[at(i, j - 1, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j, k)], ids[at(i, j - 1, k)], !s);
    if (s !== value[at(i, j + 1, k)] < 0) quad(ids[at(i - 1, j, k - 1)], ids[at(i - 1, j, k)], ids[at(i, j, k)], ids[at(i, j, k - 1)], !s);
    if (s !== value[at(i, j, k + 1)] < 0) quad(ids[at(i - 1, j - 1, k)], ids[at(i, j - 1, k)], ids[at(i, j, k)], ids[at(i - 1, j, k)], !s);
  }
  return { position, index };
}

const faceNormal = (P, a, b, c) => {
  const p = P.slice(a * 3, a * 3 + 3);
  return cross(sub(P.slice(b * 3, b * 3 + 3), p), sub(P.slice(c * 3, c * 3 + 3), p));
};

/** 삼각형을 줄인 뒤, crease도보다 크게 꺾인 모서리는 날카롭게 남기고 Mesh로 만든다. look(p, n) => { color, rough } */
export async function finish({ position, index }, { triangles, crease = 38, look, field, reach = [0.12, 0.35, 0.9], pattern = 'stone', ao = {}, colorWeight = 0.35, normalWeight = 0.25, floor = null }) {
  await MeshoptSimplifier.ready;
  const count = position.length / 3, normals = new Float32Array(count * 3);
  for (let i = 0; i < index.length; i += 3) {
    const f = faceNormal(position, index[i], index[i + 1], index[i + 2]);
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) normals[index[i + c] * 3 + k] += f[k];
  }
  for (let i = 0; i < count; i++) normals.set(unit(normals.slice(i * 3, i * 3 + 3)), i * 3);
  // 색과 틈의 경계에 꼭짓점이 남도록 색까지 보고 줄인다.
  const around = (p, n) => { let open = 1; if (field) for (const h of reach) open *= clamp(0.45 + (0.55 * field(add(p, n, h))) / h, 0.35, 1); return open; };
  const attributes = new Float32Array(count * 7);
  for (let i = 0; i < count; i++) {
    const p = position.slice(i * 3, i * 3 + 3), n = Array.from(normals.slice(i * 3, i * 3 + 3)), open = around(p, n);
    attributes.set([...n, ...look(p, n, open).color.map((v) => Math.sqrt(Math.max(0, v))), open], i * 7);
  }
  const [small] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index), new Float32Array(position), 3, attributes, 7, [normalWeight, normalWeight, normalWeight, colorWeight, colorWeight, colorWeight, colorWeight * 0.5], null, triangles * 3, 1, ['Prune']);

  const faces = [], touching = new Map();
  for (let i = 0; i < small.length; i += 3) {
    const ids = [small[i], small[i + 1], small[i + 2]], f = faceNormal(position, ...ids);
    if (length(f) < 1e-9) continue;
    if (floor !== null && ids.every((v) => position[v * 3 + 1] < floor)) continue;
    ids.forEach((v) => touching.set(v, [...(touching.get(v) ?? []), faces.length]));
    faces.push({ ids, f, n: unit(f) });
  }
  const mesh = new Mesh({ rough: 0.9, pattern }), limit = Math.cos((crease * Math.PI) / 180), made = new Map();
  for (const face of faces) mesh.face(...face.ids.map((v) => {
    let n = [0, 0, 0];
    for (const other of touching.get(v)) if (dot(faces[other].n, face.n) > limit) n = add(n, faces[other].f);
    n = unit(n);
    const key = `${v}|${n.map((x) => x.toFixed(2)).join()}`;
    if (!made.has(key)) {
      const p = position.slice(v * 3, v * 3 + 3);
      const open = around(p, n), { color, rough } = look(p, n, open);
      made.set(key, mesh.vertex(p, n, color, open, null, rough));
    }
    return made.get(key);
  }));
  return mesh.occlude({ samples: 64, floor: null, strength: 0.85, ...ao });
}

