/**
 * 모델을 게임에서 쓰는 "kit" 형식의 GLB로 저장한다.
 *
 * 텍스처 대신 꼭짓점 속성으로 재질을 적는다. 그래서 여러 물체를 하나의 재질로 한 번에 그릴 수 있다.
 *   COLOR_0 (u8x4) rgb = sqrt(선형 알베도), a = 구워 넣은 주변광 차폐(AO)
 *   _SURF   (u8x4) x = 거칠기, y = 금속성, z = 발광(0..1), w = 무늬 번호 / 255
 *
 * 단위는 미터, +Y가 위쪽, 모델의 앞쪽은 +Z이다.
 * 움직이는 부품은 이름을 가진 노드로 나누고, 노드의 원점을 회전축에 둔다.
 */
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Ray, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';

/** 셰이더가 그려 넣는 무늬 */
export const PATTERN = { none: 0, plaster: 1, wood: 2, brick: 3, rooftile: 4, metal: 5, stone: 6, fabric: 7, window: 8, rope: 9, concrete: 10, leaf: 11, paint: 12, rubber: 13, ice: 14, granite: 15 };
/** 무늬 번호에 더하면 발광이 밤에만 켜진다. 등불이 비춘 자국을 모델에 구워 넣을 때 쓴다. */
export const NIGHT = 32;

const toStored = (hex) => {
  const c = new Color(hex);
  return [c.r, c.g, c.b].map((v) => Math.sqrt(Math.max(0, v)));
};

export class Part {
  constructor(name, pivot = [0, 0, 0], parent = null) {
    Object.assign(this, { name, pivot, parent, groups: new Map() });
  }

  /**
   * geometry는 모델 좌표(피벗이 아님)로 넣는다. material은 'kit'(불투명), 'glass'(투명), 'leaf'(잎) 중 하나이다.
   * color는 '#hex' 또는 (x, y, z, nx, ny, nz) => [r, g, b] (선형 0..1) 함수이다. emissive도 같은 인자를 받는 함수로 줄 수 있다.
   */
  add(geometry, { color = '#888888', rough = 0.8, metal = 0, emissive = 0, pattern = 0, material = 'kit', matrix = null, maxEdge = 0, bakeAO = true } = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (maxEdge > 0) g = tessellate(g, maxEdge);
    const n = g.attributes.position.count;
    const p = g.attributes.position;
    const nor = g.attributes.normal;
    const rgb = new Float32Array(n * 3);
    const fixed = typeof color === 'string' ? toStored(color) : null;
    for (let i = 0; i < n; i++) {
      const c = fixed ?? color(p.getX(i), p.getY(i), p.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)).map((v) => Math.sqrt(Math.max(0, v)));
      rgb.set(c, i * 3);
    }
    const surf = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) surf.set([rough, metal, typeof emissive === 'function' ? emissive(p.getX(i), p.getY(i), p.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)) : emissive, pattern / 255], i * 4);
    const bake = new Float32Array(n).fill(bakeAO ? 1 : 0);
    const uv = material === 'leaf' && g.attributes.uv ? g.attributes.uv.array.slice(0, n * 2) : null;
    const list = this.groups.get(material) ?? [];
    list.push({ position: p.array.slice(0, n * 3), normal: nor.array.slice(0, n * 3), rgb, surf, bake, uv });
    this.groups.set(material, list);
    return this;
  }
}

/** 긴 변을 나누어 꼭짓점 AO가 고르게 나오게 한다. 인덱스가 없는 geometry를 받는다. */
export function tessellate(geometry, maxEdge, passes = 7) {
  let { position, normal, uv } = geometry.attributes;
  let P = Array.from(position.array.slice(0, position.count * 3));
  let N = Array.from(normal.array.slice(0, normal.count * 3));
  let T = uv ? Array.from(uv.array.slice(0, uv.count * 2)) : null;
  for (let pass = 0; pass < passes; pass++) {
    let split = false;
    const p2 = [], n2 = [], t2 = T ? [] : null;
    const vertex = (i) => ({ p: P.slice(i * 3, i * 3 + 3), n: N.slice(i * 3, i * 3 + 3), t: T ? T.slice(i * 2, i * 2 + 2) : null });
    const mid = (a, b) => ({ p: a.p.map((v, k) => (v + b.p[k]) / 2), n: norm(a.n.map((v, k) => v + b.n[k])), t: T ? a.t.map((v, k) => (v + b.t[k]) / 2) : null });
    const push = (...vs) => { for (const v of vs) { p2.push(...v.p); n2.push(...v.n); if (t2) t2.push(...v.t); } };
    for (let i = 0; i < P.length / 3; i += 3) {
      const v = [vertex(i), vertex(i + 1), vertex(i + 2)];
      const len = [0, 1, 2].map((k) => Math.hypot(...v[k].p.map((x, j) => x - v[(k + 1) % 3].p[j])));
      const k = len.indexOf(Math.max(...len));
      if (len[k] <= maxEdge) { push(...v); continue; }
      split = true;
      const [a, b, c] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]];
      const m = mid(a, b);
      push(a, m, c, m, b, c);
    }
    P = p2; N = n2; T = t2;
    if (!split) break;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  if (T) out.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2));
  return out;
}

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

const concat = (list, key, size) => {
  if (!list[0][key]) return null;
  const total = list.reduce((sum, part) => sum + part[key].length, 0);
  const out = new Float32Array(total);
  let at = 0;
  for (const part of list) { out.set(part[key], at); at += part[key].length; }
  return new BufferAttribute(out, size);
};

function merge(list) {
  const g = new BufferGeometry();
  g.setAttribute('position', concat(list, 'position', 3));
  g.setAttribute('normal', concat(list, 'normal', 3));
  g.setAttribute('rgb', concat(list, 'rgb', 3));
  g.setAttribute('surf', concat(list, 'surf', 4));
  g.setAttribute('bake', concat(list, 'bake', 1));
  const uv = concat(list, 'uv', 2);
  if (uv) g.setAttribute('uv', uv);
  return mergeVertices(g, 1e-4);
}

/** 반구로 광선을 쏘아 꼭짓점마다 하늘이 얼마나 보이는지 계산한다. */
export function bakeAO(geometries, { samples = 72, distance = 4, floor = 0, strength = 1 } = {}) {
  const positions = [];
  for (const g of geometries) {
    const flat = g.index ? g.toNonIndexed() : g;
    positions.push(flat.attributes.position.array);
  }
  const all = new Float32Array(positions.reduce((s, a) => s + a.length, 0));
  let at = 0;
  for (const a of positions) { all.set(a, at); at += a.length; }
  const target = new BufferGeometry();
  target.setAttribute('position', new BufferAttribute(all, 3));
  const bvh = new MeshBVH(target);
  const directions = Array.from({ length: samples }, (_, i) => {
    const u = (i + 0.5) / samples, r = Math.sqrt(u), a = i * 2.399963;
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)];
  });
  const ray = new Ray(), N = new Vector3(), T = new Vector3(), B = new Vector3();
  return geometries.map((g) => {
    const p = g.attributes.position, n = g.attributes.normal, bake = g.attributes.bake;
    const ao = new Float32Array(p.count).fill(1);
    for (let i = 0; i < p.count; i++) {
      if (bake && bake.getX(i) < 0.5) continue;
      N.fromBufferAttribute(n, i).normalize();
      T.set(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize();
      B.crossVectors(N, T);
      let open = 0;
      for (const [x, y, z] of directions) {
        ray.origin.fromBufferAttribute(p, i).addScaledVector(N, 0.012);
        ray.direction.set(0, 0, 0).addScaledVector(T, x).addScaledVector(B, y).addScaledVector(N, z).normalize();
        const hit = bvh.raycastFirst(ray, DoubleSide);
        let d = hit ? hit.distance : Infinity;
        if (floor !== null && ray.direction.y < -1e-3) d = Math.min(d, Math.max(0, (ray.origin.y - floor) / -ray.direction.y) + distance * 0.35);
        open += d >= distance ? 1 : (d / distance) ** 0.7;
      }
      ao[i] = 1 - strength * (1 - open / samples);
    }
    return ao;
  });
}

/** 형태를 유지하면서 삼각형 수를 줄인다. ratio는 남길 비율, error는 모델 크기에 대한 허용 오차이다. */
export async function simplify(geometry, ratio, error = 0.01) {
  await MeshoptSimplifier.ready;
  const g = geometry.index ? geometry : mergeVertices(geometry, 1e-4);
  const count = Math.max(3, Math.floor((g.index.count * ratio) / 3) * 3);
  const n = g.attributes.position.count;
  const attrs = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    attrs.set([g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i)], i * 6);
    if (g.attributes.rgb) attrs.set([g.attributes.rgb.getX(i), g.attributes.rgb.getY(i), g.attributes.rgb.getZ(i)], i * 6 + 3);
  }
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.index.array), new Float32Array(g.attributes.position.array), 3, attrs, 6, [0.5, 0.5, 0.5, 1, 1, 1], null, count, error, []);
  const out = g.clone();
  out.setIndex(new BufferAttribute(indices, 1));
  return out;
}

/**
 * parts를 GLB로 저장한다.
 * ao: bakeAO의 옵션, 끄려면 false. ratio와 error를 주면 단순화한다. extras는 루트 노드에 적을 추가 정보이다.
 */
export async function exportKit(parts, file, { ao = {}, ratio = 1, error = 0.008, extras = null, log = true } = {}) {
  await MeshoptEncoder.ready;
  const entries = [];
  for (const part of parts) {
    for (const [material, list] of part.groups) {
      let g = merge(list);
      if (ratio < 1) g = await simplify(g, ratio, error);
      entries.push({ part, material, g });
    }
  }
  const opaque = entries.filter((e) => e.material !== 'glass');
  // separate이면 부품마다 따로 굽는다. 여러 모델이 같은 원점에 겹쳐 있는 모음 파일에 쓴다. 부품에 ao가 있으면 그 옵션을 덮어쓴다.
  const sets = ao?.separate ? parts.map((p) => opaque.filter((e) => e.part === p)).filter((s) => s.length) : [opaque];
  for (const set of sets) {
    const baked = ao === false ? null : bakeAO(set.map((e) => e.g), { ...ao, ...(ao?.separate ? set[0].part.ao : null) });
    set.forEach((e, i) => (e.ao = baked?.[i] ?? null));
  }

  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR));
  const buffer = doc.createBuffer();
  const scene = doc.createScene('scene');
  const materials = new Map();
  const nodes = new Map();
  for (const part of parts) nodes.set(part.name, doc.createNode(part.name));
  for (const part of parts) {
    const node = nodes.get(part.name);
    const base = part.parent ? parts.find((p) => p.name === part.parent).pivot : [0, 0, 0];
    node.setTranslation(part.pivot.map((v, k) => v - base[k]));
    if (part.parent) nodes.get(part.parent).addChild(node);
    else scene.addChild(node);
  }
  if (extras) scene.setExtras(extras);
  let triangles = 0;
  for (const { part, material, g, ao: light } of entries) {
    const used = compact(g);
    const n = used.count;
    const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Uint8Array(n * 4), surf = new Uint8Array(n * 4);
    const uv = g.attributes.uv ? new Float32Array(n * 2) : null;
    for (let i = 0; i < n; i++) {
      const s = used.from[i];
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = g.attributes.position.array[s * 3 + k] - part.pivot[k];
        normal[i * 3 + k] = g.attributes.normal.array[s * 3 + k];
        color[i * 4 + k] = Math.round(Math.min(1, g.attributes.rgb.array[s * 3 + k]) * 255);
      }
      color[i * 4 + 3] = Math.round((light ? light[s] : 1) * 255);
      for (let k = 0; k < 4; k++) surf[i * 4 + k] = Math.round(g.attributes.surf.array[s * 4 + k] * 255);
      if (uv) { uv[i * 2] = g.attributes.uv.array[s * 2]; uv[i * 2 + 1] = g.attributes.uv.array[s * 2 + 1]; }
    }
    triangles += used.index.length / 3;
    if (!materials.has(material)) materials.set(material, doc.createMaterial(material).setAlphaMode(material === 'glass' ? 'BLEND' : 'OPAQUE'));
    const prim = doc.createPrimitive()
      .setMaterial(materials.get(material))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(n > 65535 ? used.index : new Uint16Array(used.index)).setBuffer(buffer))
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(position).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normal).setBuffer(buffer))
      .setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(color).setNormalized(true).setBuffer(buffer))
      .setAttribute('_SURF', doc.createAccessor().setType('VEC4').setArray(surf).setNormalized(true).setBuffer(buffer));
    if (uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer));
    const node = nodes.get(part.name);
    const mesh = node.getMesh() ?? doc.createMesh(part.name);
    mesh.addPrimitive(prim);
    node.setMesh(mesh);
  }
  // 양자화는 잎 노드의 변환에 자기 오프셋을 곱해 넣어 회전축이 사라진다. 피벗이 있는 노드는 메시를 자식으로 내린다.
  for (const part of parts) {
    const node = nodes.get(part.name), mesh = node.getMesh();
    if (mesh && part.pivot.some((v) => v !== 0)) node.setMesh(null).addChild(doc.createNode(`${part.name}-mesh`).setMesh(mesh));
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, pattern: /^(POSITION|NORMAL|TEXCOORD)/ }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const bytes = await io.writeBinary(doc);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(file, bytes);
  if (log) console.log(`${file}: 삼각형 ${triangles}, ${(bytes.length / 1024).toFixed(1)} KB`);
  return { triangles, bytes: bytes.length };
}

function compact(g) {
  const map = new Map(), from = [], index = new Uint32Array(g.index.count);
  for (let i = 0; i < g.index.count; i++) {
    const s = g.index.getX(i);
    let t = map.get(s);
    if (t === undefined) { t = from.length; map.set(s, t); from.push(s); }
    index[i] = t;
  }
  return { count: from.length, from, index };
}

export const at = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) =>
  new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationY(ry)).multiply(new Matrix4().makeRotationX(rx)).multiply(new Matrix4().makeRotationZ(rz)).multiply(new Matrix4().makeScale(sx, sy, sz));

/** 매번 같은 결과가 나오는 난수 */
export function random(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
