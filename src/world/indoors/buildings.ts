import type { Collider } from '../api';
import { seeded, type CityData } from '../city-data';
import { CABIN, inward, outward, wallsOf, type Lift, type Opening, type RoomKind, type RoomSite } from './site';

/**
 * 아파트, 빌라, 낮은 집, 유리 탑, 호텔의 위층. 바깥 벽을 짓는 city-build.ts와 같은 숫자를 써서,
 * 방의 창은 바깥에서 보이는 창과 같은 자리에 있고 문은 벽에 그린 문 뒤에 있다.
 */

/** 벽 무늬 한 칸에서 유리가 있는 자리(m) */
export const GLASS = {
  punch: [0.8, 1.01, 2.5, 2.4],
  brick: [0.85, 1.01, 2.55, 2.34],
  veranda: [0.25, 1.08, 4.35, 2.5],
  hotel: [0.45, 0.25, 3.15, 2.56],
} as const satisfies Record<string, Opening>;
export type GlassWall = keyof typeof GLASS;

type GroundAt = (x: number, z: number) => number;
type Footprint = CityData['footprints'][number];

/** 바깥 벽과 방의 안쪽 벽 사이의 두께 */
const SKIN = 0.2;
const FLOOR = 0.06;
/** 유리로 된 현관 로비는 앞벽에서 이만큼 들어가 있다. 가게와 같다. */
export const RECESS = 0.42;
/** 유리 탑의 로비는 앞으로 나와 있다. */
export const PORTAL = 0.5;
export const LOBBY_H = 3.1;
/** 아파트의 1층과 빌라의 주차장 높이 */
export const BLOCK_BASE = 3.2;
export const VILLA_BASE = 2.7;
const TRIMS = ['#5a4634', '#2f4a4a', '#6a3b34', '#3a4656', '#4a5a3c'] as const;

/** 바깥 벽에 그리는 문 */
export interface Doorway {
  x: number;
  trim: string;
}

/** 바깥 벽을 지을 때 알아야 하는 것 */
export interface Openings {
  door?: Doorway;
  /** 유리로 된 현관 로비 */
  lobby?: RoomSite;
  /** 유리 탑의 전망대 */
  sky?: RoomSite;
}

export interface BuildingRooms {
  rooms: RoomSite[];
  /** 건물(footprints의 순서)마다 */
  openings: Map<number, Openings>;
}

/** 길이 length인 벽을 무늬 name으로 채울 때의 칸 수(city-parts.ts의 wall과 같다) */
const baysOf = (length: number, cell: number): number => Math.max(1, Math.round(length / cell));

interface Storey {
  name: GlassWall;
  /** 무늬 한 칸의 크기 */
  cell: readonly [number, number];
  /** 벽의 폭, 첫 층의 바닥, 한 층의 높이 */
  wide: number;
  base: number;
  step: number;
}

/** 벽의 from번째 칸부터 count칸의 창. x는 벽의 가운데에서 잰다. */
export function glassOf({ name, cell, wide, step }: Storey, from: number, count: number): Opening[] {
  const bays = baysOf(wide, cell[0]);
  const bay = wide / bays;
  const [x0, y0, x1, y1] = GLASS[name];
  const [u, v] = [bay / cell[0], step / cell[1]];
  return Array.from({ length: count }, (_, i) => {
    const left = -wide / 2 + (from + i) * bay;
    return [left + x0 * u, y0 * v, left + x1 * u, y1 * v] as const;
  });
}

/** x를 품으면서 가장 넓은 폭이 most를 넘지 않는 칸들 [첫 칸, 칸 수] */
function span(wide: number, cell: number, x: number, most: number): [number, number] {
  const bays = baysOf(wide, cell);
  const bay = wide / bays;
  const count = Math.max(1, Math.min(bays, Math.floor(most / bay + 0.01)));
  const middle = (x + wide / 2) / bay;
  return [Math.max(0, Math.min(bays - count, Math.round(middle - count / 2))), count];
}

export function buildingRooms(data: CityData, groundOf: (i: number) => number, groundAt: GroundAt, firstId: number, hotels: ReadonlyMap<number, RoomSite>): BuildingRooms {
  const rooms: RoomSite[] = [];
  const openings = new Map<number, Openings>();
  let next = firstId;
  const cellOf = (name: string): readonly [number, number] => {
    const layer = data.layers.find(([key]) => key === name)!;
    return [layer[1], layer[2]];
  };
  const add = (site: Omit<RoomSite, 'id' | 'seed' | 'angle' | 'x' | 'z'>, [x, z, , , angle]: Footprint, lx: number, lz: number): RoomSite => {
    const id = next++;
    const made: RoomSite = { ...site, ...outward({ x, z, angle }, lx, lz), id, angle, seed: id * 31 + 7 };
    rooms.push(made);
    return made;
  };

  /** 벽의 창에 맞춘 위층의 방. 앞벽은 건물 앞에서 front(m)에 있다. */
  const home = (foot: Footprint, kind: RoomKind, name: string, wall: Storey, storey: number, at: { x: number; front: number; d: number; most: number; y: number; trim: string }): RoomSite => {
    const [from, count] = span(wall.wide, wall.cell[0], at.x, at.most);
    const bay = wall.wide / baysOf(wall.wide, wall.cell[0]);
    const [left, right] = [Math.max(-wall.wide / 2 + from * bay, -wall.wide / 2 + SKIN), Math.min(-wall.wide / 2 + (from + count) * bay, wall.wide / 2 - SKIN)];
    const mid = (left + right) / 2;
    const y = wall.base + storey * wall.step + FLOOR;
    const h = Math.min(2.7, wall.step - 0.26);
    const windows = glassOf(wall, from, count).map(([a, b, c, d]) => [Math.max(a, left + 0.05) - mid, b - FLOOR, Math.min(c, right - 0.05) - mid, Math.min(d - FLOOR, h - 0.05)] as const);
    return add({ kind, name, y: at.y + y, w: right - left, d: at.d, h, door: { x: at.x - mid, w: 0.95 }, glass: false, windows, trim: at.trim, aloft: true }, foot, mid, at.front - SKIN);
  };

  /** 승강기 칸과 멈추는 층들. 문은 건물의 좌표 (lx, lz)에 있다. */
  const lift = (foot: Footprint, lx: number, lz: number, y: number, stops: Lift['stops']): Lift => {
    const cabin = add({ kind: 'cabin', name: '승강기', y, w: CABIN.w, d: CABIN.d, h: CABIN.h, door: { x: 0, w: CABIN.door }, glass: false, windows: [], trim: '#b9a98a', aloft: true }, foot, lx, lz);
    const made: Lift = { cabin, stops, at: 0, open: 1, rise: 0 };
    for (const { site } of [{ site: cabin }, ...stops]) site.lift = made;
    return made;
  };

  /** 길에서 걸어 들어갈 수 있는 로비인지 여부. 턱이 높으면 버튼으로 들어간다. */
  const level = (site: RoomSite): boolean => {
    const step = outward(site, site.door.x, RECESS + 0.6);
    return Math.abs(groundAt(step.x, step.z) - site.y) < 0.5;
  };
  const lobbyOf = (foot: Footprint, kind: RoomKind, name: string, w: number, d: number, front: number, y: number, trim: string): RoomSite => {
    const site = add({ kind, name, y: y + 0.1, w, d, h: LOBBY_H, door: { x: 0, w: 1.5 }, glass: true, windows: [[-w / 2, 0.22, w / 2, 3.02]], trim }, foot, 0, front);
    if (!level(site)) Object.assign(site, { aloft: true, gate: { ...outward(site, 0, 0.9), y: y + 0.1, angle: site.angle } });
    return site;
  };

  data.blocks.forEach(([i, slab, floors, number]) => {
    const foot = data.footprints[i];
    const [, , hx, hz, , height] = foot;
    const y = groundOf(i);
    const step = (height - BLOCK_BASE) / floors;
    const wide = slab ? 2 * hx : 1.12 * hx;
    const lobby = lobbyOf(foot, 'lobby', `${number}동`, 6.2, 5.4, hz - RECESS, y, '#3c4650');
    const shaft = hz - RECESS - 5.4;
    const wall: Storey = { name: 'veranda', cell: cellOf('veranda'), wide, base: BLOCK_BASE, step };
    const homes = [Math.round(floors * 0.4), floors - 1].map((storey) => ({
      site: home(foot, 'flat', `${number}동 ${storey + 2}층 집`, wall, storey, { x: 0, front: hz, d: 5.4 + RECESS - SKIN, most: 9.6, y, trim: TRIMS[number % TRIMS.length] }),
      label: `${storey + 2}층`,
    }));
    const half = slab ? Math.min(6, hx * 0.5 - 3.6) : 0.56 * hx - 0.3;
    const roof = add({ kind: 'deck', name: `${number}동 옥상 정원`, y: y + height + (slab ? 1.25 : 1.6), w: half * 2, d: slab ? 2 * hz - 0.4 : 5.4 + RECESS - 0.2, h: 3, door: { x: 0, w: 1 }, glass: false, windows: [], trim: '#8a6a48', aloft: true, open: true }, foot, 0, hz - 0.2);
    lift(foot, 0, shaft, y + 0.1, [{ site: lobby, label: '1층 현관' }, ...homes, { site: roof, label: '옥상 정원' }]);
    openings.set(i, { lobby });
  });

  data.towers.forEach(([i, taper, twist, cut]) => {
    const foot = data.footprints[i];
    const [, , hx, hz, , height] = foot;
    const y = groundOf(i);
    const front = sailFront(hz) + PORTAL;
    const lobby = lobbyOf(foot, 'atrium', '전망대 로비', Math.min(7.4, 0.6 * hx - 0.3), 6, front, y, '#2b3036');
    const floor = height - cut - 5;
    // 유리벽은 바깥 유리의 바로 안쪽을 따라 돈다.
    const round = Array.from({ length: SAIL_SIDES }, (_, k) => sailAt(foot, taper, twist, cut, k, floor + 1.4)).map(([px, pz]) => {
      const l = Math.hypot(px, pz);
      return [px * (1 - 0.45 / l), pz * (1 - 0.45 / l)] as const;
    });
    const [x0, x1] = [Math.min(...round.map((p) => p[0])), Math.max(...round.map((p) => p[0]))];
    const [z0, z1] = [Math.min(...round.map((p) => p[1])), Math.max(...round.map((p) => p[1]))];
    const mid = (x0 + x1) / 2;
    const w = x1 - x0;
    const sky = add({ kind: 'sky', name: '전망대', y: y + floor, w, d: z1 - z0, h: 3.4, door: { x: -mid, w: 1.2 }, glass: false, windows: [], trim: '#3a3f46', aloft: true, outline: round.map(([px, pz]) => [px - mid, pz - z1] as const) }, foot, mid, z1);
    lift(foot, 0, front - 6, y + 0.1, [{ site: lobby, label: '1층 로비' }, { site: sky, label: `${Math.round(floor / 3.4)}층 전망대` }]);
    openings.set(i, { lobby, sky });
  });

  // 낮은 집과 빌라는 벽에 난 문으로 들어간다.
  const small = (i: number, wall: Omit<Storey, 'cell'>, floors: number, kinds: readonly RoomKind[], name: string) => {
    const foot = data.footprints[i];
    const [x, z, hx, hz, angle] = foot;
    const y = groundOf(i);
    const full: Storey = { ...wall, cell: cellOf(wall.name) };
    const bays = baysOf(full.wide, full.cell[0]);
    // 문은 창과 창 사이의 벽에 있다.
    const x0 = -full.wide / 2 + Math.max(1, Math.floor(bays / 2)) * (full.wide / bays);
    const trim = TRIMS[i % TRIMS.length];
    const d = Math.min(2 * hz - SKIN * 2, 6.6);
    // 비탈에 지은 집은 땅이 방으로 들어오지 않는 층을 쓴다.
    let peak = -Infinity;
    for (let u = -hx; u <= hx; u += 1) for (let v = hz - SKIN - d; v <= hz; v += 1) {
      const p = outward({ x, z, angle }, u, v);
      peak = Math.max(peak, groundAt(p.x, p.z));
    }
    let storey = 0;
    while (storey < floors - 1 && y + full.base + storey * full.step + FLOOR < peak + 0.03) storey++;
    const site = home(foot, kinds[i % kinds.length], name, full, storey, { x: x0, front: hz, d, most: 9.8, y, trim });
    if (full.base + storey > 0) site.gate = { ...outward({ x, z, angle }, x0, hz + 0.35), y, angle };
    openings.set(i, { door: { x: x0, trim } });
  };
  for (const [i, floors, low] of data.houses) {
    const [, , hx, , , height] = data.footprints[i];
    small(i, { name: low ? 'punch' : 'brick', wide: 2 * hx, base: 0, step: height / floors }, floors, low ? ['living', 'ondol', 'farmhouse', 'living'] : ['flat', 'living', 'ondol'], low ? '언덕 집' : '골목 빌라');
  }
  for (const [i, name, floors, shops] of data.mid) {
    if (name !== 'villa' || shops.length) continue;
    const [, , hx, , , height] = data.footprints[i];
    small(i, { name: villaWall(i), wide: 2 * hx, base: VILLA_BASE, step: (height - VILLA_BASE) / floors }, floors, ['flat', 'living'], '빌라');
  }

  // 호텔: 로비의 승강기로 객실과 옥상에 간다.
  for (const { i, floors } of data.front) {
    const lobby = hotels.get(i);
    if (!lobby) continue;
    const foot = data.footprints[i];
    const [x, z, hx, hz, angle, height] = foot;
    const y = groundOf(i);
    const at = inward({ x, z, angle }, lobby.x, lobby.z);
    const [left, right] = [lobby.door.x + lobby.w / 2, lobby.w / 2 - lobby.door.x];
    const lx = at.x + (left >= right ? 1 : -1) * (lobby.w / 2 - CABIN.w / 2 - 0.12);
    const lz = at.z - lobby.d;
    const step = (height - GROUND) / (floors - 1);
    const wall: Storey = { name: 'hotel', cell: cellOf('hotel'), wide: 2 * hx, base: GROUND, step };
    const storey = Math.max(1, floors - 4);
    const suite = home(foot, 'suite', '바다 객실', wall, storey, { x: lx, front: hz, d: hz - SKIN - lz, most: 8.4, y, trim: '#6a4e36' });
    const roof = add({ kind: 'deck', name: '호텔 옥상 전망대', y: y + height + 3, w: 2 * hx - 0.8, d: 2 * hz - 1.6, h: 3, door: { x: 0, w: 1 }, glass: false, windows: [], trim: '#8a6a48', aloft: true, open: true }, foot, 0, hz - 0.8);
    lift(foot, lx, lz, lobby.y, [{ site: lobby, label: '1층 로비' }, { site: suite, label: `${storey + 2}층 객실` }, { site: roof, label: '옥상 전망대' }]);
  }
  return { rooms, openings };
}

const GROUND = 4.2;

/** 빌라의 앞벽(city-build.ts의 middle과 같은 규칙) */
export const villaWall = (footprint: number): GlassWall => (villaTone(footprint) < 2 ? 'brick' : 'punch');
export const villaTone = (footprint: number): number => Math.floor(seeded(seedOf(footprint))() * 5);
/** 건물마다의 씨앗(city.ts) */
export const seedOf = (footprint: number): number => footprint * 13 + 5;

// 유리 탑의 둘레. 위로 갈수록 좁아지고 비틀린다.

export const SAIL_SIDES = 14;
/** 둘레의 k번째 점. 앞은 둥글고 뒤는 납작하다. */
export function sailPoint(hx: number, hz: number, k: number): readonly [number, number] {
  const a = (k / SAIL_SIDES) * Math.PI * 2;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [Math.sign(c) * Math.abs(c) ** 0.8 * hx, Math.sign(s) * Math.abs(s) ** (s > 0 ? 0.9 : 0.62) * hz * (s > 0 ? 1 : 0.8)];
}
/** 앞쪽 가운데 면의 z */
export const sailFront = (hz: number): number => sailPoint(1, hz, 3)[1];

/** 높이의 비율 t에서 둘레의 k번째 점 [x, y, z]. 꼭대기는 비스듬히 잘린다. */
export function sailRing([, , hx, hz, , height]: readonly number[], taper: number, twist: number, cut: number, k: number, t: number): [number, number, number] {
  const swell = 1 + 0.05 * Math.sin(t * Math.PI) - (1 - taper) * t ** 2.2;
  const a = twist * t;
  const [x, z] = sailPoint(hx, hz, k);
  return [(x * Math.cos(a) + z * Math.sin(a)) * swell, t * height - cut * t ** 3 * (0.5 - (0.5 * x) / hx), (-x * Math.sin(a) + z * Math.cos(a)) * swell];
}

/** 높이 y에서 둘레의 k번째 점 */
export function sailAt(foot: Footprint, taper: number, twist: number, cut: number, k: number, y: number): readonly [number, number] {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const t = (low + high) / 2;
    if (sailRing(foot, taper, twist, cut, k, t)[1] < y) low = t;
    else high = t;
  }
  const [x, , z] = sailRing(foot, taper, twist, cut, k, low);
  return [x, z];
}

/** 현관 로비가 있는 건물에서 몸이 부딪히는 자리. 로비의 양옆과, 승강기 문 뒤쪽이 막혀 있다. */
export function lobbyWalls([x, z, hx, hz, angle]: readonly number[], lobby: RoomSite): Collider[] {
  const solid: Collider = { type: 'box', x, z, half: [hx, hz], angle };
  if (lobby.aloft) return [solid];
  const at = inward({ x, z, angle }, lobby.x, lobby.z);
  const block = (x0: number, x1: number, z0: number, z1: number): Collider => ({ type: 'box', ...outward({ x, z, angle }, (x0 + x1) / 2, (z0 + z1) / 2), half: [(x1 - x0) / 2, (z1 - z0) / 2], angle, for: 'body' });
  const half = lobby.w / 2 + 0.24;
  const front = Math.max(hz, at.z + RECESS);
  return [
    { ...solid, for: 'camera' },
    ...wallsOf(lobby),
    block(-hx, -half, -hz, hz),
    block(half, hx, -hz, hz),
    // 앞으로 나온 로비의 옆벽
    ...[-1, 1].map((side) => block(side * (half - 0.12) - 0.12, side * (half - 0.12) + 0.12, hz - RECESS, front)),
    block(-half, half, -hz, at.z - lobby.d - 0.7),
  ];
}
