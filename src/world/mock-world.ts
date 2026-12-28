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
import { SUN_AZIMUTH, pouchSpots, ROAD_HALF_WIDTH, roadLoop, spots, WORLD_HALF, type SpotName } from './layout';
import type { Collider, ParticleOptions, SkyClock, Surface, Terrain, WorldApi } from './api';

/**
 * 진짜 월드가 없어도 게임을 실행하고 시험하기 위한 간단한 세상.
 * x가 150보다 작거나 등대곶이면 높이 3 m의 평평한 땅이고, 나머지는 바다이다.
 */

const LAND = 3;
const isLand = (x: number, z: number): boolean => x < 150 || (z > 190 && x < 430) || (Math.abs(z + 210) < 9 && x < 210) || (x < 170 && z < -180);

const nearRoad = (x: number, z: number): number => {
  let least = Infinity;
  for (let i = 0; i < roadLoop.length; i++) {
    const [ax, az] = roadLoop[i];
    const [bx, bz] = roadLoop[(i + 1) % roadLoop.length];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    least = Math.min(least, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
  }
  return least;
};

/** 돌린 상자를 기준으로 한 좌표 */
const inBox = ({ x, z, angle }: { x: number; z: number; angle: number }, px: number, pz: number): [number, number] => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [(px - x) * c - (pz - z) * s, (px - x) * s + (pz - z) * c];
};

export class MockTerrain implements Terrain {
  private readonly platforms: Parameters<NonNullable<Terrain['addPlatform']>>[0][] = [];

  constructor(private readonly colliders: Collider[] = []) {}

  heightAt(x: number, z: number): number {
    let height = isLand(x, z) ? LAND : -2;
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
    return this.roadAt(x, z) > 0.5 ? 'road' : x > 118 && x < 150 ? 'sand' : 'grass';
  }
  roadAt(x: number, z: number): number {
    return Math.max(0, Math.min(1, ROAD_HALF_WIDTH + 1.5 - nearRoad(x, z)));
  }
  resolve(position: Vector3, radius: number): boolean {
    let hit = false;
    for (const collider of this.colliders) {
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
      if (isLand(149.9, position.z)) position.x = 149.9;
      else position.z = Math.max(190.1, position.z);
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

export class MockWorld implements WorldApi {
  readonly group = new Group();
  readonly terrain = new MockTerrain();
  readonly spots: Record<SpotName, Vector3>;
  readonly headings: Record<SpotName, number>;
  readonly pouches: Vector3[];
  readonly emitted = { count: 0, hearts: 0, flashes: 0, prints: 0 };
  readonly lights = new Map<string, number>();
  readonly carLights = { on: false, brake: 0 };
  private readonly parts = new Map<string, Object3D>();
  private readonly points: Points;
  private readonly live: { velocity: Vector3; life: number; gravity: number }[] = [];
  private readonly sun = new DirectionalLight('#ffd2a0', 2);

  readonly clock: SkyClock = {
    value: 0,
    rate: 0,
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

    const land = new Mesh(new PlaneGeometry(660, 1024).rotateX(-Math.PI / 2), paint('#b9a37f'));
    land.position.set(-180, LAND, 0);
    const cape = new Mesh(new PlaneGeometry(280, 300).rotateX(-Math.PI / 2), paint('#9a9a72'));
    cape.position.set(290, LAND, 340);
    const sea = new Mesh(new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), paint('#31507a'));
    this.group.add(land, cape, sea);
    if (!this.place('car', 'car')) this.buildCar();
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
    if (model === 'car') this.parts.set('car', object);
    this.group.add(object);
    return true;
  }

  private put(name: string, object: Object3D): Object3D {
    object.name = name;
    this.parts.set(name, object);
    return object;
  }

  private buildCar(): void {
    const car = new Group();
    car.position.copy(this.spots.car);
    car.rotation.y = this.headings.car;
    this.parts.set('car', car);
    const body = this.put('car.body', new Group());
    body.add(box('floor', [1.6, 0.5, 3.6], [0, 0.45, 0], '#e8c9a0'));
    car.add(body);
    for (const [name, x, z] of [['fl', 0.68, 1.1], ['fr', -0.68, 1.1], ['rl', 0.68, -1.1], ['rr', -0.68, -1.1]] as const) {
      const wheel = this.put(`car.wheel-${name}`, new Group());
      wheel.add(new Mesh(new CylinderGeometry(0.3, 0.3, 0.2, 12).rotateZ(Math.PI / 2), paint('#222222')));
      wheel.position.set(x, 0.3, z);
      car.add(wheel);
    }
    const steering = this.put('car.steering', new Group());
    steering.position.set(0.4, 0.86, 0.36);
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
  setCarLights(on: boolean, brake: number): void {
    Object.assign(this.carLights, { on, brake });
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
