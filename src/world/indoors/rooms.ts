import type { Collider } from '../api';
import type { CityData } from '../city-data';
import { outward, wallsOf, type RoomKind, type RoomSite } from './site';

/** 들어갈 수 있는 건물을 고르고 방의 자리를 정한다. 번호는 자료의 순서로 매기므로 모두의 화면에서 같다. */

type GroundAt = (x: number, z: number) => number;

/** 간판의 말에 맞는 방 */
const BY_WORD: Record<string, RoomKind> = {
  카페: 'cafe', 커피: 'cafe', 루프탑: 'lounge', 빵집: 'bakery', 아이스크림: 'icecream', 마트: 'mart', 약국: 'pharmacy', 문구: 'stationery', 꽃집: 'florist', 미용실: 'salon', 안경: 'optician', 사진관: 'studio',
  서점: 'books', 부동산: 'office', 세탁소: 'laundry', 학원: 'classroom', 호텔: 'hotel', 민박: 'hotel', 노래방: 'karaoke', 물회: 'seafood',
};
/** 문틀의 색 */
const TRIM: Partial<Record<RoomKind, string>> = { cafe: '#2a2522', lounge: '#1c1a26', bakery: '#4a3524', seafood: '#2f4a5c', diner: '#5a3a26', mart: '#6f7f7a', pharmacy: '#d9e2dc', florist: '#4d5a4a', hotel: '#2b2723', salon: '#2a2628', karaoke: '#1c1a26', studio: '#2a2522' };

/** 가게의 유리는 앞벽에서 이만큼 안쪽에 있다(city-build.ts). */
export const RECESS = 0.42;
const PIER = 0.24;
const SILL = 0.1;
/** 가게의 깊이와 폭의 한계(m) */
const DEEPEST = 8.6;
const LOBBY = 7.2;
const NARROWEST = 4.2;

/** 문이 있는 칸. 셰이더로 그린 가게의 문과 같은 자리이다(city-material.ts). */
function doorOf(w: number): { x: number; w: number } {
  const width = Math.min(255, Math.round(w * 8)) / 8;
  const count = Math.max(Math.floor(width / 1.3 + 0.5), 1);
  const step = w / count;
  return { x: -w / 2 + (Math.floor(count * 0.5) + 0.5) * step, w: step };
}

export const shopKey = (footprint: number, k: number): string => `${footprint}/${k}`;

/** 광안리의 가게들. ground는 건물 앞의 길 높이이다. */
export function shopRooms(data: CityData, groundOf: (i: number) => number, groundAt: GroundAt): Map<string, RoomSite> {
  const rooms = new Map<string, RoomSite>();
  const lists: [number, readonly string[]][] = [...data.front.map(({ i, shops }) => [i, shops] as [number, string[]]), ...data.mid.map(([i, , , shops]) => [i, shops] as [number, string[]])];
  let id = 0;
  for (const [i, shops] of lists) {
    const [x, z, hx, hz, angle, height] = data.footprints[i];
    const unit = (2 * hx) / Math.max(1, shops.length);
    const y = groundOf(i);
    shops.forEach((shop, k) => {
      const own = id++;
      const [room, name] = shop.split(':');
      const kind = BY_WORD[name] ?? (room === 'seafood' ? 'seafood' : 'diner');
      const w = unit - PIER * 2;
      const d = Math.min(2 * hz - 0.7, kind === 'hotel' ? LOBBY : DEEPEST);
      if (unit < NARROWEST || d < 4.6) return;
      const at = outward({ x, z, angle }, -hx + (k + 0.5) * unit, hz - RECESS);
      const door = doorOf(w);
      const step = outward({ ...at, angle }, door.x, RECESS + 0.5);
      // 비탈이 심해서 문 앞의 턱이 높은 곳은 잠겨 있다.
      if (Math.abs(groundAt(step.x, step.z) - y) > 0.42) return;
      const site: RoomSite = { id: own, kind, name, ...at, y: y + SILL, angle, w, d, h: 3.1, door, glass: true, windows: [[-w / 2, 0.22, w / 2, 3.02]], trim: TRIM[kind] ?? '#3b3632', seed: own * 31 + 7 };
      const rear = 2 * hz - RECESS - d;
      if (kind === 'hotel' && rear > 5) site.roof = { area: [-w / 2 + 0.2, -(2 * hz - RECESS) + 0.6, w / 2 - 0.2, -d - 0.5], y: y + height + 3 };
      rooms.set(shopKey(i, k), site);
    });
  }
  return rooms;
}

/** 가게가 있는 건물에서 몸이 부딪히는 자리: 방의 벽과 문 옆의 기둥, 방이 없는 나머지 */
export function shopWalls(footprint: readonly number[], rooms: readonly (RoomSite | undefined)[]): Collider[] {
  const [x, z, hx, hz, angle] = footprint;
  const unit = (2 * hx) / rooms.length;
  const block = (lx: number, lz: number, w: number, d: number): Collider => ({ type: 'box', ...outward({ x, z, angle }, lx, lz), half: [w, d], angle, for: 'body' });
  const out: Collider[] = [{ type: 'box', x, z, half: [hx, hz], angle, for: 'camera' }];
  rooms.forEach((room, k) => {
    const mid = -hx + (k + 0.5) * unit;
    if (!room) {
      out.push(block(mid, 0, unit / 2, hz));
      return;
    }
    out.push(...wallsOf(room));
    for (const side of [-1, 1]) out.push(block(mid + side * (unit / 2 - PIER / 2), hz - RECESS / 2, PIER / 2, RECESS / 2));
    const rear = 2 * hz - RECESS - room.d - 0.24;
    if (rear > 0.1 && !room.roof) out.push(block(mid, -hz + rear / 2, unit / 2, rear / 2));
    // 옥상이 있는 호텔의 뒤쪽은 둘레만 막는다. 그 위에서 걸어 다닌다.
    if (room.roof) out.push(block(mid, -hz + 0.1, unit / 2, 0.1), ...[-1, 1].map((side) => block(mid + side * (unit / 2 - 0.1), -hz + rear / 2, 0.1, rear / 2)));
  });
  return out;
}

interface House {
  kind: RoomKind;
  name: string;
  /** 집 모델의 좌표로 적은 안쪽 [가운데 x, 앞벽 z, 폭, 깊이]와 문의 x */
  inside: readonly [number, number, number, number];
  door: number;
  trim: string;
  h: number;
}

/** 마을의 집. scripts/assets/village/placements.mjs의 터와 같은 크기이다. */
const HOUSES: Record<string, House> = {
  cafe: { kind: 'cafe', name: '언덕 카페', inside: [0, 1.6, 8.1, 5.7], door: 2.25, trim: '#7a5238', h: 2.8 },
  seafood: { kind: 'seafood', name: '바다 식당', inside: [0, 2.15, 8.6, 5.7], door: 0.6, trim: '#3f6f82', h: 2.8 },
  mart: { kind: 'mart', name: '마을 가게', inside: [0, 1.75, 7, 4.9], door: 0.35, trim: '#4f7a5a', h: 2.7 },
  minbak: { kind: 'ondol', name: '민박집', inside: [-0.45, 1.85, 7, 5.1], door: 0.7, trim: '#8a5f3c', h: 2.6 },
  giwa: { kind: 'ondol', name: '기와집', inside: [0.2, 1.1, 7.8, 4.7], door: -1, trim: '#5a3a28', h: 2.6 },
  slate: { kind: 'farmhouse', name: '돌담집', inside: [0.45, 1.6, 6.8, 4.3], door: 1.87, trim: '#6b7f8a', h: 2.5 },
  brick: { kind: 'living', name: '벽돌집', inside: [0, 2.25, 6.7, 5.7], door: 2.1, trim: '#6a4636', h: 2.6 },
  shed: { kind: 'shed', name: '어구 창고', inside: [0, 3.1, 5.4, 6.8], door: 0.35, trim: '#7f6a4c', h: 2.8 },
};

interface Placed {
  type: string;
  x: number;
  z: number;
  heading: number;
  scale?: number;
}

export function houseRooms(buildings: readonly Placed[], groundAt: GroundAt): RoomSite[] {
  const rooms: RoomSite[] = [];
  buildings.forEach(({ type, x, z, heading: angle, scale = 1 }, house) => {
    const plan = HOUSES[type];
    if (!plan) return;
    const [cx, front, w, d] = plan.inside.map((v) => v * scale);
    const at = outward({ x, z, angle }, cx, front);
    const doorX = plan.door * scale - cx;
    // 문의 양옆에 창을 하나씩 낸다.
    const windows = ([[-w / 2 + 0.55, doorX - 0.95], [doorX + 0.95, w / 2 - 0.55]] as const).filter(([a, b]) => b - a > 0.7).map(([a, b]) => {
      const mid = (a + b) / 2;
      const half = Math.min((b - a) / 2, 1.05);
      return [mid - half, 0.95, mid + half, 2.05] as const;
    });
    rooms.push({ id: house, kind: plan.kind, name: plan.name, ...at, y: groundAt(x, z) + 0.16, angle, w, d, h: plan.h, door: { x: doorX, w: 0.95 }, glass: false, windows, trim: plan.trim, seed: house * 17 + 3, house });
  });
  return rooms;
}

/** 집의 몸통을 막던 장애물을 방의 벽으로 바꾼다. */
export function openHouses(colliders: readonly Collider[], rooms: readonly RoomSite[]): Collider[] {
  const middles = rooms.map((room) => outward(room, 0, -room.d / 2));
  const bodies = colliders.map((c): Collider => (c.type === 'box' && Math.min(...c.half) > 1.9 && middles.some((m) => Math.hypot(m.x - c.x, m.z - c.z) < 0.5) ? { ...c, for: 'camera' } : c));
  return [...bodies, ...rooms.flatMap(wallsOf)];
}

/** 바닥을 뚫고 나오지 않게 방 아래의 땅을 낮춘다. heights는 1 m 격자이다. */
export function digUnder(heights: Float32Array, side: number, half: number, rooms: Iterable<RoomSite>): void {
  for (const room of rooms) {
    const top = room.y - 0.09;
    const mid = outward(room, 0, -room.d / 2);
    const reach = Math.hypot(room.w / 2, room.d / 2) + 1.5;
    for (let iz = Math.ceil(mid.z - reach + half); iz <= mid.z + reach + half; iz++) {
      for (let ix = Math.ceil(mid.x - reach + half); ix <= mid.x + reach + half; ix++) {
        const dx = ix - half - room.x;
        const dz = iz - half - room.z;
        const u = dx * Math.cos(room.angle) - dz * Math.sin(room.angle);
        const v = dx * Math.sin(room.angle) + dz * Math.cos(room.angle);
        if (Math.abs(u) > room.w / 2 + 1.1 || v < -room.d - 1.1 || v > (room.glass ? 0.3 : 0.05)) continue;
        const i = iz * side + ix;
        if (heights[i] > top) heights[i] = top;
      }
    }
  }
}
