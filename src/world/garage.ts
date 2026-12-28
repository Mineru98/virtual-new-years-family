import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, Vector3, type Material, type Object3D } from 'three';
import { MOVING_LAYER } from '../core/engine';
import { vehicles, type VehicleSpec } from '../player/vehicles';
import { spots } from './layout';
import { light } from './light';
import { Builder, flatten, type Models } from './models';
import { SHADOW_LAYER } from './shadows';

/** 이보다 멀어지면 가벼운 모델로 바꾼다(m). 화질 단계마다 다르다. */
const NEAR = [16, 24, 36];
/** 따로 움직이거나 빛나서 차체와 합치지 않는 부품 */
const APART = /^(wheel-|steering|headlamps|taillamps)/;
/** 이보다 멀리 있는 차의 전조등은 길을 비추는 계산을 하지 않는다(m). */
const HEAD_REACH = 90;

/** 그림자를 만드는 가벼운 모양을 해의 반대쪽으로 물리는 거리(m). 자세한 모양의 겉면이 스스로의 그림자에 잠기지 않게 한다. */
export const SHADOW_BIAS = 0.1;

interface Parked {
  spec: VehicleSpec;
  root: Object3D;
  body: Object3D;
  /** 가까이에서만 그리는 부품과, 멀리서 대신 그리는 모델 */
  detail: Object3D[];
  low: Object3D | null;
  on: boolean;
  head: { value: number };
  tail: { value: number };
}

/** 월드에 있는 차들과 그 등. 셰이더는 전조등 한 쌍만 비추므로 초점에서 가장 가까운 켜진 차를 고른다. */
export class Garage {
  readonly group = new Group();
  /** 'bus.body'처럼 부르는 부품 */
  readonly parts = new Map<string, Object3D>();
  private readonly fleet: Parked[];
  private readonly point = new Vector3();

  constructor(models: Models, heightAt: (x: number, z: number) => number, private readonly tier: 0 | 1 | 2) {
    this.fleet = vehicles.map((spec) => {
      const { model } = spec;
      const root = models.make(model) ?? models.make(`${model}-low`) ?? standIn(spec, models);
      root.name = model;
      const head = { value: 0.12 };
      const tail = { value: 0.12 };
      root.traverse((node) => {
        if (node.name === 'headlamps') models.dresser.dress(node, { glow: head });
        if (node.name === 'taillamps') models.dresser.dress(node, { glow: tail });
        node.layers.set(MOVING_LAYER);
        if (models.has(`${model}-low`)) node.userData.shadowless = true;
        if (node.name && node !== root) this.parts.set(`${model}.${node.name}`, node);
      });
      const body = this.parts.get(`${model}.body`) ?? root;
      if (body !== root) fuse(body, models);
      this.parts.set(model, root);
      const low = models.has(model) ? lowOf(model, models) : null;
      const detail = [body, ...['fl', 'fr', 'rl', 'rr'].map((wheel) => this.parts.get(`${model}.wheel-${wheel}`))].filter((part) => part !== undefined);
      if (low) {
        root.add(low);
      }
      const { x, z, heading } = spots[model];
      body.position.set(x, heightAt(x, z), z);
      body.rotation.y = heading;
      this.group.add(root);
      return { spec, root, body, detail, low, on: false, head, tail };
    });
  }

  setLights(vehicle: number, on: boolean, brake: number): void {
    const car = this.fleet[vehicle];
    if (!car) return;
    car.on = on;
    car.head.value = on ? 1.6 : 0.12;
    car.tail.value = (on ? 0.45 : 0.12) + brake * 1.5;
  }

  update(focus: Vector3, eye: Vector3): void {
    for (const { body, detail, low } of this.fleet) {
      if (!low) continue;
      const far = body.getWorldPosition(this.point).distanceTo(eye) > NEAR[this.tier];
      for (const part of detail) part.visible = !far;
      // 가까이에서도 그림자는 가벼운 모양이 만든다.
      for (const { layers, name } of low.children) {
        layers.disableAll();
        if (name !== 'glass') layers.enable(SHADOW_LAYER);
        if (far) layers.enable(MOVING_LAYER);
      }
      low.position.copy(body.position);
      low.quaternion.copy(body.quaternion);
      if (!far) low.position.addScaledVector(light.uSunDir.value, -SHADOW_BIAS);
    }
    const at = light.uHeadAt.value;
    let best: Parked | null = null;
    let nearest = HEAD_REACH;
    for (const car of this.fleet) {
      if (!car.on) continue;
      const distance = car.body.getWorldPosition(this.point).distanceTo(focus);
      if (distance >= nearest) continue;
      nearest = distance;
      best = car;
    }
    if (!best) {
      at.w = 0;
      return;
    }
    const { body, spec } = best;
    const p = this.point.set(0, spec.wheelRadius * 2, spec.halfLength - 0.15).applyMatrix4(body.matrixWorld);
    at.set(p.x, p.y, p.z, 0.16 + 0.8 * light.uNight.value);
    light.uHeadDir.value.set(0, -0.09, 1).transformDirection(body.matrixWorld);
  }
}

/** 바퀴까지 하나로 합친 가벼운 차 */
function lowOf(model: string, models: Models): Group | null {
  const made = models.make(`${model}-low`);
  if (!made) return null;
  const low = new Group();
  low.name = `${model}-low`;
  for (const { kind, geometry } of flatten(made)) {
    const mesh = new Mesh(geometry, models.dresser.material(kind));
    mesh.name = kind;
    if (kind === 'glass') mesh.renderOrder = 64;
    low.add(mesh);
  }
  return low;
}

/** 차체에 붙어 있는 부품들을 한 번에 그리도록 합친다. */
function fuse(body: Object3D, models: Models): void {
  const fixed: Mesh[] = [];
  const collect = (node: Object3D): void => {
    if (APART.test(node.name)) return;
    if ((node as Mesh).isMesh && ((node as Mesh).material as Material) === models.dresser.material('kit')) fixed.push(node as Mesh);
    for (const child of node.children) collect(child);
  };
  collect(body);
  if (fixed.length < 2) return;
  body.updateMatrixWorld(true);
  const home = body.matrixWorld.clone().invert();
  const builder = new Builder();
  for (const mesh of fixed) builder.add(mesh.geometry, new Matrix4().multiplyMatrices(home, mesh.matrixWorld));
  const geometry = builder.build();
  for (const mesh of fixed) {
    if (mesh.children.length) mesh.geometry = new BufferGeometry();
    else mesh.removeFromParent();
  }
  const shell = new Mesh(geometry, models.dresser.material('kit'));
  shell.name = 'shell';
  shell.layers.set(MOVING_LAYER);
  shell.userData.shadowless = body.userData.shadowless;
  body.add(shell);
}

/** 모델 파일이 없을 때 대신 쓰는 단순한 차 */
function standIn({ halfWidth, halfLength, wheelBase, track, wheelRadius }: VehicleSpec, models: Models): Group {
  const paint = (geometry: BufferGeometry, color: string, rough: number): Mesh => {
    const { count } = geometry.getAttribute('position');
    const { r, g, b } = new Color(color);
    const fill = (values: number[]) => new BufferAttribute(Uint8Array.from({ length: count * 4 }, (_, i) => values[i % 4]), 4, true);
    geometry.setAttribute('color', fill([r, g, b].map((v) => Math.sqrt(v) * 255).concat(255)));
    geometry.setAttribute('_surf', fill([rough * 255, 0, 0, 0]));
    return new Mesh(geometry, models.dresser.material('kit'));
  };
  const root = new Group();
  const body = new Group();
  body.name = 'body';
  body.add(paint(new BoxGeometry(halfWidth * 2, 0.55, halfLength * 2).translate(0, wheelRadius + 0.3, 0), '#d9c9a8', 0.5));
  root.add(body);
  for (const [name, x, z] of [['fl', 1, 1], ['fr', -1, 1], ['rl', 1, -1], ['rr', -1, -1]] as const) {
    const wheel = paint(new CylinderGeometry(wheelRadius, wheelRadius, 0.24, 20).rotateZ(Math.PI / 2), '#26262a', 0.9);
    wheel.name = `wheel-${name}`;
    wheel.position.set((x * track) / 2, wheelRadius, (z * wheelBase) / 2);
    body.add(wheel);
  }
  return root;
}
