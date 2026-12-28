/**
 * 멀리서 볼 때 쓰는 가벼운 모델을 만든다. 사용법: node scripts/world/far-models.mjs
 * public/models/{village,bell,lighthouse,boat,…}.glb → public/models/far.glb (노드 이름은 그대로, 하나짜리 모델은 파일 이름)
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Matrix3, Matrix4, Vector3 } from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/models');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** [파일, 노드(비우면 파일 전체를 하나로), 남길 삼각형 수] */
const buildings = ['cafe', 'seafood', 'mart', 'minbak', 'giwa', 'slate', 'brick', 'shed'];
const jobs = [...buildings.map((name) => ['village', name, 1000]), ['bell', '', 9000], ['lighthouse', '', 6000], ['boat', '', 3000], ['foodtruck', '', 5000], ['sculpture', '', 2400], ['swing', '', 3000]];

const out = new Document();
out.createBuffer();
const materials = new Map();
const materialOf = (name) => {
  if (!materials.has(name)) materials.set(name, out.createMaterial(name));
  return materials.get(name);
};
const scene = out.createScene();

for (const [file, only, budget] of jobs) {
  const source = path.join(root, `${file}.glb`);
  if (!existsSync(source)) continue;
  const doc = await io.read(source);
  const groups = new Map();
  for (const top of doc.getRoot().listScenes()[0].listChildren()) {
    if (only && top.getName() !== only) continue;
    top.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      const matrix = new Matrix4().fromArray(node.getWorldMatrix());
      const turn = new Matrix3().getNormalMatrix(matrix);
      for (const primitive of mesh.listPrimitives()) {
        const kind = primitive.getMaterial()?.getName() ?? 'kit';
        if (kind === 'leaf') continue;
        const g = groups.get(kind) ?? groups.set(kind, { p: [], n: [], c: [], s: [], i: [] }).get(kind);
        const base = g.p.length / 3, v = new Vector3(), t = [];
        const get = (name) => primitive.getAttribute(name);
        for (let k = 0; k < get('POSITION').getCount(); k++) {
          v.fromArray(get('POSITION').getElement(k, t)).applyMatrix4(matrix); g.p.push(v.x, v.y, v.z);
          v.fromArray(get('NORMAL').getElement(k, t)).applyMatrix3(turn).normalize(); g.n.push(v.x, v.y, v.z);
          g.c.push(...get('COLOR_0').getElement(k, []));
          g.s.push(...get('_SURF').getElement(k, []));
        }
        for (const k of primitive.getIndices().getArray()) g.i.push(base + k);
      }
    });
  }
  const total = [...groups.values()].reduce((sum, g) => sum + g.i.length / 3, 0);
  if (!total) continue;
  const mesh = out.createMesh(only || file);
  let kept = 0;
  for (const [kind, g] of groups) {
    // 압축 때문에 조금씩 어긋난 이음새를 2 mm 격자에 맞춘다.
    const positions = Float32Array.from(g.p, (v) => Math.round(v * 500) / 500);
    const share = Math.max(12, Math.round((budget * g.i.length) / 3 / total)) * 3;
    let [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.i), positions, 3, new Float32Array(g.c), 4, [0.25, 0.25, 0.25, 0.08], null, share, file === 'village' ? 0.03 : 0.085, file === 'village' ? [] : ['ErrorAbsolute', 'Prune']);
    // 탑과 정자는 7 cm보다 크게 어긋나지 않게 한다. 집은 이음새 때문에 덜 줄었으면 모양만 보고 한 번 더 줄인다.
    if (file === 'village' && index.length > share * 1.35) [index] = MeshoptSimplifier.simplifySloppy(index, positions, 3, null, share, 0.05);
    kept += index.length / 3;
    const used = new Map(), order = [];
    const compact = Uint32Array.from(index, (k) => used.get(k) ?? (used.set(k, order.length), order.push(k), order.length - 1));
    const pick = (list, size, Type, scale) => Type.from(order.flatMap((k) => list.slice(k * size, k * size + size)), (v) => Math.round(v * scale));
    const accessor = (type, array, normalized) => out.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(out.getRoot().listBuffers()[0]);
    const normals = new Int8Array(order.length * 4);
    order.forEach((k, i) => { for (let a = 0; a < 3; a++) normals[i * 4 + a] = Math.round(g.n[k * 3 + a] * 127); });
    mesh.addPrimitive(out.createPrimitive().setMaterial(materialOf(kind))
      .setIndices(accessor('SCALAR', order.length > 65535 ? compact : new Uint16Array(compact), false))
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(order.flatMap((k) => g.p.slice(k * 3, k * 3 + 3))), false))
      .setAttribute('NORMAL', accessor('VEC3', Int8Array.from(order.flatMap((k) => g.n.slice(k * 3, k * 3 + 3)), (v) => Math.round(v * 127)), true))
      .setAttribute('COLOR_0', accessor('VEC4', pick(g.c, 4, Uint8Array, 255), true))
      .setAttribute('_SURF', accessor('VEC4', pick(g.s, 4, Uint8Array, 255), true)));
  }
  scene.addChild(out.createNode(only || file).setMesh(mesh));
  console.log(`${(only || file).padEnd(12)} ${total} → ${kept}`);
}
await out.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8 }));
out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(path.join(root, 'far.glb'), out);
