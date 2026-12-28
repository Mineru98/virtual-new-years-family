import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, LineSegments, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three';
import type { Collider } from './api';
import type { Land, Platform } from './land';
import { airChunk, light, outputChunk, panoChunk } from './light';
import { kitMaterial, type KitKind } from './materials';
import { Builder, flatten, type Models } from './models';

interface Placed {
  type: string;
  x: number;
  z: number;
  heading: number;
  scale?: number;
  /** 없으면 땅 위에 놓는다. over가 있으면 그 자리의 땅에서 잰 높이이다. */
  y?: number;
  over?: [number, number];
}

/** scripts/assets/village가 만드는 배치 */
export interface VillageData {
  buildings: Placed[];
  items: Placed[];
  tetrapods?: number[][];
  colliders?: Collider[];
  platforms?: (Platform & { over?: [number, number] })[];
  wires?: [number, number][];
  /** 전봇대의 전선이 걸리는 자리(모델 좌표) */
  wirePoints?: Record<string, [number, number, number][] | [number, number, number]>;
  /** 창문과 간판에서 새어 나오는 불빛, 굴뚝 연기가 오르는 자리 */
  lights?: { x: number; y: number; z: number; over?: [number, number]; color: string }[];
  smoke?: { x: number; y: number; z: number; over?: [number, number] }[];
}

/** 바다 위 구조물은 y가 그대로 높이이고, 땅 위의 것은 over 자리의 땅에서 잰 높이이다. */
export const levelOf = (land: Land, { y = 0, over }: { y?: number; over?: [number, number] }): number => (over ? land.groundAt(...over) + y : y);

export interface Lamp {
  at: Vector3;
  color: [number, number, number];
  power: number;
  radius: number;
}

const CELL = 72;
/** 건물을 가벼운 모델로 바꾸는 거리(m) */
const NEAR = 78;
const UP = new Vector3(0, 1, 0);
/** 2 m 단위로 이어 붙이는 것은 땅의 기울기를 따라 눕힌다. */
const LINED = new Set(['guardrail', 'rail-post', 'boardwalk']);
/** 해 쪽으로 옮겨서 햇빛을 확인하는 거리(m). 자기 자신의 그림자에 잠기지 않게 한다. */
const OFFSETS: Record<string, number> = { cafe: 9, seafood: 7.5, mart: 6.5, minbak: 8.5, giwa: 7.5, slate: 6.5, brick: 7.5, shed: 5.5 };

/** 마을의 건물과 소품을 구역별로 합쳐서 그리는 호출 수를 줄인다. */
export class Village {
  readonly group = new Group();
  readonly lamps: Lamp[] = [];
  /** 굴뚝에서 연기가 나는 자리 */
  readonly smoke: Vector3[];
  private readonly cells: { group: Group; center: Vector3; from: number; to: number }[] = [];

  constructor(land: Land, models: Models, data: VillageData | null, extra: Placed[]) {
    const sources = new Map<string, ReturnType<typeof flatten>>();
    const source = (type: string, far: boolean) => {
      const key = far ? `far/${type}` : type;
      let flats = sources.get(key);
      if (!flats) {
        const node = (far ? models.node('far', type) : null) ?? models.node('village', type) ?? models.node('coast', type) ?? models.make(type);
        if (!node) console.warn(`마을 모델이 없습니다: ${type}`);
        flats = node ? flatten(node) : [];
        sources.set(key, flats);
      }
      return flats;
    };
    const build = (list: Placed[], from: number, to: number) => {
      const cells = new Map<string, { builders: Map<KitKind, Builder>; sum: Vector3; count: number }>();
      for (const item of list) {
        const flats = source(item.type, from > 0);
        if (flats.length === 0) continue;
        const key = `${Math.floor(item.x / CELL)},${Math.floor(item.z / CELL)}`;
        let cell = cells.get(key);
        if (!cell) cells.set(key, (cell = { builders: new Map(), sum: new Vector3(), count: 0 }));
        const matrix = placeOn(land, item);
        cell.sum.add(new Vector3().setFromMatrixPosition(matrix));
        cell.count++;
        for (const { kind, geometry } of flats) {
          let builder = cell.builders.get(kind);
          if (!builder) cell.builders.set(kind, (builder = new Builder(kind === 'leaf', true)));
          builder.add(geometry, matrix, [Math.cos(item.heading), Math.sin(item.heading), (OFFSETS[item.type] ?? 0.6) / 12]);
        }
        if (from === 0) this.collectLamp(item, matrix);
      }
      for (const { builders, sum, count } of cells.values()) {
        const group = new Group();
        for (const [kind, builder] of builders) {
          const mesh = new Mesh(builder.build(), models.dresser.material(kind, { merged: true }));
          mesh.name = `village-${from}`;
          mesh.renderOrder = kind === 'glass' ? 64 : 5;
          group.add(mesh);
        }
        this.cells.push({ group, center: sum.divideScalar(count), from, to });
        this.group.add(group);
      }
    };
    const buildings = data?.buildings ?? [];
    if (models.has('far')) {
      build(buildings, 0, NEAR);
      build(buildings, NEAR, Infinity);
    } else build(buildings, 0, Infinity);
    build([...(data?.items ?? []), ...extra], 0, 150);
    for (const collider of data?.colliders ?? []) land.add(collider);
    for (const { x, y, z, over, color } of data?.lights ?? []) {
      const { r, g, b } = new Color(color);
      this.lamps.push({ at: new Vector3(x, levelOf(land, { y, over }), z), color: [r, g, b], power: 1.7, radius: 9 });
    }
    this.smoke = (data?.smoke ?? []).map(({ x, y, z, over }) => new Vector3(x, levelOf(land, { y, over }), z));
    if (data?.wires) this.group.add(createWires(land, data));
    if (data?.tetrapods) this.addTetrapods(models, data.tetrapods);
    this.addCoast(models);
  }

  /** 부두와 방파제, 다리는 이미 지도의 좌표로 만들어져 있다. */
  private addCoast(models: Models): void {
    for (const name of models.names('coast')) {
      if (/^(tetrapod|boardwalk)/.test(name)) continue;
      const node = models.node('coast', name);
      if (!node) continue;
      models.dresser.dress(node, { offset: 0.8 });
      node.name = name;
      this.group.add(node);
    }
  }

  update(eye: Vector3): void {
    for (const { group, center, from, to } of this.cells) {
      const distance = center.distanceTo(eye);
      group.visible = distance >= (from && from + CELL * 0.35) && distance < to + CELL * 0.35;
    }
    for (const mesh of this.tetrapods) mesh.visible = (mesh.boundingSphere?.center.distanceTo(eye) ?? 0) < (mesh.userData.reach as number) && (mesh.boundingSphere?.center.distanceTo(eye) ?? 0) >= (mesh.userData.from as number);
  }
  private readonly tetrapods: InstancedMesh[] = [];

  private collectLamp(item: Placed, matrix: Matrix4): void {
    const known: Record<string, [number, number, number]> = { 'lamp-post': [0, 3.4, 0.5], lamp: [0, 3.1, 0], 'bus-stop': [0, 2.1, 0.4] };
    const at = known[item.type];
    if (at) this.lamps.push({ at: new Vector3(...at).applyMatrix4(matrix), color: [1, 0.62, 0.28], power: item.type === 'bus-stop' ? 1.6 : 4.2, radius: 13 });
  }

  private addTetrapods(models: Models, list: number[][]): void {
    const matrix = new Matrix4();
    const position = new Vector3();
    const turn = new Quaternion();
    const shapes = [['tetrapod', 0, 90], ['tetrapod-far', 90, 900]] as const;
    for (const [name, from, reach] of shapes) {
      const node = models.node('coast', name);
      for (const { kind, geometry } of node ? flatten(node) : []) {
        // 방파제를 몇 토막으로 나누어 화면 밖의 것은 그리지 않는다.
        const size = 48;
        for (let start = 0; start < list.length; start += size) {
          const part = list.slice(start, start + size);
          const mesh = new InstancedMesh(geometry, models.dresser.material(kind, { offset: 1.2 }), part.length);
          part.forEach(([x, y, z, rx, ry, rz, s], i) => {
            mesh.setMatrixAt(i, matrix.compose(position.set(x, y, z), turn.setFromEuler(new Euler(rx, ry, rz)), new Vector3(s, s, s)));
          });
          mesh.computeBoundingSphere();
          mesh.renderOrder = 8;
          mesh.name = name;
          Object.assign(mesh.userData, { from, reach });
          this.tetrapods.push(mesh);
          this.group.add(mesh);
        }
      }
    }
  }
}

export function placeOn(land: Land, { type, x, z, heading, scale = 1, y, over }: Placed): Matrix4 {
  const turn = new Quaternion().setFromAxisAngle(UP, heading);
  if (LINED.has(type)) {
    const reach = type === 'boardwalk' ? 2 : 1;
    const dx = Math.cos(heading) * reach;
    const dz = -Math.sin(heading) * reach;
    const pitch = Math.atan2(land.heightAt(x + dx, z + dz) - land.heightAt(x - dx, z - dz), reach * 2);
    turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.max(-0.4, Math.min(0.4, pitch))));
  }
  return new Matrix4().compose(new Vector3(x, y === undefined ? land.groundAt(x, z) : levelOf(land, { y, over }), z), turn, new Vector3(scale, scale, scale));
}

/** 전봇대 사이에 늘어진 전선 */
function createWires(land: Land, data: VillageData): LineSegments {
  const poles = data.items.filter((item) => item.type === 'utility-pole');
  const listed = Object.values(data.wirePoints ?? {}).flatMap((v) => (typeof v[0] === 'number' ? [v as [number, number, number]] : (v as [number, number, number][])));
  const points = listed.length ? listed : ([[-0.7, 6.2, 0], [0.7, 6.2, 0]] as [number, number, number][]);
  const positions: number[] = [];
  const steps = 10;
  for (const [a, b] of data.wires ?? []) {
    const from = poles[a];
    const to = poles[b];
    if (!from || !to) continue;
    const m1 = placeOn(land, from);
    const m2 = placeOn(land, to);
    // 두 전봇대가 마주 보는 쪽이 다르면 전선이 꼬이지 않게 좌우를 바꾼다.
    const flip = Math.cos(from.heading - to.heading) < 0;
    for (const point of points) {
      const p = new Vector3(...point).applyMatrix4(m1);
      const q = new Vector3(flip ? -point[0] : point[0], point[1], point[2]).applyMatrix4(m2);
      const sag = p.distanceTo(q) * 0.035;
      const at = (t: number) => new Vector3().lerpVectors(p, q, t).add(new Vector3(0, -sag * 4 * t * (1 - t), 0));
      for (let i = 0; i < steps; i++) positions.push(...at(i / steps).toArray(), ...at((i + 1) / steps).toArray());
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  const lines = new LineSegments(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: light,
      vertexShader: /* glsl */ `
varying vec4 vColor;
${panoChunk}
${airChunk}
void main() {
  float dist = distance(position, cameraPosition);
  float air = airAmount(cameraPosition, position);
  vColor = vec4(airColor(position - cameraPosition) * air, clamp(14.0 / dist, 0.12, 0.85));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec4 vColor;
void main() {
  gl_FragColor = vColor;
  ${outputChunk}
}`,
    }),
  );
  lines.frustumCulled = false;
  lines.renderOrder = 66;
  return lines;
}

/** 등대에서 돌아가는 빛줄기. 날이 밝으면 사라진다. */
export function createBeacon(at: Vector3): Mesh {
  const length = 150;
  const cone = new CylinderGeometry(5.2, 0.35, length, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, length / 2);
  const mesh = new Mesh(
    cone,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { uNight: light.uNight, uExposure: light.uExposure },
      vertexShader: /* glsl */ `
varying float vAlong;
varying vec3 vN, vV;
void main() {
  vAlong = position.z / ${length.toFixed(1)};
  vec4 world = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
uniform float uNight;
varying float vAlong;
varying vec3 vN, vV;
void main() {
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float a = pow(facing, 2.2) * pow(1.0 - vAlong, 1.8) * smoothstep(0.0, 0.015, vAlong);
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * 0.1 * smoothstep(0.1, 0.8, uNight), 1.0);
  ${outputChunk}
}`,
    }),
  );
  mesh.position.copy(at);
  mesh.renderOrder = 70;
  return mesh;
}

/** 주차장의 흰 선 */
export function createParking(land: Land): Mesh {
  const positions: number[] = [];
  const line = (x: number, z: number, half: [number, number]) => {
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const x0 = x - half[0] + (half[0] * 2 * i) / steps;
      const x1 = x - half[0] + (half[0] * 2 * (i + 1)) / steps;
      const corner = (cx: number, cz: number) => [cx, land.groundAt(cx, cz) + 0.012, cz];
      const [a, b, c, d] = [corner(x0, z - half[1]), corner(x0, z + half[1]), corner(x1, z + half[1]), corner(x1, z - half[1])];
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  };
  for (let z = -42; z <= 34; z += 2.9) line(106.6, z, [2.4, 0.05]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  const count = positions.length / 3;
  const fill = (values: number[]) => new BufferAttribute(Uint8Array.from({ length: count * 4 }, (_, i) => values[i % 4]), 4, true);
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('color', fill([190, 192, 194, 255]));
  geometry.setAttribute('_surf', fill([225, 0, 0, 1]));
  const material = kitMaterial('kit');
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -4;
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 21;
  return mesh;
}

/** 가로등 아래에 고인 빛. 셰이더가 직접 비추는 불빛은 네 개뿐이므로 나머지는 이것으로 대신한다. */
export function createLampPools(land: Land, lamps: readonly Lamp[]): InstancedMesh {
  const list = lamps.filter((lamp) => lamp.power > 2);
  const geometry = new CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const mesh = new InstancedMesh(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      uniforms: { uNight: light.uNight },
      vertexShader: /* glsl */ `
varying vec2 vSpot;
varying float vFade;
void main() {
  vSpot = position.xz;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  // 가까이에서는 진짜 불빛이 바닥의 결까지 비춘다.
  vFade = smoothstep(10.0, 34.0, distance(world.xyz, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
uniform float uNight;
varying vec2 vSpot;
varying float vFade;
void main() {
  float d = length(vSpot);
  float a = pow(max(1.0 - d, 0.0), 1.8);
  gl_FragColor = vec4(vec3(1.0, 0.6, 0.27) * a * 0.13 * uNight * vFade, 1.0);
  ${outputChunk}
}`,
    }),
    Math.max(1, list.length),
  );
  const normal = new Vector3();
  const turn = new Quaternion();
  const matrix = new Matrix4();
  list.forEach(({ at }, i) => {
    turn.setFromUnitVectors(UP, land.normalAt(at.x, at.z, normal));
    mesh.setMatrixAt(i, matrix.compose(new Vector3(at.x, land.heightAt(at.x, at.z) + 0.05, at.z), turn, new Vector3(5.5, 1, 5.5)));
  });
  mesh.count = list.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 58;
  return mesh;
}
