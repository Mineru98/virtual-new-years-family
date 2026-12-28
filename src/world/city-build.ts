import type { Collider } from './api';
import type { CityData, Shopfront } from './city-data';
import { BLOCK_BASE, PORTAL, RECESS, sailAt, sailFront, sailRing, SAIL_SIDES, VILLA_BASE, villaWall, type Openings } from './indoors/buildings';
import type { RoomSite } from './indoors/site';
import { seeded } from './city-data';
import { Frame, KIND, tintOf, type Paint, type Shell } from './city-mesh';
import { BULB, DARK, FROST, METAL, plain, WHITE, WOOD, type Parts, type SignStyle } from './city-parts';

type Rect = readonly [number, number, number, number];
type Four = readonly [string, string, string, string];

interface Style {
  /** 앞, 오른쪽, 뒤, 왼쪽 벽의 무늬 */
  walls: Four;
  tints: string[];
  /** 옆벽의 색. 없으면 앞과 같다. */
  sides?: string[];
  trim: string;
  frame: string;
  lit: number;
}

const STYLES: Record<string, Style> = {
  cafe: { walls: ['loft', 'groove', 'sidewall', 'groove'], tints: ['#e6dfd2', '#3a3733', '#cdb79a', '#f0eeea'], sides: ['#d8d0c2', '#36332f', '#b99e7e', '#e4e0da'], trim: '#c9a77c', frame: '#221f1c', lit: 0.86 },
  food: { walls: ['tile', 'panel', 'punch', 'sidewall'], tints: ['#cbc3b1', '#b3c0c4', '#d8c5a4', '#a39c90', '#947b6c'], trim: '#8f8a80', frame: '#5c4632', lit: 0.74 },
  hotel: { walls: ['hotel', 'smallwin', 'sidewall', 'groove'], tints: ['#dedad0', '#c9b79e', '#aeb8be'], trim: '#e9e5dc', frame: '#37312b', lit: 0.52 },
  old: { walls: ['brick', 'sidewall', 'sidewall', 'panel'], tints: ['#8e6151', '#ae9075', '#7f564a', '#c9b79c'], trim: '#b7ad9c', frame: '#6b5a48', lit: 0.5 },
  stay: { walls: ['punch', 'smallwin', 'punch', 'sidewall'], tints: ['#dbd0bd', '#a3bac4', '#c6ab97', '#b5bfa9', '#d6d5d0', '#b09a8b'], trim: '#cfc8ba', frame: '#4a4d50', lit: 0.46 },
  mixed: { walls: ['ribbon', 'panel', 'punch', 'stair'], tints: ['#bdb8ad', '#939ca2', '#cdbd9f', '#747d84', '#96826f'], trim: '#a7a49c', frame: '#3b4046', lit: 0.5 },
  tower: { walls: ['curtain', 'smallwin', 'punch', 'curtain'], tints: ['#a9b1b6', '#c9c0af', '#6f7a82', '#9c8b7b'], sides: ['#b4babd', '#cfc5b3', '#7f8a92', '#a69482'], trim: '#aeb4b8', frame: '#2c3136', lit: 0.44 },
  villa: { walls: ['punch', 'smallwin', 'smallwin', 'smallwin'], tints: ['#8a5f50', '#a98468', '#cdbfa5', '#86827b', '#ab977c'], trim: '#c4bba9', frame: '#6b5a48', lit: 0.4 },
};

const SIGNS: SignStyle[] = [
  { size: 0.52, mode: 0, board: 0, ink: '#b3261e' },
  { size: 0.52, mode: 0, board: 0, ink: '#23324a' },
  { size: 0.52, mode: 0, board: 1, ink: '#fff6e0' },
  { size: 0.52, mode: 0, board: 2, ink: '#ffffff' },
  { size: 0.52, mode: 0, board: 4, ink: '#5a2414' },
  { size: 0.52, mode: 0, board: 3, ink: '#fff8e2' },
  { size: 0.52, mode: 1, board: 5, ink: '#ffd49a' },
  { size: 0.52, mode: 1, board: 14, ink: '#ff6f9a' },
  { size: 0.52, mode: 1, board: 14, ink: '#6fe0ff' },
  { size: 0.52, mode: 1, board: 5, ink: '#fff2dc' },
  { size: 0.52, mode: 0, board: 6, ink: '#fff8e8' },
];
/** 실내에 어울리는 간판과 그림 */
const LOOKS: Record<string, { signs: number[] }> = {
  cafe: { signs: [9, 6, 1] },
  seafood: { signs: [3, 2, 8, 0] },
  bakery: { signs: [6, 10, 9] },
  mart: { signs: [5, 1, 3] },
  diner: { signs: [2, 4, 0, 10] },
  lobby: { signs: [6, 9, 1] },
  flower: { signs: [0, 1, 9] },
  lounge: { signs: [7, 8] },
};
const ICONS: Record<string, string> = {
  카페: 'cup', 커피: 'cup', 루프탑: 'cup', 빵집: 'bread', 사진관: 'camera', 약국: 'cross', 꽃집: 'flower', 서점: 'book', 노래방: 'note', 조개구이: 'shell', 물회: 'wave', 횟집: 'fish', 생선구이: 'fish', 곰장어: 'fish',
  호텔: 'bed', 민박: 'bed', 해장국: 'bowl', 돼지국밥: 'bowl', 대구탕: 'bowl', 밀면: 'bowl', 우동: 'bowl', 해물칼국수: 'bowl', 식당: 'bowl', 만두: 'bowl', 바다전망: 'wave',
};

export const GROUND_FLOOR = 4.2;
const RIM = 0.95;

/** 건물을 짓는 자리 */
export interface Site {
  frame: Frame;
  hx: number;
  hz: number;
  /** 난간벽을 뺀 높이 */
  height: number;
  /** 가장 낮은 땅에서 건물 앞의 길까지 */
  foot: number;
  seed: number;
  /** 늘 그리는 것과 가까이에서만 그리는 것 */
  base: Shell;
  near: Shell;
  /** 1층의 가게마다 들어갈 수 있는 방. 없으면 문을 닫은 가게이다. */
  rooms?: readonly (RoomSite | undefined)[];
  openings?: Openings;
}

/** 멀리서 가게의 안쪽을 대신하는 그림 한 장. 진짜 방이 보이는 동안 숨긴다. */
export interface ShopPanel {
  shell: Shell;
  quad: number;
}

const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)];

export class Mason {
  /** 방의 번호마다 가게의 그림 */
  readonly panels = new Map<number, ShopPanel>();

  constructor(private readonly parts: Parts) {}

  /** 앞이 트인 옆벽과 뒷벽에는 창을 낸다. 골목에 가린 벽은 창이 거의 없는 채로 둔다. */
  private facing(site: Site, walls: Four): Four {
    const { frame, hx, hz, height, base } = site;
    const y = frame.y + Math.min(height * 0.6, 22);
    const open = (lx: number, lz: number) => {
      const p = frame.at([lx * hx, 0, lz * hz]);
      const q = frame.at([lx * (hx + 1), 0, lz * (hz + 1)]);
      return base.shade(p[0], y, p[2], q[0] - p[0], q[2] - p[2])[1] < 0.3;
    };
    const blank = (name: string) => name === 'sidewall' || name === 'panel' || name === 'groove';
    const swap = (name: string, clear: boolean) => (clear && blank(name) ? (name === 'groove' ? 'smallwin' : 'punch') : name);
    return [walls[0], swap(walls[1], open(1, 0)), swap(walls[2], open(0, -1)), swap(walls[3], open(-1, 0))];
  }

  /** 길에 면한 가게들. 유리는 0.42 m 안쪽에 있다. */
  private shops(site: Site, z: number, [x0, x1]: readonly [number, number], shops: readonly string[], r: () => number, trim: Paint, fascia: Paint, lively: boolean): void {
    const { parts } = this;
    const { frame, base, near, seed } = site;
    const deep = z - RECESS;
    const unit = (x1 - x0) / Math.max(1, shops.length);
    const fasciaTop = GROUND_FLOOR;
    base.quad(frame, [x0, 3.2, z], [x1, 3.2, z], [x1, fasciaTop, z], [x0, fasciaTop, z], [0, 0, (x1 - x0) / 3.6, 0.3], fascia);
    near.quad(frame, [x0, 3.2, deep], [x1, 3.2, deep], [x1, 3.2, z], [x0, 3.2, z], [0, 0, 1, 1], { ...WHITE, e: 0.16, ao: [0.7, 0.8] });
    near.box(frame, x0, 0, deep, x1, 0.1, z + 0.02, plain('#8c8880', { rough: 0.8 }), 'ft');
    shops.forEach((shop, i) => {
      const [room, word] = shop.split(':');
      const look = LOOKS[room] ?? LOOKS.mart;
      const a = x0 + i * unit;
      const b = a + unit;
      const inside = site.rooms?.[i];
      if (inside) this.panels.set(inside.id, { shell: base, quad: base.quads });
      // 들어갈 수 없는 가게는 불이 꺼져 있다.
      parts.shop(base, frame, a + 0.24, b - 0.24, 0.1, deep, inside, inside ? 0.97 : 0.08, seed + i * 11);
      r();
      // 문 앞을 비워 두는 자리(건물 좌표의 x)
      const door = inside ? (a + b) / 2 + inside.door.x : null;
      for (const [p, q] of [[a, a + 0.24], [b - 0.24, b]]) {
        base.quad(frame, [p, 0, z], [q, 0, z], [q, 3.2, z], [p, 3.2, z], [p / 3.6, 0, q / 3.6, 1], { ...trim, ao: [0.75, 1] });
      }
      // 유리와 벽 사이의 옆면
      near.quad(frame, [a + 0.24, 0, z], [a + 0.24, 0, deep], [a + 0.24, 3.2, deep], [a + 0.24, 3.2, z], [0, 0, 1, 1], { ...trim, a: 0, ao: [0.6, 0.7] });
      near.quad(frame, [b - 0.24, 0, deep], [b - 0.24, 0, z], [b - 0.24, 3.2, z], [b - 0.24, 3.2, deep], [0, 0, 1, 1], { ...trim, a: 0, ao: [0.6, 0.7] });
      const style = SIGNS[pick(r, look.signs)];
      const longest = unit - 0.5;
      const size = Math.min(0.62, (longest - 0.3) / ([...word].length + 1.4) / 1.12);
      parts.sign(lively ? base : near, frame.inner((a + b) / 2, 3.72, z + 0.1), word, { ...style, size, length: lively ? longest : 0, icon: r() < 0.7 ? ICONS[word] : undefined, power: 0.75, halo: lively });
      if (!lively) return;
      if (r() < 0.5) parts.awning(near, frame, a + 0.3, b - 0.3, 3.2, z, pick(r, ['#8c2f28', '#2e4a63', '#3f5a3c', '#c98a3a', '#5a3a2c']), '#e9e0cc');
      else for (const x of [a + unit * 0.25, a + unit * 0.75]) {
        near.box(frame, x - 0.05, 3.02, z + 0.02, x + 0.05, 3.18, z + 0.24, DARK, 'frlt');
        near.box(frame, x - 0.07, 2.98, z + 0.1, x + 0.07, 3.03, z + 0.24, BULB, 'fd');
        parts.glow(frame, [x, 2.95, z + 0.2], '#ffc47a', 0.9, 0.5);
      }
      this.terrace(site, room, [a, b], z, r, door);
      if (r() < 0.35 && ICONS[word]) parts.sign(near, frame.inner(b - 0.3, 2.55, z + 0.5, Math.PI / 2), '', { size: 0.42, mode: 0, board: style.board, ink: style.ink, icon: ICONS[word], power: 0.7, depth: 0.12 });
    });
  }

  /** 가게 앞의 작은 물건들 */
  private terrace(site: Site, room: string, [a, b]: readonly [number, number], z: number, r: () => number, door: number | null): void {
    const clear = (x: number, half: number) => door === null || Math.abs(x - door) > half + 0.75;
    const { frame, near } = site;
    const { parts } = this;
    const solid = (x: number, d: number, radius: number): Collider => {
      const p = frame.at([x, 0, d]);
      return { type: 'circle', x: p[0], z: p[2], r: radius };
    };
    const pot = (x: number, d: number, s = 1) => {
      near.box(frame, x - 0.24 * s, 0, d - 0.24 * s, x + 0.24 * s, 0.46 * s, d + 0.24 * s, plain(pick(r, ['#b9b2a6', '#6d4b38', '#4b4e52']), { ao: [0.7, 1] }));
      const leaf = plain(pick(r, ['#3a5a36', '#47653c', '#35543f']), { rough: 0.9, e: 0.07 });
      parts.solids.push(solid(x, d, 0.27 * s));
      near.tube(frame, [x, 0.42 * s, d], 0.3 * s, [x, 1.15 * s, d], 0.2 * s, 6, { ...leaf, ao: [0.6, 1] });
      near.tube(frame, [x, 1.15 * s, d], 0.2 * s, [x, 1.75 * s, d], 0.01, 6, leaf);
      if (r() < 0.6) for (let i = 0; i < 9; i++) {
        const t = i / 9;
        parts.glow(frame, [x + Math.cos(i * 2.4) * 0.27 * (1 - t * 0.75) * s, (0.5 + t * 1.15) * s, d + Math.sin(i * 2.4) * 0.27 * (1 - t * 0.75) * s], '#ffc070', 0.2, 0.8, 2);
      }
    };
    const mid = (a + b) / 2;
    if (room === 'cafe' || room === 'bakery') {
      for (const x of [a + 0.9, b - 0.9]) {
        if (!clear(x, 0.85)) continue;
        const d = z + 1.35;
        near.tube(frame, [x, 0, d], 0.03, [x, 0.72, d], 0.03, 5, DARK);
        near.tube(frame, [x, 0.7, d], 0.36, [x, 0.74, d], 0.36, 10, WOOD, true);
        for (const k of [-0.62, 0, 0.62]) parts.solids.push(solid(x + k, d, 0.26));
        for (const k of [-0.62, 0.62]) {
          near.box(frame, x + k - 0.19, 0.4, d - 0.19, x + k + 0.19, 0.45, d + 0.19, DARK, 'fbrlt');
          near.box(frame, x + k - 0.19 + (k > 0 ? 0.35 : 0), 0.45, d - 0.19, x + k + (k > 0 ? 0.19 : -0.16), 0.86, d + 0.19, DARK, 'fbrlt');
          for (const [u, v] of [[-0.17, -0.17], [0.17, 0.17]]) near.box(frame, x + k + u - 0.015, 0, d + v - 0.015, x + k + u + 0.015, 0.4, d + v + 0.015, DARK, 'fr');
        }
      }
      pot(a + 0.15, z + 0.55);
      if (r() < 0.6) pot(b - 0.15, z + 0.55, 0.9);
    } else if (room === 'seafood') {
      // 가게 앞에 내놓은 수족관
      for (let i = 0, x = a + 0.35; x < mid - 0.5 && i < 3; i++, x += 1.25) {
        if (!clear(x + 0.57, 0.6)) continue;
        near.box(frame, x, 0, z + 0.05, x + 1.15, 0.5, z + 0.75, METAL, 'frl');
        near.box(frame, x, 0.5, z + 0.05, x + 1.15, 1.2, z + 0.75, plain('#3fb6c8', { rough: 0.12, e: 0.55 }), 'frlt');
        near.box(frame, x - 0.02, 1.2, z + 0.03, x + 1.17, 1.27, z + 0.77, METAL);
        parts.glow(frame, [x + 0.57, 0.9, z + 0.95], '#7fe6f2', 1.8, 0.14, 4);
        for (const k of [0.3, 0.85]) parts.solids.push(solid(x + k, z + 0.42, 0.36));
      }
      near.box(frame, b - 1.5, 0, z + 0.1, b - 0.9, 0.36, z + 0.55, plain('#c4452e', { rough: 0.6 }));
      near.box(frame, b - 0.82, 0, z + 0.12, b - 0.25, 0.34, z + 0.55, plain('#2f6f9a', { rough: 0.6 }));
    } else if (room === 'flower') {
      for (let i = 0; i < 5; i++) {
        const x = a + 0.5 + i * 0.42;
        if (!clear(x, 0.15)) continue;
        near.box(frame, x - 0.15, 0, z + 0.12, x + 0.15, 0.34, z + 0.42, plain(pick(r, ['#8d9399', '#c9bfae', '#a5694a'])));
        near.tube(frame, [x, 0.34, z + 0.27], 0.2, [x, 0.62, z + 0.27], 0.1, 6, plain(pick(r, ['#c94f63', '#e7b8c4', '#e3c14e', '#f1efe8', '#9a62ac']), { rough: 0.9 }), true);
      }
    } else if (r() < 0.7) pot(r() < 0.5 ? a + 0.2 : b - 0.2, z + 0.5, 0.85);
    if (r() < 0.55) {
      // 입간판
      const x = door === null ? mid + (r() - 0.5) * 1.6 : door + (door > mid ? -1 : 1) * (1.15 + r() * 0.3);
      const at = frame.inner(x, 0, z + 1.9, (r() - 0.5) * 0.5);
      parts.solids.push(solid(x, z + 1.9, 0.28));
      for (const side of [0, Math.PI]) {
        const face = at.inner(0, 0, 0, side);
        near.quad(face, [-0.3, 0.05, 0.26], [0.3, 0.05, 0.26], [0.3, 0.98, 0.05], [-0.3, 0.98, 0.05], [0, 0, 1, 1], plain(pick(r, ['#2b2a28', '#7a3b2a', '#23434f']), { rough: 0.7 }));
        near.quad(face, [-0.22, 0.3, 0.215], [0.22, 0.3, 0.215], [0.22, 0.86, 0.09], [-0.22, 0.86, 0.09], [0, 0, 1, 1], plain('#efe8d8', { rough: 0.8 }));
      }
    }
  }

  /** 옥상: 난간벽, 계단실, 물탱크, 실외기 */
  private crown(site: Site, rect: Rect, y: number, r: () => number, trim: Paint, { rim = RIM, floor = pick(r, ['#5f8f72', '#6d9a80', '#8b8f8c', '#77807c']), hut = true }: { rim?: number; floor?: string; hut?: boolean } = {}): void {
    const { frame, base, near } = site;
    const { parts } = this;
    const [x0, z0, x1, z1] = rect;
    parts.roof(near, frame, rect, y, rim, floor, trim);
    base.quad(frame, [x0, y - 0.04, z1], [x1, y - 0.04, z1], [x1, y - 0.04, z0], [x0, y - 0.04, z0], [0, 0, 1, 1], plain(floor, { ao: [0.75, 0.75] }));
    const w = x1 - x0;
    const d = z1 - z0;
    if (hut && w > 6) {
      const hx = x0 + 2 + r() * Math.max(0, w - 4.4);
      parts.hut(base, frame, hx, z0 + 2.2, y, 3.2, Math.min(3.6, d - 2), 2.5, '#c9c5bb');
      if (r() < 0.65) parts.tank(near, frame, hx > (x0 + x1) / 2 ? x0 + 1.5 : x1 - 1.5, z0 + 1.7, y, 0.85, pick(r, ['#d9c24a', '#4f86b5', '#b9bfc4']));
    }
    for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++) {
      const x = x0 + 1 + r() * (w - 2.4);
      near.box(frame, x, y + 0.12, z1 - 2.6, x + 0.9, y + 1.0, z1 - 2.0, plain('#cfd0cc', { rough: 0.55 }));
      near.tube(frame, [x + 0.45, y + 1, z1 - 2.3], 0.28, [x + 0.45, y + 1.03, z1 - 2.3], 0.24, 8, DARK, true);
    }
  }

  /** 옥상 카페: 유리 난간과 꼬마전구, 파라솔 */
  private lounge(site: Site, [x0, z0, x1, z1]: Rect, y: number, r: () => number): void {
    const { frame, near } = site;
    const { parts } = this;
    const poles: [number, number][] = [[x0 + 0.5, z1 - 0.5], [x1 - 0.5, z1 - 0.5], [x1 - 0.5, z0 + 4], [x0 + 0.5, z0 + 4], [(x0 + x1) / 2, z1 - 0.5]];
    for (const [x, z] of poles) near.box(frame, x - 0.04, y, z - 0.04, x + 0.04, y + 3, z + 0.04, DARK, 'fbrl');
    for (const [i, j] of [[0, 4], [4, 1], [1, 2], [2, 3], [3, 0], [4, 2], [4, 3]]) parts.bulbs(frame, [poles[i][0], y + 2.95, poles[i][1]], [poles[j][0], y + 2.95, poles[j][1]], 0.4, 0.62, near);
    for (let x = x0 + 1.8; x < x1 - 1.2; x += 2.7) {
      const z = z1 - 2 - r() * 0.8;
      near.tube(frame, [x, y, z], 0.03, [x, y + 0.72, z], 0.03, 5, DARK);
      near.tube(frame, [x, y + 0.7, z], 0.4, [x, y + 0.74, z], 0.4, 9, WOOD, true);
      for (const k of [-0.7, 0.7]) near.box(frame, x + k - 0.2, y, z - 0.2, x + k + 0.2, y + 0.44, z + 0.2, plain('#d9d2c4'));
      if (r() < 0.5) {
        near.tube(frame, [x, y + 0.74, z], 0.025, [x, y + 2.35, z], 0.025, 5, WOOD);
        near.tube(frame, [x, y + 2.05, z], 1.15, [x, y + 2.45, z], 0.02, 8, plain(pick(r, ['#ece4d2', '#c9553a', '#e4c06a']), { rough: 0.9, e: 0.05 }));
      }
    }
  }

  /** 옥상 위에 세운 큰 간판 */
  private topSign(site: Site, word: string, y: number, z: number, wide: number, style: SignStyle): void {
    const { frame, base } = site;
    const size = Math.min(style.size, (wide - 0.8) / ([...word].length + (style.icon ? 1 : 0)) / 1.14);
    const [w, h] = this.parts.sign(base, frame.inner(0, y + 0.5 + size * 0.7, z), word, { ...style, size, depth: 0.3 });
    for (const x of [-w * 0.36, w * 0.36]) base.box(frame, x - 0.07, y - 0.6, z - 0.5, x + 0.07, y + 0.5 + h, z - 0.35, METAL, 'fbrl');
  }

  /** 모서리에 세로로 매단 간판 */
  private blade(site: Site, word: string, x: number, z: number, y: number, style: SignStyle): void {
    const { frame, base } = site;
    const thick = style.size * 1.32;
    const at = z + thick / 2 + 0.28;
    // 양쪽에서 읽을 수 있게 두 장을 등지고 붙인다.
    for (const turn of [Math.PI / 2, -Math.PI / 2]) this.parts.sign(base, frame.inner(x + Math.sign(turn) * 0.13, y, at, turn), word, { ...style, vertical: true, depth: 0.26 });
    base.box(frame, x - 0.04, y + 0.4, z, x + 0.04, y + 0.5, at - thick / 2, METAL, 'rltd');
    base.box(frame, x - 0.04, y - 0.5, z, x + 0.04, y - 0.4, at - thick / 2, METAL, 'rltd');
  }

  private led(shell: Shell, frame: Frame, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, move: number, seed: number, power = 0.8): void {
    const paint: Paint = { kind: KIND.led, a: move, b: seed & 63, tint: tintOf(hex), e: power };
    const tall = y1 - y0 > 1;
    shell.quad(frame, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], tall ? [0, y0, 0.1, y1] : [0, 0, 0.1, 0.1], paint);
  }

  /** 해변 도로에 면한 건물 */
  front(site: Site, { style: name, floors, shops, tall, roof }: Shopfront): void {
    const { frame, hx, hz, height, foot, seed, base, near } = site;
    const { parts } = this;
    const r = seeded(seed);
    const style = STYLES[name] ?? STYLES.mixed;
    const k = Math.floor(r() * style.tints.length);
    const tint = tintOf(style.tints[k]);
    const sides = tintOf((style.sides ?? style.tints)[k]);
    const stone = plain(name === 'cafe' ? '#6f5138' : style.tints[k], { layer: parts.layer(name === 'cafe' ? 'groove' : 'granite') });
    const trim = plain(style.trim, { rough: 0.7 });
    const upper = floors - 1;
    const top = height;
    const step = (top - GROUND_FLOOR) / Math.max(1, upper);
    // 1층
    this.shops(site, hz, [-hx, hx], shops, r, stone, plain(name === 'cafe' || name === 'hotel' ? '#3a3531' : style.trim, { rough: 0.6, layer: parts.layer('groove') }), true);
    parts.body(base, frame, [-hx, -hz, hx, hz], -foot, GROUND_FLOOR, 1, ['', 'granite', 'sidewall', 'granite'], sides, 0.4, seed);

    let walls = style.walls;
    if (name === 'food') walls = r() < 0.5 ? walls : ['ribbon', 'panel', 'sidewall', 'sidewall'];
    if (name === 'mixed' && r() < 0.35) walls = ['curtain', 'panel', 'sidewall', 'stair'];
    if (name === 'old' && k === 3) walls = ['punch', 'sidewall', 'sidewall', 'panel'];
    if (name === 'stay' && r() < 0.4) walls = ['hotel', 'smallwin', 'sidewall', 'sidewall'];
    walls = this.facing(site, walls);
    // 카페의 위층은 길 쪽으로 나와 있고, 높은 건물은 저층부보다 안쪽에 선다.
    const out = name === 'cafe' ? 0.9 : name === 'tower' ? -0.8 : 0;
    const inset = name === 'tower' ? 0.5 : 0;
    const rect: Rect = [-hx + inset, -hz, hx - inset, hz + out];
    const setback = name === 'mixed' && floors > 7 ? 2 : name === 'cafe' && floors > 4 ? 1 : 0;
    const shoulder = GROUND_FLOOR + step * (upper - setback);
    if (upper > 0) parts.body(base, frame, rect, GROUND_FLOOR, shoulder, upper - setback, walls, tint, style.lit, seed + 5, sides);
    if (out > 0) base.quad(frame, [-hx, GROUND_FLOOR, hz], [hx, GROUND_FLOOR, hz], [hx, GROUND_FLOOR, hz + out], [-hx, GROUND_FLOOR, hz + out], [0, 0, 1, 1], { ...WOOD, e: 0.1, ao: [0.6, 0.8] });
    else if (inset) this.ledge(near, frame, [-hx, -hz, hx, hz], rect, GROUND_FLOOR, trim);
    const topRect: Rect = setback ? [rect[0] + 0.4, rect[1], rect[2] - 0.4, rect[3] - 2.6] : rect;
    if (setback) {
      parts.body(base, frame, topRect, shoulder, top, setback, walls, tint, style.lit, seed + 9, sides);
      base.quad(frame, [rect[0], shoulder, rect[3]], [rect[2], shoulder, rect[3]], [rect[2], shoulder, topRect[3]], [rect[0], shoulder, topRect[3]], [0, 0, 1, 1], plain('#8a7a66', { ao: [0.9, 0.7] }));
      parts.balcony(near, frame, rect[0], rect[2], shoulder, rect[3] - 0.1, 0.1, trim, FROST, 1);
    }
    // 난간벽
    const rim = name === 'cafe' ? 0.25 : RIM;
    parts.body(base, frame, topRect, top, top + rim, 1, ['groove', 'groove', 'groove', 'groove'], name === 'hotel' ? tintOf(style.trim) : tint, 0, seed);
    this.crown(site, topRect, top, r, trim, { rim, ...(name === 'cafe' ? { floor: '#9a7b58', hut: floors > 3 } : {}) });

    const bay = parts.cell(walls[0])[0];
    const count = Math.max(1, Math.round((rect[2] - rect[0]) / bay));
    if (name === 'hotel' || walls[0] === 'hotel') {
      const slab = plain(style.trim, { rough: 0.65 });
      const rail = name === 'hotel' && k !== 1 ? FROST : plain('#d8d4ca', { rough: 0.6 });
      const gap = name === 'hotel' && floors > 12 ? 1 : 0;
      for (let f = 1; f <= upper; f++) {
        if (gap && f === upper) continue;
        parts.balcony(near, frame, rect[0] + 0.25, rect[2] - 0.25, GROUND_FLOOR + step * (f - 1) + 0.06, rect[3], name === 'hotel' ? 1.15 : 0.85, slab, rail, count);
      }
    }
    if (name === 'hotel' || name === 'tower') {
      const hex = pick(r, ['#ffd9a0', '#8fd0ff', '#ffc070']);
      const z = rect[3] + (name === 'hotel' ? 1.22 : 0.04);
      for (const x of [rect[0] + 0.02, rect[2] - 0.2]) {
        if (name === 'hotel') near.box(frame, x - 0.05, GROUND_FLOOR, rect[3], x + 0.23, top + 0.3, z, plain(style.trim, { rough: 0.6 }), 'frl');
        this.led(base, frame, x, GROUND_FLOOR + 0.4, z + 0.02, x + 0.18, top + 0.3, z + 0.02, hex, 1, seed, 0.62);
      }
      this.led(base, frame, topRect[0], top + rim - 0.16, topRect[3] + 0.03, topRect[2], top + rim, topRect[3] + 0.03, hex, 0, seed, 0.7);
      if (floors > 12) {
        // 큰 건물의 앞면을 타고 흐르는 빛의 줄
        const show = pick(r, ['#6fb4ff', '#ff9a6a', '#b48cff']);
        for (let c = 1; c < count; c++) {
          const x = rect[0] + ((rect[2] - rect[0]) * c) / count;
          this.led(base, frame, x - 0.07, GROUND_FLOOR + 1, z + 0.03, x + 0.07, top - 0.4, z + 0.03, show, 2, seed + c * 5, 0.5);
        }
      }
    }
    if (name === 'food' || name === 'mixed' || name === 'stay') {
      const hex = pick(r, ['#ffd9a0', '#a8dcff', '#ffb27a', '#ffe9cf', '#ff9a8a']);
      const z = topRect[3] + 0.04;
      this.led(base, frame, topRect[0], top + rim - 0.1, z, topRect[2], top + rim, z, hex, 0, seed, 0.7);
      if (r() < 0.4) for (const x of [topRect[0] + 0.02, topRect[2] - 0.11]) this.led(base, frame, x, GROUND_FLOOR + 0.3, z, x + 0.09, top + rim, z, hex, 1, seed, 0.6);
    }
    if (name === 'cafe') {
      this.led(base, frame, rect[0], GROUND_FLOOR + 0.02, rect[3] + 0.02, rect[2], GROUND_FLOOR + 0.1, rect[3] + 0.02, '#ffc27a', 0, seed, 0.8);
      this.lounge(site, topRect, top + 0.02, r);
      parts.balcony(near, frame, topRect[0] + 0.05, topRect[2] - 0.05, top + rim - 0.1, topRect[3] - 0.25, 0.2, trim, FROST, 1);
    }
    if (name === 'food' || name === 'mixed' || name === 'old') this.strips(site, rect, step, upper - setback, walls[0], shops, r);
    if (walls[0] === 'punch' || walls[0] === 'brick' || walls[0] === 'tile' || walls[0] === 'smallwin') {
      for (let f = 0; f < upper; f++) for (let c = 0; c < count; c++) if (r() < 0.26) parts.condenser(near, frame, rect[0] + ((c + 0.5) * (rect[2] - rect[0])) / count + 0.4, GROUND_FLOOR + step * f + 0.12, rect[3]);
    }
    // 옆벽의 실외기와 배관
    const flank = frame.inner(rect[2], 0, (rect[1] + rect[3]) / 2, Math.PI / 2);
    for (let f = 0; f < Math.min(upper, 7); f++) if (r() < 0.55) parts.condenser(near, flank, (r() - 0.5) * hz, GROUND_FLOOR + step * f + 0.5, 0);
    const back = frame.inner(rect[0], 0, (rect[1] + rect[3]) / 2, -Math.PI / 2);
    for (let f = 0; f < Math.min(upper, 7); f++) if (r() < 0.45) parts.condenser(near, back, (r() - 0.5) * hz, GROUND_FLOOR + step * f + 0.5, 0);
    near.tube(back, [hz * 0.7, 0, 0.12], 0.07, [hz * 0.7, top, 0.12], 0.07, 5, METAL);

    if (tall) {
      const words = shops.map((shop) => shop.split(':')[1]);
      // 세로 간판도 1층에 있는 가게의 것이다.
      const word = words.includes(tall) ? tall : words[seed % words.length];
      const n = [...word].length;
      const size = Math.max(0.6, Math.min(1.15, ((top - GROUND_FLOOR) * 0.8) / n / 1.14));
      const side = r() < 0.5 ? -1 : 1;
      const look = SIGNS[pick(r, [2, 3, 4, 7, 8, 5])];
      this.blade(site, word, side * (hx - 0.3), rect[3], GROUND_FLOOR + 0.8 + (n * size * 1.14) / 2, { ...look, size, power: 0.72, pulse: look.mode === 1 ? 1 + (seed % 5) : 0 });
    }
    if (roof) {
      const look: SignStyle = name === 'cafe' ? { size: 1.1, mode: 1, board: 5, ink: '#ffd49a', icon: 'cup' } : name === 'hotel' ? { size: 1.9, mode: 1, board: 14, ink: pick(r, ['#ffe2b0', '#a8e4ff', '#ffb07a']) } : { size: 1.5, mode: 1, board: 2, ink: '#ffffff', icon: 'fish' };
      this.topSign(site, roof, top + rim, topRect[3] - 0.4, topRect[2] - topRect[0], { ...look, power: 0.9 });
    }
    if (name === 'hotel') this.canopy(site);
    if (floors >= 18) parts.glow(frame, [topRect[0] + 1, top + rim + 0.6, topRect[1] + 1], '#ff2a1c', 2.6, 1.2, 1);
    // 거리에 고여 있는 불빛의 안개
    parts.glow(frame, [0, 3.2, hz + 2.2], name === 'food' ? '#ffb27a' : '#ffbe82', hx * 2.4 + 6, 0.075, 4);
  }

  /** 층마다 가로로 붙은 간판. 1층에서 들어갈 수 있는 가게의 이름만 건다. */
  private strips(site: Site, rect: Rect, step: number, upper: number, wall: string, shops: readonly string[], r: () => number): void {
    const { frame, base } = site;
    const wide = rect[2] - rect[0];
    const words = shops.map((shop) => shop.split(':')[1]);
    if (words.length === 0) return;
    for (let f = 0; f < Math.min(upper, 5); f++) {
      if (r() < 0.3) continue;
      const y = GROUND_FLOOR + step * f + (wall === 'ribbon' || wall === 'curtain' ? 0.44 : 0.36);
      const two = wide > 12 && r() < 0.5;
      for (const side of two ? [-1, 1] : [0]) {
        const look = SIGNS[Math.floor(r() * SIGNS.length)];
        const length = (two ? wide / 2 : wide) - 0.8 - (two ? 0 : r() * 3);
        const word = pick(r, words);
        this.parts.sign(base, frame.inner((side * wide) / 4, y, rect[3] + 0.09), word, { ...look, size: 0.5, length, power: 0.62 });
      }
    }
  }

  /** 저층부의 지붕이 드러난 자리 */
  private ledge(shell: Shell, frame: Frame, [x0, z0, x1, z1]: Rect, [a0, b0, a1, b1]: Rect, y: number, paint: Paint): void {
    shell.quad(frame, [x0, y, z1], [x1, y, z1], [a1, y, b1], [a0, y, b1], [0, 0, 1, 1], paint);
    shell.quad(frame, [a0, y, b0], [a0, y, b1], [x0, y, z1], [x0, y, z0], [0, 0, 1, 1], paint, [0, 1, 0]);
    shell.quad(frame, [a1, y, b1], [a1, y, b0], [x1, y, z0], [x1, y, z1], [0, 0, 1, 1], paint, [0, 1, 0]);
  }

  /** 호텔 입구의 지붕 */
  private canopy(site: Site): void {
    const { frame, hx, hz, near } = site;
    const { parts } = this;
    const x = site.rooms?.[0] ? -hx + 0.24 + site.rooms[0].w / 2 + site.rooms[0].door.x : -hx + (2 * hx) / 4;
    near.box(frame, x - 2, 3.05, hz, x + 2, 3.24, hz + 2.4, plain('#2f2a26', { rough: 0.4, metal: 0.3 }), 'frltd');
    near.box(frame, x - 1.8, 3.03, hz + 0.2, x + 1.8, 3.055, hz + 2.2, plain('#ffdcae', { e: 0.8 }), 'd');
    this.led(near, frame, x - 2, 3.1, hz + 2.41, x + 2, 3.18, hz + 2.41, '#ffce8c', 0, 1, 0.9);
    for (const k of [-1.85, 1.85]) {
      near.tube(frame, [x + k, 0, hz + 2.2], 0.06, [x + k, 3.05, hz + 2.2], 0.06, 6, METAL);
      const p = frame.at([x + k, 0, hz + 2.2]);
      parts.solids.push({ type: 'circle', x: p[0], z: p[2], r: 0.1 });
    }
    parts.glow(frame, [x, 2.9, hz + 1.4], '#ffcf94', 4.2, 0.18, 4);
  }

  /** 뒤쪽 줄의 건물 */
  middle(site: Site, name: string, floors: number, shops: readonly string[]): void {
    const { frame, hx, hz, height, foot, seed, base, near } = site;
    const { parts } = this;
    const r = seeded(seed);
    const style = STYLES[name] ?? STYLES.mixed;
    const k = Math.floor(r() * style.tints.length);
    const tint = tintOf(style.tints[k]);
    const sides = tintOf((style.sides ?? style.tints)[k]);
    const rect: Rect = [-hx, -hz, hx, hz];
    const trim = plain(style.trim, { rough: 0.7 });
    let from = GROUND_FLOOR;
    let count = floors - 1;
    if (shops.length) {
      this.shops(site, hz, [-hx, hx], shops, r, plain(style.tints[k], { layer: parts.layer('granite') }), plain(style.trim, { layer: parts.layer('groove') }), false);
      parts.body(base, frame, rect, -foot, GROUND_FLOOR, 1, ['', 'granite', 'sidewall', 'granite'], sides, 0.4, seed);
    } else {
      // 빌라: 1층은 주차장이라 어둡다.
      from = VILLA_BASE;
      count = floors;
      parts.body(base, frame, rect, -foot, from, 1, ['louvre', 'granite', 'granite', 'granite'], tintOf('#6f6a62'), 0, seed);
      this.door(site);
    }
    const choice: Four = name === 'villa' && !shops.length ? [villaWall((seed - 5) / 13), 'smallwin', k < 2 ? 'sidewall' : 'smallwin', 'smallwin'] : name === 'food' && r() < 0.5 ? ['ribbon', 'panel', 'sidewall', 'sidewall'] : name === 'tower' && r() < 0.4 ? ['hotel', 'groove', 'sidewall', 'groove'] : style.walls;
    const walls = this.facing(site, choice);
    if (count > 0) parts.body(base, frame, rect, from, height, count, walls, tint, style.lit * 0.9, seed + 5, sides);
    parts.body(base, frame, rect, height, height + RIM, 1, ['groove', 'groove', 'groove', 'groove'], tint, 0, seed);
    this.crown(site, rect, height, r, trim);
    if (name === 'food' || name === 'mixed') this.strips(site, rect, (height - from) / Math.max(1, count), Math.min(count, 2), walls[0], shops, r);
    if (shops.length && r() < 0.42 && floors > 3) {
      const word = shops[Math.floor(r() * shops.length)].split(':')[1];
      const size = Math.min(0.85, ((height - from) * 0.7) / [...word].length / 1.14);
      const look = SIGNS[pick(r, [2, 3, 4, 7, 8, 5, 0])];
      const side = r() < 0.5 ? -1 : 1;
      this.blade(site, word, side * (hx - 0.3), hz, from + 0.9 + ([...word].length * size * 1.14) / 2, { ...look, size, power: 0.66 });
    }
    for (let f = 0; f < Math.min(count, 5); f++) {
      const y = from + ((height - from) / count) * f + 0.4;
      if (r() < 0.5) parts.condenser(near, frame.inner(hx, 0, 0, Math.PI / 2), (r() - 0.5) * hz, y, 0);
      if (r() < 0.5) parts.condenser(near, frame.inner(-hx, 0, 0, -Math.PI / 2), (r() - 0.5) * hz, y, 0);
    }
    if (name === 'tower' && floors >= 18) {
      parts.glow(frame, [0, height + 3.6, -hz + 2], '#ff2a1c', 2.6, 1.1, 1);
      const hex = pick(r, ['#ffd9a0', '#a8dcff', '#ffe6c4']);
      for (const [x0, z0, x1, z1] of [[-hx, hz, hx, hz], [hx, hz, hx, -hz], [-hx, -hz, -hx, hz]]) {
        const [ox, oz] = [Math.sign(z0 - z1) * 0.04 * (x0 === x1 ? 1 : 0), x0 === x1 ? 0 : 0.04];
        this.led(base, frame, x0 + ox, height + RIM - 0.4, z0 + oz, x1 + ox, height + RIM - 0.05, z1 + oz, hex, 0, seed, 0.55);
      }
    }
  }

  /** 아파트 한 동 */
  block(site: Site, slab: boolean, floors: number, number: number): void {
    const { frame, hx, hz, height, foot, seed, base } = site;
    const { parts } = this;
    const [body, accent] = [['#d9d5cb', '#4c7088'], ['#d6cdbc', '#a2684a'], ['#cfd3d3', '#5a7f70'], ['#dccfb9', '#7a6a72']][Math.floor(number / 100) % 4];
    const tint = tintOf(body);
    const band = tintOf(accent);
    const low = BLOCK_BASE;
    const step = (height - low) / floors;
    const digits = String(number);
    if (slab) {
      parts.body(base, frame, [-hx, -hz, hx, hz], -foot, low, 1, ['', 'granite', 'granite', 'granite'], tintOf('#8f8a82'), 0, seed);
      this.entrance(site, hx, tintOf('#8f8a82'), digits);
      const cut = Math.round(floors * 0.72);
      parts.wall(base, frame, [-hx, hz], [hx, hz], low, height, 'veranda', floors, tint, 0.52, seed);
      parts.wall(base, frame, [hx, -hz], [-hx, -hz], low, height, 'corridor', floors, tint, 1, seed + 3);
      for (const [a, b, turn, x] of [[[hx, hz], [hx, -hz], Math.PI / 2, hx], [[-hx, -hz], [-hx, hz], -Math.PI / 2, -hx]] as const) {
        parts.wall(base, frame, a, b, low, low + step * cut, 'groove', cut, tint, 0, seed);
        parts.wall(base, frame, a, b, low + step * cut, height, 'groove', floors - cut, band, 0, seed);
        // 옆벽에 크게 적은 동 번호
        this.number(base, frame.inner(x, height - step * 2.2, 0, turn), digits, 2.7);
      }
      parts.body(base, frame, [-hx, -hz, hx, hz], height, height + 1.1, 1, ['groove', 'groove', 'groove', 'groove'], band, 0, seed);
      base.quad(frame, [-hx, height, hz], [hx, height, hz], [hx, height, -hz], [-hx, height, -hz], [0, 0, 1, 1], plain('#7f8a84', { ao: [0.7, 0.7] }));
      for (const x of [-hx * 0.55, hx * 0.5]) {
        base.box(frame, x - 3, height, -hz + 1, x + 3, height + 4.2, hz - 2, plain(body, { layer: parts.layer('groove') }), 'fbrl', 3.2);
        base.box(frame, x - 3.3, height + 4.2, -hz + 0.7, x + 3.3, height + 4.6, hz - 1.7, plain(accent), 'fbrlt');
      }
    } else {
      // 탑상형: 두 상자가 엇갈려 네 귀퉁이가 들어간다.
      const arms: Rect[] = [[-hx, -hz * 0.56, hx, hz * 0.56], [-hx * 0.56, -hz, hx * 0.56, hz]];
      arms.forEach((rect, i) => {
        const h = height - (i ? 0 : step * 2);
        const n = floors - (i ? 0 : 2);
        parts.body(base, frame, rect, -foot, low, 1, [i ? '' : 'granite', 'granite', 'granite', 'granite'], tintOf('#7f7b75'), 0, seed);
        if (i) this.entrance(site, rect[2], tintOf('#7f7b75'), digits);
        const walls: Four = i ? ['veranda', 'smallwin', 'veranda', 'smallwin'] : ['smallwin', 'veranda', 'smallwin', 'veranda'];
        parts.body(base, frame, rect, low, h, n, walls, tint, 0.5, seed + i * 5);
        parts.body(base, frame, rect, h, h + 1.4, 1, ['groove', 'groove', 'groove', 'groove'], band, 0, seed);
        base.quad(frame, [rect[0], h + 0.3, rect[3]], [rect[2], h + 0.3, rect[3]], [rect[2], h + 0.3, rect[1]], [rect[0], h + 0.3, rect[1]], [0, 0, 1, 1], plain('#7f8a84'));
        this.led(base, frame, rect[0], h + 1.1, rect[3] + 0.05, rect[2], h + 1.45, rect[3] + 0.05, '#ffe0b0', 0, 1, 0.5);
      });
      base.box(frame, -hx * 0.4, height, -hz * 0.4, hx * 0.4, height + 5, hz * 0.4, plain(body, { layer: parts.layer('louvre') }), 'fbrl', 3);
      base.box(frame, -hx * 0.46, height + 5, -hz * 0.46, hx * 0.46, height + 5.6, hz * 0.46, plain(accent), 'fbrlt');
      this.number(base, frame.inner(0, height - step * 1.4, hz + 0.02), digits, 2.2);
    }
    if (floors > 17) parts.glow(frame, [0, height + 6.4, 0], '#ff2a1c', 3, 1.3, 1);
  }

  /** 벽에 칠한 큰 숫자. 배경 판 없이 벽의 색 위에 그린다. */
  private number(shell: Shell, frame: Frame, digits: string, size: number): void {
    this.parts.sign(shell, frame.inner(0, 0, 0.03), digits, { size, mode: 2, board: 15, ink: '#3c4a56', power: 0.12, depth: 0 });
  }

  /** 벽에 난 문. 앞에 서면 버튼으로 들어간다. */
  private door({ frame: whole, hz, foot, near, openings }: Site): void {
    const { door } = openings ?? {};
    if (!door) return;
    const { parts } = this;
    const frame = whole.inner(door.x, 0, hz);
    const leaf = plain(door.trim, { rough: 0.55 });
    near.box(frame, -0.72, -foot, 0, 0.72, 0.06, 0.62, plain('#8c8880', { rough: 0.85 }), 'frlt');
    near.box(frame, -0.6, 0.06, 0, 0.6, 2.2, 0.07, plain('#e4ddcf', { rough: 0.7 }), 'frlt');
    near.box(frame, -0.48, 0.06, 0.07, 0.48, 2.08, 0.1, leaf, 'frlt');
    near.box(frame, -0.26, 1.25, 0.1, 0.26, 1.8, 0.11, plain('#ffdca8', { e: 0.75 }), 'f');
    near.box(frame, 0.32, 0.98, 0.1, 0.38, 1.12, 0.15, METAL, 'frlt');
    near.box(frame, -0.85, 2.36, 0, 0.85, 2.44, 0.7, plain(door.trim, { rough: 0.7 }), 'frltd');
    near.box(frame, -0.08, 2.24, 0.1, 0.08, 2.36, 0.26, BULB, 'frld');
    parts.glow(frame, [0, 2.2, 0.35], '#ffc88a', 1, 0.5);
  }

  /** 아파트의 유리 현관. half는 앞벽 폭의 절반이다. */
  private entrance(site: Site, half: number, tint: readonly [number, number, number], digits: string): void {
    const { frame, hz, foot, base, near, seed, openings } = site;
    const { parts } = this;
    const lobby = openings?.lobby;
    const wall = (x0: number, x1: number, y0 = -foot) => parts.wall(base, frame, [x0, hz], [x1, hz], y0, BLOCK_BASE, 'granite', 1, tint, 0, seed);
    if (!lobby || lobby.aloft) {
      wall(-half, half);
      if (lobby) this.door({ ...site, openings: { door: { x: 0, trim: lobby.trim } } });
      return;
    }
    const w = lobby.w / 2;
    wall(-half, -w);
    wall(w, half);
    base.quad(frame, [-w, -foot, hz], [w, -foot, hz], [w, 0.1, hz], [-w, 0.1, hz], [0, 0, 1, 1], plain('#8c8880', { rough: 0.8 }));
    this.glazing(site, lobby, hz);
    near.box(frame, -w - 0.3, BLOCK_BASE, hz, w + 0.3, BLOCK_BASE + 0.18, hz + 1.7, plain('#39424c', { rough: 0.5 }), 'frltd');
    parts.sign(near, frame.inner(0, BLOCK_BASE + 0.52, hz + 1.6), `${digits}동`, { size: 0.5, mode: 0, board: 2, ink: '#ffffff', power: 0.7 });
    parts.glow(frame, [0, 2.8, hz + 0.9], '#ffd9a8', 3.6, 0.2, 4);
  }

  /** 로비의 유리와 그 둘레. z는 바깥 벽의 앞면이다. */
  private glazing(site: Site, lobby: RoomSite, z: number): void {
    const { frame, base, near, seed } = site;
    const w = lobby.w / 2;
    const deep = z - RECESS;
    this.panels.set(lobby.id, { shell: base, quad: base.quads });
    this.parts.shop(base, frame, -w, w, 0.1, deep, lobby, 0.95, seed);
    near.box(frame, -w, 0, deep, w, 0.1, z + 0.02, plain('#8c8880', { rough: 0.8 }), 'ft');
    const jamb = { ...plain('#6f6a64', { rough: 0.7 }), ao: [0.6, 0.7] as const };
    near.quad(frame, [-w, 0, z], [-w, 0, deep], [-w, 3.2, deep], [-w, 3.2, z], [0, 0, 1, 1], jamb);
    near.quad(frame, [w, 0, deep], [w, 0, z], [w, 3.2, z], [w, 3.2, deep], [0, 0, 1, 1], jamb);
    near.quad(frame, [-w, 3.2, deep], [w, 3.2, deep], [w, 3.2, z], [-w, 3.2, z], [0, 0, 1, 1], { ...WHITE, e: 0.16, ao: [0.7, 0.8] });
  }

  /** 산비탈과 골목의 낮은 집 */
  house(site: Site, floors: number, low: boolean): void {
    const { frame, hx, hz, height, foot, seed, base } = site;
    const { parts } = this;
    const r = seeded(seed);
    const tint = tintOf(pick(r, low ? ['#e6dccb', '#d9c9b0', '#cfd8d6', '#e9e4d8', '#c4b7a2', '#d3bea9'] : ['#8c6253', '#ab8a70', '#c4b9a5', '#96918a']));
    const wall = low ? 'punch' : 'brick';
    const rect: Rect = [-hx, -hz, hx, hz];
    parts.body(base, frame, rect, -foot, 0, 1, ['granite', 'granite', 'granite', 'granite'], tintOf('#8f887c'), 0, seed);
    parts.body(base, frame, rect, 0, height, floors, [wall, 'sidewall', 'sidewall', wall], tint, 0.42, seed);
    this.door(site);
    const roof = pick(r, ['#3f6f8f', '#4a8a6a', '#b5653a', '#8a4a34', '#6f7478', '#c07a45', '#35586f']);
    const paint = plain(roof, { rough: 0.62, layer: parts.layer('louvre') });
    if (low && r() < 0.62) {
      // 박공지붕
      const o = 0.4;
      const h = Math.min(hx, hz) * 0.62;
      const wideX = hx >= hz;
      const f = wideX ? frame : frame.inner(0, 0, 0, Math.PI / 2);
      const [lx, lz] = wideX ? [hx, hz] : [hz, hx];
      base.quad(f, [-lx - o, height - 0.18, lz + o], [lx + o, height - 0.18, lz + o], [lx + o, height + h, 0], [-lx - o, height + h, 0], [0, 0, lx / 1.5, lz / 1.5], paint);
      base.quad(f, [lx + o, height - 0.18, -lz - o], [-lx - o, height - 0.18, -lz - o], [-lx - o, height + h, 0], [lx + o, height + h, 0], [0, 0, lx / 1.5, lz / 1.5], paint);
      const gable: Paint = { kind: KIND.plain, a: parts.layer('panel') + 1, b: 210, tint };
      base.quad(f, [lx, height, lz], [lx, height, -lz], [lx, height + h - 0.1, 0], [lx, height + h - 0.1, 0], [0, 0, 1, 1], gable);
      base.quad(f, [-lx, height, -lz], [-lx, height, lz], [-lx, height + h - 0.1, 0], [-lx, height + h - 0.1, 0], [0, 0, 1, 1], gable);
    } else {
      // 평지붕: 난간벽과 초록 방수 페인트, 물탱크
      parts.body(base, frame, rect, height, height + 0.7, 1, ['groove', 'groove', 'groove', 'groove'], tint, 0, seed);
      base.quad(frame, [-hx, height + 0.1, hz], [hx, height + 0.1, hz], [hx, height + 0.1, -hz], [-hx, height + 0.1, -hz], [0, 0, hx / 2.5, hz / 2.5], plain(pick(r, ['#5f8f72', '#4f86a0', '#8b8f8c', '#6d9a80']), { layer: parts.layer('roof'), ao: [0.8, 0.8] }));
      if (r() < 0.5) parts.tank(base, frame, hx * 0.45, -hz * 0.4, height, 0.7, pick(r, ['#4f86b5', '#d9c24a', '#b9bfc4']), 6);
      else base.box(frame, -hx * 0.7, height, -hz * 0.7, -hx * 0.7 + 2.4, height + 2.3, -hz * 0.7 + 2.6, plain('#cfc6b6'), 'fbrlt');
    }
  }

  /** 마린시티의 유리 탑. 배의 돛처럼 휜 렌즈 모양의 평면이 위로 갈수록 좁아지고 비틀린다. */
  sail(site: Site, foot_: CityData['footprints'][number], taper: number, twist: number, cut: number): void {
    const { frame, hx, hz, height, foot, seed, base, openings } = site;
    const { parts } = this;
    const r = seeded(seed);
    const around = SAIL_SIDES;
    const rings = 7;
    const [cw, ch] = parts.cell('fin');
    const glass: Paint = { kind: KIND.wall, a: parts.layer('fin'), b: seed & 255, tint: tintOf(pick(r, ['#c3cbd1', '#b4bcc4', '#d2cfc8'])), e: 0.33 + r() * 0.08 };
    const at = (i: number, t: number) => sailRing(foot_, taper, twist, cut, i, t);
    const length = [0];
    for (let i = 1; i <= around; i++) {
      const [[ax, , az], [bx, , bz]] = [at(i - 1, 0), at(i, 0)];
      length.push(length[i - 1] + Math.hypot(ax - bx, az - bz));
    }
    const bays = Math.round(length[around] / cw);
    const floors = Math.round(height / ch);
    const lobby = openings?.lobby?.aloft ? undefined : openings?.lobby;
    const half = lobby ? lobby.w / 2 + 0.24 : 0;
    const stone = tintOf('#8f8a82');
    parts.body(base, frame, [-hx * 0.96, -hz, hx * 0.96, hz], -foot - 1, 0.4, 1, [lobby ? '' : 'granite', 'granite', 'granite', 'granite'], stone, 0, seed);
    if (lobby) for (const [x0, x1] of [[-hx * 0.96, -half], [half, hx * 0.96]]) parts.wall(base, frame, [x0, hz], [x1, hz], -foot - 1, 0.4, 'granite', 1, stone, 0, seed);
    /** 앞쪽 가운데 면에서 로비의 지붕 아래를 비운다. */
    const hole = lobby ? 3.3 / (height / rings) : 0;
    for (let k = 0; k < rings; k++) {
      const t0 = k / rings;
      const t1 = (k + 1) / rings;
      for (let i = 0; i < around; i++) {
        // 각도가 늘어나는 쪽이 바깥에서 볼 때 왼쪽이다.
        let [a, b, c, d] = [at(i + 1, t0), at(i, t0), at(i, t1), at(i + 1, t1)];
        const u0 = (-length[i + 1] / length[around]) * bays + bays;
        const u1 = (-length[i] / length[around]) * bays + bays;
        const cutOut = k === 0 && i === 3 ? hole : 0;
        const up = (p: readonly number[], q: readonly number[]) => p.map((v, n) => v + (q[n] - v) * cutOut) as unknown as [number, number, number];
        if (cutOut) [a, b, c, d] = [up(a, d), up(b, c), c, d];
        base.quad(frame, a, b, c, d, [u0, floors * (t0 + cutOut / rings), u1, floors * t1], glass);
      }
    }
    if (lobby) this.portal(site, lobby);
    else if (openings?.lobby) this.door({ ...site, hz: sailFront(hz), openings: { door: { x: 0, trim: openings.lobby.trim } } });
    if (openings?.sky) {
      // 전망대가 있는 층은 바깥에서도 빛나는 띠로 보인다.
      const floor = openings.sky.y - frame.y;
      const band: Paint = { kind: KIND.led, a: 0, b: seed & 63, tint: tintOf('#ffe0a8'), e: 0.9 };
      for (const [low, high] of [[floor - 0.45, floor - 0.1], [floor + 3.5, floor + 3.8]]) for (let i = 0; i < around; i++) {
        const [p, q, s, t] = [sailAt(foot_, taper, twist, cut, i + 1, low), sailAt(foot_, taper, twist, cut, i, low), sailAt(foot_, taper, twist, cut, i, high), sailAt(foot_, taper, twist, cut, i + 1, high)].map(([x, z]) => [x * 1.012, z * 1.012]);
        base.quad(frame, [p[0], low, p[1]], [q[0], low, q[1]], [s[0], high, s[1]], [t[0], high, t[1]], [0, 0, 1, 1], band);
      }
    }
    // 꼭대기의 빛나는 테와 지붕
    const hex = pick(r, ['#ffe2b8', '#bfe4ff', '#ffd0a0', '#d8ecff']);
    const led: Paint = { kind: KIND.led, a: 0, b: seed & 63, tint: tintOf(hex), e: 0.8 };
    for (let i = 0; i < around; i++) {
      const [p, q] = [at(i + 1, 1), at(i, 1)];
      base.quad(frame, [p[0] * 1.01, p[1] - 0.2, p[2] * 1.01], [q[0] * 1.01, q[1] - 0.2, q[2] * 1.01], [q[0] * 1.01, q[1] + 0.9, q[2] * 1.01], [p[0] * 1.01, p[1] + 0.9, p[2] * 1.01], [0, 0, 1, 1], led);
    }
    for (let i = 0; i < around / 2 - 1; i++) base.quad(frame, at(around - i, 1), at(around - i - 1, 1), at(i + 1, 1), at(i, 1), [0, 0, 1, 1], plain('#7b858c', { rough: 0.5 }), [0, 1, 0]);
    // 세로로 선 등뼈
    const spine: Paint = { ...led, a: 1, e: 0.55 };
    for (let k = 0; k < rings; k++) {
      const [p, q] = [at(0, k / rings), at(0, (k + 1) / rings)];
      base.quad(frame, [p[0] + 0.25, p[1], p[2] + 0.3], [p[0] + 0.25, p[1], p[2] - 0.3], [q[0] + 0.25, q[1], q[2] - 0.3], [q[0] + 0.25, q[1], q[2] + 0.3], [0, p[1], 1, q[1]], spine);
    }
    const tip = at(0, 1);
    parts.glow(frame, [tip[0] * 0.9, tip[1] + 1.4, tip[2]], '#ff2a1c', 4, 1.6, 1);
  }

  /** 유리 탑의 앞으로 나온 전망대 입구 */
  private portal(site: Site, lobby: RoomSite): void {
    const { frame, hz, foot, base, near } = site;
    const { parts } = this;
    const w = lobby.w / 2;
    const [back, front] = [sailFront(hz) - 0.7, sailFront(hz) + PORTAL + RECESS];
    const metal = plain('#33383f', { rough: 0.4, metal: 0.35 });
    for (const side of [-1, 1]) base.box(frame, side < 0 ? -w - 0.24 : w, -foot, back, side < 0 ? -w : w + 0.24, 3.2, front, metal, 'frl');
    base.box(frame, -w - 0.5, 3.2, back, w + 0.5, 4.1, front + 0.5, metal, 'frltd');
    base.quad(frame, [-w, -foot, front], [w, -foot, front], [w, 0.1, front], [-w, 0.1, front], [0, 0, 1, 1], plain('#8c8880', { rough: 0.8 }));
    this.glazing(site, lobby, front);
    parts.sign(base, frame.inner(0, 3.65, front + 0.58), '전망대', { size: 0.62, mode: 1, board: 14, ink: '#ffd9a0', icon: 'sun', power: 0.9, length: Math.min(5, lobby.w - 0.6) });
    this.led(near, frame, -w - 0.5, 3.24, front + 0.51, w + 0.5, 3.32, front + 0.51, '#ffce8c', 0, 1, 0.9);
    parts.glow(frame, [0, 2.6, front + 0.9], '#ffcf94', 5, 0.2, 4);
  }

  /** 지도 바깥의 건물: 네 벽과 지붕뿐이다. */
  distant(shell: Shell, frame: Frame, hx: number, hz: number, height: number, kind: number, seed: number): void {
    const { parts } = this;
    const r = seeded(seed);
    const name = (['veranda', 'fin', 'punch', 'ribbon'] as const)[kind] ?? 'veranda';
    const [cw, ch] = parts.cell(name);
    const paint: Paint = { kind: KIND.wall, a: parts.layer(name), b: seed & 255, tint: tintOf(pick(r, ['#dcd9d0', '#c9ccce', '#d6cdbd', '#b9bfc4'])), e: 0.46 };
    const c: [number, number][] = [[-hx, hz], [hx, hz], [hx, -hz], [-hx, -hz]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [c[i], c[(i + 1) % 4]];
      const n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / cw));
      shell.quad(frame, [a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], height, b[1]], [a[0], height, a[1]], [0, 0, n, Math.round(height / ch)], paint);
    }
    shell.quad(frame, [-hx, height, hz], [hx, height, hz], [hx, height, -hz], [-hx, height, -hz], [0, 0, 1, 1], plain('#7f8a84'));
    if (height > 60) parts.glow(frame, [0, height + 2, 0], '#ff2a1c', 5, 1.6, 1);
  }
}
