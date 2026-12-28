import { DataArrayTexture, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector3, type Material, type WebGLRenderer } from 'three';
import type { Assets, Pixels } from '../core/assets';
import { REFLECT_LAYER } from '../core/engine';
import type { Quality } from '../core/quality';
import type { Collider } from './api';
import { GROUND_FLOOR, Mason, type Site } from './city-build';
import type { CityData } from './city-data';
import { createGlows } from './city-glow';
import { cityMaterial, type CityTextures } from './city-material';
import { Frame, KIND, Shell, tintOf } from './city-mesh';
import { Parts } from './city-parts';
import { Skyline } from './city-skyline';
import { Street } from './city-street';
import type { Lamp } from './lamps';
import { buildingRooms, lobbyWalls, seedOf } from './indoors/buildings';
import { digUnder, shopKey, shopRooms, shopWalls } from './indoors/rooms';
import { takePortraits } from './indoors/portraits';
import type { RoomSite } from './indoors/site';
import type { Land } from './land';
import { mapFolder, WORLD_HALF } from './layout';
import { release } from './textures';

export interface City {
  readonly plots: CityData['footprints'];
  readonly lanes: CityData['lanes'];
  group: Group;
  /** 월드의 불빛 목록(LampBoard)에 더한다. */
  lamps: Lamp[];
  /** 지형에 더하는 장애물 */
  colliders: Collider[];
  /** 가까운 곳의 자세한 모습만 켠다. eye는 카메라의 자리이다. */
  update(eye: Vector3): void;
  /** 들어갈 수 있는 가게 */
  rooms: RoomSite[];
  /** 가게의 그림을 감추고 진짜 방이 보이게 한다. */
  open(room: number, on: boolean): void;
}

export interface CityOptions {
  assets: Assets;
  land: Land;
  quality: Quality;
  renderer: WebGLRenderer;
  /** 거리 1에서 높이 1인 물체의 화소 수(engine.pointScale) */
  pointScale: () => number;
}

/** 자세한 모습을 그리는 거리(m): 해변 도로에 면한 줄과 그 뒤쪽 */
const REACH = [[50, 26], [76, 40], [105, 60]] as const;
const TILE = 256;

/** 광안리의 도시. 배치(city.json)를 읽어 건물과 거리를 짓고, 구역별로 합친다. */
export async function createCity({ assets, land, quality, renderer, pointScale }: CityOptions): Promise<City> {
  const [data, textures] = await Promise.all([assets.json<CityData>(`${mapFolder}/city.json`), loadTextures(assets, quality, renderer)]);
  const { footprints } = data;
  const parts = new Parts(data);
  const mason = new Mason(parts);
  const skyline = new Skyline(land, data);
  const groundOf = (i: number) => skyline.groundOf(i);
  const groundAt = (x: number, z: number) => land.groundAt(x, z);
  const rooms = shopRooms(data, groundOf, groundAt);
  const lobbies = new Map(data.front.flatMap(({ i, style }) => (style === 'hotel' && rooms.has(shopKey(i, 0)) ? [[i, rooms.get(shopKey(i, 0))!] as const] : [])));
  const buildings = buildingRooms(data, groundOf, groundAt, data.front.reduce((sum, { shops }) => sum + shops.length, 0) + data.mid.reduce((sum, [, , , shops]) => sum + shops.length, 0), lobbies);
  const interior = quality.tier > 0;
  const cells = data.layers.map(([, w, h]) => [w, h] as const);
  const material = cityMaterial(textures, cells, { interior, loft: parts.layer('loft') });
  const floorMaterial = cityMaterial(textures, cells, { interior: false, loft: parts.layer('loft'), ground: true });

  const bases = new Map<string, Shell>();
  const nears = new Map<string, Shell>();
  const shell = (list: Map<string, Shell>, key: string): Shell => {
    let found = list.get(key);
    if (!found) list.set(key, (found = new Shell()));
    return found;
  };
  // 해변은 북쪽에서 남쪽으로 휘어 있으므로 바다 가운데에서 본 각도로 나눈다.
  const angle = (x: number, z: number) => Math.atan2(z, 420 - x);
  const wedge = (x: number, z: number, count: number) => Math.max(0, Math.min(count - 1, Math.floor(((angle(x, z) + 0.86) / 1.5) * count)));
  const nearKey = (x: number, z: number) => {
    const back = Math.hypot(420 - x, z) >= 442;
    return `${wedge(x, z, back ? 8 : 13)}/${back ? 1 : 0}`;
  };
  const nearAt = (x: number, z: number) => shell(nears, nearKey(x, z));
  /** 집과 아파트의 문은 작은 구역으로 나누어 가까이에서만 그린다. */
  const doorsAt = (i: number) => shell(nears, `doors/${Math.floor(footprints[i][0] / 110)},${Math.floor(footprints[i][1] / 110)}/1`);

  const site = (i: number, base: Shell, near: Shell, shops: readonly string[] = []): Site => {
    const [x, z, hx, hz, a, height] = footprints[i];
    const y = skyline.groundOf(i);
    base.shade = near.shade = skyline.shadeOf(i);
    base.ground = near.ground = y;
    return { frame: new Frame(x, y, z, a), hx, hz, height, foot: Math.max(0.3, y - skyline.footOf(i) + 0.4), seed: seedOf(i), base, near, rooms: shops.map((_, k) => rooms.get(shopKey(i, k))), openings: buildings.openings.get(i) };
  };

  for (const front of data.front) {
    const [x, z] = footprints[front.i];
    mason.front(site(front.i, shell(bases, `row/${wedge(x, z, 6)}`), nearAt(x, z), front.shops), front);
  }
  for (const [i, style, floors, shops] of data.mid) {
    const [x, z] = footprints[i];
    mason.middle(site(i, shell(bases, x > 190 ? 'marine' : `row/${wedge(x, z, 6)}`), nearAt(x, z), shops), style, floors, shops);
  }
  const district = (z: number) => `town/${z < -150 ? 'north' : z > 150 ? 'south' : 'hill'}`;
  for (const [i, slab, floors, number] of data.blocks) {
    const base = shell(bases, district(footprints[i][1]));
    mason.block(site(i, base, doorsAt(i)), slab === 1, floors, number);
  }
  for (const [i, floors, low] of data.houses) {
    const base = shell(bases, `homes/${district(footprints[i][1])}`);
    mason.house(site(i, base, doorsAt(i)), floors, low === 1);
  }
  for (const [i, taper, twist, cut] of data.towers) {
    const base = shell(bases, 'marine');
    mason.sail(site(i, base, doorsAt(i)), footprints[i], taper, twist, cut);
  }
  const horizon = shell(bases, 'far');
  data.far.forEach(([x, z, hx, hz, a, height, kind], i) => mason.distant(horizon, new Frame(x, -4, z, a), hx, hz, height, kind, i + 3));

  const street = new Street(land, data, spill(data, skyline), parts, skyline, nearAt);
  const floor = new Shell();
  street.build(floor);
  street.yards((_, z) => shell(bases, `homes/${district(z)}`));

  const group = new Group();
  group.name = 'city';
  const mesh = (from: Shell, name: string, skin: Material, order: number): Mesh => {
    const made = new Mesh(from.build(), skin);
    made.name = name;
    made.renderOrder = order;
    made.matrixAutoUpdate = false;
    made.geometry.computeBoundingBox();
    group.add(made);
    return made;
  };
  const homes: Mesh[] = [];
  const built = new Map<Shell, Mesh>();
  for (const [key, from] of bases) {
    if (from.empty) continue;
    const made = mesh(from, `city/${key}`, material, 6);
    if (/^homes.*(north|south)$/.test(key)) homes.push(made);
    built.set(from, made);
  }
  const details = [...nears].filter(([, from]) => !from.empty).map(([key, from]) => ({ made: mesh(from, `city-near/${key}`, material, 4), back: key.endsWith('1') }));
  mesh(floor, 'city-floor', floorMaterial, 19);

  const glows = createGlows(parts.glows, pointScale);
  glows.layers.enable(REFLECT_LAYER);
  group.add(glows);
  for (const [key, from] of reflections(data, skyline, parts, horizon.shade)) {
    const made = mesh(from, `city-mirror/${key}`, material, 6);
    made.layers.set(REFLECT_LAYER);
  }

  const colliders: Collider[] = [...street.colliders, ...parts.solids];
  const shopsOf = new Map<number, readonly string[]>([...data.front.map(({ i, shops }) => [i, shops] as const), ...data.mid.map(([i, , , shops]) => [i, shops] as const)]);
  footprints.forEach((footprint, i) => {
    const [x, z, hx, hz, a] = footprint;
    const inside = (shopsOf.get(i) ?? []).map((_, k) => rooms.get(shopKey(i, k)));
    const lobby = buildings.openings.get(i)?.lobby;
    if (inside.some(Boolean)) colliders.push(...shopWalls(footprint, inside));
    else if (lobby) colliders.push(...lobbyWalls(footprint, lobby));
    else colliders.push({ type: 'box', x, z, half: [hx, hz], angle: a });
  });
  // 건물의 높이를 모두 잰 뒤에 땅을 고른다.
  const all = [...rooms.values(), ...buildings.rooms];
  // 비탈에 지은 집은 방으로 들어온 흙만 치운다.
  digUnder(land.heights, 1024, WORLD_HALF, all.filter((room) => !room.aloft || !room.lift));
  const { lamps } = street;
  const reach = REACH[quality.tier];
  return {
    plots: footprints,
    lanes: data.lanes,
    group,
    lamps,
    colliders,
    rooms: all,
    open(room, on) {
      const panel = mason.panels.get(room);
      const index = panel && built.get(panel.shell)?.geometry.getIndex();
      if (!panel || !index) return;
      const first = panel.quad * 4;
      const start = panel.quad * 6;
      // 넓이가 없는 삼각형은 그려지지 않는다.
      (index.array as Uint16Array).set(on ? [first, first, first, first, first, first] : [first, first + 1, first + 2, first, first + 2, first + 3], start);
      index.addUpdateRange(start, 6);
      index.needsUpdate = true;
    },
    update(eye) {
      // 해변과 산책로에서는 앞줄의 건물이 가려서 멀리 있는 낮은 집이 보이지 않는다.
      const hidden = eye.y < 13 && eye.x > 2 && eye.x < 150 && Math.abs(eye.z) < 190;
      for (const home of homes) home.visible = !hidden;
      for (const { made, back } of details) made.visible = made.geometry.boundingBox!.distanceToPoint(eye) < reach[back ? 1 : 0];
    },
  };
}

/** 가게의 불빛이 보도에 새어 나오는 자리 */
function spill(data: CityData, skyline: Skyline): Lamp[] {
  const lamps: Lamp[] = [];
  const colors: Record<string, [number, number, number]> = { seafood: [0.72, 0.94, 1], mart: [0.9, 0.98, 1], lounge: [1, 0.5, 0.85], flower: [1, 0.88, 0.72] };
  for (const { i, shops } of data.front) {
    const [x, z, hx, hz, a] = data.footprints[i];
    const frame = new Frame(x, skyline.groundOf(i), z, a);
    shops.forEach((shop, k) => {
      const at = frame.at([-hx + ((k + 0.5) * 2 * hx) / shops.length, 2.3, hz + 0.9]);
      lamps.push({ at: new Vector3(...at), color: colors[shop.split(':')[0]] ?? [1, 0.74, 0.44], power: 2, radius: 9 });
    });
  }
  // 골목의 가게는 건물마다 하나씩
  for (const [i, , , shops] of data.mid) {
    if (shops.length === 0) continue;
    const [x, z, , hz, a] = data.footprints[i];
    const at = new Frame(x, skyline.groundOf(i), z, a).at([0, 2.5, hz + 1.2]);
    lamps.push({ at: new Vector3(...at), color: colors[shops[0].split(':')[0]] ?? [1, 0.74, 0.44], power: 2, radius: 11 });
  }
  return lamps;
}

/** 물에 비칠 때 쓰는 가벼운 모습: 창문의 불빛만 있는 상자 */
function reflections(data: CityData, skyline: Skyline, parts: Parts, shade: Shell['shade']): Map<string, Shell> {
  const out = new Map<string, Shell>();
  const box = (key: string, name: string, frame: Frame, hx: number, hz: number, from: number, height: number, lit: number, seed: number) => {
    let shell = out.get(key);
    if (!shell) out.set(key, (shell = new Shell()));
    shell.shade = shade;
    shell.ground = frame.y - 30;
    const [w, h] = parts.cell(name);
    const c: [number, number][] = [[-hx, hz], [hx, hz], [hx, -hz], [-hx, -hz]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [c[i], c[(i + 1) % 4]];
      const n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / w));
      shell.quad(frame, [a[0], from, a[1]], [b[0], from, b[1]], [b[0], height, b[1]], [a[0], height, a[1]], [0, 0, n, Math.round((height - from) / h)], { kind: KIND.wall, a: parts.layer(name), b: seed & 255, tint: tintOf('#cfcdc6'), e: lit });
    }
  };
  const add = (i: number, name: string, lit: number, from = 0) => {
    const [x, z, hx, hz, a, height] = data.footprints[i];
    box(z < -230 ? 'north' : z > 215 ? 'south' : 'beach', name, new Frame(x, skyline.groundOf(i), z, a), hx, hz, from, height, lit, i * 13 + 10);
  };
  for (const { i } of data.front) add(i, 'hotel', 0.6);
  for (const [i, , floors] of data.mid) if (floors > 7) add(i, 'ribbon', 0.45, GROUND_FLOOR);
  for (const [i] of data.blocks) add(i, 'veranda', 0.5);
  for (const [i] of data.towers) add(i, 'fin', 0.42);
  data.far.forEach(([x, z, hx, hz, a, height], i) => box(z < 0 ? 'north' : 'south', 'veranda', new Frame(x, -4, z, a), hx, hz, 0, height, 0.46, i));
  return out;
}

async function loadTextures(assets: Assets, quality: Quality, renderer: WebGLRenderer): Promise<CityTextures> {
  const half = quality.tier === 0;
  const size = half ? TILE / 2 : TILE;
  const sheet = (name: string): Promise<Pixels> => assets.pixels(`textures/city-${name}.webp`);
  const [color, relief, mask, glyph] = await Promise.all(['wall-color', 'wall-relief', 'wall-mask', 'glyph'].map(sheet));
  const columns = color.width / TILE;
  const layers = columns * (color.height / TILE);
  const a = new Uint8Array(size * size * 4 * layers);
  const b = new Uint8Array(size * size * 4 * layers);
  const step = TILE / size;
  const [c, d, m] = [color.data, relief.data, mask.data];
  for (let layer = 0; layer < layers; layer++) {
    const x0 = (layer % columns) * TILE;
    const y0 = Math.floor(layer / columns) * TILE;
    for (let y = 0; y < size; y++) {
      // 그림은 위에서 아래로, 텍스처의 v는 아래에서 위로 센다.
      let o = (layer * size + size - 1 - y) * size * 4;
      let i = ((y0 + y * step) * color.width + x0) * 4;
      for (let x = 0; x < size; x++, o += 4, i += 4 * step) {
        a[o] = c[i];
        a[o + 1] = c[i + 1];
        a[o + 2] = c[i + 2];
        a[o + 3] = m[i];
        b[o] = d[i];
        b[o + 1] = d[i + 1];
        b[o + 2] = d[i + 2];
        // 유리에서는 불이 켜지는 창인지, 벽에서는 건물 색을 입히는 정도이다.
        b[o + 3] = m[i] > 127 ? m[i + 2] : m[i + 1];
      }
    }
  }
  const array = (data: Uint8Array<ArrayBuffer>, srgb: boolean): DataArrayTexture => {
    const texture = new DataArrayTexture(data, size, size, layers);
    texture.format = RGBAFormat;
    texture.type = UnsignedByteType;
    texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = quality.tier === 2 ? 4 : 2;
    texture.needsUpdate = true;
    return release(texture);
  };
  return { color: array(a, true), relief: array(b, false), room: takePortraits(renderer, quality.tier), glyph: glyphTexture(glyph) };
}

function glyphTexture({ width, height, data }: Pixels): DataTexture {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4];
  const texture = new DataTexture(out, width, height, RedFormat, UnsignedByteType);
  texture.unpackAlignment = 1;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return release(texture);
}
