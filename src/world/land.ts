import { DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RedFormat, RGBAFormat, Vector3, type Texture } from 'three';
import type { Assets, Pixels } from '../core/assets';
import type { Collider, Surface, Terrain } from './api';
import { map, mapFolder, ROAD_HALF_WIDTH, WORLD_HALF } from './layout';
import { dataTexture, release } from './textures';

const N = 1024;

/** scripts/world/build-terrain.mjs가 만드는 자료 */
export interface LandData {
  min: number;
  range: number;
  /** 도로 중심선 [x, z, 높이, 옆으로 기운 정도] */
  road: [number, number, number, number][];
  /** 개울을 건너는 작은 돌다리의 자리 */
  bridge?: { x: number; z: number };
  /** [x, z, 종류, 방향, 크기] */
  pines: Placement[];
  rocks: Placement[];
  shrubs: Placement[];
  colliders: (['c', number, number, number] | ['b', number, number, number, number, number])[];
  /** 밭담 한 토막 */
  walls?: Placement[];
  /** 사람이 심은 나무 */
  plants?: Record<'tangerine' | 'camellia' | 'palm', Placement[]>;
}
export type Placement = [number, number, number, number, number];

/** 땅 위에 놓인 걸을 수 있는 판(부두, 다리, 산책로). angle은 y축으로 돌린 각도이다. */
export interface Platform {
  x: number;
  z: number;
  half: [number, number];
  angle: number;
  y: number;
  surface: Surface;
}

const CELL = 8;
const CELLS = Math.ceil((WORLD_HALF * 2) / CELL);
/** 이보다 깊은 물에는 들어갈 수 없다. */
const WADE = -0.32;

/** 지형의 높이와 재질, 장애물을 알려 준다. */
export class Land implements Terrain {
  /** 1 m 격자의 높이. 정점 셰이더가 texelFetch로 읽는다. */
  readonly heightTexture: DataTexture;
  /** [법선 x, 법선 z, 높이, 주변광 차폐] */
  readonly landTexture: DataTexture;
  readonly maskTexture: Texture;
  readonly extraTexture: Texture;

  private readonly grid: (Collider[] | undefined)[] = [];
  private readonly platforms: (Platform[] | undefined)[] = [];
  private readonly roadGrid = new Map<number, number[]>();
  /** 도로의 점마다, 바다를 건너는 큰 다리 위이면 1 */
  private readonly onDeck: Uint8Array;

  private constructor(
    readonly heights: Float32Array,
    ao: Pixels,
    private readonly masks: Pixels,
    private readonly extra: Pixels,
    readonly data: LandData,
  ) {
    this.heightTexture = new DataTexture(heights, N, N, RedFormat, FloatType);
    this.heightTexture.minFilter = NearestFilter;
    this.heightTexture.magFilter = NearestFilter;
    this.heightTexture.needsUpdate = true;
    this.landTexture = new DataTexture(packLand(heights, ao), N, N, RGBAFormat, HalfFloatType);
    this.landTexture.minFilter = LinearFilter;
    this.landTexture.magFilter = LinearFilter;
    this.landTexture.needsUpdate = true;
    release(this.landTexture);
    this.maskTexture = dataTexture(masks, { mipmaps: true });
    this.extraTexture = dataTexture(extra, { mipmaps: true });
    for (const [type, x, z, a, b = 0, angle = 0] of data.colliders) this.add(type === 'c' ? { type: 'circle', x, z, r: a } : { type: 'box', x, z, half: [a, b], angle });
    this.onDeck = Uint8Array.from(data.road, ([x, z]) => (map.bridge && Math.abs(x - map.bridge.x) < 40 && z > map.bridge.landings[0] && z < map.bridge.landings[1] ? 1 : 0));
    data.road.forEach(([x, z], i) => {
      const key = cellOf(x, z);
      const list = this.roadGrid.get(key);
      if (list) list.push(i);
      else this.roadGrid.set(key, [i]);
    });
  }

  static async load(assets: Assets): Promise<Land> {
    const [packed, ao, masks, extra, data] = await Promise.all([
      assets.buffer(`${mapFolder}/height.bin`),
      assets.pixels(`${mapFolder}/ao.webp`),
      assets.pixels(`${mapFolder}/masks.webp`),
      assets.pixels(`${mapFolder}/extra.webp`),
      assets.json<LandData>(`${mapFolder}/world.json`),
    ]);
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return new Land(decodeHeights(bytes, data.min, data.range), ao, masks, extra, data);
  }

  /** 지형만의 높이. 부두나 다리는 넣지 않는다. */
  groundAt(x: number, z: number): number {
    const fx = Math.max(0, Math.min(N - 1.001, x + WORLD_HALF));
    const fz = Math.max(0, Math.min(N - 1.001, z + WORLD_HALF));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    const i = iz * N + ix;
    const h = this.heights;
    // 그려지는 삼각형과 똑같이 나눈다.
    return u + v < 1 ? h[i] + (h[i + 1] - h[i]) * u + (h[i + N] - h[i]) * v : h[i + N + 1] + (h[i + N] - h[i + N + 1]) * (1 - u) + (h[i + 1] - h[i + N + 1]) * (1 - v);
  }

  floor = 0;
  storey: Terrain['storey'] = () => null;

  heightAt(x: number, z: number, floor = this.floor): number {
    const above = floor ? this.storey(floor, x, z) : null;
    if (above !== null) return above;
    const platform = this.platformAt(x, z);
    const ground = this.groundAt(x, z);
    const road = this.roadSurface(x, z);
    return Math.max(ground, platform?.y ?? -Infinity, road ?? -Infinity);
  }

  normalAt(x: number, z: number, target: Vector3): Vector3 {
    if (this.floor) return target.set(0, 1, 0);
    const e = 0.7;
    return target.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  surfaceAt(x: number, z: number): Surface {
    if (this.floor && this.storey(this.floor, x, z) !== null) return 'wood';
    const ground = this.groundAt(x, z);
    const platform = this.platformAt(x, z);
    if (platform && platform.y >= ground) return platform.surface;
    if (this.roadAt(x, z) > 0.5) return 'road';
    if (this.deckAt(x, z)) return 'road';
    if (ground < -0.08) return 'water';
    const [sand, rock, snow] = sample(this.masks, x, z);
    if (sand > 0.55 && rock > 0.55) return 'road';
    if (rock > 0.5) return 'rock';
    if (sand > 0.5 && snow > 0.5) return 'grass';
    if (snow > 0.45) return 'snow';
    if (sand > 0.5) return ground < 0.5 ? 'wet' : 'sand';
    return 'grass';
  }

  /** 풀이 자라는 정도. 0.52까지는 마른 풀밭이고, 그보다 크면 갈대밭이다. */
  meadowAt(x: number, z: number): number {
    return sample(this.extra, x, z)[2];
  }

  /** 땅에 칠한 비율 [모래, 바위, 눈] */
  masksAt(x: number, z: number): [number, number, number] {
    return sample(this.masks, x, z);
  }

  roadAt(x: number, z: number): number {
    const near = this.nearestRoad(x, z);
    return near ? Math.max(0, Math.min(1, ROAD_HALF_WIDTH + 1.4 - near.distance)) : 0;
  }

  resolve(position: Vector3, radius: number): boolean {
    let hit = false;
    const edge = WORLD_HALF - 14;
    if (Math.abs(position.x) > edge || Math.abs(position.z) > edge) {
      position.x = Math.max(-edge, Math.min(edge, position.x));
      position.z = Math.max(-edge, Math.min(edge, position.z));
      hit = true;
    }
    // 다리 위에서는 저 아래 물가의 바위나 나무에 걸리지 않는다.
    const aloft = this.deckAt(position.x, position.z) && this.heightAt(position.x, position.z) - this.groundAt(position.x, position.z) > 2;
    for (let pass = 0; pass < 2 && !aloft; pass++) {
      const x0 = cell(position.x - radius - 3);
      const x1 = cell(position.x + radius + 3);
      const z0 = cell(position.z - radius - 3);
      const z1 = cell(position.z + radius + 3);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          for (const collider of this.grid[cz * CELLS + cx] ?? []) if ((collider.floor ?? 0) === this.floor) hit = pushOut(collider, position, radius) || hit;
        }
      }
    }
    if (this.floor) return hit;
    hit = this.keepOnDeck(position, radius) || hit;
    // 깊은 물이면 얕아지는 쪽으로 민다.
    for (let i = 0; i < 6 && this.heightAt(position.x, position.z) < WADE; i++) {
      const gx = this.groundAt(position.x + 1.5, position.z) - this.groundAt(position.x - 1.5, position.z);
      const gz = this.groundAt(position.x, position.z + 1.5) - this.groundAt(position.x, position.z - 1.5);
      const length = Math.hypot(gx, gz);
      if (length < 1e-4) {
        position.x -= 0.4;
      } else {
        const step = Math.max(0.05, Math.min(0.6, ((WADE - this.heightAt(position.x, position.z)) / length) * 3));
        position.x += (gx / length) * step;
        position.z += (gz / length) * step;
      }
      hit = true;
    }
    return hit;
  }

  clearance(from: Vector3, to: Vector3, radius: number): number {
    const length = from.distanceTo(to);
    const steps = Math.max(2, Math.ceil(length / 0.35));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      const z = from.z + (to.z - from.z) * t;
      if (y < this.heightAt(x, z) + radius || this.blocked(x, y, z, radius)) return Math.max(0, (i - 1) / steps);
    }
    return 1;
  }

  add(collider: Collider): void {
    const reach = collider.type === 'circle' ? collider.r : Math.hypot(...collider.half);
    for (let cz = cell(collider.z - reach); cz <= cell(collider.z + reach); cz++) {
      for (let cx = cell(collider.x - reach); cx <= cell(collider.x + reach); cx++) (this.grid[cz * CELLS + cx] ??= []).push(collider);
    }
  }

  /** (x, z)에 선 나무나 돌의 장애물을 치운다. */
  clear(x: number, z: number): void {
    const key = cell(z) * CELLS + cell(x);
    for (const at of [key - CELLS - 1, key - CELLS, key - CELLS + 1, key - 1, key, key + 1, key + CELLS - 1, key + CELLS, key + CELLS + 1]) {
      const list = this.grid[at];
      if (list) this.grid[at] = list.filter((c) => c.type !== 'circle' || Math.hypot(c.x - x, c.z - z) > 0.1);
    }
  }

  addPlatform(platform: Platform): void {
    const reach = Math.hypot(...platform.half);
    for (let cz = cell(platform.z - reach); cz <= cell(platform.z + reach); cz++) {
      for (let cx = cell(platform.x - reach); cx <= cell(platform.x + reach); cx++) (this.platforms[cz * CELLS + cx] ??= []).push(platform);
    }
  }

  private platformAt(x: number, z: number): Platform | null {
    let best: Platform | null = null;
    for (const p of this.platforms[cell(z) * CELLS + cell(x)] ?? []) {
      const dx = x - p.x;
      const dz = z - p.z;
      const c = Math.cos(p.angle);
      const s = Math.sin(p.angle);
      if (Math.abs(dx * c - dz * s) <= p.half[0] && Math.abs(dx * s + dz * c) <= p.half[1] && (!best || p.y > best.y)) best = p;
    }
    return best;
  }

  /** 카메라가 큰 장애물 안으로 들어가는지 본다. 가는 나무나 기둥은 무시한다. */
  private blocked(x: number, y: number, z: number, radius: number): boolean {
    if (this.floor) return false;
    for (const c of this.grid[cell(z) * CELLS + cell(x)] ?? []) {
      if (c.for === 'body' || c.floor) continue;
      if (c.type === 'circle') {
        if (c.r > 0.9 && Math.hypot(x - c.x, z - c.z) < c.r + radius && y < this.groundAt(c.x, c.z) + c.r * 1.6) return true;
        continue;
      }
      if (Math.min(...c.half) < 0.8) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const cos = Math.cos(c.angle);
      const sin = Math.sin(c.angle);
      if (Math.abs(dx * cos - dz * sin) < c.half[0] + radius && Math.abs(dx * sin + dz * cos) < c.half[1] + radius && y < this.groundAt(c.x, c.z) + 6) return true;
    }
    return false;
  }

  /** 도로 면의 높이. 도로 밖이면 null이다. */
  private roadSurface(x: number, z: number): number | null {
    const near = this.nearestRoad(x, z);
    if (!near) return null;
    const { road } = this.data;
    const reach = this.onDeck[near.index] && map.bridge ? map.bridge.halfWidth + 0.7 : ROAD_HALF_WIDTH + 0.5;
    if (near.distance > reach) return null;
    const a = road[near.index];
    const b = road[(near.index + 1) % road.length];
    return a[2] + (b[2] - a[2]) * near.t + near.side * (a[3] + (b[3] - a[3]) * near.t);
  }

  /** 다리의 상판 위인지 여부 */
  private deckAt(x: number, z: number): boolean {
    if (!map.bridge || Math.abs(x - map.bridge.x) > 40) return false;
    const near = this.nearestRoad(x, z);
    return near !== null && this.onDeck[near.index] === 1 && near.distance < map.bridge.halfWidth + 0.7;
  }

  /** 다리 위에 있으면 난간 안쪽으로 밀어 넣는다. */
  private keepOnDeck(position: Vector3, radius: number): boolean {
    if (!map.bridge || Math.abs(position.x - map.bridge.x) > 40) return false;
    const near = this.nearestRoad(position.x, position.z);
    if (!near || !this.onDeck[near.index]) return false;
    const inside = map.bridge.halfWidth - 0.15;
    // 다리 끝의 땅에서 다가온 사람은 난간 바깥에 그대로 둔다.
    if (near.distance > inside + 0.6 || near.distance <= inside - radius) return false;
    const { road } = this.data;
    const a = road[near.index];
    const b = road[(near.index + 1) % road.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const back = (near.distance - Math.max(0, inside - radius)) * Math.sign(near.side);
    // side가 양수이면 점은 (-ez, ex) 쪽에 있다.
    position.x += ((b[1] - a[1]) / length) * back;
    position.z -= ((b[0] - a[0]) / length) * back;
    return true;
  }

  private nearestRoad(x: number, z: number): { index: number; t: number; distance: number; side: number } | null {
    const { road } = this.data;
    let best = 36;
    let found = -1;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const i of this.roadGrid.get((cell(z) + dz) * CELLS + cell(x) + dx) ?? []) {
          const d = (road[i][0] - x) ** 2 + (road[i][1] - z) ** 2;
          if (d < best) {
            best = d;
            found = i;
          }
        }
      }
    }
    if (found < 0) return null;
    let result: { index: number; t: number; distance: number; side: number } | null = null;
    for (const i of [(found - 1 + road.length) % road.length, found]) {
      const a = road[i];
      const b = road[(i + 1) % road.length];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const length = ex * ex + ez * ez;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / length));
      const px = x - a[0] - ex * t;
      const pz = z - a[1] - ez * t;
      const distance = Math.hypot(px, pz);
      if (!result || distance < result.distance) result = { index: i, t, distance, side: (px * -ez + pz * ex) / Math.sqrt(length) };
    }
    return result;
  }
}

const cell = (v: number): number => Math.max(0, Math.min(CELLS - 1, Math.floor((v + WORLD_HALF) / CELL)));
const cellOf = (x: number, z: number): number => cell(z) * CELLS + cell(x);

function pushOut(c: Collider, position: Vector3, radius: number): boolean {
  if (c.for === 'camera' || c.ajar) return false;
  const dx = position.x - c.x;
  const dz = position.z - c.z;
  if (c.type === 'circle') {
    const reach = c.r + radius;
    const d = Math.hypot(dx, dz);
    if (d >= reach) return false;
    const k = d > 1e-5 ? reach / d : 0;
    position.x = d > 1e-5 ? c.x + dx * k : c.x + reach;
    position.z = c.z + dz * k;
    return true;
  }
  const cos = Math.cos(c.angle);
  const sin = Math.sin(c.angle);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const nx = Math.max(-c.half[0], Math.min(c.half[0], lx));
  const nz = Math.max(-c.half[1], Math.min(c.half[1], lz));
  let ox = lx - nx;
  let oz = lz - nz;
  const d = Math.hypot(ox, oz);
  if (d >= radius) return false;
  let px: number;
  let pz: number;
  if (d > 1e-5) {
    px = nx + (ox / d) * radius;
    pz = nz + (oz / d) * radius;
  } else {
    // 상자 안에 들어와 있으면 가까운 면으로 내보낸다.
    ox = c.half[0] - Math.abs(lx);
    oz = c.half[1] - Math.abs(lz);
    px = ox < oz ? Math.sign(lx || 1) * (c.half[0] + radius) : lx;
    pz = ox < oz ? lz : Math.sign(lz || 1) * (c.half[1] + radius);
  }
  position.x = c.x + px * cos + pz * sin;
  position.z = c.z - px * sin + pz * cos;
  return true;
}

function sample({ width, height, data }: Pixels, x: number, z: number): [number, number, number] {
  const ix = Math.max(0, Math.min(width - 1, Math.round(((x + WORLD_HALF) / N) * width)));
  const iz = Math.max(0, Math.min(height - 1, Math.round(((z + WORLD_HALF) / N) * height)));
  const i = (iz * width + ix) * 4;
  return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
}

function decodeHeights(bytes: Uint8Array, min: number, range: number): Float32Array<ArrayBuffer> {
  const count = N * N;
  const q = new Uint16Array(count);
  const heights = new Float32Array(count);
  const scale = range / 65535;
  for (let i = 0; i < count; i++) {
    const x = i % N;
    const first = i < N;
    const a = x > 0 ? q[i - 1] : first ? 0 : q[i - N];
    const b = first ? a : q[i - N];
    const c = x > 0 && !first ? q[i - N - 1] : b;
    const p = Math.max(0, Math.min(65535, a + b - c));
    const e = bytes[i] | (bytes[count + i] << 8);
    q[i] = p + ((e >>> 1) ^ -(e & 1));
    heights[i] = q[i] * scale + min;
  }
  return heights;
}

function packLand(h: Float32Array, ao: Pixels): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(N * N * 4);
  const half = DataUtils.toHalfFloat;
  const aoHalf = Uint16Array.from({ length: 256 }, (_, i) => half(i / 255));
  for (let z = 0; z < N; z++) {
    const up = Math.max(0, z - 1) * N;
    const down = Math.min(N - 1, z + 1) * N;
    const row = Math.min(ao.height - 1, (z * ao.height) >> 10) * ao.width;
    for (let x = 0; x < N; x++) {
      const i = z * N + x;
      const nx = h[z * N + Math.max(0, x - 1)] - h[z * N + Math.min(N - 1, x + 1)];
      const nz = h[up + x] - h[down + x];
      const k = 1 / Math.sqrt(nx * nx + 4 + nz * nz);
      out[i * 4] = half(nx * k);
      out[i * 4 + 1] = half(nz * k);
      out[i * 4 + 2] = half(h[i]);
      out[i * 4 + 3] = aoHalf[ao.data[(row + ((x * ao.width) >> 10)) * 4]];
    }
  }
  return out;
}
