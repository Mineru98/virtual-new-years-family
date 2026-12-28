import { BufferGeometry, Frustum, Group, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3, type Camera, type Material } from 'three';
import type { Placement } from './land';

export interface Piece {
  geometry: BufferGeometry;
  material: Material;
}

/** 한 종류의 물체를 가까운 모습부터 먼 모습까지 나눈 단계 */
export interface Level {
  pieces: Piece[];
  /** 이 거리(m)까지 이 단계로 그린다. */
  reach: number;
  /** 이 단계로 그리는 가장 많은 수. 넘치면 다음 단계로 넘어간다. */
  limit: number;
}

interface Item {
  matrix: Matrix4;
  center: Vector3;
  radius: number;
}

const UP = new Vector3(0, 1, 0);

/** 땅에 흩어진 같은 종류의 물체. 카메라에서의 거리에 따라 단계를 나누고, 화면 밖의 것은 그리지 않는다. */
export class Scatter {
  readonly group = new Group();
  private readonly items: Item[];
  private readonly levels: { meshes: InstancedMesh[]; reach: number; limit: number }[];
  private readonly sphere = new Sphere();
  private readonly near: { item: Item; distance: number }[] = [];

  constructor(places: Placement[], levels: Level[], heightAt: (x: number, z: number) => number, size: { height: number; radius: number; sink?: number }) {
    const quaternion = new Quaternion();
    const scaling = new Vector3();
    this.items = places.map(([x, z, , turn, scale]) => {
      const y = heightAt(x, z) - (size.sink ?? 0) * scale;
      const matrix = new Matrix4().compose(new Vector3(x, y, z), quaternion.setFromAxisAngle(UP, turn), scaling.setScalar(scale));
      return { matrix, center: new Vector3(x, y + (size.height / 2) * scale, z), radius: Math.hypot(size.height / 2, size.radius) * scale };
    });
    this.levels = levels.map(({ pieces, reach, limit }) => {
      const meshes = pieces.map(({ geometry, material }) => {
        const mesh = new InstancedMesh(geometry, material, Math.min(limit, Math.max(1, places.length)));
        mesh.frustumCulled = false;
        mesh.count = 0;
        this.group.add(mesh);
        return mesh;
      });
      return { meshes, reach, limit };
    });
  }

  update(frustum: Frustum, eye: Vector3): void {
    const far = this.levels[this.levels.length - 1].reach;
    this.near.length = 0;
    for (const item of this.items) {
      const distance = item.center.distanceTo(eye) - item.radius * 0.5;
      if (distance > far) continue;
      this.sphere.set(item.center, item.radius * 1.25 + 2);
      if (frustum.intersectsSphere(this.sphere)) this.near.push({ item, distance });
    }
    this.near.sort((a, b) => a.distance - b.distance);
    const counts = this.levels.map(() => 0);
    let level = 0;
    for (const { item, distance } of this.near) {
      while (level < this.levels.length && (distance > this.levels[level].reach || counts[level] >= this.levels[level].limit)) level++;
      if (level >= this.levels.length) break;
      for (const mesh of this.levels[level].meshes) mesh.setMatrixAt(counts[level], item.matrix);
      counts[level]++;
    }
    this.levels.forEach(({ meshes }, i) => {
      for (const mesh of meshes) {
        mesh.count = counts[i];
        mesh.visible = counts[i] > 0;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, counts[i] * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    });
  }
}

/** 카메라가 조금 움직이는 동안에는 다시 고르지 않도록 여유를 둔 시야 */
export class LazyView {
  readonly frustum = new Frustum();
  private readonly eye = new Vector3(Infinity, 0, 0);
  private readonly ahead = new Vector3();
  private readonly last = new Vector3();
  private readonly matrix = new Matrix4();

  /** 다시 골라야 할 만큼 움직였으면 true */
  update(camera: Camera): boolean {
    camera.getWorldDirection(this.ahead);
    if (this.eye.distanceToSquared(camera.position) < 1.2 && this.ahead.dot(this.last) > 0.9985) return false;
    this.eye.copy(camera.position);
    this.last.copy(this.ahead);
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // 시야를 조금 넓힌다.
    for (const plane of this.frustum.planes) plane.constant += 3;
    return true;
  }
}
