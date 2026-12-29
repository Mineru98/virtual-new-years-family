import type { Collider } from '../api';

/** 실내의 종류. 배치는 plan.ts에 있다. */
export const roomKinds = [
  'cafe', 'lounge', 'bakery', 'icecream', 'diner', 'seafood', 'mart', 'pharmacy', 'stationery', 'florist', 'salon', 'optician', 'studio', 'books',
  'office', 'laundry', 'classroom', 'hotel', 'karaoke', 'ondol', 'farmhouse', 'living', 'shed',
  'flat', 'suite', 'lobby', 'atrium', 'sky', 'deck', 'cabin',
] as const;
export type RoomKind = (typeof roomKinds)[number];

/** 밖에서 유리 너머로 보이는 방 [종류, 색]. 순서가 셰이더에 넘기는 번호이다(portraits.ts). */
export const portraits: readonly (readonly [RoomKind, number])[] = [
  ['cafe', 0], ['cafe', 1], ['cafe', 2], ['lounge', 0], ['bakery', 0], ['icecream', 0], ['diner', 0], ['seafood', 0], ['mart', 0], ['pharmacy', 0], ['stationery', 0], ['florist', 0],
  ['salon', 0], ['optician', 0], ['studio', 0], ['books', 0], ['office', 0], ['laundry', 0], ['classroom', 0], ['hotel', 0], ['karaoke', 0], ['lobby', 0], ['atrium', 0],
];
/** 같은 종류의 방에서 벽과 바닥의 색을 고르는 번호 */
export const toneOf = ({ kind, seed }: Pick<RoomSite, 'kind' | 'seed'>): number => (kind === 'cafe' ? seed % 3 : 0);
export const portraitOf = (site: Pick<RoomSite, 'kind' | 'seed'>): number => portraits.findIndex(([kind, tone]) => kind === site.kind && tone === toneOf(site));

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
  /** 땅과 따로 떨어진 방. 아래위로 겹칠 수 있으므로, 안에 있는 사람은 층의 번호로 이 방의 id를 갖는다. */
  aloft?: true;
  /** 하늘이 보이는 옥상 */
  open?: true;
  /** 벽이 여러 각인 방의 둘레. 방의 좌표로, 위에서 볼 때 시계 반대 방향으로 적는다. */
  outline?: readonly (readonly [number, number])[];
  /** 버튼으로 드나드는 문이 땅에 있는 자리. 없으면 방의 문 바로 앞이다. */
  gate?: { x: number; y: number; z: number; angle: number };
  lift?: Lift;
  /** 마을 집의 앞문: glass 유리문, half 위쪽에만 유리가 있는 문, paper 창호문, none 활짝 열린 문. 없으면 나무 문이다. */
  leaf?: 'glass' | 'half' | 'paper' | 'none';
  /** 돌로 쌓은 집이라 안에서도 뒷벽의 현무암이 보인다. */
  basalt?: true;
}

/** 승강기 한 대. 칸은 어느 층에서나 같은 자리에 있고, 높이만 달라진다. */
export interface Lift {
  cabin: RoomSite;
  stops: { site: RoomSite; label: string }[];
  /** 문이 열려 있거나 마지막으로 열렸던 층의 순서 */
  at: number;
  /** 문이 열린 정도(0..1) */
  open: number;
  /** 바닥에서 꼭대기까지에서 지금의 높이(0..1) */
  rise: number;
}

export const CABIN = { w: 2.6, d: 2.2, h: 2.5, door: 1.2 } as const;

/** 사람이 서 있는 층의 번호. 땅에 닿은 방은 모두 0이다. */
export const floorOf = (site: RoomSite): number => (site.aloft ? site.id : 0);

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
/** 승강기 칸과 탑의 바깥면 사이의 두께 */
export const SHAFT = 0.18;

/** 방에서 본 승강기 문의 자리. z가 -d이면 뒷벽에 문이 있고, 더 앞이면 방 가운데에 승강기 탑이 서 있다. */
export const liftAt = (site: RoomSite): { x: number; z: number } => inward(site, site.lift!.cabin.x, site.lift!.cabin.z);

/** 방을 둘러싼 벽의 장애물. 문이 있는 곳은 비워 둔다. */
export function wallsOf(site: RoomSite): Collider[] {
  const { w, d, door, angle, glass, kind, lift, outline } = site;
  const floor = floorOf(site);
  const wall = (x: number, z: number, hx: number, hz: number, turn = 0): Collider => ({ type: 'box', ...outward(site, x, z), half: [hx, hz], angle: angle + turn, for: 'body', floor });
  /** z에 가로로 선 벽에서 문 하나를 비운다. */
  const pierced = (z: number, x: number, half: number): Collider[] => [[-w / 2 - WALL, x - half], [x + half, w / 2 + WALL]].filter(([a, b]) => b - a > 0.02).map(([a, b]) => wall((a + b) / 2, z, (b - a) / 2, WALL));
  if (kind === 'cabin') return [wall(-w / 2 - WALL, -d / 2, WALL, d / 2 + WALL), wall(w / 2 + WALL, -d / 2, WALL, d / 2 + WALL), wall(0, -d - WALL, w / 2 + WALL, WALL), ...pierced(WALL, 0, CABIN.door / 2)];
  if (outline) {
    return [...towerOf(site), ...outline.map(([x0, z0], i) => {
      const [x1, z1] = outline[(i + 1) % outline.length];
      const length = Math.hypot(x1 - x0, z1 - z0);
      const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
      // 벽의 바깥쪽에 두께를 둔다.
      const side = (z1 - z0) * mx - (x1 - x0) * (mz + d / 2) > 0 ? 1 : -1;
      const [nx, nz] = [((z1 - z0) / length) * side, (-(x1 - x0) / length) * side];
      return wall(mx + nx * WALL * 2, mz + nz * WALL * 2, length / 2 + WALL, WALL * 2, Math.atan2(-(z1 - z0), x1 - x0));
    })];
  }
  const sides = [wall(-w / 2 - WALL, -d / 2, WALL, d / 2 + WALL), wall(w / 2 + WALL, -d / 2, WALL, d / 2 + WALL)];
  const back = [wall(0, -d - WALL, w / 2 + WALL, WALL)];
  if (lift) {
    const shaft = liftAt(site);
    if (shaft.z < -d + 0.1) back.splice(0, 1, ...pierced(-d - WALL, shaft.x, CABIN.door / 2));
    else back.push(...towerOf(site));
  }
  const walls = [...sides, ...back];
  if (!glass) return [...walls, wall(0, WALL, w / 2 + WALL, WALL)];
  // 문은 두 사람이 엇갈려 지나갈 만큼 넉넉하게 연다.
  const [a, b] = [door.x - door.w / 2, door.x + door.w / 2];
  if (a > -w / 2 + 0.05) walls.push(wall((a - w / 2) / 2, 0.03, (a + w / 2) / 2, 0.05));
  if (b < w / 2 - 0.05) walls.push(wall((b + w / 2) / 2, 0.03, (w / 2 - b) / 2, 0.05));
  return walls;
}

/** 방 가운데에 선 승강기 탑. 앞의 문만 비워 둔다. */
function towerOf(site: RoomSite): Collider[] {
  const { x, z } = liftAt(site);
  const { w, d, door } = CABIN;
  const floor = floorOf(site);
  const block = (cx: number, cz: number, hx: number, hz: number): Collider => ({ type: 'box', ...outward(site, cx, cz), half: [hx, hz], angle: site.angle, for: 'body', floor });
  const jamb = (w / 2 + SHAFT - door / 2) / 2;
  return [block(x, z - (d + SHAFT + 0.6) / 2, w / 2 + SHAFT, (d + SHAFT - 0.6) / 2), ...[-1, 1].map((side) => block(x + side * (door / 2 + jamb), z - 0.3, jamb, 0.3))];
}

/** 승강기 문을 막는 장애물. 문이 열리면 비켜 준다. */
export function gateOf(site: RoomSite): Collider {
  const { x, z } = site.kind === 'cabin' ? { x: 0, z: 0 } : liftAt(site);
  return { type: 'box', ...outward(site, x, z - 0.02), half: [CABIN.door / 2, 0.08], angle: site.angle, for: 'body', floor: floorOf(site) };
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

  /** floor는 사람이 서 있는 층의 번호이다. */
  at(x: number, z: number, margin = 0, floor = 0): RoomSite | null {
    if (floor) {
      const site = this.byId.get(floor);
      return site && contains(site, x, z, margin) ? site : null;
    }
    for (const site of this.near(x, z)) if (!site.aloft && contains(site, x, z, margin)) return site;
    return null;
  }

  /** 층 바닥의 높이. 그 층의 바깥이면 null이다. */
  storey(floor: number, x: number, z: number): number | null {
    return this.at(x, z, 0.5, floor)?.y ?? null;
  }
}
const none: readonly RoomSite[] = [];

/** 실내의 자리 번호. 방마다 열여섯 자리까지 있다. */
export const ROOM_SEATS = 1000;
export const SEATS_PER_ROOM = 16;
