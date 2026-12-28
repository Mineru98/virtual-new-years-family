import type { Collider } from '../api';

/** 실내의 종류. 배치는 plan.ts에 있다. */
export const roomKinds = [
  'cafe', 'lounge', 'bakery', 'icecream', 'diner', 'seafood', 'mart', 'pharmacy', 'stationery', 'florist', 'salon', 'optician', 'studio', 'books',
  'office', 'laundry', 'classroom', 'hotel', 'karaoke', 'ondol', 'farmhouse', 'living', 'shed',
] as const;
export type RoomKind = (typeof roomKinds)[number];

/** 바깥이 내다보이는 곳. 앞벽에서의 자리(m)이고 왼쪽 아래와 오른쪽 위를 적는다. */
export type Opening = readonly [x0: number, y0: number, x1: number, y1: number];

/**
 * 건물 안의 방 하나. 좌표계의 원점은 앞벽(길 쪽)의 안쪽 가운데 바닥이고, +z가 길, +x가 앞벽을 따라가는 방향이다.
 * 방은 x가 -w/2..w/2, z가 -d..0이고, 월드에서의 자리 그대로 지어서 창밖으로 진짜 바다가 보인다.
 */
export interface RoomSite {
  id: number;
  kind: RoomKind;
  /** 간판에 적힌 이름 */
  name: string;
  x: number;
  /** 바닥의 높이 */
  y: number;
  z: number;
  angle: number;
  w: number;
  d: number;
  h: number;
  door: { x: number; w: number };
  /** true이면 앞이 모두 유리이고 문이 저절로 열린다. false이면 버튼을 눌러 들어가는 마을의 집이다. */
  glass: boolean;
  windows: readonly Opening[];
  /** 문틀의 색 */
  trim: string;
  seed: number;
  /** 마을 집의 순서(village.json의 buildings). 안에 있는 동안 그 집의 겉모습을 숨긴다. */
  house?: number;
  /** 승강기로 올라가는 옥상 */
  roof?: Roof;
}

/** 옥상 전망대. 로비의 뒤쪽 위에 있어서 아래층과 자리가 겹치지 않는다. */
export interface Roof {
  /** 방의 좌표계로 적은 범위 [x0, z0, x1, z1]과 높이 */
  area: readonly [number, number, number, number];
  y: number;
}

/** 방의 좌표를 월드의 좌표로 바꾼다. */
export function outward(site: Pick<RoomSite, 'x' | 'z' | 'angle'>, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(site.angle);
  const s = Math.sin(site.angle);
  return { x: site.x + x * c + z * s, z: site.z - x * s + z * c };
}

/** 월드의 좌표를 방의 좌표로 바꾼다. */
export function inward(site: Pick<RoomSite, 'x' | 'z' | 'angle'>, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(site.angle);
  const s = Math.sin(site.angle);
  const dx = x - site.x;
  const dz = z - site.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export const contains = (site: RoomSite, x: number, z: number, margin = 0): boolean => {
  const p = inward(site, x, z);
  return Math.abs(p.x) <= site.w / 2 + margin && p.z <= margin && p.z >= -site.d - margin;
};

const WALL = 0.12;

/** 방을 둘러싼 벽의 장애물. 문이 있는 곳은 비워 둔다. */
export function wallsOf(site: RoomSite): Collider[] {
  const { w, d, door, angle, glass } = site;
  const wall = (x: number, z: number, hx: number, hz: number): Collider => ({ type: 'box', ...outward(site, x, z), half: [hx, hz], angle, for: 'body' });
  const walls = [wall(-w / 2 - WALL, -d / 2, WALL, d / 2 + WALL), wall(w / 2 + WALL, -d / 2, WALL, d / 2 + WALL), wall(0, -d - WALL, w / 2 + WALL, WALL)];
  if (!glass) return [...walls, wall(0, WALL, w / 2 + WALL, WALL)];
  // 문은 두 사람이 엇갈려 지나갈 만큼 넉넉하게 연다.
  const [a, b] = [door.x - door.w / 2, door.x + door.w / 2];
  if (a > -w / 2 + 0.05) walls.push(wall((a - w / 2) / 2, 0.03, (a + w / 2) / 2, 0.05));
  if (b < w / 2 - 0.05) walls.push(wall((b + w / 2) / 2, 0.03, (w / 2 - b) / 2, 0.05));
  return walls;
}

const CELL = 16;

/** 어느 방에 있는지 빨리 찾는다. */
export class RoomMap {
  private readonly cells = new Map<string, RoomSite[]>();
  readonly byId = new Map<number, RoomSite>();

  constructor(readonly sites: readonly RoomSite[]) {
    for (const site of sites) {
      this.byId.set(site.id, site);
      const reach = Math.hypot(site.w, site.d) / 2 + 3;
      const mid = outward(site, 0, -site.d / 2);
      for (let cx = Math.floor((mid.x - reach) / CELL); cx <= Math.floor((mid.x + reach) / CELL); cx++) {
        for (let cz = Math.floor((mid.z - reach) / CELL); cz <= Math.floor((mid.z + reach) / CELL); cz++) {
          const key = `${cx},${cz}`;
          const list = this.cells.get(key);
          if (list) list.push(site);
          else this.cells.set(key, [site]);
        }
      }
    }
  }

  near(x: number, z: number): readonly RoomSite[] {
    return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? none;
  }

  at(x: number, z: number, margin = 0): RoomSite | null {
    for (const site of this.near(x, z)) if (contains(site, x, z, margin)) return site;
    return null;
  }

  /** 옥상에 있는지 여부 */
  roofAt(x: number, z: number): RoomSite | null {
    for (const site of this.near(x, z)) {
      if (!site.roof) continue;
      const p = inward(site, x, z);
      const [x0, z0, x1, z1] = site.roof.area;
      if (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1) return site;
    }
    return null;
  }
}
const none: readonly RoomSite[] = [];

/** 실내의 자리 번호. 방마다 열여섯 자리까지 있다. */
export const ROOM_SEATS = 1000;
export const SEATS_PER_ROOM = 16;
