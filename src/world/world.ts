import { Color, Group, Mesh, Object3D, Vector3, type InstancedMesh, type Material } from 'three';
import type { Assets } from '../core/assets';
import { MOVING_LAYER, type Engine } from '../core/engine';
import { createContactShadow } from '../game/contact-shadow';
import type { WorldApi } from './api';
import { Atmosphere } from './atmosphere';
import { Hearts, Particles, Prints } from './effects';
import { createFar } from './far';
import { Ground, groundUniforms } from './ground';
import { Land } from './land';
import { pouchSpots, spots, type SpotName } from './layout';
import { LAMPS, light } from './light';
import { lightStandard, setLeafAtlas, type KitOptions } from './materials';
import { Dresser, Models } from './models';
import { Ocean, seaHeight } from './ocean';
import { Grass, Woods } from './plants';
import { createRoad } from './road';
import { LazyView } from './scatter';
import { castsShadow, DynamicShadows } from './shadows';
import { createSky } from './sky';
import { createBeacon, createLampPools, createParking, levelOf, Village, type Lamp, type VillageData } from './structures';
import { dataTexture, loadGround, loadNoise, loadWaves } from './textures';

/** 그림자 지도에 그리는 층 */
const SHADOW_LAYER = 2;

/** 정해진 자리에 하나씩 놓는 모델. offset은 지평선 지도에 자기 그림자가 찍혀 있는 물체만 준다. */
const HEROES: { model: string; spot: SpotName; options?: KitOptions; collider?: [number, number] | number; shadow?: [number, number] }[] = [
  { model: 'sculpture', spot: 'sculpture', collider: [2.6, 0.5], shadow: [6.4, 1.8] },
  { model: 'foodtruck', spot: 'foodtruck', options: { offset: 2.6 }, collider: [2.3, 1.1], shadow: [5.6, 3] },
  { model: 'swing', spot: 'swing', shadow: [3.4, 2.2] },
  { model: 'telescope', spot: 'telescope', collider: 0.32, shadow: [1.1, 1.1] },
  { model: 'lighthouse', spot: 'lighthouse', options: { offset: 3.6 }, collider: 2.9, shadow: [9, 9] },
  { model: 'bell', spot: 'bell', options: { offset: 5.6 }, shadow: [8, 8] },
];

/** 소품을 찾을 수 있는 파일. 여기에 없는 이름은 nature.glb와 village.glb에서 찾는다. */
const PROPS = ['campfire-pot', 'sky-lantern', 'sparkler', 'sparkler-basket', 'kite', 'tteokguk', 'lucky-pouch', 'letter-box', 'bench', 'lamp'];

/** 산책로와 곶, 종각 언덕의 등 */
const LAMP_SPOTS: [number, number, number][] = [
  [115.8, -92, Math.PI / 2], [115.8, -68, Math.PI / 2], [115.8, -44, Math.PI / 2], [115.8, -20, Math.PI / 2], [115.8, 26, Math.PI / 2], [115.8, 50, Math.PI / 2], [115.8, 74, Math.PI / 2],
  [340, 278, 0], [366, 276, 0], [380, 290, 0], [-196, 146, 0], [-198, 130, 0], [-172, 154, 0],
];

interface Glow extends Lamp {
  /** 제자리에 있는 등이면 true, 게임이 켜고 끄는 불빛이면 false */
  fixed: boolean;
  weight: number;
  score: number;
}

const scoreOf = (glow: Lamp, focus: Vector3): number => {
  const d = Math.max(0, glow.at.distanceTo(focus) - glow.radius * 0.3);
  return glow.power / (d * d + 6);
};

export class World implements WorldApi {
  readonly group = new Group();
  readonly spots = {} as Record<SpotName, Vector3>;
  readonly headings = {} as Record<SpotName, number>;
  readonly pouches: readonly Vector3[];
  readonly particles: Particles;
  readonly hearts: Hearts;
  readonly prints: Prints;

  private readonly parts = new Map<string, Object3D>();
  private readonly boats: { object: Object3D; heading: number; phase: number }[] = [];
  private readonly glows = new Map<string, Glow>();
  private readonly lamps: Glow[];
  private readonly wanted: Glow[] = [];
  private readonly slots: (Glow | null)[] = Array.from({ length: LAMPS }, () => null);
  private readonly view = new LazyView();
  private readonly shadows: DynamicShadows | null;
  private readonly flashColor = new Color();
  private readonly paint = new Color();
  private readonly headGlow = { value: 0.12 };
  private readonly tailGlow = { value: 0.12 };
  private readonly missing = new Set<string>();
  private beacon: Object3D | null = null;
  private flashPower = 0;
  private lightsOn = false;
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
  ) {
    const { quality } = engine;
    const pointScale = () => engine.pointScale;
    this.particles = new Particles(pointScale, quality.tier);
    this.hearts = new Hearts(pointScale);
    this.prints = new Prints();
    this.lamps = village.lamps.map((lamp) => ({ ...lamp, fixed: true, weight: 0, score: 0 }));
    this.shadows = quality.shadow > 0 ? new DynamicShadows(engine.renderer, engine.scene, quality.shadow, SHADOW_LAYER) : null;
    for (const [name, spot] of Object.entries(spots) as [SpotName, (typeof spots)[SpotName]][]) {
      const floats = name.startsWith('boat') || name === 'candleRock';
      this.spots[name] = new Vector3(spot.x, floats ? 0 : Math.max(terrain.heightAt(spot.x, spot.z), 0), spot.z);
      this.headings[name] = spot.heading;
    }
    this.pouches = pouchSpots.map(({ x, z }) => new Vector3(x, terrain.heightAt(x, z), z));
    this.group.add(
      ground.group,
      createRoad(terrain, quality.shadow > 0),
      createParking(terrain),
      createLampPools(terrain, village.lamps),
      ocean.mesh,
      createSky(clock, pointScale, quality.hdr ? 0.3 : 1),
      createFar(terrain, pointScale),
      woods.group,
      grass.group,
      village.group,
      this.prints.mesh,
      this.hearts.points,
      ...this.particles.objects,
    );
    this.placeHeroes();
    engine.scene.add(this.group);
  }

  static async load(engine: Engine, assets: Assets): Promise<World> {
    const { quality, renderer } = engine;
    const { tier } = quality;
    const anisotropy = Math.min(tier === 0 ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    const dresser = new Dresser(quality.shadow > 0, quality.antialias);
    const models = new Models(assets, dresser);
    const picture = (path: string, options: Parameters<typeof dataTexture>[1]) => assets.optional(path, async () => dataTexture(await assets.pixels(path), options));
    const [land, table, textures, noise, waves, leaf, farColor, farNormal, village] = await Promise.all([
      Land.load(assets),
      assets.buffer('world/atmosphere.bin'),
      loadGround(assets, tier === 2 ? 1024 : 512, anisotropy),
      loadNoise(assets),
      loadWaves(assets, anisotropy),
      picture('textures/leaf.webp', { mipmaps: true, srgb: true, anisotropy }),
      picture('textures/pine-far.webp', { mipmaps: true, srgb: true }),
      picture('textures/pine-far-normal.webp', { mipmaps: true }),
      assets.optional('models/village.json', () => assets.json<VillageData>('models/village.json')),
      models.load(['nature', 'village', 'coast', 'far', tier === 0 ? 'car-low' : 'car', 'boat', ...HEROES.map((hero) => hero.model), ...PROPS]),
    ]);
    groundUniforms.uGroundColor.value = textures.color;
    groundUniforms.uGroundNormal.value = textures.normal;
    light.uNoise.value = noise;
    light.uLand.value = land.landTexture;
    light.uExtra.value = land.extraTexture;
    if (leaf) setLeafAtlas(leaf);
    addPlatforms(land, village);
    if (models.has('bell')) addPavilionFloor(land);
    const clock = new Atmosphere(renderer, table, quality.sky);
    const lamps = models.has('lamp') && !village ? LAMP_SPOTS.map(([x, z, heading]) => ({ type: 'lamp', x, z, heading })) : [];
    const world = new World(
      engine,
      land,
      clock,
      models,
      new Ground(land, quality.terrain, quality.shadow > 0),
      new Ocean(land, waves, tier),
      new Woods(land, models, quality, farColor && farNormal ? { color: farColor, normal: farNormal } : null),
      new Grass(models, land, quality.grass),
      new Village(land, models, village, lamps),
    );
    world.warm();
    return world;
  }

  /** 모든 물체를 한 번 그려서 셰이더를 미리 준비한다. 돌아다니다가 새 물체가 보일 때 끊기지 않는다. */
  private warm(): void {
    const { scene, camera, renderer } = this.engine;
    camera.position.copy(this.spots.spawnA).add(this.rise);
    camera.updateMatrixWorld();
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
    for (const [node, visible, culled, count] of before) {
      node.visible = visible;
      node.frustumCulled = culled;
      if (count === 0) (node as InstancedMesh).count = 0;
    }
  }

  waterAt(x: number, z: number): number {
    return seaHeight(x, z, light.uTime.value, this.terrain.groundAt(x, z));
  }

  prop(name: string): Object3D {
    const found = this.models.make(name) ?? this.models.node('nature', name === 'stone' ? `stone-${(this.stones++ % 5) + 1}` : name) ?? this.models.node('village', name);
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
    let glow = this.glows.get(id);
    if (!glow) {
      glow = { fixed: false, at: new Vector3(), color: [1, 1, 1], power: 0, radius, weight: 0, score: 0 };
      this.glows.set(id, glow);
    }
    glow.at.copy(at);
    const { r, g, b } = this.paint.set(color);
    glow.color[0] = r;
    glow.color[1] = g;
    glow.color[2] = b;
    glow.power = intensity;
    glow.radius = radius;
  }

  flash(color: string, strength: number): void {
    this.flashColor.set(color);
    this.flashPower = Math.max(this.flashPower, strength);
  }

  setCarLights(on: boolean, brake: number): void {
    this.lightsOn = on;
    this.headGlow.value = on ? 1.6 : 0.12;
    this.tailGlow.value = (on ? 0.45 : 0.12) + brake * 1.5;
  }

  update(dt: number, time: number, camera: Vector3, focus: Vector3): void {
    light.uTime.value = time;
    this.clock.update(dt, time);
    const view = this.engine.camera;
    view.updateMatrixWorld();
    this.ground.update(view, camera);
    this.ocean.update(camera);
    this.village.update(camera);
    view.getWorldDirection(this.ahead);
    this.grass.update(camera, this.ahead);
    if (this.view.update(view)) this.woods.update(this.view, camera);
    this.bob(time);
    this.chooseDetail(camera);
    this.puff(dt, camera);
    this.chooseLamps(dt, focus);
    this.aimHeadlights();
    this.flashPower *= Math.exp(-dt * 3.2);
    light.uFlash.value.copy(this.flashColor).multiplyScalar(this.flashPower < 0.002 ? 0 : this.flashPower * 0.05);
    if (this.beacon) this.beacon.rotation.y = -time * 0.42;
    this.particles.flush();
    const { children } = this.engine.scene;
    if (this.frame++ % 40 === 0 || children.length + this.group.children.length !== this.known) {
      this.known = children.length + this.group.children.length;
      this.adopt(this.engine.scene);
    }
    this.shadows?.update(focus);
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
      if (shadow) this.group.add(this.blob(object, ...shadow));
      this.addDetailed(model, object, options);
      object.traverse((node) => node.layers.enable(MOVING_LAYER));
    }
    const lens = this.parts.get('lighthouse.lens');
    if (lens) {
      lens.updateWorldMatrix(true, false);
      this.beacon = createBeacon(new Vector3().setFromMatrixPosition(lens.matrixWorld));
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

    const car = this.models.make('car') ?? this.models.make('car-low');
    if (car) {
      car.traverse((node) => {
        if (node.name === 'headlamps') this.models.dresser.dress(node, { glow: this.headGlow });
        if (node.name === 'taillamps') this.models.dresser.dress(node, { glow: this.tailGlow });
        node.layers.set(MOVING_LAYER);
      });
      this.register('car', car);
      const body = this.parts.get('car.body') ?? car;
      body.position.copy(this.spots.car);
      body.rotation.y = this.headings.car;
      this.group.add(car);
    }
    for (const name of ['boatA', 'boatB', 'boatC'] as const) {
      const boat = this.models.make('boat');
      if (!boat) break;
      boat.position.copy(this.spots[name]);
      boat.rotation.order = 'YXZ';
      this.boats.push({ object: boat, heading: this.headings[name], phase: boat.position.x });
      this.addDetailed('boat', boat);
    }
    for (const [name, y] of [['candle-rock', 0], ['islet', -0.4]] as const) {
      const rock = this.models.node('nature', name);
      if (!rock) continue;
      this.models.dresser.dress(rock, { offset: name === 'islet' ? 15 : 7, sway: 0.02 });
      if (name === 'candle-rock') rock.position.set(spots.candleRock.x, y, spots.candleRock.z);
      else {
        rock.position.set(560, y, -96);
        rock.scale.multiplyScalar(1.5);
        rock.rotation.y = 0.5;
      }
      this.group.add(rock);
    }
  }

  /** 멀어지면 가벼운 모델(far.glb)로 바꾼다. 부품의 움직임은 가까운 모델에만 있다. */
  private addDetailed(name: string, near: Object3D, options?: KitOptions): void {
    this.group.add(near);
    const far = this.models.node('far', name);
    if (!far) return;
    this.models.dresser.dress(far, options);
    this.group.add(far);
    this.detailed.push({ near, far });
  }
  private readonly detailed: { near: Object3D; far: Object3D }[] = [];

  private chooseDetail(eye: Vector3): void {
    const reach = [38, 60, 85][this.engine.quality.tier];
    for (const { near, far } of this.detailed) {
      far.position.copy(near.position);
      far.quaternion.copy(near.quaternion);
      const distance = near.position.distanceTo(eye);
      near.visible = distance < reach;
      far.visible = !near.visible;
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

  /** 초점에서 가까운 불빛 네 개를 고른다. */
  private rankLamps(focus: Vector3, night: number): void {
    for (const glow of this.lamps) glow.score = 0;
    for (const glow of this.glows.values()) glow.score = glow.power > 0 ? scoreOf(glow, focus) * 1.5 : 0;
    if (night > 0.02) for (const lamp of this.lamps) if (lamp.at.distanceToSquared(focus) < 3600) lamp.score = scoreOf(lamp, focus) * night;
    this.wanted.length = 0;
    const consider = (glow: Glow) => {
      if (glow.score <= 0) return;
      let i = this.wanted.length;
      while (i > 0 && this.wanted[i - 1].score < glow.score) i--;
      if (i >= LAMPS) return;
      this.wanted.splice(i, 0, glow);
      if (this.wanted.length > LAMPS) this.wanted.pop();
    };
    for (const glow of this.glows.values()) consider(glow);
    for (const lamp of this.lamps) consider(lamp);
  }

  /** 고른 불빛을 셰이더에 넘긴다. 바뀔 때는 서서히 켜고 끈다. */
  private chooseLamps(dt: number, focus: Vector3): void {
    const night = light.uNight.value;
    if (this.frame % 6 === 0) this.rankLamps(focus, night);
    const step = dt * 3;
    for (let i = 0; i < LAMPS; i++) {
      let glow = this.slots[i];
      if (glow && !this.wanted.includes(glow)) {
        glow.weight = Math.max(0, glow.weight - step);
        if (glow.weight === 0) glow = this.slots[i] = null;
      }
      if (!glow) glow = this.slots[i] = this.wanted.find((next) => !this.slots.includes(next)) ?? null;
      const color = light.uLampColor.value[i];
      if (!glow) {
        color.setRGB(0, 0, 0);
        light.uLampAt.value[i].set(0, -999, 0, 1);
        continue;
      }
      if (this.wanted.includes(glow)) glow.weight = Math.min(1, glow.weight + step);
      const power = glow.power * glow.weight * (glow.fixed ? 1.15 * night : 0.07 + 0.2 * night);
      color.setRGB(glow.color[0] * power, glow.color[1] * power, glow.color[2] * power);
      light.uLampAt.value[i].set(glow.at.x, glow.at.y, glow.at.z, glow.radius);
    }
  }

  private aimHeadlights(): void {
    const body = this.parts.get('car.body');
    const at = light.uHeadAt.value;
    if (!body || !this.lightsOn) {
      at.w = 0;
      return;
    }
    body.updateWorldMatrix(true, false);
    const p = this.point.set(0, 0.62, 1.7).applyMatrix4(body.matrixWorld);
    at.set(p.x, p.y, p.z, 0.16 + 0.8 * light.uNight.value);
    light.uHeadDir.value.set(0, -0.09, 1).transformDirection(body.matrixWorld);
  }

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

/** 땅 위로 올라가서 걸을 수 있는 구조물 */
function addPlatforms(land: Land, village: VillageData | null): void {
  for (const { x, z, half, angle, y, over, surface } of village?.platforms ?? []) land.addPlatform({ x, z, half, angle, surface, y: levelOf(land, { y, over }) });
}
