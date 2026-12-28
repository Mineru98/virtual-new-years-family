import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshBasicMaterial, Skeleton, SkinnedMesh, Sphere, Vector3, type AnimationClip, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MOVING_LAYER } from '../../core/engine';
import { light } from '../../world/light';
import { lightStandard } from '../../world/materials';
import type { Body, Detail, Wardrobe } from '../avatar';
import type { FigureId } from '../family';
import { builds, jointScales, type Base } from './build';
import { FACE_UNIT, DollMaterial } from './material';
import { createPoses, stooped, type PoseName } from './poses';
import { reshape, type Region, type Shape } from './shape';

/** 그림자 지도에만 그리는 층. world.ts의 SHADOW_LAYER와 같다. */
const SHADOW_LAYER = 2;

/** 바깥 물건(머리 모양, 안경, 숄 등)의 꼭짓점 하나가 차지하는 바이트와 위치의 단위(m) */
const STRIDE = 24;
const POSITION_UNIT = 1 / 4000;

interface Chunk {
  at: number;
  bytes: number;
  count: number;
}

/** figures.bin의 앞에 있는 목록. scripts/assets/characters/build-figures.mjs가 쓴다. */
export interface FigureIndex {
  bases: Record<Base, {
    vertices: number;
    index: Chunk;
    /** 부분마다 [영역, 색 번호, 평균 밝기, 매끄러움, 단계별 삼각형 구간 [시작, 개수] 세 개] */
    parts: { name: string; region: Region; dye: [number, number, number]; lods: [number, number][] }[];
  }>;
  figures: Record<FigureId, {
    parts: string[];
    shape: Shape;
    dyes?: Record<string, [number, number, number]>;
    vertices: Chunk;
    index: Chunk;
    lods: [number, number][];
    /** 바깥 물건에 가려져 어두워지는 정도. 원래 모델의 꼭짓점 순서이다. */
    shade: Chunk;
  }>;
}

export interface MeshDecoder {
  decodeGltfBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string): void;
}

/** figures.bin은 통째로 deflate로 압축되어 있다. 오래된 브라우저에서는 작은 해독기를 따로 불러온다. */
export async function inflate(file: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'function') return new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const { unzlibSync } = await import('three/addons/libs/fflate.module.js');
  return unzlibSync(new Uint8Array(file)).slice().buffer as ArrayBuffer;
}

interface Base3D {
  readonly gltf: GLTF;
  readonly root: Bone;
  readonly bones: string[];
  readonly inverses: Matrix4[];
  readonly headAt: Vector3;
  readonly chestAt: Vector3;
  readonly maps: { map: Texture; orm: Texture; normal: Texture };
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly joints: Uint8Array;
  readonly weights: Uint8Array;
  readonly blink: Float32Array;
  readonly smile: Float32Array;
  readonly index: Uint32Array;
}

const bounds = new Sphere(new Vector3(0, 0.72, 0), 1.35);

/** 두 캐릭터 모델과 figures.bin으로 여덟 가지 모습을 만든다. 모습 하나의 모양은 처음 쓸 때 한 번만 만들고 나눠 쓴다. */
export function createWardrobe(models: Record<Base, GLTF>, file: ArrayBuffer, decoder: MeshDecoder): Wardrobe {
  const view = new DataView(file);
  const length = view.getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as FigureIndex;
  const body = 4 + length;
  const triangles = ({ at, bytes, count }: Chunk): Uint32Array => {
    const target = new Uint8Array(count * 4);
    if (count > 0) decoder.decodeGltfBuffer(target, count, 4, new Uint8Array(file, body + at, bytes), 'TRIANGLES');
    return new Uint32Array(target.buffer);
  };
  /** 같은 자리의 바이트끼리 모아 차이만 적어 둔 것을 꼭짓점 순서로 되돌린다. */
  const rows = ({ at, count }: Chunk, size: number): Uint8Array => {
    const source = new Uint8Array(file, body + at, count * size);
    const target = new Uint8Array(count * size);
    for (let k = 0, from = 0; k < size; k++) for (let i = 0, last = 0; i < count; i++) target[i * size + k] = last = (last + source[from++]) & 255;
    return target;
  };
  const bases = {} as Record<Base, Base3D>;
  for (const base of ['a', 'b'] as const) bases[base] = unpack(models[base], triangles(list.bases[base].index));
  const shapes = new Map<FigureId, BufferGeometry[]>();
  const moves = new Map<FigureId, (name: string) => AnimationClip | null>();
  const shadowMaterial = new MeshBasicMaterial();

  const geometryOf = (figure: FigureId): BufferGeometry[] => {
    let geometry = shapes.get(figure);
    if (!geometry) {
      const { base } = builds[figure];
      const plan = list.figures[figure];
      geometry = assemble(bases[base], list.bases[base], plan, rows(plan.vertices, STRIDE), triangles(plan.index), rows(plan.shade, 1));
      shapes.set(figure, geometry);
    }
    return geometry;
  };

  /** 모습 하나의 동작. 처음 찾을 때 만들어서 같은 모습끼리 나눠 쓴다. */
  const clipsOf = (figure: FigureId): ((name: string) => AnimationClip | null) => {
    let find = moves.get(figure);
    if (!find) {
      const build = builds[figure];
      const { gltf, root } = bases[build.base];
      const poses = createPoses(root.clone(), build, gltf.animations);
      const made = new Map<string, AnimationClip | null>();
      find = (name) => {
        let clip = made.get(name);
        if (clip === undefined) {
          clip = name in poses ? poses[name as PoseName]() : (gltf.animations.find((candidate) => candidate.name === name) ?? null);
          if (clip && build.stoop) clip = stooped(clip, build.stoop);
          made.set(name, clip);
        }
        return clip;
      };
      moves.set(figure, find);
    }
    return find;
  };

  return (figure, tint) => new FigureBody(figure, tint, bases[builds[figure].base], geometryOf(figure), clipsOf(figure), shadowMaterial);
}

class FigureBody implements Body {
  readonly scene = new Group();
  readonly build;
  private readonly mesh: SkinnedMesh;
  private readonly material: DollMaterial;
  private readonly skeleton: Skeleton;

  constructor(figure: FigureId, tint: number, base: Base3D, private readonly lods: BufferGeometry[], readonly clip: Body['clip'], shadowMaterial: MeshBasicMaterial) {
    this.build = builds[figure];
    this.material = new DollMaterial(base.maps);
    this.material.dress(figure, tint);
    // 도중에 옷을 갈아입어도 바로 월드의 빛을 받도록, 월드가 훑어보기를 기다리지 않고 입힌다.
    lightStandard(this.material, light.uShadowMap.value !== null);
    const root = base.root.clone();
    const byName = new Map<string, Bone>();
    root.traverse((node) => {
      if (node instanceof Bone) byName.set(node.name, node);
    });
    this.skeleton = new Skeleton(base.bones.map((name) => byName.get(name) as Bone), base.inverses);
    const scales = jointScales(this.build);
    for (const [name, bone] of byName) {
      const scale = scales[name.replace(/-[lr]$/, '') as keyof typeof scales];
      if (scale) bone.scale.setScalar(scale);
    }
    this.mesh = this.skinned(lods[0], this.material, MOVING_LAYER);
    this.mesh.name = 'doll';
    // 그림자는 가장 가벼운 모습으로 따로 그린다.
    this.mesh.userData.shadowless = true;
    const caster = this.skinned(lods[2], shadowMaterial, SHADOW_LAYER);
    this.scene.add(root, this.mesh, caster);
    this.scene.scale.setScalar(this.build.scale);
    root.traverse((node) => node.layers.set(MOVING_LAYER));
    this.scene.layers.set(MOVING_LAYER);
  }

  private skinned(geometry: BufferGeometry, material: DollMaterial | MeshBasicMaterial, layer: number): SkinnedMesh {
    const mesh = new SkinnedMesh(geometry, material);
    mesh.bind(this.skeleton, new Matrix4());
    mesh.boundingSphere = bounds;
    mesh.layers.set(layer);
    return mesh;
  }

  detail(level: Detail): void {
    this.mesh.geometry = this.lods[level];
    this.material.fine.value = level === 0 ? 1 : 0;
  }

  face(blink: number, smile: number): void {
    this.material.face.value.set(blink, smile);
  }

  dispose(): void {
    this.material.dispose();
    this.skeleton.dispose();
  }
}

/** glTF의 압축된 꼭짓점을 서 있는 자세의 미터 좌표로 푼다. */
function unpack(gltf: GLTF, index: Uint32Array): Base3D {
  let mesh: SkinnedMesh | null = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh) mesh = node as SkinnedMesh;
  });
  if (!mesh) throw new Error('캐릭터의 모양이 없습니다');
  const source = mesh as SkinnedMesh;
  const { geometry, skeleton } = source;
  const material = source.material as MeshStandardMaterial;
  const bones = skeleton.bones.map((bone) => bone.name);
  const root = skeleton.bones.find((bone) => bone.name === 'root');
  if (!root || !material.map || !material.roughnessMap || !material.normalMap) throw new Error('캐릭터 모델의 구성이 다릅니다');
  const place = new Matrix4().multiplyMatrices(skeleton.bones[0].matrixWorld, skeleton.boneInverses[0]);
  const read = (name: string, size: number, scale = 1): Float32Array => {
    const attribute = geometry.getAttribute(name);
    const out = new Float32Array(attribute.count * size);
    for (let i = 0; i < attribute.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = attribute.getComponent(i, k) * scale;
    return out;
  };
  const position = read('position', 3);
  const point = new Vector3();
  for (let i = 0; i < position.length; i += 3) point.fromArray(position, i).applyMatrix4(place).toArray(position, i);
  const unit = place.elements[0];
  const morph = (name: string): Float32Array => {
    const target = (geometry.morphAttributes.position as BufferAttribute[])[source.morphTargetDictionary?.[name] ?? 0];
    const out = new Float32Array(target.count * 3);
    for (let i = 0; i < target.count; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = target.getComponent(i, k) * unit;
    return out;
  };
  const byte = (values: Float32Array, scale: number): Uint8Array => Uint8Array.from(values, (v) => Math.round(v * scale));
  const at = (name: string): Vector3 => new Vector3().setFromMatrixPosition((skeleton.bones.find((bone) => bone.name === name) as Object3D).matrixWorld);
  return {
    gltf, root, bones,
    inverses: skeleton.bones.map((bone) => bone.matrixWorld.clone().invert()),
    headAt: at('head'),
    chestAt: at('chest'),
    maps: { map: material.map, orm: material.roughnessMap, normal: material.normalMap },
    position,
    normal: read('normal', 3),
    uv: read('uv', 2),
    joints: byte(read('skinIndex', 4), 1),
    weights: byte(read('skinWeight', 4), 255),
    blink: morph('blink'),
    smile: morph('smile'),
    index,
  };
}

/** 원래 모델에서 쓸 부분과 바깥 물건을 한 덩어리로 합친다. 그래서 한 사람을 한 번에 그린다. */
function assemble(base: Base3D, parts: FigureIndex['bases'][Base], plan: FigureIndex['figures'][FigureId], extra: Uint8Array, extraIndex: Uint32Array, shade: Uint8Array): BufferGeometry[] {
  const used = parts.parts.filter((part) => plan.parts.includes(part.name));
  const place = new Int32Array(base.position.length / 3).fill(-1);
  const owner: (typeof used)[number][] = [];
  const order: number[] = [];
  for (const part of used) for (const [from, count] of part.lods) for (let i = from; i < from + count; i++) {
    const v = base.index[i];
    if (place[v] >= 0) continue;
    place[v] = order.length;
    order.push(v);
    owner.push(part);
  }
  const own = order.length;
  const total = own + extra.length / STRIDE;
  const position = new Float32Array(total * 3);
  const normal = new Int8Array(total * 4);
  const uv = new Uint16Array(total * 2);
  const dye = new Uint8Array(total * 4);
  const joints = new Uint8Array(total * 4);
  const weights = new Uint8Array(total * 4);
  const blink = new Int16Array(total * 4);
  const smile = new Int16Array(total * 4);
  const at = new Vector3();
  const n = new Vector3();

  order.forEach((v, i) => {
    const part = owner[i];
    const origin = part.region === 'head' || part.region === 'eye' ? base.headAt : null;
    at.fromArray(base.position, v * 3);
    n.fromArray(base.normal, v * 3);
    bend(plan.shape, part.region, at, n, origin, base.chestAt.y);
    at.toArray(position, i * 3);
    const [code, mean, gloss] = plan.dyes?.[part.name] ?? part.dye;
    dye.set([code, mean, shade[v], gloss], i * 4);
    const grown = part.region === 'eye' ? (plan.shape.eye ?? 1) : 1;
    for (let k = 0; k < 3; k++) {
      normal[i * 4 + k] = Math.round(n.getComponent(k) * 127);
      blink[i * 4 + k] = Math.round((base.blink[v * 3 + k] * grown * 32767) / FACE_UNIT);
      smile[i * 4 + k] = Math.round((base.smile[v * 3 + k] * grown * 32767) / FACE_UNIT);
    }
    uv[i * 2] = Math.round(base.uv[v * 2] * 65535);
    uv[i * 2 + 1] = Math.round(base.uv[v * 2 + 1] * 65535);
    joints.set(base.joints.subarray(v * 4, v * 4 + 4), i * 4);
    weights.set(base.weights.subarray(v * 4, v * 4 + 4), i * 4);
  });

  const words = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  for (let i = own, from = 0; i < total; i++, from += STRIDE) {
    for (let k = 0; k < 3; k++) position[i * 3 + k] = words.getInt16(from + k * 2, true) * POSITION_UNIT;
    unfold(n, words.getInt8(from + 6) / 120, words.getInt8(from + 7) / 120);
    for (let k = 0; k < 3; k++) normal[i * 4 + k] = Math.round(n.getComponent(k) * 127);
    for (let k = 0; k < 4; k++) {
      dye[i * 4 + k] = extra[from + 12 + k];
      joints[i * 4 + k] = extra[from + 16 + k];
      weights[i * 4 + k] = extra[from + 20 + k];
    }
    uv[i * 2] = words.getUint16(from + 8, true) * 2;
    uv[i * 2 + 1] = words.getUint16(from + 10, true) * 2;
  }

  const attributes = {
    position: new BufferAttribute(position, 3),
    normal: new BufferAttribute(normal, 4, true),
    uv: new BufferAttribute(uv, 2, true),
    dye: new BufferAttribute(dye, 4),
    skinIndex: new BufferAttribute(joints, 4),
    skinWeight: new BufferAttribute(weights, 4, true),
    blinkTo: new BufferAttribute(blink, 4, true),
    smileTo: new BufferAttribute(smile, 4, true),
  };
  return [0, 1, 2].map((level) => {
    const list: number[] = [];
    for (const { lods } of used) for (let i = lods[level][0], end = i + lods[level][1]; i < end; i++) list.push(place[base.index[i]]);
    const [from, count] = plan.lods[level];
    for (let i = from; i < from + count; i++) list.push(extraIndex[i] + own);
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(new BufferAttribute(new Uint16Array(list), 1));
    geometry.boundingSphere = bounds;
    return geometry;
  });
}

/** 팔면체를 펼친 좌표에서 방향을 되찾는다. */
function unfold(target: Vector3, u: number, v: number): void {
  target.set(u, v, 1 - Math.abs(u) - Math.abs(v));
  const under = Math.max(0, -target.z);
  target.x += target.x >= 0 ? -under : under;
  target.y += target.y >= 0 ? -under : under;
  target.normalize();
}

const point: [number, number, number] = [0, 0, 0];
const moved = new Vector3();
const alongA = new Vector3();
const alongB = new Vector3();
const EPSILON = 0.002;

/** 체형에 맞게 꼭짓점을 옮기고 법선도 함께 기울인다. */
function bend(shape: Shape, region: Region, at: Vector3, n: Vector3, origin: Vector3 | null, chest: number): void {
  if (region === 'rest' || (region === 'head' && !shape.cheek) || (region === 'torso' && !shape.belly && !shape.skirt && !shape.shoulder)) return;
  const run = (target: Vector3, x: number, y: number, z: number): Vector3 => {
    point[0] = x - (origin?.x ?? 0);
    point[1] = y - (origin?.y ?? 0);
    point[2] = z - (origin?.z ?? 0);
    target.fromArray(reshape(shape, region, point, chest));
    return origin ? target.add(origin) : target;
  };
  const a = Math.abs(n.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3().crossVectors(a, n).normalize();
  const v = new Vector3().crossVectors(n, u);
  run(moved, at.x, at.y, at.z);
  run(alongA, at.x + u.x * EPSILON, at.y + u.y * EPSILON, at.z + u.z * EPSILON).sub(moved);
  run(alongB, at.x + v.x * EPSILON, at.y + v.y * EPSILON, at.z + v.z * EPSILON).sub(moved);
  n.crossVectors(alongA, alongB).normalize();
  at.copy(moved);
}
