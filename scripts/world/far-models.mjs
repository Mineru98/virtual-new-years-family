/**
 * 멀리서 볼 때 쓰는 가벼운 모델을 만든다. 사용법: node scripts/world/far-models.mjs
 * public/models/{bell,lighthouse,boat,…}.glb → public/models/far.glb (노드 이름은 파일 이름)
 * public/models/village.glb의 건물 → public/models/village-far.glb (노드 이름은 그대로)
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

/** [파일, 노드(비우면 파일 전체를 하나로), 남길 삼각형 수, true이면 모양만 남기고 숫자이면 어긋나도 되는 거리(m)] */
const buildings = ['cafe', 'seafood', 'mart', 'minbak', 'giwa', 'slate', 'brick', 'shed'];
const rocks = [['boulder', 240], ['rock-a', 90], ['rock-b', 90], ['rock-c', 90], ['rock-d', 90]].map(([name, count]) => ['nature', name, count]);
const heroes = [...rocks, ['bell', '', 9000], ['lighthouse', '', 6000], ['boat', '', 3000], ['foodtruck', '', 5000], ['sculpture', '', 2400], ['swing', '', 3000]];
/** 100 m가 넘는 곳에서 쓰는 아주 가벼운 모습. 노드 이름 뒤에 -tiny를 붙인다. */
heroes.push(...[['bell', 1700], ['lighthouse', 2400], ['boat', 700], ['foodtruck', 900], ['swing', 500]].map(([name, count]) => [name, '', count, true]));

await build('far', heroes);
// 산책로와 어항: 멀리서 늘 보이는 가로등과 부두의 가벼운 모습
await build('shore-far', [['shore', 'lamp-far', 96], ...['pier', 'quay', 'mole', 'pontoon'].map((name) => ['shore-coast', name, 560, 0.2])]);
await build('village-far', buildings.map((name) => ['village', name, 1000]));

async function build(target, jobs) {
const out = new Document();
out.createBuffer();
const materials = new Map();
const materialOf = (kind) => {
  if (!materials.has(kind)) materials.set(kind, out.createMaterial(kind));
  return materials.get(kind);
};
const scene = out.createScene();

for (const [file, only, budget, mode] of jobs) {
  const tiny = mode === true, name = tiny ? `${file}-tiny` : only.replace(/-far$/, '') || file;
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
        let kind = primitive.getMaterial()?.getName() ?? 'kit';
        if (kind === 'leaf') continue;
        // 아주 먼 모습에서는 유리도 몸체와 함께 그린다.
        if (tiny) kind = 'kit';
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
  const mesh = out.createMesh(name);
  let kept = 0;
  for (const [kind, g] of groups) {
    // 압축 때문에 조금씩 어긋난 이음새를 2 mm 격자에 맞춘다.
    const positions = Float32Array.from(g.p, (v) => Math.round(v * 500) / 500);
    const share = Math.max(12, Math.round((budget * g.i.length) / 3 / total)) * 3;
    let [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.i), positions, 3, new Float32Array(g.c), 4, [0.25, 0.25, 0.25, 0.08], null, share, file === 'village' ? 0.03 : file === 'nature' ? 0.2 : typeof mode === 'number' ? mode : 0.085, file === 'village' || file === 'nature' ? [] : ['ErrorAbsolute', 'Prune', 'Permissive']);
    // 탑과 정자는 7 cm보다 크게 어긋나지 않게 한다. 집은 이음새 때문에 덜 줄었으면 모양만 보고 한 번 더 줄인다.
    if ((file === 'village' || file === 'nature') && index.length > share * 1.35) [index] = MeshoptSimplifier.simplifySloppy(index, positions, 3, null, share, file === 'nature' ? 0.3 : 0.05);
    if (tiny && index.length > share * 1.2) [index] = MeshoptSimplifier.simplifySloppy(new Uint32Array(g.i), positions, 3, null, share, 0.06);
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
  scene.addChild(out.createNode(name).setMesh(mesh));
  console.log(`${name.padEnd(16)} ${total} → ${kept}`);
}
await out.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8 }));
out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(path.join(root, `${target}.glb`), out);
}
