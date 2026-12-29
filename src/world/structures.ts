import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, LineSegments, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3, type Object3D } from 'three';
import type { Collider } from './api';
import type { Lamp } from './lamps';
import { houseRooms, openHouses } from './indoors/rooms';
import type { RoomSite } from './indoors/site';
import { createHalos, LampField } from './lamplight';
import type { Land, Placement, Platform } from './land';
import { airChunk, light, outputChunk, panoChunk } from './light';
import { kitMaterial, type KitKind } from './materials';
import { Builder, flatten, type Models } from './models';
import { SHADOW_LAYER } from './shadows';
import { createContacts, createPromenade, type Contact, type PromenadeData } from './promenade';

interface Placed {
  type: string;
  x: number;
  z: number;
  heading: number;
  scale?: number;
  /** 없으면 땅 위에 놓는다. over가 있으면 그 자리의 땅에서 잰 높이이다. */
  y?: number;
  over?: [number, number];
  /** 길의 비탈을 따라 기울인 각도. 모델의 x축 방향으로 오르면 양수이다. */
  pitch?: number;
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
  lights?: { x: number; y: number; z: number; over?: [number, number]; color: string; power?: number; radius?: number }[];
  smoke?: { x: number; y: number; z: number; over?: [number, number] }[];
  /** buildings를 가벼운 모델로 바꾸는 거리(m) */
  near?: number;
  /** 작은 소품(items)이 사라지는 거리(m) */
  reach?: number;
  /** 무늬를 넣은 산책로 바닥 */
  promenade?: PromenadeData;
  /** 물건이 바닥에 닿는 곳의 그늘 */
  contacts?: Contact[];
  /** 등불 둘레에 번지는 빛 [x, y, z, 크기] */
  halos?: [number, number, number, number][];
  /** 사람이 심은 소나무. 숲의 소나무와 함께 그린다. */
  pines?: Placement[];
  /** 풍력발전기 [x, z, 크기, 방향] */
  turbines?: [number, number, number, number][];
}

/** 바다 위 구조물은 y가 그대로 높이이고, 땅 위의 것은 over 자리의 땅에서 잰 높이이다. */
export const levelOf = (land: Land, { y = 0, over }: { y?: number; over?: [number, number] }): number => (over ? land.groundAt(...over) + y : y);

/** 물건을 합치는 구역의 폭(m). 물건이 촘촘한 산책로는 잘게 나눈다. */
const CELL = 72;
const PROMENADE_CELL = 38;
/** 건물을 가벼운 모델로 바꾸는 거리(m) */
const NEAR = 78;
const UP = new Vector3(0, 1, 0);
/** 산책로의 먼 모습을 묶는 구역의 폭(m) */
const WIDE_CELL = 170;
/** 산책로의 물건을 가장 단순하게 그리기 시작하는 거리(m). 여기서부터 작은 것은 그리지 않는다. */
const BEYOND = 190;
const SMALL = /^(tree-seat|planter|trail|banner|silk-lantern|flagstone|stone-|watch-chair|lookout|walk)/;
/** 배치에 나오는 물체를 찾는 파일 */
const KITS = ['village', 'shore', 'jeju', 'coast', 'shore-coast'];
/** 2 m 단위로 이어 붙이는 것은 땅의 기울기를 따라 눕힌다. */
const LINED = new Set(['guardrail', 'rail-post', 'boardwalk']);
/** 해 쪽으로 옮겨서 햇빛을 확인하는 거리(m). 자기 자신의 그림자에 잠기지 않게 한다. */
const OFFSETS: Record<string, number> = { cafe: 9, seafood: 7.5, mart: 6.5, minbak: 8.5, giwa: 7.5, slate: 6.5, brick: 7.5, shed: 5.5, angeori: 6, bakgeori: 5.5, haenyeo: 6.5, 'orange-cafe': 8, 'orange-store': 6.5, 'stone-shop': 6.5, 'stone-home': 6.5, inn: 8.5 };

interface Cell {
  kind: KitKind;
  builder: Builder;
  sum: Vector3;
  count: number;
  /** 이어 붙인 물건마다, 가까운 모습이 들어 있는 구역의 가운데 */
  homes: { count: number; at: Vector3 }[];
  /** 이어 붙인 집마다 꼭짓점 순서의 길이 */
  parts: { house: number; size: number }[];
}

/** 꼭짓점마다 구역의 가운데 [x, z]를 적는다. */
function homesOf(homes: Cell['homes']): BufferAttribute {
  const data = new Float32Array(homes.reduce((sum, { count }) => sum + count, 0) * 2);
  let i = 0;
  for (const { count, at } of homes) {
    for (let k = 0; k < count; k++) {
      data[i++] = at.x;
      data[i++] = at.z;
    }
  }
  return new BufferAttribute(data, 2);
}

/** 마을의 건물과 소품을 구역별로 합쳐서 그리는 호출 수를 줄인다. */
export class Village {
  readonly group = new Group();
  readonly lamps: Lamp[] = [];
  /** 굴뚝에서 연기가 나는 자리 */
  readonly smoke: Vector3[];
  /** 들어갈 수 있는 집 */
  readonly rooms: RoomSite[];
  readonly turbines: NonNullable<VillageData['turbines']>;
  /** 집마다 가까운 모습이 들어 있는 자리 */
  private readonly shells = new Map<number, { mesh: Mesh; start: number; count: number }[]>();
  private readonly cells: { mesh: Mesh; center: Vector3; from: number; to: number }[] = [];

  /** detail은 자세한 모습을 그리는 거리의 배율 */
  constructor(land: Land, models: Models, data: VillageData | null, detail = 1) {
    const size = data?.promenade ? PROMENADE_CELL : CELL;
    const sources = new Map<string, ReturnType<typeof flatten>>();
    const source = (type: string, level: 0 | 1 | 2) => {
      const key = `${level}/${type}`;
      let flats = sources.get(key);
      if (!flats) {
        const light = level > 0 ? ((level === 2 ? models.node('shore-far', type) : null) ?? models.node('village-far', type) ?? models.node('shore', `${type}-far`) ?? models.node('jeju', `${type}-far`)) : null;
        const node = light ?? KITS.reduce<Object3D | null>((found, file) => found ?? models.node(file, type), null) ?? models.make(type);
        if (!node) console.warn(`마을 모델이 없습니다: ${type}`);
        flats = node ? flatten(node) : [];
        sources.set(key, flats);
      }
      return flats;
    };
    for (const { x, y, z, over, color, power = 1.7, radius = 9 } of data?.lights ?? []) {
      const { r, g, b } = new Color(color);
      this.lamps.push({ at: new Vector3(x, levelOf(land, { y, over }), z), color: [r, g, b], power, radius });
    }
    // 산책로가 있는 무대는 먼 등불의 빛을 물건에 미리 구워 둔다.
    const field = data?.promenade ? new LampField(this.lamps) : null;
    const buildings = data?.buildings ?? [];
    /** 가까운 모습을 묶은 구역의 가운데 */
    const centers = new Map<string, Vector3>();
    const build = (list: Placed[], from: number, to: number, level: 0 | 1 | 2) => {
      const cells = new Map<string, Cell>();
      // 산책로의 먼 모습은 넓은 구역을 한 번에 그리고, 가까이 있는 물건은 셰이더가 하나씩 숨긴다.
      const wide = from > 0 && field !== null;
      for (const item of list) {
        const flats = source(item.type, level);
        if (flats.length === 0) continue;
        const matrix = placeOn(land, item);
        for (const { kind, geometry } of flats) {
          // 잎과 유리는 얼마 되지 않으므로 넓은 구역을 한 번에 그린다. 산책로에서는 몸체와 잎이 함께 바뀌도록 같은 구역을 쓴다.
          const keyOf = (span: number) => `${kind}/${Math.floor(item.x / span)},${Math.floor(item.z / span)}`;
          const own = keyOf(kind === 'kit' || field ? size : size * 3);
          const key = wide ? keyOf(WIDE_CELL) : own;
          let cell = cells.get(key);
          if (!cell) cells.set(key, (cell = { kind, builder: new Builder(kind === 'leaf', true), sum: new Vector3(), count: 0, homes: [], parts: [] }));
          if (wide) cell.homes.push({ count: geometry.getAttribute('position').count, at: centers.get(own) ?? new Vector3(item.x, 0, item.z) });
          cell.sum.add(new Vector3().setFromMatrixPosition(matrix));
          cell.count++;
          if (level === 0 && list === buildings) cell.parts.push({ house: buildings.indexOf(item), size: geometry.getIndex()?.count ?? geometry.getAttribute('position').count });
          cell.builder.add(geometry, matrix, [Math.cos(item.heading), Math.sin(item.heading), (OFFSETS[item.type] ?? 0.6) / 12]);
        }
        if (level === 0) this.collectLamp(item, matrix);
      }
      for (const [key, { kind, builder, sum, count, homes, parts }] of cells) {
        const geometry = builder.build();
        field?.bake(geometry);
        if (wide && level === 1) geometry.setAttribute('home', homesOf(homes));
        const mesh = new Mesh(geometry, models.dresser.material(kind, wide ? { merged: true, hideNear: level === 1 ? from + size * 0.35 : 0 } : { merged: true }));
        mesh.name = `village-${level}`;
        mesh.renderOrder = kind === 'glass' ? 64 : 5;
        // 산책로의 물건은 해 그림자를 드리운다. 큰 물건은 멀리서 쓰는 가벼운 모델로 그림자를 만든다.
        if (field && kind !== 'glass' && level !== 2 && (wide || list !== buildings)) mesh.layers.enable(SHADOW_LAYER);
        const center = sum.divideScalar(count);
        if (from === 0) centers.set(key, center);
        let start = 0;
        for (const { house, size: length } of parts) {
          const own = this.shells.get(house) ?? [];
          this.shells.set(house, [...own, { mesh, start, count: length }]);
          start += length;
        }
        const slack = size * 0.35;
        this.cells.push({ mesh, center, from: level === 2 ? from : from && !wide ? from + slack : 0, to: wide ? to : to + slack });
        this.group.add(mesh);
      }
    };
    if (models.has('village-far') || models.has('shore') || models.has('jeju')) {
      const near = (data?.near ?? NEAR) * detail;
      build(buildings, 0, near, 0);
      // 넓은 구역 안에 가까운 물건이 하나도 없을 만큼 멀어지면 가장 단순한 모습으로 바꾼다.
      const beyond = field ? Math.max(BEYOND * detail, near + size * 0.35 + WIDE_CELL * 0.72) : Infinity;
      build(buildings, near, beyond, 1);
      if (field) build(buildings.filter(({ type }) => !SMALL.test(type)), beyond, Infinity, 2);
    } else build(buildings, 0, Infinity, 0);
    build(data?.items ?? [], 0, (data?.reach ?? 150) * detail, 0);
    this.rooms = houseRooms(buildings, (x, z) => land.groundAt(x, z));
    for (const collider of openHouses(data?.colliders ?? [], this.rooms)) land.add(collider);
    this.turbines = data?.turbines ?? [];
    this.smoke = (data?.smoke ?? []).map(({ x, y, z, over }) => new Vector3(x, levelOf(land, { y, over }), z));
    if (data?.wires) this.group.add(createWires(land, data));
    if (data?.tetrapods) this.addTetrapods(models, data.tetrapods, detail);
    this.addCoast(models, detail);
    if (data?.promenade && field) this.group.add(createPromenade(land, data.promenade, field, models.dresser.shadows));
    if (data?.halos) this.group.add(createHalos(data.halos));
    if (data?.contacts) this.group.add(createContacts(land, data.contacts));
  }

  /** 부두와 방파제, 다리는 이미 지도의 좌표로 만들어져 있다. */
  private addCoast(models: Models, detail: number): void {
    for (const file of ['coast', 'shore-coast', 'jeju-coast']) {
      for (const name of models.names(file)) {
        if (/^(tetrapod|boardwalk)/.test(name)) continue;
        const node = models.node(file, name);
        if (!node) continue;
        models.dresser.dress(node, { offset: 0.8 });
        node.name = name;
        this.group.add(node);
        const far = models.node('shore-far', name);
        if (!far) continue;
        this.group.add(models.dresser.dress(far, { offset: 0.8 }));
        this.coast.push({ near: node, far, box: new Box3().setFromObject(node), reach: 105 * detail });
      }
    }
  }

  /** 안에 들어가 있는 집의 겉모습을 감춘다. */
  hide(house: number, on: boolean): void {
    for (const { mesh, start, count } of this.shells.get(house) ?? []) {
      const index = mesh.geometry.getIndex();
      if (!index) continue;
      let kept = this.kept.get(mesh);
      if (!kept) this.kept.set(mesh, (kept = (index.array as Uint16Array | Uint32Array).slice()));
      if (on) index.array.fill(0, start, start + count);
      else (index.array as Uint16Array).set(kept.subarray(start, start + count), start);
      index.addUpdateRange(start, count);
      index.needsUpdate = true;
    }
  }
  private readonly kept = new Map<Mesh, Uint16Array | Uint32Array>();

  update(eye: Vector3): void {
    for (const { near, far, box, reach } of this.coast) {
      near.visible = box.distanceToPoint(eye) < reach;
      far.visible = !near.visible;
    }
    for (const { mesh, center, from, to } of this.cells) {
      const distance = Math.hypot(center.x - eye.x, center.z - eye.z);
      mesh.visible = distance >= from && distance < to;
    }
    for (const mesh of this.tetrapods) mesh.visible = (mesh.boundingSphere?.center.distanceTo(eye) ?? 0) < (mesh.userData.reach as number) && (mesh.boundingSphere?.center.distanceTo(eye) ?? 0) >= (mesh.userData.from as number);
  }
  private readonly tetrapods: InstancedMesh[] = [];
  private readonly coast: { near: Object3D; far: Object3D; box: Box3; reach: number }[] = [];

  private collectLamp(item: Placed, matrix: Matrix4): void {
    const known: Record<string, [number, number, number]> = { 'lamp-post': [0, 3.4, 0.5], lamp: [0, 3.1, 0], 'bus-stop': [0, 2.1, 0.4] };
    const at = known[item.type];
    if (at) this.lamps.push({ at: new Vector3(...at).applyMatrix4(matrix), color: [1, 0.62, 0.28], power: item.type === 'bus-stop' ? 1.6 : 4.2, radius: 13 });
  }

  private addTetrapods(models: Models, list: number[][], detail: number): void {
    const matrix = new Matrix4();
    const position = new Vector3();
    const turn = new Quaternion();
    const near = 90 * detail;
    const shapes = [['tetrapod', 0, near], ['tetrapod-far', near, 420 * detail]] as const;
    for (const [name, from, reach] of shapes) {
      const node = models.node('coast', name) ?? models.node('shore-coast', name) ?? models.node('shore', name);
      for (const { kind, geometry } of node ? flatten(node) : []) {
        // 방파제를 몇 토막으로 나누어 화면 밖의 것은 그리지 않는다.
        const size = 72;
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

export function placeOn(land: Land, { type, x, z, heading, scale = 1, y, over, pitch }: Placed): Matrix4 {
  const turn = new Quaternion().setFromAxisAngle(UP, heading);
  if (pitch) turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), pitch));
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
  mesh.name = 'lamp-pools';
  mesh.count = list.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 58;
  return mesh;
}
