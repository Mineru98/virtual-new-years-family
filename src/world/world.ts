import { Color, Group, Mesh, Vector3, type InstancedMesh, type Material, type Object3D } from 'three';
import type { Assets } from '../core/assets';
import { MOVING_LAYER, type Engine } from '../core/engine';
import { createContactShadow } from '../game/contact-shadow';
import type { WorldApi } from './api';
import { Atmosphere } from './atmosphere';
import { createBridge, type BridgeView } from './bridge';
import { createCity, type City } from './city';
import { Hearts, Particles, Prints } from './effects';
import { DroneShow } from './drone-show';
import { createFar } from './far';
import { BikePark } from './bikes';
import { Garage, SHADOW_BIAS } from './garage';
import { Grass } from './grass';
import { Ground, groundUniforms } from './ground';
import { RoomKeeper, type RoomSwitches } from './indoors/keeper';
import { digUnder, houseRooms } from './indoors/rooms';
import { contains, outward, RoomMap, type RoomSite } from './indoors/site';
import { LampBoard } from './lamps';
import { Land } from './land';
import { map, mapFolder, pouchSpots, spots, WORLD_HALF, type SpotName } from './layout';
import { light } from './light';
import { currentMap } from './map-choice';
import { lightStandard, setLeafAtlas, type KitOptions } from './materials';
import { Mirror } from './mirror';
import { Dresser, Models } from './models';
import { Ocean, seaHeight } from './ocean';
import { Woods } from './plants';
import { createRoad } from './road';
import { LazyView } from './scatter';
import { castsShadow, DynamicShadows, SHADOW_LAYER } from './shadows';
import { createSky } from './sky';
import { Turbines } from './turbines';
import { createBeacon, createLampPools, createParking, levelOf, Village, type VillageData } from './structures';
import { dataTexture, loadGround, loadNoise, loadWaves } from './textures';

/** 어두울 때만 보이는 불빛. 낮에는 그리지 않는다. */
const NIGHT_ONLY = new Set(['stars', 'fishing-lights', 'beacon', 'lamp-pools', 'bridge-pools', 'bridge-haze', 'bridge-lights', 'halos', 'city-glow']);

/** 정해진 자리에 하나씩 놓는 모델. offset은 지평선 지도에 자기 그림자가 찍혀 있는 물체만 준다. */
const HEROES: { model: string; spot: SpotName; options?: KitOptions; collider?: [number, number] | number; shadow?: [number, number] }[] = [
  { model: 'sculpture', spot: 'sculpture', collider: [2.6, 0.5], shadow: [6.4, 1.8] },
  { model: 'foodtruck', spot: 'foodtruck', options: { offset: 2.6 }, collider: [2.3, 1.1], shadow: [5.6, 3] },
  { model: 'swing', spot: 'swing', shadow: [3.4, 2.2] },
  { model: 'telescope', spot: 'telescope', collider: 0.32, shadow: [1.1, 1.1] },
  { model: 'lighthouse', spot: 'lighthouse', options: { offset: 3.6 }, collider: 2.9, shadow: [9, 9] },
  { model: 'bell', spot: 'bell', options: { offset: 5.6 }, shadow: [8, 8] },
];

/** 게임이 꺼내 쓰는 소품의 파일. 여기에 없는 이름은 nature.glb와 무대의 소품 파일에서 찾는다. */
const PROPS = [
  'campfire-pot', 'sky-lantern', 'sparkler', 'sparkler-basket', 'kite', 'kite-stand', 'tteokguk', 'lucky-pouch', 'letter-box', 'bench', 'lamp',
  'yut', 'yut-board', 'yut-mat', 'yut-piece', 'envelope', 'photo-frame',
];

/** 무대마다 따로 있는 모델 */
const LOCAL = { gwangalli: ['shore', 'shore-coast', 'shore-far', 'bridge'], village: ['village', 'village-far', 'coast'], jeju: ['jeju', 'jeju-coast'] } as const;

/** 바다의 바위섬 [모델, x, 높이, z, 크기, 방향] */
const ISLETS: Record<ReturnType<typeof currentMap>, [string, number, number, number, number, number][]> = {
  gwangalli: [['islet', 482, -0.6, 262, 1, 2.4], ['candle-rock', 500, -0.4, 292, 0.9, 1.1], ['islet', 566, -0.4, 246, 1.7, 0.4], ['islet', 640, -0.6, 300, 2.2, 1.9], ['islet', 720, -1, 262, 1.5, 3.6]],
  village: [['candle-rock', 322, 0, 88, 1, 0], ['islet', 560, -0.4, -96, 1.5, 0.5]],
  jeju: [['candle-rock', 330, -0.4, 122, 0.92, 0.6], ['islet', 352, -0.8, 146, 0.5, 2.2], ['islet', 470, -0.6, 262, 0.7, 1.2]],
};

export class World implements WorldApi {
  readonly group = new Group();
  readonly spots = {} as Record<SpotName, Vector3>;
  readonly headings = {} as Record<SpotName, number>;
  readonly pouches: readonly Vector3[];
  readonly particles: Particles;
  readonly hearts: Hearts;
  readonly prints: Prints;
  readonly rooms: RoomMap;
  readonly plots: WorldApi['plots'];
  readonly lanes: WorldApi['lanes'];
  guests: readonly Vector3[] = [];

  private readonly parts = new Map<string, Object3D>();
  private readonly boats: { object: Object3D; heading: number; phase: number }[] = [];
  private readonly lamps = new LampBoard();
  private readonly garage: Garage;
  private readonly park: BikePark;
  readonly bikes: WorldApi['bikes'];
  private readonly keeper: RoomKeeper;
  private readonly view = new LazyView();
  private readonly shadows: DynamicShadows | null;
  private readonly show: DroneShow;
  /** 밤바다에 비치는 불빛 */
  private readonly mirror: Mirror;
  private readonly bridge: BridgeView | null;
  private readonly flashColor = new Color();
  private readonly missing = new Set<string>();
  private readonly nightly: Object3D[] = [];
  private beacon: Object3D | null = null;
  private readonly turbines: Turbines;
  private flashPower = 0;
  private frame = 0;
  /** 지난번에 재질을 맞출 때 장면에 있던 물체의 수 */
  private known = -1;
  private stones = 0;
  private readonly point = new Vector3();
  private readonly ahead = new Vector3();

  private constructor(
    private readonly engine: Engine,
    readonly terrain: Land,
    readonly clock: Atmosphere,
    private readonly models: Models,
    private readonly ground: Ground,
    private readonly ocean: Ocean,
    private readonly woods: Woods,
    private readonly grass: Grass,
    private readonly village: Village,
    private readonly city: City | null,
  ) {
    const { quality } = engine;
    const pointScale = () => engine.pointScale;
    this.particles = new Particles(pointScale, quality.tier);
    this.hearts = new Hearts(pointScale);
    this.prints = new Prints();
    this.garage = new Garage(models, (x, z) => terrain.heightAt(x, z), quality.tier);
    this.park = new BikePark(models, (x, z) => terrain.heightAt(x, z), quality.tier);
    this.bikes = this.park.bikes;
    for (const [name, part] of this.garage.parts) this.parts.set(name, part);
    this.bridge = map.bridge && models.has('bridge') ? createBridge(quality, terrain.data.road, models, map.bridge) : null;
    for (const place of [village, this.bridge, city]) if (place) this.lamps.add(place.lamps);
    for (const collider of city?.colliders ?? []) terrain.add(collider);
    this.shadows = quality.shadow > 0 ? new DynamicShadows(engine.renderer, engine.scene, quality.shadow, SHADOW_LAYER) : null;
    for (const [name, spot] of Object.entries(spots) as [SpotName, (typeof spots)[SpotName]][]) {
      const floats = name.startsWith('boat') || name === 'candleRock' || name === 'pier';
      this.spots[name] = new Vector3(spot.x, floats ? 0 : Math.max(terrain.heightAt(spot.x, spot.z), 0), spot.z);
      this.headings[name] = spot.heading;
    }
    this.pouches = pouchSpots.map(({ x, z }) => new Vector3(x, terrain.heightAt(x, z), z));
    this.group.add(
      ground.group,
      createRoad(terrain, quality.shadow > 0),
      createLampPools(terrain, [...village.lamps, ...(city?.lamps ?? [])]),
      ocean.mesh,
      createSky(clock, pointScale, quality.hdr ? 0.3 : 1),
      createFar(terrain, pointScale, [0.7, 0.8, 1][quality.tier]),
      woods.group,
      grass.group,
      village.group,
      this.garage.group,
      this.park.group,
      this.prints.mesh,
      this.hearts.points,
      ...this.particles.objects,
    );
    for (const place of [this.bridge, city]) if (place) this.group.add(place.group);
    if (!city) this.group.add(createParking(terrain));
    this.turbines = new Turbines(terrain, models, village.turbines);
    this.group.add(this.turbines.group);
    this.placeHeroes();
    this.plots = city?.plots ?? [];
    this.lanes = city?.lanes ?? [];
    this.rooms = new RoomMap([...(city?.rooms ?? []), ...village.rooms]);
    addFloors(terrain, this.rooms.sites.filter((site) => !site.aloft));
    terrain.storey = (floor, x, z) => this.rooms.storey(floor, x, z);
    this.group.traverse((node) => {
      if (NIGHT_ONLY.has(node.name)) this.nightly.push(node);
    });
    this.show = new DroneShow(engine);
    this.mirror = new Mirror(engine);
    this.group.add(this.show.points);
    // 게임이 나중에 붙이는 물건은 방 안에서도 보여야 하므로 바깥 풍경만 따로 묶는다.
    const outside = new Group();
    outside.add(...this.group.children);
    this.group.add(outside);
    this.keeper = new RoomKeeper({
      rooms: this.rooms,
      floor: () => terrain.floor,
      parent: this.group,
      outside,
      tier: quality.tier,
      shadows: quality.shadow > 0,
      reveal: ({ id, house }, on) => (house === undefined ? city?.open(id, on) : village.hide(house, on)),
    });
    engine.scene.add(this.group);
  }

  static async load(engine: Engine, assets: Assets): Promise<World> {
    const { quality, renderer } = engine;
    const { tier } = quality;
    const anisotropy = Math.min(tier === 0 ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    const dresser = new Dresser(quality.shadow > 0, quality.antialias);
    const models = new Models(assets, dresser);
    const picture = (path: string, options: Parameters<typeof dataTexture>[1]) => assets.optional(path, async () => dataTexture(await assets.pixels(path), options));
    const landing = Land.load(assets);
    const [land, table, textures, noise, waves, leaf, farColor, farNormal, village, city] = await Promise.all([
      landing,
      assets.buffer('world/atmosphere.bin'),
      loadGround(assets, tier === 2 ? 1024 : 512, anisotropy),
      loadNoise(assets),
      loadWaves(assets, anisotropy),
      picture('textures/leaf.webp', { mipmaps: true, srgb: true, anisotropy }),
      picture('textures/pine-far.webp', { mipmaps: true, srgb: true }),
      picture('textures/pine-far-normal.webp', { mipmaps: true }),
      assets.optional(`${mapFolder}/village.json`, () => assets.json<VillageData>(`${mapFolder}/village.json`)),
      landing.then((ground) => assets.optional(`${mapFolder}/city.json`, () => createCity({ assets, land: ground, quality, renderer, pointScale: () => engine.pointScale }))),
      models.load(['nature', 'far', 'car-low', 'bus-low', 'bicycle', 'bicycle-low', 'motorbike', 'motorbike-low', ...(tier === 0 ? [] : ['car', 'bus']), 'boat', ...LOCAL[currentMap()], ...HEROES.map((hero) => hero.model), ...PROPS]),
    ]);
    groundUniforms.uGroundColor.value = textures.color;
    groundUniforms.uGroundNormal.value = textures.normal;
    light.uNoise.value = noise;
    light.uLand.value = land.landTexture;
    light.uExtra.value = land.extraTexture;
    if (leaf) setLeafAtlas(leaf);
    addPlatforms(land, village);
    for (const pine of village?.pines ?? []) {
      land.data.pines.push(pine);
      land.add({ type: 'circle', x: pine[0], z: pine[1], r: 0.26 * pine[4] });
    }
    if (models.has('bell')) addPavilionFloor(land);
    clearPlants(land, [...(city?.rooms ?? []), ...houseRooms(village?.buildings ?? [], () => 0)]);
    const clock = new Atmosphere(renderer, table, quality.sky);
    const world = new World(
      engine,
      land,
      clock,
      models,
      new Ground(land, quality.terrain * (tier === 2 ? 1 : 0.68), quality.shadow > 0),
      new Ocean(land, waves, tier),
      new Woods(land, models, quality, farColor && farNormal ? { color: farColor, normal: farNormal } : null),
      new Grass(models, land, quality.grass),
      new Village(land, models, village, [0.6, 0.7, 1][tier]),
      city,
    );
    world.warm();
    return world;
  }

  /** 모든 물체를 한 번 그려서 셰이더를 미리 준비한다. 돌아다니다가 새 물체가 보일 때 끊기지 않는다. */
  private warm(): void {
    const { scene, camera, renderer } = this.engine;
    camera.position.copy(this.spots.spawn).add(this.rise);
    camera.updateMatrixWorld();
    this.keeper.warm();
    this.update(0, 0, camera.position, camera.position);
    const before: [Object3D, boolean, boolean, number][] = [];
    scene.traverse((node) => {
      const count = (node as InstancedMesh).isInstancedMesh ? (node as InstancedMesh).count : 1;
      before.push([node, node.visible, node.frustumCulled, count]);
      node.visible = true;
      node.frustumCulled = false;
      if (count === 0) (node as InstancedMesh).count = 1;
    });
    renderer.render(scene, camera);
    this.mirror.warm();
    for (const [node, visible, culled, count] of before) {
      node.visible = visible;
      node.frustumCulled = culled;
      if (count === 0) (node as InstancedMesh).count = 0;
    }
  }

  switchRoom(id: number, switches: RoomSwitches): void {
    this.keeper.set(id, switches);
  }

  get onDoor() {
    return this.keeper.onDoor;
  }
  set onDoor(call: ((site: RoomSite, open: boolean) => void) | null) {
    this.keeper.onDoor = call;
  }

  waterAt(x: number, z: number): number {
    return seaHeight(x, z, light.uTime.value, this.terrain.groundAt(x, z));
  }

  prop(name: string): Object3D {
    const found = this.models.make(name) ?? this.models.node('nature', name === 'stone' ? `stone-${(this.stones++ % 5) + 1}` : name) ?? this.models.node({ gwangalli: 'shore', village: 'village', jeju: 'jeju' }[currentMap()], name);
    if (found) {
      this.models.dresser.dress(found);
      return found;
    }
    if (!this.missing.has(name)) console.warn(`소품 모델이 없습니다: ${name}`);
    this.missing.add(name);
    return new Group();
  }

  part(name: string): Object3D | null {
    return this.parts.get(name) ?? null;
  }

  light(id: string, at: Vector3, color: string, intensity: number, radius: number): void {
    this.lamps.set(id, at, color, intensity, radius);
  }

  flash(color: string, strength: number): void {
    this.flashColor.set(color);
    this.flashPower = Math.max(this.flashPower, strength);
  }

  setCarLights(vehicle: number, on: boolean, brake: number): void {
    this.garage.setLights(vehicle, on, brake);
  }

  update(dt: number, time: number, camera: Vector3, focus: Vector3): void {
    light.uTime.value = time;
    this.clock.update(dt, time);
    const view = this.engine.camera;
    view.updateMatrixWorld();
    this.ground.update(view, camera);
    this.ocean.update(camera, view);
    this.village.update(camera);
    this.bridge?.update(camera, time);
    this.city?.update(camera);
    this.keeper.update(dt, view, focus, this.guests);
    if (this.view.update(view)) {
      this.woods.update(this.view, camera);
      this.grass.update(this.view, camera, view.getWorldDirection(this.ahead));
    }
    this.bob(time);
    this.chooseDetail(camera);
    this.puff(dt, camera);
    this.lamps.update(dt, focus);
    for (const node of this.nightly) node.visible = light.uNight.value > 0.03;
    this.garage.update(focus, camera);
    this.park.update(camera);
    this.flashPower *= Math.exp(-dt * 3.2);
    light.uFlash.value.copy(this.flashColor).multiplyScalar(this.flashPower < 0.002 ? 0 : this.flashPower * 0.05);
    if (this.beacon) this.beacon.rotation.y = -time * 0.42;
    this.turbines.update(camera, time);
    this.particles.flush();
    const { children } = this.engine.scene;
    if (this.frame++ % 40 === 0 || children.length + this.group.children.length !== this.known) {
      this.known = children.length + this.group.children.length;
      this.adopt(this.engine.scene);
    }
    this.show.update(this.clock, dt);
    this.shadows?.update(focus);
    this.mirror.update();
    this.aimRays();
  }

  /** 게임이 새로 넣은 물체의 재질을 월드의 빛에 맞추고, 움직이는 물체는 그림자를 만들게 한다. */
  adopt(root: Object3D): void {
    root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Material[]) lightStandard(material, this.shadows !== null);
      if (mesh.layers.isEnabled(MOVING_LAYER) && castsShadow(mesh)) mesh.layers.enable(SHADOW_LAYER);
    });
  }

  private placeHeroes(): void {
    const { terrain } = this;
    for (const { model, spot, options, collider, shadow } of HEROES) {
      const object = this.models.make(model, options);
      if (!object) continue;
      const { x, z } = spots[spot];
      const heading = this.headings[spot];
      object.position.set(x, terrain.groundAt(x, z), z);
      object.rotation.y = heading;
      this.register(model, object);
      if (typeof collider === 'number') terrain.add({ type: 'circle', x, z, r: collider });
      else if (collider) terrain.add({ type: 'box', x, z, half: collider, angle: heading });
      const blob = shadow ? this.blob(object, ...shadow) : null;
      if (blob) this.group.add(blob);
      this.addDetailed(model, object, options, blob);
      object.traverse((node) => node.layers.enable(MOVING_LAYER));
    }
    const lens = this.parts.get('lighthouse.lens');
    if (lens) {
      lens.updateWorldMatrix(true, false);
      this.beacon = createBeacon(new Vector3().setFromMatrixPosition(lens.matrixWorld));
      this.beacon.name = 'beacon';
      this.group.add(this.beacon);
    }
    for (const post of [[-1.25, -0.72], [1.25, -0.72], [-1.25, 0.72], [1.25, 0.72]] as const) this.block('swing', 'swing', post, 0.12);
    for (const post of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]] as const) this.block('bell', 'bell', post, 0.26);
    // 종각의 기단은 앞뒤 계단으로만 오르내린다.
    for (const side of [-1, 1]) {
      this.block('bell', 'bell', [side * 3.3, 0], [0.06, 3.3]);
      for (const end of [-1, 1]) this.block('bell', 'bell', [side * 2.35, end * 3.3], [0.95, 0.06]);
    }
    this.block('lighthouse', 'lighthouse', [5, 0], [2.3, 1.7]);

    for (const name of ['boatA', 'boatB', 'boatC'] as const) {
      const boat = this.models.make('boat');
      if (!boat) break;
      boat.position.copy(this.spots[name]);
      boat.rotation.order = 'YXZ';
      this.boats.push({ object: boat, heading: this.headings[name], phase: boat.position.x });
      this.addDetailed('boat', boat);
    }
    for (const [name, x, y, z, scale, turn] of ISLETS[currentMap()]) {
      const rock = this.models.node('nature', name);
      if (!rock) continue;
      this.models.dresser.dress(rock, { offset: (name === 'islet' ? 15 : 7) * scale, sway: 0.02 });
      rock.position.set(x, y, z);
      rock.scale.multiplyScalar(scale);
      rock.rotation.y = turn;
      this.group.add(rock);
    }
  }

  /** 멀어지면 가벼운 모델(far.glb)로 두 번 바꾼다. 부품의 움직임은 가까운 모델에만 있다. */
  private addDetailed(name: string, near: Object3D, options: KitOptions = {}, blob: Object3D | null = null): void {
    this.group.add(near);
    const far = this.models.node('far', name);
    if (!far) {
      this.small.push({ near, blob });
      return;
    }
    const tiny = this.models.node('far', `${name}-tiny`) ?? far;
    for (const node of [far, tiny]) this.group.add(this.models.dresser.dress(node, options));
    let caster: Object3D | null = null;
    // 움직이는 부품이 없는 것은 그림자도 가벼운 모양이 만든다.
    if (name !== 'swing' && name !== 'boat') {
      caster = this.models.dresser.dress(this.models.node('far', name)!, options);
      caster.traverse((node) => node.layers.set(SHADOW_LAYER));
      near.traverse((node) => (node.userData.shadowless = true));
      this.group.add(caster);
    }
    this.detailed.push({ levels: [near, far, tiny], caster, blob });
  }
  /** 가까운 모습부터 먼 모습까지 */
  private readonly detailed: { levels: [Object3D, Object3D, Object3D]; caster: Object3D | null; blob: Object3D | null }[] = [];
  /** 가벼운 모습이 따로 없는 작은 것. 멀어지면 그리지 않는다. */
  private readonly small: { near: Object3D; blob: Object3D | null }[] = [];

  private chooseDetail(eye: Vector3): void {
    const { tier } = this.engine.quality;
    const reach = [30, 46, 85][tier];
    const farther = [70, 105, 190][tier];
    for (const { near, blob } of this.small) {
      near.visible = near.position.distanceTo(eye) < farther;
      if (blob) blob.visible = near.visible;
    }
    for (const { levels, caster, blob } of this.detailed) {
      const [near] = levels;
      const distance = near.position.distanceTo(eye);
      const wanted = levels[distance < reach ? 0 : distance < farther ? 1 : 2];
      for (const level of levels) {
        level.position.copy(near.position);
        level.quaternion.copy(near.quaternion);
        level.visible = level === wanted;
      }
      if (blob) blob.visible = distance < farther;
      if (!caster) continue;
      caster.position.copy(near.position).addScaledVector(light.uSunDir.value, -SHADOW_BIAS);
      caster.quaternion.copy(near.quaternion);
      caster.visible = distance < reach;
    }
  }

  /** 물체의 기둥처럼 부딪히는 자리를 추가한다. */
  private block(model: string, spot: SpotName, [lx, lz]: readonly [number, number], size: number | [number, number]): void {
    if (!this.models.has(model)) return;
    const { x, z, heading } = spots[spot];
    const at = { x: x + lx * Math.cos(heading) + lz * Math.sin(heading), z: z - lx * Math.sin(heading) + lz * Math.cos(heading) };
    this.terrain.add(typeof size === 'number' ? { type: 'circle', ...at, r: size } : { type: 'box', ...at, half: size, angle: heading });
  }

  private blob(object: Object3D, width: number, depth: number): Mesh {
    const shadow = createContactShadow(width, depth, 0.5);
    shadow.position.set(object.position.x, object.position.y + 0.03, object.position.z);
    shadow.rotation.y = object.rotation.y;
    shadow.renderOrder = 57;
    return shadow;
  }

  private register(model: string, root: Object3D): void {
    root.traverse((node) => {
      if (node.name && node !== root) this.parts.set(`${model}.${node.name}`, node);
    });
  }

  private bob(time: number): void {
    for (const { object, heading, phase } of this.boats) {
      const { x, z } = object.position;
      const c = Math.cos(heading) * 1.6;
      const s = Math.sin(heading) * 1.6;
      const front = this.waterAt(x + s, z + c);
      const back = this.waterAt(x - s, z - c);
      object.position.y = (front + back) / 2 + 0.03 * Math.sin(time * 0.9 + phase);
      object.rotation.set(Math.atan2(back - front, 3.2) * 0.8 + 0.012 * Math.sin(time * 1.1 + phase), heading + 0.03 * Math.sin(time * 0.23 + phase), 0.035 * Math.sin(time * 1.25 + phase * 2));
    }
  }

  /** 굴뚝에서 아침밥 짓는 연기가 오른다. */
  private puff(dt: number, eye: Vector3): void {
    this.puffing += dt;
    if (this.puffing < 0.45) return;
    this.puffing = 0;
    for (const at of this.village.smoke) {
      if (at.distanceToSquared(eye) > 14400 || Math.random() > 0.4) continue;
      this.particles.emit({ at, velocity: this.rise, spread: 0.12, color: '#c8c4c4', size: 0.42, life: 6, gravity: -0.35, glow: false });
    }
  }
  private puffing = 0;
  private readonly rise = new Vector3(0, 0.55, 0);

  /** 해가 화면 안이나 가장자리에 있을 때만 빛줄기를 켠다. */
  private aimRays(): void {
    const { bloom, camera } = this.engine;
    if (!bloom) return;
    const p = this.point.copy(this.clock.sunDirection).multiplyScalar(1000).add(camera.position).project(camera);
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const degrees = (this.clock.elevation * 180) / Math.PI;
    const strength = p.z < 1 ? 0.11 * Math.max(0, 1 - Math.max(0, edge - 0.9) / 0.5) * Math.max(0, Math.min(1, (degrees + 0.8) / 1.6)) : 0;
    bloom.sun.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, strength);
  }
}

/** 종각의 마루와 앞뒤 계단 */
function addPavilionFloor(land: Land): void {
  const { x, z, heading: angle } = spots.bell;
  const ground = land.groundAt(x, z);
  const step = (lz: number, half: [number, number], y: number) => land.addPlatform({ x: x + lz * Math.sin(angle), z: z + lz * Math.cos(angle), half, angle, y: ground + y, surface: 'rock' });
  step(0, [3.3, 3.3], 0.61);
  for (const side of [-1, 1]) for (const [lz, y] of [[3.55, 0.45], [3.87, 0.3], [4.19, 0.15]]) step(side * lz, [1.15, 0.18], y);
}

/** 방 안에 돋아난 풀과 돌을 치운다. */
function clearPlants(land: Land, rooms: readonly RoomSite[]): void {
  const map = new RoomMap(rooms);
  const outdoors = ([x, z]: readonly number[]) => !map.near(x, z).some((room) => contains(room, x, z, 0.6));
  land.data.shrubs = land.data.shrubs.filter(outdoors);
  if (land.data.walls) land.data.walls = land.data.walls.filter(outdoors);
  land.data.rocks = land.data.rocks.filter(outdoors);
  // 가지가 방 안으로 들어오는 나무도 치운다.
  land.data.pines = land.data.pines.filter(([x, z]) => {
    const clear = !map.near(x, z).some((room) => !room.lift && contains(room, x, z, 2.2));
    if (!clear) land.clear(x, z);
    return clear;
  });
}

/** 땅에 닿은 방의 바닥 */
function addFloors(land: Land, rooms: readonly RoomSite[]): void {
  digUnder(land.heights, WORLD_HALF * 2, WORLD_HALF, rooms.filter((room) => !room.glass));
  for (const room of rooms) {
    // 가게는 문턱까지 바닥이 이어진다.
    const front = room.glass ? 0.44 : 0;
    land.addPlatform({ ...outward(room, 0, (front - room.d) / 2), half: [room.w / 2, (front + room.d) / 2], angle: room.angle, y: room.y, surface: 'wood' });
  }
}

/** 땅 위로 올라가서 걸을 수 있는 구조물 */
function addPlatforms(land: Land, village: VillageData | null): void {
  for (const { x, z, half, angle, y, over, surface } of village?.platforms ?? []) land.addPlatform({ x, z, half, angle, surface, y: levelOf(land, { y, over }) });
}
