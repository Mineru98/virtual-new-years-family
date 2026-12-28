/**
 * 3D Builds에서 내보낸 built.json을 kit GLB로 바꾼다.
 * 사용법: node scripts/assets/cad.mjs 이름 [...이름] [kit-파일.json ...]   (kit 파일을 적지 않으면 폴더의 kit*.json을 모두 만든다)
 *
 * assets-src/3d-builds/<이름>/built.json(.gz)과 kit.json을 읽어 public/models/<이름>.glb를 만든다.
 * CAD 좌표(mm, Z가 위, 앞쪽이 -Y)를 게임 좌표(m, Y가 위, 앞쪽이 +Z)로 바꾼다: (x, y, z) -> (x, z, -y)
 *
 * kit.json 예시
 * {
 *   "parts":  { "body": {}, "wheel-fl": { "pivot": [0.7, 0.3, 1.0], "parent": "body" } },   // 피벗은 게임 좌표(m)
 *   "bodies": [                                                                             // 위에서부터 처음 맞는 규칙을 쓴다
 *     { "match": "wheel[0]*", "part": "wheel-fl", "rough": 0.9, "pattern": "rubber" },
 *     { "match": "*glass*", "part": "body", "material": "glass", "rough": 0.05 },
 *     { "match": "*", "part": "body", "rough": 0.3, "metal": 0, "pattern": "paint",
 *       "faces": { "lamp_lens": { "emissive": 1, "color": "#ffe2b0" } } }                      // 면을 만든 feature 이름별로 바꾸기
 *   ],
 *   "ratio": 0.5, "error": 0.004, "ao": { "distance": 1.2, "samples": 96 }, "maxEdge": 0.25,
 *   "tol": 0.004,   // 부품마다 이 오차(m) 안에서 먼저 줄인다. 규칙마다 따로 적을 수 있고, maxEdge로 나누기 전에 하므로 AO용 꼭짓점이 살아남는다
 *   "wholeTol": true,  // tol로 줄일 때 색이 나뉜 면도 부품 전체를 한 번에 줄인다. 틈이 생기지 않고 색 경계까지 줄어든다
 *   "cull": true,      // 바깥 어디에서도 보이지 않는 삼각형(다른 부품 속에 묻힌 면)을 지운다. 가리는지는 같은 part 안에서만 따진다
 *   "out": "bench.glb", "pick": "bench.*", "offset": [2000, 0, 0]   // 한 폴더에 여러 모델이 있을 때: 이 부품만 골라 CAD 좌표(mm)로 옮긴다
 * }
 */
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BufferAttribute, BufferGeometry, Matrix4, Ray, Vector3 } from 'three';
import { MeshBVH, SAH } from 'three-mesh-bvh';
import { MeshoptSimplifier } from 'meshoptimizer';
import { exportKit, Part, PATTERN } from './kit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const floats = (text) => { const b = Buffer.from(text, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const ints = (text) => { const b = Buffer.from(text, 'base64'); return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const glob = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
export const toGame = new Matrix4().set(0.001, 0, 0, 0, 0, 0, 0.001, 0, 0, -0.001, 0, 0, 0, 0, 0, 1);

/** CAD 면(mm)을 tol(m)만큼의 오차 안에서 줄인다. 색이 나뉜 면은 경계를 움직이지 않는다. */
function trim(positions, normals, index, tol, lock) {
  const extent = [0, 1, 2].reduce((most, k) => { let lo = Infinity, hi = -Infinity; for (const i of index) { const v = positions[i * 3 + k]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return Math.max(most, hi - lo); }, 1);
  const error = (tol * 1000) / extent, weight = error / 0.3;
  return MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index), positions, 3, normals, 3, [weight, weight, weight], null, 0, error, lock ? ['LockBorder'] : [])[0];
}

/** 부품 전체를 줄인 뒤 면마다 다시 나눈다. 꼭짓점은 면끼리 나누어 쓰지 않으므로 꼭짓점으로 면을 찾는다. */
function trimWhole(shape, positions, normals, indices, tol) {
  const owner = new Uint32Array(positions.length / 3), out = shape.faces.map(() => []);
  shape.faces.forEach((face, i) => { for (let k = face.first * 3; k < (face.first + face.count) * 3; k++) owner[indices[k]] = i; });
  const left = trim(positions, normals, indices, tol, false);
  for (let k = 0; k < left.length; k += 3) out[owner[left[k]]].push(left[k], left[k + 1], left[k + 2]);
  return out;
}

/** 같은 part의 불투명한 면에 둘러싸여 바깥으로 나가는 빛줄기가 하나도 없는 삼각형을 지운다. */
function cullHidden(part, spacing = 0.035, rays = 40) {
  const list = [...part.groups].filter(([material]) => material !== 'glass').flatMap(([, entries]) => entries);
  if (!list.length) return;
  const all = new Float32Array(list.reduce((sum, e) => sum + e.position.length, 0));
  list.reduce((at, e) => (all.set(e.position, at), at + e.position.length), 0);
  const target = new BufferGeometry();
  target.setAttribute('position', new BufferAttribute(all, 3));
  const bvh = new MeshBVH(target, { strategy: SAH }), ray = new Ray();
  const [a, b, c, n, t, u, p] = Array.from({ length: 7 }, () => new Vector3());
  // 가장 가까운 면이 아니라 막는 면이 하나라도 있는지만 보면 되므로 처음 맞는 곳에서 멈춘다
  const hitPoint = new Vector3();
  const blocked = { intersectsBounds: (box) => ray.intersectsBox(box), intersectsTriangle: (tri) => ray.intersectTriangle(tri.a, tri.b, tri.c, false, hitPoint) !== null };
  const cone = Array.from({ length: rays }, (_, i) => { const v = (i + 0.5) / rays, r = Math.sqrt(v), w = i * 2.399963; return [r * Math.cos(w), r * Math.sin(w), Math.sqrt(1 - v)]; });
  const seen = (P) => {
    a.fromArray(P, 0); b.fromArray(P, 3); c.fromArray(P, 6);
    n.subVectors(b, a).cross(t.subVectors(c, a));
    const area = n.length() / 2;
    if (area < 1e-8) return false;
    n.normalize();
    t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); u.crossVectors(n, t);
    // 가장 긴 변을 따라, 그리고 그 높이 쪽으로 고르게 점을 찍는다. 띠처럼 좁게 드러난 곳도 놓치지 않는다
    while (a.distanceToSquared(b) < Math.max(b.distanceToSquared(c), c.distanceToSquared(a)) - 1e-12) { p.copy(a); a.copy(b); b.copy(c); c.copy(p); }
    const long = a.distanceTo(b), high = (2 * area) / long, rows = Math.min(16, Math.max(1, Math.ceil(high / spacing)));
    for (let i = 0; i <= rows; i++) for (let j = 0, y = 0.03 + (0.94 * i) / rows, m = Math.min(30, Math.max(1, Math.ceil((long * (1 - y)) / spacing))); j <= m; j++) {
      const x = (1 - y) * (0.03 + (0.94 * j) / m);
      p.copy(a).multiplyScalar(1 - x - y).addScaledVector(b, x).addScaledVector(c, y).addScaledVector(n, 0.0015);
      if (p.y < 0) continue;
      for (const [cx, cy, cz] of cone) {
        ray.origin.copy(p); ray.direction.set(0, 0, 0).addScaledVector(t, cx).addScaledVector(u, cy).addScaledVector(n, cz).normalize();
        if (!bvh.shapecast(blocked)) return true;
      }
    }
    return false;
  };
  for (const e of list) {
    const keep = [];
    for (let i = 0; i < e.position.length; i += 9) if (seen(e.position.subarray(i, i + 9))) keep.push(i / 9);
    for (const [key, size] of [['position', 9], ['normal', 9], ['rgb', 9], ['surf', 12], ['bake', 3], ['uv', 6]]) if (e[key]) { const out = new Float32Array(keep.length * size); keep.forEach((f, i) => out.set(e[key].subarray(f * size, (f + 1) * size), i * size)); e[key] = out; }
  }
  for (const [material, entries] of part.groups) { const left = entries.filter((e) => e.position.length); if (left.length) part.groups.set(material, left); else part.groups.delete(material); }
}

export async function readBuilt(name) {
  const base = path.join(root, 'assets-src/3d-builds', name);
  const packed = existsSync(`${base}/built.json.gz`);
  const raw = await readFile(packed ? `${base}/built.json.gz` : `${base}/built.json`);
  return { base, built: JSON.parse((packed ? gunzipSync(raw) : raw).toString()) };
}

/** finish(parts)를 주면 저장하기 전에 직접 만든 부품을 더하거나 고칠 수 있다. */
export async function buildCad(name, file = 'kit.json', finish = null) {
  await MeshoptSimplifier.ready;
  const { base, built } = await readBuilt(name);
  const kit = JSON.parse(await readFile(`${base}/${file}`, 'utf8'));
  const parts = Object.entries(kit.parts ?? { [name]: {} }).map(([id, { pivot = [0, 0, 0], parent = null }]) => new Part(id, pivot, parent));
  const rules = (kit.bodies ?? [{ match: '*' }]).map((rule) => ({ ...rule, test: glob(rule.match) }));
  const pick = kit.pick ? glob(kit.pick) : null;
  const origin = toGame.clone().multiply(new Matrix4().makeTranslation(...(kit.offset ?? [0, 0, 0])));
  for (const body of built.bodies) {
    const id = body.id.split('#').slice(1).join('#') || body.path.at(-1);
    if (pick && !pick.test(id)) continue;
    const rule = rules.find((r) => r.test.test(id));
    if (!rule || rule.skip) { if (!rule) console.warn(`규칙이 없는 부품: ${id}`); continue; }
    const part = parts.find((p) => p.name === (rule.part ?? parts[0].name));
    const shape = built.shapes[body.shape];
    const positions = floats(shape.positions), normals = floats(shape.normals), indices = ints(shape.indices);
    const m = body.matrix;
    const place = new Matrix4().multiplyMatrices(origin, new Matrix4().fromArray(m));
    const groups = new Map();
    const whole = kit.wholeTol && (rule.tol ?? kit.tol ?? 0) > 0 ? trimWhole(shape, positions, normals, indices, rule.tol ?? kit.tol) : null;
    shape.faces.forEach((face, i) => {
      const info = body.faces?.[i] ?? {};
      const extra = Object.entries(rule.faces ?? {}).find(([feature]) => info.features?.some((f) => glob(feature).test(f)))?.[1] ?? {};
      const look = { ...rule, ...extra, color: extra.color ?? rule.color ?? face.color ?? info.color ?? body.color ?? '#8d9196' };
      const key = JSON.stringify([look.color, look.rough, look.metal, look.emissive, look.pattern, look.material]);
      if (!groups.has(key)) groups.set(key, { look, index: [] });
      const { index } = groups.get(key);
      if (whole) { for (const k of whole[i]) index.push(k); return; }
      for (let k = face.first * 3; k < (face.first + face.count) * 3; k++) index.push(indices[k]);
    });
    for (const { look, index } of groups.values()) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(positions, 3));
      g.setAttribute('normal', new BufferAttribute(normals, 3));
      const tol = whole ? 0 : look.tol ?? kit.tol ?? 0;
      g.setIndex(tol > 0 ? new BufferAttribute(trim(positions, normals, index, tol, groups.size > 1), 1) : index);
      part.add(g, { color: look.color, rough: look.rough ?? 0.5, metal: look.metal ?? 0, emissive: look.emissive ?? 0, pattern: PATTERN[look.pattern ?? 'none'] ?? 0, material: look.material ?? 'kit', matrix: place, maxEdge: look.maxEdge ?? kit.maxEdge ?? 0 });
    }
  }
  if (kit.cull && !process.env.FAST) parts.forEach((part) => cullHidden(part));
  finish?.(parts);
  const out = path.join(root, 'public/models', kit.out ?? `${name}.glb`);
  return exportKit(parts.filter((p) => p.groups.size > 0 || parts.some((q) => q.parent === p.name)), out, { ao: kit.ao ?? {}, ratio: kit.ratio ?? 1, error: kit.error ?? 0.005 });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), isKit = (arg) => arg.endsWith('.json');
  for (const name of args.filter((arg) => !isKit(arg))) {
    const files = args.some(isKit) ? args.filter(isKit) : (await readdir(path.join(root, 'assets-src/3d-builds', name))).filter((f) => /^kit.*\.json$/.test(f)).sort();
    for (const file of files) await buildCad(name, file);
  }
}
