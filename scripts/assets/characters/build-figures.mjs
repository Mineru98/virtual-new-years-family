/**
 * 두 캐릭터 모델에 머리 모양과 옷, 소품을 더해서 여덟 식구를 만든다. 결과는 public/models/figures.bin 하나이다.
 * 사용법: node scripts/assets/characters/build-figures.mjs
 * 형식(전체를 deflate로 압축한다): u32 목록의 길이, 목록(JSON, src/player/figures/wardrobe.ts의 FigureIndex), 덩어리들.
 * 삼각형은 meshopt 형식이고, 꼭짓점은 같은 자리의 바이트끼리 모아서 앞의 값과의 차이만 적는다.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Vector3 } from 'three';
import { reshape } from '../../../src/player/figures/shape.ts';
import { DYES } from '../../../src/player/figures/palette.ts';
import { components, readCharacter, root, toMetres } from './load.mjs';
import { basePlan, figurePlans } from './figures.mjs';
import { normalsOf, patches, Surface, V } from './sculpt.mjs';

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const chunks = [];
let offset = 0;
const store = (data, count) => {
  chunks.push(data);
  const chunk = { at: offset, bytes: data.length, count };
  offset += data.length;
  return chunk;
};
const storeIndex = (list) => store(list.length ? MeshoptEncoder.encodeGltfBuffer(new Uint8Array(Uint32Array.from(list).buffer), list.length, 4, 'TRIANGLES', 0) : new Uint8Array(), list.length);
const storeRows = (bytes, size) => {
  const count = bytes.length / size, out = new Uint8Array(bytes.length);
  for (let k = 0, o = 0; k < size; k++) for (let i = 0, last = 0; i < count; i++) { const v = bytes[i * size + k]; out[o++] = (v - last) & 255; last = v; }
  return store(out, count);
};
/** 법선을 두 바이트로 적는다. 팔면체를 펼친 좌표이다. */
const octahedron = ({ x, y, z }) => {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let u = x / s, v = y / s;
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  return [Math.round(u * 60) * 2 & 255, Math.round(v * 60) * 2 & 255];
};
/** 꼭짓점 하나의 바이트 수. wardrobe.ts의 STRIDE와 같다. */
const STRIDE = 24;

/** 압축이 잘 되고 그리기도 빠른 순서로 삼각형을 늘어놓는다. 꼭짓점 번호는 그대로이다. */
function ordered(index) {
  if (index.length === 0) return index;
  const list = Uint32Array.from(index);
  const [remap] = MeshoptEncoder.reorderMesh(list, true, true);
  const back = new Map();
  index.forEach((v) => back.set(remap[v], v));
  return [...list].map((v) => back.get(v));
}

/** 줄일 때 지켜야 할 모습: 법선, 텍스처 좌표, 그늘 */
const looksOf = (normal, uv, shade) => { const out = new Float32Array((normal.length / 3) * 6); for (let i = 0; i < normal.length / 3; i++) out.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], uv(i, 0), uv(i, 1), shade(i)], i * 6); return out; };

/** 꼭짓점은 그대로 두고 삼각형만 줄인다. */
function simplify(index, position, looks, ratio, error) {
  if (index.length === 0) return index;
  const target = Math.floor((index.length / 3) * ratio) * 3;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index), position, 3, looks, 6, [0.012, 0.012, 0.012, 0.1, 0.1, 0.012], null, target, error, ['ErrorAbsolute', 'Prune', 'Sparse']);
  return [...out];
}

/** 가까운 모습, 5.5 m부터의 모습, 18 m부터의 모습을 만들 때 원래 모델에 허용하는 오차(m) */
const LEVELS = [0.0007, 0.0042, 0.022];
/** 한 사람이 쓰는 삼각형의 한도. 원래 모델의 부분을 뺀 나머지를 머리 모양과 옷이 나눠 쓴다. */
const BUDGET = [10500, 4900, 1250];

const bases = {}, baseIndex = {};
for (const who of ['a', 'b']) {
  const c = toMetres(await readCharacter(who));
  const { triangle } = components(c);
  const list = [], parts = [], full = {}, looks = looksOf(c.normal, (i, k) => c.uv[i * 2 + k], () => 1);
  for (const { name, region, dye, pick, thin, ratios } of basePlan[who]) {
    const groups = new Set(pick);
    const own = [];
    triangle.forEach((g, t) => { if (groups.has(g)) own.push([g, c.index[t * 3], c.index[t * 3 + 1], c.index[t * 3 + 2]]); });
    full[name] = own.flatMap(([, a, b, d]) => [a, b, d]);
    const lods = LEVELS.map((error, level) => {
      // 털 조각처럼 얇은 것은 줄이지 않고 몇 개씩 건너뛴다.
      if (thin) { const order = [...groups]; return own.filter(([g]) => order.indexOf(g) % thin[level] === 0).flatMap(([, a, b, d]) => [a, b, d]); }
      return simplify(own.flatMap(([, a, b, d]) => [a, b, d]), c.position, looks, 0, error * (ratios?.[level] ?? 1));
    }).map((tris) => { const from = list.length; list.push(...ordered(tris)); return [from, tris.length]; });
    parts.push({ name, region, dye: dye(who, DYES), lods });
  }
  if (process.argv.includes('--parts')) console.log(who, parts.map((p) => `${p.name} ${p.lods.map(([, n]) => n / 3).join('/')}`).join(', '));
  bases[who] = { vertices: c.position.length / 3, index: storeIndex(list), parts };
  baseIndex[who] = { ...c, list, full };
}

const figures = {};
for (const [id, plan] of Object.entries(figurePlans)) {
  const c = baseIndex[plan.base];
  const used = bases[plan.base].parts.filter((part) => plan.parts.includes(part.name));
  // 옷본으로만 쓰고 그리지 않는 부분
  const known = bases[plan.base].parts.filter((part) => plan.parts.includes(part.name) || plan.behind?.includes(part.name));
  const missing = plan.parts.filter((name) => !used.some((part) => part.name === name));
  if (missing.length) throw new Error(`${id}: ${missing} 부분이 없습니다`);
  const shape = plan.shape ?? {};
  const head = new Vector3(...c.boneAt.head), chest = c.boneAt.chest[1];
  // 체형을 바꾼 몸에 맞춰서 물건을 만든다.
  const position = Float32Array.from(c.position);
  const owner = new Map();
  for (const part of known) for (const v of c.full[part.name]) owner.set(v, part);
  for (const [v, part] of owner) {
    const local = part.region === 'head' || part.region === 'eye' ? head : V(0, 0, 0);
    const moved = reshape(shape, part.region, [c.position[v * 3] - local.x, c.position[v * 3 + 1] - local.y, c.position[v * 3 + 2] - local.z], chest);
    position.set([moved[0] + local.x, moved[1] + local.y, moved[2] + local.z], v * 3);
  }
  const indexOf = (names) => (names === null ? used : known.filter((part) => names.includes(part.name))).flatMap((part) => c.full[part.name]);
  const body = {
    id, base: plan.base, head, bones: c.boneAt, position, normal: c.normal, joints: c.joints, weights: c.weights, uv: c.uv, boneNames: c.bones, list: c.list, original: c.index, indexOf,
    surface: (names) => new Surface(position, indexOf(names)),
    other: baseIndex, plans: bases,
  };
  const pieces = plan.make(body).flat(Infinity).filter(Boolean);

  // 안팎이 뒤집힌 조각은 바로 세운다. 바깥이 더 트여 있는 쪽이 앞면이다.
  const rough = new Surface(pieces.flatMap((piece) => piece.points.flatMap((p) => p.toArray())), (() => { let from = 0; return pieces.flatMap((piece) => { const own = piece.tris.flatMap((t) => t.map((v) => v + from)); from += piece.points.length; return own; }); })());
  for (const piece of pieces) {
    if (piece.normals) continue;
    const n = normalsOf(piece);
    const step = Math.max(1, Math.floor(piece.points.length / 40));
    let out = 0;
    for (let i = 0; i < piece.points.length; i += step) out += occlusion(rough, piece.points[i], n[i], 0.05, 8) - occlusion(rough, piece.points[i], n[i].clone().negate(), 0.05, 8);
    if (out < 0) piece.flip();
  }

  // 꼭짓점을 모은다.
  const at = [], normals = [], rows = [];
  for (const piece of pieces) {
    const n = normalsOf(piece);
    const patch = piece.patch === 'whole' ? [[0, 0, 1024, 1024], piece.mean] : piece.patch ? patches[plan.base][piece.patch] : null;
    if (piece.patch && !patch) throw new Error(`${id}: ${piece.patch} 텍스처가 없습니다`);
    const code = DYES.indexOf(piece.dye);
    if (code < 0) throw new Error(`${id}: ${piece.dye} 색이 없습니다`);
    const mean = piece.keep || !patch ? 0 : patch[1];
    piece.from = at.length;
    piece.points.forEach((p, i) => {
      const [x0, y0, x1, y1] = patch ? patch[0] : [0, 0, 0, 0];
      const [u, v] = piece.uvs[i];
      let bones;
      if (piece.skinned) bones = piece.skinned[i];
      else bones = typeof piece.bone === 'function' ? piece.bone(p) : [[piece.bone, 1]];
      at.push(p);
      normals.push(piece.normals?.[i] ?? n[i]);
      if (!bones.length) throw new Error(`${id}: ${piece.dye} 조각에 뼈가 없습니다`);
      rows.push({ uv: [(x0 + (x1 - x0) * u) / 1024, (y0 + (y1 - y0) * v) / 1024], dye: [code + piece.flags, mean, Math.round((piece.shades?.[i] ?? piece.shade) * 255), Math.round(piece.gloss * 255)], bones });
    });
  }
  const flat = Float32Array.from(at.flatMap((p) => p.toArray()));
  const flatNormals = Float32Array.from(normals.flatMap((n) => n.toArray()));

  // 서로 가려서 생기는 그늘. 원래 모델에는 새로 얹은 물건이 만드는 그늘만 더한다.
  const whole = [...indexOf(null)];
  const baseCount = c.position.length / 3;
  const extraIndex = pieces.flatMap((piece) => piece.tris.flatMap((t) => t.map((v) => v + piece.from)));
  const solidIndex = pieces.filter((piece) => !piece.cut && !piece.far).flatMap((piece) => piece.tris.flatMap((t) => t.map((v) => v + piece.from + baseCount)));
  const together = new Float32Array(position.length + flat.length);
  together.set(position);
  together.set(flat, position.length);
  const all = new Surface(together, [...whole, ...solidIndex]);
  const extras = solidIndex.length ? new Surface(flat, solidIndex.map((v) => v - baseCount)) : null;
  pieces.forEach((piece) => piece.points.forEach((_, k) => { const i = piece.from + k; rows[i].dye[2] = Math.round(rows[i].dye[2] * Math.max(piece.floor, occlusion(all, at[i], normals[i], 0.16))); }));
  const shadeOf = new Uint8Array(baseCount).fill(255);
  for (const [v, part] of owner) if (extras || part.dye[0] & 64) shadeOf[v] = Math.round(255 * occlusion(part.dye[0] & 64 ? all : extras, V(position[v * 3], position[v * 3 + 1], position[v * 3 + 2]), V(c.normal[v * 3], c.normal[v * 3 + 1], c.normal[v * 3 + 2]), 0.12));
  shadeOf.forEach((s, v) => { shadeOf[v] = Math.min(255, Math.round(s / 8) * 8); });

  // 머리카락과 모자처럼 머리에 붙어 함께 움직이는 것끼리 가려서 어디에서도 보이지 않는 면은 버린다.
  const stiff = (piece) => piece.bone === 'head' && !piece.far;
  const crown = new Surface(together, [...indexOf(plan.parts.filter((name) => ['head', 'ears', 'nape', 'hat'].includes(name))), ...pieces.filter((piece) => stiff(piece) && !piece.cut).flatMap((piece) => piece.tris.flatMap((t) => t.map((v) => v + piece.from + baseCount)))]);
  let hidden = 0;
  for (const piece of pieces) if (stiff(piece)) {
    const before = piece.tris.length;
    const seen = piece.tris.map((t) => visible(crown, ...t.map((v) => piece.points[v])));
    // 보이는 면의 이웃까지 남겨야 가장자리에 바늘구멍이 생기지 않는다.
    const near = new Set(piece.tris.filter((_, i) => seen[i]).flat());
    piece.tris = piece.tris.filter((t, i) => seen[i] || t.filter((v) => near.has(v)).length > 1);
    hidden += before - piece.tris.length;
  }

  const looks = looksOf(flatNormals, (i, k) => rows[i].uv[k], (i) => rows[i].dye[2] / 255);

  // 한도 안에 들 때까지 허용 오차를 키운다.
  const lods = [], index = [], errors = [];
  LEVELS.forEach((_, level) => {
    const room = (BUDGET[level] - used.reduce((sum, part) => sum + part.lods[level][1] / 3, 0)) * 3;
    const attempt = (error) => pieces.flatMap((piece) => {
      if (level > piece.keepAt || (piece.far && level < 2)) return [];
      const tris = piece.tris.flatMap((t) => t.map((v) => v + piece.from));
      return piece.cut && tris.length <= 6 ? tris : simplify(tris, flat, looks, 0, error * (piece.soft ?? 1));
    });
    let error = [0.0009, 0.004, 0.012][level], tris = attempt(error);
    while (tris.length > room && error < 0.08) { error *= 1.12; tris = attempt(error); }
    if (process.argv.includes('--pieces')) {
      const sizes = pieces.map((piece) => [piece.dye, piece.patch, level > piece.keepAt || (piece.far && level < 2) ? 0 : simplify(piece.tris.flatMap((t) => t.map((v) => v + piece.from)), flat, looks, 0, error * (piece.soft ?? 1)).length / 3]).filter(([, , n]) => n > 40);
      console.log(id, level, sizes.map((row) => row.join(' ')).join(', '));
    }
    errors.push((error * 1000).toFixed(1));
    lods.push([index.length, tris.length]);
    index.push(...ordered(tris));
  });
  // 어느 단계에서도 쓰지 않는 꼭짓점을 빼고, 쓰는 순서대로 다시 늘어놓는다.
  const renamed = new Map();
  for (const v of index) if (!renamed.has(v)) renamed.set(v, renamed.size);
  const keepOrder = [...renamed.keys()];
  for (let i = 0; i < index.length; i++) index[i] = renamed.get(index[i]);

  const bytes = new Uint8Array(keepOrder.length * STRIDE), words = new DataView(bytes.buffer);
  keepOrder.forEach((from, i) => {
    const o = i * STRIDE, row = rows[from];
    at[from].toArray().forEach((v, k) => words.setInt16(o + k * 2, Math.round(v * 4000), true));
    bytes.set(octahedron(normals[from]), o + 6);
    row.uv.forEach((v, k) => words.setUint16(o + 8 + k * 2, Math.round(v * 2048) * 16, true));
    bytes.set([row.dye[0], row.dye[1], Math.floor(row.dye[2] / 8.2) * 8, row.dye[3]], o + 12);
    const bones = row.bones.filter(([, w]) => w > 0.004).sort((x, y) => y[1] - x[1]).slice(0, 4);
    const sum = bones.reduce((s, [, w]) => s + w, 0);
    let left = 255;
    bones.forEach(([name, w], k) => {
      const joint = typeof name === 'number' ? name : c.bones.indexOf(name);
      if (joint < 0) throw new Error(`${id}: ${name} 뼈가 없습니다`);
      const share = k === bones.length - 1 ? left : Math.min(left, Math.round((w / sum) * 63) * 4);
      left -= share;
      bytes[o + 16 + k] = joint;
      bytes[o + 20 + k] = share;
    });
  });
  const top = Math.max(...at.map((p) => p.y), ...[...owner.keys()].map((v) => position[v * 3 + 1]));
  figures[id] = { parts: plan.parts, shape, dyes: plan.dyes ? Object.fromEntries(Object.entries(plan.dyes).map(([name, dye]) => [name, dye(plan.base, DYES)])) : undefined, vertices: storeRows(bytes, STRIDE), index: storeIndex(index), lods, shade: storeRows(shadeOf, 1) };
  const baseTris = [0, 1, 2].map((l) => used.reduce((s, part) => s + part.lods[l][1] / 3, 0));
  console.log(id.padEnd(9), '머리 끝', top.toFixed(3), '머리뼈에서', (top - head.y).toFixed(3), '삼각형', [0, 1, 2].map((l) => `${baseTris[l]}+${lods[l][1] / 3}=${baseTris[l] + lods[l][1] / 3}`).join(' '), '버린 면', hidden, '오차(mm)', errors.join('/'), '꼭짓점', keepOrder.length, '바이트', figures[id].vertices.bytes, figures[id].index.bytes, figures[id].shade.bytes);
}

function occlusion(surface, p, n, far, rays = 40) {
  const from = p.clone().addScaledVector(n, 0.0035);
  const side = Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  const u = V(0, 0, 0).crossVectors(side, n).normalize(), w = V(0, 0, 0).crossVectors(n, u);
  let open = 0;
  for (let i = 0; i < rays; i++) {
    const r = Math.sqrt((i + 0.5) / rays), a = i * 2.399963;
    const d = V(0, 0, 0).addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r).addScaledVector(n, Math.sqrt(1 - r * r)).normalize();
    if (!surface.blocked(from, d, far)) open++;
  }
  return 0.3 + 0.7 * (open / rays);
}

/** 삼각형의 앞이나 뒤에서 바깥이 조금이라도 보이는지 본다. */
function visible(surface, a, b, c) {
  const n = V(0, 0, 0).crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
  if (!(n.lengthSq() > 0.5)) return false;
  const side = Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  const u = V(0, 0, 0).crossVectors(side, n).normalize(), w = V(0, 0, 0).crossVectors(n, u), d = V(0, 0, 0);
  for (const [i, j, k] of [[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]]) {
    const p = V(0, 0, 0).addScaledVector(a, i).addScaledVector(b, j).addScaledVector(c, k);
    for (const way of [1, -1]) for (let r = 0; r < 14; r++) {
      const s = Math.sqrt((r + 0.5) / 14), t = r * 2.399963;
      d.set(0, 0, 0).addScaledVector(u, Math.cos(t) * s).addScaledVector(w, Math.sin(t) * s).addScaledVector(n, way * Math.sqrt(1 - s * s));
      if (!surface.blocked(p.clone().addScaledVector(n, way * 0.0008), d, 1.5)) return true;
    }
  }
  return false;
}

const header = new TextEncoder().encode(JSON.stringify({ bases, figures }));
const pad = (4 - (header.length % 4)) % 4;
const file = new Uint8Array(4 + header.length + pad + offset);
new DataView(file.buffer).setUint32(0, header.length + pad, true);
file.set(header, 4);
file.fill(32, 4 + header.length, 4 + header.length + pad);
let write = 4 + header.length + pad;
for (const chunk of chunks) { file.set(chunk, write); write += chunk.length; }
const packed = deflateSync(file, { level: 9 });
await writeFile(path.join(root, 'public/models/figures.bin'), packed);
console.log(`figures.bin ${(packed.length / 1024).toFixed(1)} KB, 풀면 ${(file.length / 1024).toFixed(1)} KB (목록 ${(header.length / 1024).toFixed(1)} KB, 몸 ${((bases.a.index.bytes + bases.b.index.bytes) / 1024).toFixed(1)} KB)`);
