import { BufferAttribute, BufferGeometry, Group, Matrix3, Matrix4, Mesh, Vector3, type Material, type Object3D } from 'three';
import type { Assets } from '../core/assets';
import { kitMaterial, type KitKind, type KitOptions } from './materials';

const KINDS: readonly string[] = ['kit', 'glass', 'leaf'];
const kindOf = (mesh: Mesh): KitKind => {
  const name = (mesh.material as Material).name;
  return KINDS.includes(name) ? (name as KitKind) : 'kit';
};

/** 모델의 재질을 월드의 재질로 바꾼다. 같은 설정의 재질은 함께 쓴다. */
export class Dresser {
  private readonly shared = new Map<string, Material>();

  constructor(private readonly shadows: boolean, private readonly coverage: boolean) {}

  material(kind: KitKind, options: KitOptions = {}): Material {
    const key = `${kind}/${JSON.stringify({ ...options, glow: undefined })}`;
    let material = options.glow ? undefined : this.shared.get(key);
    if (!material) {
      material = kitMaterial(kind, { shadows: this.shadows, ...options }, this.coverage);
      if (!options.glow) this.shared.set(key, material);
    }
    return material;
  }

  dress(root: Object3D, options: KitOptions = {}): Object3D {
    root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh || !mesh.geometry.getAttribute('_surf')) return;
      const kind = kindOf(mesh);
      mesh.material = this.material(kind, options);
      if (kind === 'glass') mesh.renderOrder = 64;
    });
    return root;
  }
}

/** 이름으로 모델을 꺼내 주는 창고. 파일이 없으면 빈 모델로 대신한다. */
export class Models {
  private readonly scenes = new Map<string, Object3D>();

  constructor(private readonly assets: Assets, readonly dresser: Dresser) {}

  async load(names: readonly string[]): Promise<void> {
    await Promise.all(
      names.map(async (name) => {
        const gltf = await this.assets.optional(`models/${name}.glb`, () => this.assets.model(`${name}.glb`));
        if (gltf) this.scenes.set(name, gltf.scene);
      }),
    );
  }

  has(name: string): boolean {
    return this.scenes.has(name);
  }

  /** 모델 전체를 복사한다. */
  make(name: string, options: KitOptions = {}): Group | null {
    const scene = this.scenes.get(name);
    if (!scene) return null;
    const group = new Group();
    group.name = name;
    for (const child of scene.children) group.add(child.clone());
    this.dresser.dress(group, options);
    return group;
  }

  /** 여러 물체가 든 파일(nature, village)에서 이름이 맞는 노드 하나를 꺼낸다. 노드에는 압축을 푸는 변환이 들어 있으므로 한 겹 감싼다. */
  node(file: string, name: string): Object3D | null {
    const found = this.scenes.get(file)?.getObjectByName(name);
    return found ? new Group().add(found.clone()) : null;
  }

  data(file: string): Record<string, unknown> {
    return this.scenes.get(file)?.userData ?? {};
  }

  names(file: string): string[] {
    return this.scenes.get(file)?.children.map((child) => child.name) ?? [];
  }
}

export interface Flat {
  kind: KitKind;
  geometry: BufferGeometry;
}

/** 물체 안의 메시들을 재질의 종류별로 하나씩 합친다. */
export function flatten(object: Object3D): Flat[] {
  object.updateMatrixWorld(true);
  const parts: Record<string, Mesh[]> = {};
  object.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    (parts[kindOf(mesh)] ??= []).push(mesh);
  });
  return Object.entries(parts).map(([kind, list]) => {
    const builder = new Builder(kind === 'leaf');
    for (const mesh of list) builder.add(mesh.geometry, mesh.matrixWorld);
    return { kind: kind as KitKind, geometry: builder.build() };
  });
}

/** 여러 geometry를 하나로 잇는다. turned이면 물체마다 돌린 각도와 그림자 여유를 꼭짓점에 적는다. */
export class Builder {
  private readonly list: { geometry: BufferGeometry; matrix: Matrix4; turn: [number, number, number] }[] = [];

  constructor(private readonly leaf = false, private readonly turned = false) {}

  add(geometry: BufferGeometry, matrix: Matrix4, turn: [number, number, number] = [1, 0, 0]): void {
    this.list.push({ geometry, matrix, turn });
  }

  build(): BufferGeometry {
    let vertices = 0;
    let indices = 0;
    for (const { geometry } of this.list) {
      const count = geometry.getAttribute('position').count;
      vertices += count;
      indices += geometry.getIndex()?.count ?? count;
    }
    const position = new Float32Array(vertices * 3);
    const normal = new Int8Array(vertices * 4);
    const color = new Uint8Array(vertices * 4);
    const surf = new Uint8Array(vertices * 4);
    const uvs = new Float32Array(this.leaf ? vertices * 2 : 0);
    const turns = new Int8Array(this.turned ? vertices * 4 : 0);
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const normalMatrix = new Matrix3();
    const v = new Vector3();
    let base = 0;
    let at = 0;
    for (const { geometry, matrix, turn } of this.list) {
      const p = geometry.getAttribute('position');
      const n = geometry.getAttribute('normal');
      const c = geometry.getAttribute('color');
      const s = geometry.getAttribute('_surf');
      const uv = geometry.getAttribute('uv');
      normalMatrix.getNormalMatrix(matrix);
      const packed = turn.map((value) => Math.round(value * 127));
      for (let i = 0; i < p.count; i++) {
        const k = base + i;
        v.fromBufferAttribute(p, i).applyMatrix4(matrix);
        position[k * 3] = v.x;
        position[k * 3 + 1] = v.y;
        position[k * 3 + 2] = v.z;
        v.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
        normal[k * 4] = Math.round(v.x * 127);
        normal[k * 4 + 1] = Math.round(v.y * 127);
        normal[k * 4 + 2] = Math.round(v.z * 127);
        color[k * 4] = c ? Math.round(c.getX(i) * 255) : 180;
        color[k * 4 + 1] = c ? Math.round(c.getY(i) * 255) : 180;
        color[k * 4 + 2] = c ? Math.round(c.getZ(i) * 255) : 180;
        color[k * 4 + 3] = c && c.itemSize > 3 ? Math.round(c.getW(i) * 255) : 255;
        surf[k * 4] = s ? Math.round(s.getX(i) * 255) : 204;
        surf[k * 4 + 1] = s ? Math.round(s.getY(i) * 255) : 0;
        surf[k * 4 + 2] = s ? Math.round(s.getZ(i) * 255) : 0;
        surf[k * 4 + 3] = s ? Math.round(s.getW(i) * 255) : 0;
        if (this.leaf && uv) uvs.set([uv.getX(i), uv.getY(i)], k * 2);
        if (this.turned) turns.set(packed, k * 4);
      }
      const source = geometry.getIndex();
      const count = source?.count ?? p.count;
      for (let i = 0; i < count; i++) index[at++] = base + (source ? source.getX(i) : i);
      base += p.count;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 4, true));
    geometry.setAttribute('color', new BufferAttribute(color, 4, true));
    geometry.setAttribute('_surf', new BufferAttribute(surf, 4, true));
    if (this.leaf) geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    if (this.turned) geometry.setAttribute('turn', new BufferAttribute(turns, 4, true));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
