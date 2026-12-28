/** 캐릭터 GLB를 풀어서 꼭짓점과 텍스처를 배열로 돌려준다. 여러 빌드 스크립트가 함께 쓴다. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export async function readCharacter(who) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(path.join(root, `public/models/character-${who}.glb`));
  const [mesh] = doc.getRoot().listMeshes();
  const [prim] = mesh.listPrimitives();
  const unpack = (name, source = prim) => {
    const accessor = source.getAttribute(name);
    const size = accessor.getElementSize(), count = accessor.getCount();
    const out = new Float32Array(count * size);
    const element = [];
    for (let i = 0; i < count; i++) out.set(accessor.getElement(i, element), i * size);
    return out;
  };
  const skin = doc.getRoot().listSkins()[0];
  return {
    doc, prim,
    index: new Uint32Array(prim.getIndices().getArray()),
    position: unpack('POSITION'), normal: unpack('NORMAL'), uv: unpack('TEXCOORD_0'), joints: unpack('JOINTS_0'), weights: unpack('WEIGHTS_0'),
    morphs: prim.listTargets().map((target) => unpack('POSITION', target)),
    bones: skin.listJoints().map((joint) => joint.getName()),
    skin,
  };
}

/** 같은 자리의 꼭짓점을 하나로 보고 이어진 덩어리로 나눈다. 삼각형마다 덩어리 번호를 돌려준다. */
export function components({ index, position }) {
  const count = position.length / 3;
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a, b) => { parent[find(a)] = find(b); };
  const seen = new Map();
  for (let i = 0; i < count; i++) {
    const key = [0, 1, 2].map((k) => Math.round(position[i * 3 + k] * 20000)).join(',');
    if (seen.has(key)) join(i, seen.get(key)); else seen.set(key, i);
  }
  for (let t = 0; t < index.length; t += 3) { join(index[t], index[t + 1]); join(index[t], index[t + 2]); }
  const names = new Map();
  const triangle = new Uint32Array(index.length / 3);
  for (let t = 0; t < triangle.length; t++) {
    const rootOf = find(index[t * 3]);
    if (!names.has(rootOf)) names.set(rootOf, names.size);
    triangle[t] = names.get(rootOf);
  }
  return { triangle, count: names.size };
}

/** 양자화된 꼭짓점을 서 있는 자세의 미터 좌표로 바꾼다. 뼈의 위치도 함께 돌려준다. */
export function toMetres(character) {
  const { skin, position, normal, morphs, bones } = character;
  const inverse = skin.getInverseBindMatrices();
  const at = {};
  const joints = skin.listJoints();
  const matrices = joints.map((joint) => joint.getWorldMatrix());
  const multiply = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const bind = multiply(matrices[0], inverse.getElement(0, []));
  const scale = bind[0];
  const out = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 3) for (let r = 0; r < 3; r++) out[i + r] = bind[r] * position[i] + bind[4 + r] * position[i + 1] + bind[8 + r] * position[i + 2] + bind[12 + r];
  bones.forEach((name, i) => (at[name] = matrices[i].slice(12, 15)));
  return { ...character, position: out, normal, morphs: morphs.map((delta) => delta.map((v) => v * scale)), boneAt: at, bind };
}
