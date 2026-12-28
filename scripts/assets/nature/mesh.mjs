/** 자연물 모형을 담는 그릇과 kit 형식의 GLB 저장. AO와 휜 법선을 직접 넣을 수 있다는 점이 kit.mjs의 exportKit과 다르다. */
import { writeFile } from 'node:fs/promises';
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry } from 'three';
import { bakeAO, PATTERN } from '../kit.mjs';
import { clamp } from './noise.mjs';

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = length(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** 축을 중심으로 벡터를 돌린다. */
export const turn = (v, axis, angle) => {
  const c = Math.cos(angle), s = Math.sin(angle), k = dot(axis, v) * (1 - c), x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
};

export class Mesh {
  constructor({ rough = 0.85, pattern = 'none' } = {}) {
    Object.assign(this, { surf: [rough, 0, 0, PATTERN[pattern] / 255], position: [], normal: [], color: [], ao: [], uv: [], index: [], rough: [] });
  }
  get count() { return this.position.length / 3; }
  get triangles() { return this.index.length / 3; }
  /** color는 선형 색이다. */
  vertex(p, n, color, ao = 1, uv = null, rough = this.surf[0]) {
    this.position.push(...p); this.normal.push(...n); this.color.push(...color); this.ao.push(ao); this.rough.push(rough);
    if (uv) this.uv.push(...uv);
    return this.count - 1;
  }
  face(...i) { this.index.push(...i); return this; }
  point(i) { return this.position.slice(i * 3, i * 3 + 3); }
  /** 다른 모형을 옮기고 돌리고 늘려서 붙인다. */
  append(other, { move = [0, 0, 0], ry = 0, scale = 1, tint = null } = {}) {
    const base = this.count, c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < other.count; i++) {
      const [x, y, z] = other.point(i), [nx, ny, nz] = other.normal.slice(i * 3, i * 3 + 3);
      this.position.push((x * c + z * s) * scale + move[0], y * scale + move[1], (z * c - x * s) * scale + move[2]);
      this.normal.push(nx * c + nz * s, ny, nz * c - nx * s);
    }
    for (let i = 0; i < other.color.length; i++) this.color.push(other.color[i] * (tint ? tint[i % 3] : 1));
    for (const v of other.ao) this.ao.push(v);
    for (const v of other.uv) this.uv.push(v);
    for (const v of other.rough) this.rough.push(v);
    for (const i of other.index) this.index.push(i + base);
    return this;
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setIndex(this.index);
    return g;
  }
  /** 스스로 만드는 그늘을 광선으로 계산해 ao에 곱한다. */
  occlude(options) {
    const [light] = bakeAO([this.geometry()], options);
    for (let i = 0; i < light.length; i++) this.ao[i] *= light[i];
    return this;
  }
}

/** models: [{ name, kit: Mesh, leaf: Mesh }] */
export async function exportModels(models, file, extras = null) {
  await MeshoptEncoder.ready;
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR));
  const buffer = doc.createBuffer(), scene = doc.createScene('scene');
  if (extras) scene.setExtras(extras);
  const materials = {};
  const accessor = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const byte = (v) => Math.round(clamp(v) * 255);
  for (const { name, ...prims } of models) {
    const mesh = doc.createMesh(name);
    for (const [kind, m] of Object.entries(prims)) {
      if (!m?.count) continue;
      materials[kind] ??= doc.createMaterial(kind).setDoubleSided(kind === 'leaf').setAlphaMode(kind === 'leaf' ? 'MASK' : 'OPAQUE').setAlphaCutoff(kind === 'leaf' ? 0.4 : 0.5);
      const color = new Uint8Array(m.count * 4), surf = new Uint8Array(m.count * 4);
      for (let i = 0; i < m.count; i++) {
        for (let k = 0; k < 3; k++) color[i * 4 + k] = byte(Math.sqrt(Math.max(0, m.color[i * 3 + k])));
        color[i * 4 + 3] = byte(m.ao[i]);
        for (let k = 0; k < 4; k++) surf[i * 4 + k] = byte(k ? m.surf[k] : m.rough[i]);
      }
      const prim = doc.createPrimitive().setMaterial(materials[kind]).setIndices(accessor('SCALAR', new Uint16Array(m.index)))
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(m.position)))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array(m.normal)))
        .setAttribute('COLOR_0', accessor('VEC4', color, true))
        .setAttribute('_SURF', accessor('VEC4', surf, true));
      if (m.uv.length) prim.setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(m.uv)));
      mesh.addPrimitive(prim);
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, pattern: /^(POSITION|NORMAL|TEXCOORD)/ }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const bytes = await io.writeBinary(doc);
  await writeFile(file, bytes);
  for (const { name, kit, leaf } of models) {
    const box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
    for (const m of [kit, leaf]) for (let i = 0; m && i < m.position.length; i++) { box[0][i % 3] = Math.min(box[0][i % 3], m.position[i]); box[1][i % 3] = Math.max(box[1][i % 3], m.position[i]); }
    console.log(`  ${name}: 삼각형 ${(kit?.triangles ?? 0) + (leaf?.triangles ?? 0)} (kit ${kit?.triangles ?? 0}, leaf ${leaf?.triangles ?? 0}), 크기 ${[0, 1, 2].map((k) => (box[1][k] - box[0][k]).toFixed(2)).join(' x ')}, y ${box[0][1].toFixed(2)}..${box[1][1].toFixed(2)}`);
  }
  console.log(`${file}: ${(bytes.length / 1024).toFixed(1)} KB`);
}
