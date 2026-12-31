import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Vector3,
  type Object3D,
  type Scene,
} from 'three';
import { map, SUN_AZIMUTH, pouchSpots, ROAD_HALF_WIDTH, spots, WORLD_HALF, type SpotName } from './layout';
import { currentMap } from './map-choice';
import { bikeSpecs, vehicles, type VehicleSpec } from '../player/vehicles';
import type { BikeSpot } from './maps/types';
import type { CityData } from './city-data';
import { buildingRooms, RECESS } from './indoors/buildings';
import type { RoomSwitches } from './indoors/keeper';
import { RoomMap, wallsOf, type RoomKind, type RoomSite } from './indoors/site';
import type { BikeModel, Collider, ParticleOptions, SkyClock, Surface, Terrain, WorldApi } from './api';

/**
 * 진짜 월드가 없어도 게임을 실행하고 시험하기 위한 간단한 세상.
 * 해안선 안쪽과 도로, 놀거리가 있는 자리는 평평한 땅이고, 도로는 지도에 적힌 높이를 따라가며, 나머지는 바다이다.
 */

const LAND = currentMap() === 'village' ? 3 : 5;
/** 바다 위를 지나는 다리의 폭의 절반과, 땅 위의 도로 곁에 있는 땅의 폭(m) */
const DECK = 5;
const VERGE = 14;
const SEABED = -2;
const afloat: readonly SpotName[] = ['boatA', 'boatB', 'boatC', 'candleRock'];
const dry = (Object.keys(spots) as SpotName[]).filter((name) => !afloat.includes(name)).map((name) => spots[name]);

const insideShore = {
  gwangalli: (x: number, z: number) => x < (Math.abs(z) < 230 ? 60 + 90 * (z / 215) ** 2 : 160),
  village: (x: number, z: number) => x < 150 || (z > 190 && x < 430) || (Math.abs(z + 210) < 9 && x < 210) || (x < 170 && z < -180),
  jeju: (x: number, z: number) => (z > -405 && x < 150) || (z > 200 && x < 430) || Math.hypot(x - 322, z + 238) < 140 || (Math.abs(x - 140) < 4 && z > -463 && z < 0),
}[currentMap()];

interface RoadPoint {
  gap: number;
  x: number;
  z: number;
  y: number;
}

/** 도로의 가운데 선에서 가장 가까운 자리 */
function nearRoad(x: number, z: number): RoadPoint {
  const { road } = map;
  const best = { gap: Infinity, x: 0, z: 0, y: 0 };
  for (let i = 0; i < road.length; i++) {
    const [ax, az, ay] = road[i];
    const [bx, bz, by] = road[(i + 1) % road.length];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    const px = ax + (bx - ax) * t;
    const pz = az + (bz - az) * t;
    const gap = Math.hypot(x - px, z - pz);
    if (gap < best.gap) Object.assign(best, { gap, x: px, z: pz, y: ay + (by - ay) * t });
  }
  return best;
}

const onBridge = ({ x, z }: RoadPoint): boolean => map.bridge !== null && x > 300 && z > map.bridge.landings[0] && z < map.bridge.landings[1];

function groundAt(x: number, z: number): number {
  const road = nearRoad(x, z);
  if (onBridge(road)) return road.gap < DECK ? road.y : insideShore(x, z) ? LAND : SEABED;
  if (road.gap < VERGE) return Math.max(LAND, road.y);
  return insideShore(x, z) || dry.some((spot) => Math.hypot(x - spot.x, z - spot.z) < VERGE) || pouchSpots.some((spot) => Math.hypot(x - spot.x, z - spot.z) < VERGE) ? LAND : SEABED;
}

const isLand = (x: number, z: number): boolean => groundAt(x, z) > 0;

/** 돌린 상자를 기준으로 한 좌표 */
const inBox = ({ x, z, angle }: { x: number; z: number; angle: number }, px: number, pz: number): [number, number] => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [(px - x) * c - (pz - z) * s, (px - x) * s + (pz - z) * c];
};

export class MockTerrain implements Terrain {
  private readonly platforms: Parameters<NonNullable<Terrain['addPlatform']>>[0][] = [];

  constructor(private readonly colliders: Collider[] = []) {}

  floor = 0;
  storey: Terrain['storey'] = () => null;

  heightAt(x: number, z: number, floor = this.floor): number {
    const above = floor ? this.storey(floor, x, z) : null;
    if (above !== null) return above;
    let height = groundAt(x, z);
    for (const platform of this.platforms) {
      const [u, v] = inBox(platform, x, z);
      if (Math.abs(u) <= platform.half[0] && Math.abs(v) <= platform.half[1]) height = Math.max(height, platform.y);
    }
    return height;
  }
  addPlatform(platform: (typeof this.platforms)[number]): void {
    this.platforms.push(platform);
  }
  normalAt(_x: number, _z: number, target: Vector3): Vector3 {
    return target.set(0, 1, 0);
  }
  surfaceAt(x: number, z: number): Surface {
    if (!isLand(x, z)) return 'water';
    if (this.roadAt(x, z) > 0.5) return 'road';
    return insideShore(x, z) && !insideShore(x + 30, z) ? 'sand' : 'grass';
  }
  roadAt(x: number, z: number): number {
    return Math.max(0, Math.min(1, ROAD_HALF_WIDTH + 1.5 - nearRoad(x, z).gap));
  }
  resolve(position: Vector3, radius: number): boolean {
    let hit = false;
    for (const collider of this.colliders) {
      if (collider.for === 'camera' || collider.ajar || (collider.floor ?? 0) !== this.floor) continue;
      if (collider.type === 'box') {
        hit = this.leaveBox(collider, position, radius) || hit;
        continue;
      }
      const dx = position.x - collider.x;
      const dz = position.z - collider.z;
      const reach = radius + collider.r;
      const distance = Math.hypot(dx, dz);
      if (distance >= reach) continue;
      position.x = collider.x + (distance > 1e-5 ? (dx / distance) * reach : reach);
      position.z = collider.z + (distance > 1e-5 ? (dz / distance) * reach : 0);
      hit = true;
    }
    const edge = WORLD_HALF - 6;
    if (Math.abs(position.x) > edge || Math.abs(position.z) > edge) {
      position.x = Math.max(-edge, Math.min(edge, position.x));
      position.z = Math.max(-edge, Math.min(edge, position.z));
      hit = true;
    }
    if (!isLand(position.x, position.z)) {
      // 가장 가까운 도로 쪽으로 조금씩 물러나면 땅이 나온다.
      const road = nearRoad(position.x, position.z);
      const steps = Math.ceil(road.gap / 0.1);
      const dx = (road.x - position.x) / steps;
      const dz = (road.z - position.z) / steps;
      for (let i = 0; i < steps && !isLand(position.x, position.z); i++) {
        position.x += dx;
        position.z += dz;
      }
      hit = true;
    }
    return hit;
  }
  /** 상자의 가장 가까운 면으로 밀어낸다. */
  private leaveBox(box: Extract<Collider, { type: 'box' }>, position: Vector3, radius: number): boolean {
    let [u, v] = inBox(box, position.x, position.z);
    const outU = box.half[0] + radius - Math.abs(u);
    const outV = box.half[1] + radius - Math.abs(v);
    if (outU <= 0 || outV <= 0) return false;
    if (outU < outV) u += Math.sign(u || 1) * outU;
    else v += Math.sign(v || 1) * outV;
    const c = Math.cos(box.angle);
    const s = Math.sin(box.angle);
    position.x = box.x + u * c + v * s;
    position.z = box.z - u * s + v * c;
    return true;
  }

  clearance(): number {
    return 1;
  }
  add(collider: Collider): void {
    this.colliders.push(collider);
  }
}

const paint = (color: string): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness: 0.8 });
const box = (name: string, size: [number, number, number], at: [number, number, number], color: string): Mesh => {
  const mesh = new Mesh(new BoxGeometry(...size), paint(color));
  mesh.name = name;
  mesh.position.set(...at);
  return mesh;
};

/** 시험에 쓰는 방 몇 개. 도로와 놀거리에서 떨어진 뒤쪽 땅에 나란히 있고, 그 뒤에 승강기가 있는 건물이 줄지어 있다. */
function mockRooms(): RoomSite[] {
  const kinds: RoomKind[] = ['cafe', 'karaoke', 'mart', 'hotel', 'ondol'];
  const { z } = spots.spawn;
  const row = kinds.map((_, i) => z - 26 + i * 12);
  const angle = Math.PI / 2;
  let { x } = spots.spawn;
  while (row.some((at) => nearRoad(x, at).gap < 24 || dry.some((spot) => Math.hypot(spot.x - x, spot.z - at) < 18))) x -= 4;
  const shops = kinds.map((kind, id): RoomSite => {
    const [w, d] = kind === 'hotel' ? [9, 7] : [6, 8];
    return { id, kind, name: kind, x, y: LAND + 0.1, z: row[id], angle, w, d, h: 3, door: { x: 0, w: 1.4 }, glass: kind !== 'ondol', windows: [[-w / 2, 0.2, w / 2, 3]], trim: '#333333', seed: id + 1 };
  });
  // 바닥이 있는 건물 네 채: 호텔, 15층 아파트, 유리 탑, 빌라
  const back = (at: number, hx: number, hz: number, height: number): CityData['footprints'][number] => [x - 45 - hz, at, hx, hz, angle, height];
  const data = {
    layers: [['punch', 3.3, 3.1], ['brick', 3.4, 3], ['veranda', 4.6, 2.9], ['hotel', 3.6, 3.2]],
    footprints: [[x - 8 + RECESS, row[3], 5.5, 8, angle, 30], back(z - 40, 14, 6.5, 46), back(z, 13, 11, 120), back(z + 30, 6, 5, 12)],
    front: [{ i: 0, style: 'hotel', floors: 9, shops: ['lobby:호텔'] }], mid: [[3, 'villa', 3, []]], blocks: [[1, 1, 14, 101]], houses: [], towers: [[2, 0.8, 0.3, 6]],
  } as unknown as CityData;
  return [...shops, ...buildingRooms(data, () => LAND, () => LAND, shops.length, new Map([[0, shops[3]]])).rooms];
}

/** 부품 자리만 맞춘 단순한 자전거 */
function mockBike(spot: BikeSpot): BikeModel {
  const { wheelBase, wheelRadius, head } = bikeSpecs[spot.kind];
  const root = new Group();
  root.position.set(spot.x, LAND, spot.z);
  const steering = new Group();
  steering.position.set(head.at[0], head.at[1], head.at[2]);
  const wheel = (z: number) => {
    const node = new Group();
    node.add(new Mesh(new CylinderGeometry(wheelRadius, wheelRadius, 0.06, 12).rotateZ(Math.PI / 2), paint('#222222')));
    node.position.set(0, wheelRadius, z);
    return node;
  };
  const [front, rear] = [wheel(wheelBase / 2), wheel(-wheelBase / 2)];
  front.position.sub(steering.position);
  steering.add(front);
  root.add(box('frame', [0.08, 0.3, wheelBase], [0, wheelRadius + 0.15, 0], '#c8452f'), steering, rear);
  return { spot, root, steering, front, rear, crank: null };
}

export class MockWorld implements WorldApi {
  readonly rooms = new RoomMap(mockRooms());
  readonly plots = [];
  readonly bikes: readonly BikeModel[] = map.bikes.map(mockBike);
  readonly lanes = [];
  readonly switched = new Map<number, RoomSwitches>();
  guests: readonly Vector3[] = [];
  onDoor: WorldApi['onDoor'] = null;
  readonly group = new Group();
  readonly terrain = new MockTerrain();
  readonly spots: Record<SpotName, Vector3>;
  readonly headings: Record<SpotName, number>;
  readonly pouches: Vector3[];
  readonly emitted = { count: 0, hearts: 0, flashes: 0, prints: 0 };
  readonly lights = new Map<string, number>();
  readonly carLights = [{ on: false, brake: 0 }, { on: false, brake: 0 }];
  private readonly parts = new Map<string, Object3D>();
  private readonly points: Points;
  private readonly live: { velocity: Vector3; life: number; gravity: number }[] = [];
  private readonly sun = new DirectionalLight('#ffd2a0', 2);

  readonly clock: SkyClock = {
    value: 0,
    rate: 0,
    gala: null,
    running: true,
    get elevation() {
      return (this.value - 1) * 0.35;
    },
    sunDirection: new Vector3(Math.cos(SUN_AZIMUTH), 0, Math.sin(SUN_AZIMUTH)),
  };

  /** models에 진짜 모델을 넣으면 상자 대신 쓴다. 자세와 자리를 맞춰 볼 때 필요하다. */
  constructor(
    scene: Scene | null = null,
    private readonly models: ReadonlyMap<string, Object3D> = new Map(),
  ) {
    const names = Object.keys(spots) as SpotName[];
    const place = (x: number, z: number) => new Vector3(x, this.terrain.heightAt(x, z), z);
    this.spots = Object.fromEntries(names.map((name) => [name, place(spots[name].x, spots[name].z)])) as Record<SpotName, Vector3>;
    this.headings = Object.fromEntries(names.map((name) => [name, spots[name].heading])) as Record<SpotName, number>;
    this.pouches = pouchSpots.map(({ x, z }) => place(x, z));
    for (const room of this.rooms.sites) {
      // 위층의 벽은 들어갈 때 놓는다.
      if (!room.aloft) for (const wall of wallsOf(room)) this.terrain.add(wall);
    }
    this.terrain.storey = (floor, x, z) => this.rooms.storey(floor, x, z);

    const edge = currentMap() === 'gwangalli' ? 60 : 150;
    const land = new Mesh(new PlaneGeometry(WORLD_HALF + edge, WORLD_HALF * 2).rotateX(-Math.PI / 2), paint('#b9a37f'));
    land.position.set((edge - WORLD_HALF) / 2, LAND, 0);
    const sea = new Mesh(new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), paint('#31507a'));
    this.group.add(land, sea);
    this.group.add(...this.bikes.map(({ root }) => root));
    for (const spec of vehicles) if (!this.place(spec.model, spec.model)) this.buildVehicle(spec);
    if (!this.place('bell', 'bell')) this.buildBell();
    if (!this.place('swing', 'swing')) this.buildSwing();
    if (!this.place('telescope', 'telescope')) this.buildTelescope();
    for (const name of ['sculpture', 'foodtruck', 'lighthouse', 'boatA', 'boatB', 'boatC', 'candleRock'] as const) {
      const size: [number, number, number] = name === 'lighthouse' ? [4, 14, 4] : name === 'candleRock' ? [4, 17, 4] : [2.4, 2.4, 4];
      const at = this.spots[name];
      if (this.place(name.startsWith('boat') ? 'boat' : name, name)) continue;
      const mesh = box(name, size, [at.x, Math.max(0, at.y) + size[1] / 2, at.z], '#d8cbb4');
      mesh.rotation.y = this.headings[name];
      this.group.add(mesh);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(600 * 3).fill(-999), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(600 * 3), 3));
    this.points = new Points(geometry, new PointsMaterial({ size: 0.12, vertexColors: true, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    for (let i = 0; i < 600; i++) this.live.push({ velocity: new Vector3(), life: 0, gravity: 0 });
    this.group.add(this.points, this.sun, new HemisphereLight('#cfd8ff', '#8a7464', 1.6));
    scene?.add(this.group);
    if (scene) scene.background = new Color('#8d8fb8');
  }

  private place(model: string, spot: SpotName): boolean {
    const source = this.models.get(model);
    if (!source) return false;
    const object = source.clone();
    object.position.copy(this.spots[spot]);
    object.rotation.y = this.headings[spot];
    object.traverse((node) => node !== object && node.name && this.parts.set(`${model}.${node.name}`, node));
    if (model === 'car' || model === 'bus') this.parts.set(model, object);
    this.group.add(object);
    return true;
  }

  private put(name: string, object: Object3D): Object3D {
    object.name = name;
    this.parts.set(name, object);
    return object;
  }

  private buildVehicle({ model, halfWidth, halfLength, track, wheelBase, wheelRadius, steeringWheel }: VehicleSpec): void {
    const car = new Group();
    car.position.copy(this.spots[model]);
    car.rotation.y = this.headings[model];
    this.parts.set(model, car);
    const body = this.put(`${model}.body`, new Group());
    body.add(box('floor', [halfWidth * 1.9, 0.5, halfLength * 1.95], [0, 0.45, 0], '#e8c9a0'));
    car.add(body);
    for (const [name, x, z] of [['fl', 1, 1], ['fr', -1, 1], ['rl', 1, -1], ['rr', -1, -1]] as const) {
      const wheel = this.put(`${model}.wheel-${name}`, new Group());
      wheel.add(new Mesh(new CylinderGeometry(wheelRadius, wheelRadius, 0.2, 12).rotateZ(Math.PI / 2), paint('#222222')));
      wheel.position.set((x * track) / 2, wheelRadius, (z * wheelBase) / 2);
      car.add(wheel);
    }
    const steering = this.put(`${model}.steering`, new Group());
    steering.position.set(...steeringWheel.at);
    body.add(steering);
    this.group.add(car);
  }

  private buildBell(): void {
    const at = this.spots.bell;
    const pavilion = new Group();
    pavilion.position.copy(at);
    pavilion.rotation.y = this.headings.bell;
    const bell = this.put('bell.bell', new Group());
    bell.position.set(0, 2.6, 0);
    bell.add(new Mesh(new CylinderGeometry(0.5, 0.75, 1.7, 16).translate(0, -0.9, 0), paint('#6d7a5e')));
    const striker = this.put('bell.striker', new Group());
    striker.position.set(0, 2.6, 1.9);
    striker.add(new Mesh(new CylinderGeometry(0.12, 0.12, 1.8, 10).rotateX(Math.PI / 2).translate(0, -1.4, 0), paint('#7a5232')));
    pavilion.add(bell, striker);
    this.group.add(pavilion);
  }

  private buildSwing(): void {
    const at = this.spots.swing;
    const frame = new Group();
    frame.position.copy(at);
    frame.rotation.y = this.headings.swing;
    const seat = this.put('swing.seat', new Group());
    seat.position.set(0, 2.2, 0);
    seat.add(box('plank', [1.7, 0.06, 0.5], [0, -1.78, 0], '#a5774a'));
    frame.add(seat);
    this.group.add(frame);
  }

  private buildTelescope(): void {
    const at = this.spots.telescope;
    const stand = new Group();
    stand.position.copy(at);
    stand.rotation.y = this.headings.telescope;
    const tube = this.put('telescope.tube', new Group());
    tube.position.set(0, 1.15, 0);
    tube.add(new Mesh(new CylinderGeometry(0.07, 0.09, 0.7, 10).rotateX(Math.PI / 2), paint('#3f5a70')));
    stand.add(tube);
    this.group.add(stand);
  }

  waterAt(): number {
    return 0;
  }

  switchRoom(id: number, switches: RoomSwitches): void {
    this.switched.set(id, switches);
  }
  prop(name: string): Object3D {
    return this.models.get(name)?.clone() ?? new Group();
  }

  part(name: string): Object3D | null {
    return this.parts.get(name) ?? null;
  }

  readonly particles = {
    emit: ({ at, velocity, spread = 0, color, life = 1, gravity = 0, count = 1 }: ParticleOptions) => {
      const position = this.points.geometry.getAttribute('position') as BufferAttribute;
      const colors = this.points.geometry.getAttribute('color') as BufferAttribute;
      const c = new Color(color);
      const jitter = () => (Math.random() - 0.5) * 2 * spread;
      for (let i = 0; i < count; i++) {
        const slot = this.emitted.count++ % this.live.length;
        const particle = this.live[slot];
        particle.life = life;
        particle.gravity = gravity;
        particle.velocity.set((velocity?.x ?? 0) + jitter(), (velocity?.y ?? 0) + jitter(), (velocity?.z ?? 0) + jitter());
        position.setXYZ(slot, at.x, at.y, at.z);
        colors.setXYZ(slot, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
    },
  };
  readonly hearts = { emit: () => void this.emitted.hearts++ };
  readonly prints = { stamp: () => void this.emitted.prints++ };

  light(id: string, _at: Vector3, _color: string, intensity: number): void {
    this.lights.set(id, intensity);
  }
  flash(): void {
    this.emitted.flashes++;
  }
  setCarLights(vehicle: number, on: boolean, brake: number): void {
    Object.assign(this.carLights[vehicle], { on, brake });
  }

  update(dt: number): void {
    this.clock.value = Math.min(2, this.clock.value + this.clock.rate * dt);
    this.clock.sunDirection.y = Math.sin(this.clock.elevation);
    this.sun.position.copy(this.clock.sunDirection).setY(Math.max(0.2, this.clock.sunDirection.y)).multiplyScalar(100);
    const position = this.points.geometry.getAttribute('position') as BufferAttribute;
    this.live.forEach((particle, i) => {
      if (particle.life <= 0) return;
      particle.life -= dt;
      particle.velocity.y -= particle.gravity * dt;
      if (particle.life <= 0) position.setXYZ(i, 0, -999, 0);
      else position.setXYZ(i, position.getX(i) + particle.velocity.x * dt, position.getY(i) + particle.velocity.y * dt, position.getZ(i) + particle.velocity.z * dt);
    });
    position.needsUpdate = true;
  }
}
