import { BufferAttribute, Color, Group, Mesh, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import { MOVING_LAYER } from '../core/engine';
import type { BikeKind } from '../player/vehicles';
import type { BikeModel } from './api';
import { SHADOW_BIAS } from './garage';
import { map } from './layout';
import { light } from './light';
import type { Models } from './models';
import { SHADOW_LAYER } from './shadows';

/** 이보다 멀면 가벼운 모양으로 바꾸고(m, 화질 단계마다), 더 멀면 그리지 않는다. */
const NEAR = [12, 20, 32];
const GONE = [70, 110, 170];
/** 모델에 칠해 둔 색. 자리마다 정한 색으로 바꾸어 칠한다. */
const PAINT: Record<BikeKind, string> = { bicycle: '#c8452f', motorbike: '#2f6f8f' };

interface Parked extends BikeModel {
  detail: Object3D[];
  low: Object3D | null;
}

const stored = (hex: string): number[] => {
  const { r, g, b } = new Color(hex);
  return [r, g, b].map((v) => Math.sqrt(v) * 255);
};

/** 거리에 놓인 자전거와 오토바이의 모델. 가까이 있는 것만 바퀴와 핸들이 따로 움직이는 자세한 모양으로 그린다. */
export class BikePark {
  readonly group = new Group();
  readonly bikes: readonly Parked[];
  private readonly point = new Vector3();
  private readonly turn = new Quaternion();

  constructor(models: Models, heightAt: (x: number, z: number) => number, private readonly tier: 0 | 1 | 2) {
    const painted = new Map<string, BufferGeometry>();
    this.bikes = map.bikes.flatMap((spot) => {
      const { kind, x, z, heading, paint } = spot;
      const made = models.make(kind);
      const body = made?.getObjectByName('body');
      const steering = made?.getObjectByName('steering');
      const front = made?.getObjectByName('wheel-f');
      const rear = made?.getObjectByName('wheel-r');
      if (!made || !body || !steering || !front || !rear) return [];
      const low = models.make(`${kind}-low`);
      for (const source of [made, low]) {
        source?.traverse((node) => {
          node.layers.set(MOVING_LAYER);
          const mesh = node as Mesh;
          if (!mesh.isMesh) return;
          if (source === made) mesh.userData.shadowless = low !== null;
          if (paint) mesh.geometry = this.repaint(mesh.geometry, PAINT[kind], paint, painted);
        });
      }
      const root = new Group();
      root.name = kind;
      root.add(made);
      if (low) root.add(low);
      root.position.set(x, heightAt(x, z), z);
      root.rotation.y = heading;
      this.group.add(root);
      return [{ spot, root, steering, front, rear, crank: made.getObjectByName('crank') ?? null, detail: [made], low }];
    });
  }

  private repaint(geometry: BufferGeometry, from: string, to: string, known: Map<string, BufferGeometry>): BufferGeometry {
    const key = `${geometry.uuid}/${to}`;
    const ready = known.get(key);
    if (ready) return ready;
    const [old, fresh] = [stored(from), stored(to)];
    const color = geometry.getAttribute('color');
    const values = new Uint8Array(color.count * 4);
    for (let i = 0; i < color.count; i++) {
      const own = [color.getX(i), color.getY(i), color.getZ(i)].map((v) => v * 255);
      const same = own.every((v, k) => Math.abs(v - old[k]) < 7);
      for (let k = 0; k < 3; k++) values[i * 4 + k] = same ? fresh[k] : own[k];
      values[i * 4 + 3] = color.itemSize > 3 ? color.getW(i) * 255 : 255;
    }
    const copy = geometry.clone();
    copy.setAttribute('color', new BufferAttribute(values, 4, true));
    known.set(key, copy);
    return copy;
  }

  update(eye: Vector3): void {
    for (const { root, detail, low } of this.bikes) {
      const away = root.position.distanceTo(eye);
      root.visible = away < GONE[this.tier];
      if (!root.visible || !low) continue;
      const far = away > NEAR[this.tier];
      for (const part of detail) part.visible = !far;
      // 가까이에서도 그림자는 가벼운 모양이 만든다. 자세한 겉면이 스스로의 그림자에 잠기지 않게 해의 반대쪽으로 조금 물린다.
      low.traverse(({ layers }) => {
        layers.disableAll();
        layers.enable(SHADOW_LAYER);
        if (far) layers.enable(MOVING_LAYER);
      });
      low.position.copy(this.point.copy(light.uSunDir.value).applyQuaternion(this.turn.copy(root.quaternion).invert())).multiplyScalar(far ? 0 : -SHADOW_BIAS);
    }
  }
}
