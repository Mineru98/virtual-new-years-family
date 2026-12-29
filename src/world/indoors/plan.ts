import {
  bedding, bell, bench, book, bowl, cat, ceilingLight, chair, claw, counter, cross, cup, curtains, cushion, espresso, floorLamp, frame, fridge, gondola, lantern, pendant, potted, register, roundTable, rug, S, screen, shelf,
  showcase, skin, soban, sofa, spot, stool, stove, table, tank, vase, wallShelf, washer,
} from './furniture';
import { Maker, MOVE, PAT, type Skin } from './maker';
import { tableOf } from './menu';
import type { PictureName } from './pictures';
import { CABIN, liftAt, SHAFT, toneOf, type RoomKind, type RoomSite } from './site';

/** 방마다의 마감과 가구 배치. 문에서 안쪽 벽까지 이어지는 길은 늘 비워 둔다. */

const T = Math.PI / 2;
/** 문 앞에서 안쪽으로 비워 두는 길의 폭의 절반 */
const AISLE = 0.68;

interface Look {
  wall: Skin;
  /** 벽 아래쪽에 덧대는 판. 없으면 낮은 걸레받이만 두른다. */
  dado?: Skin;
  floor: Skin;
  ceiling?: Skin;
  back?: Skin;
}

const paint = (hex: string) => skin(hex, PAT.plaster, 0.9);
const woodFloor = (hex: string) => skin(hex, PAT.floorWood, 0.42);
const tileFloor = (hex: string) => skin(hex, PAT.floorTile, 0.28);

/** 문 옆의 두 구역 [x0, x1]. 0은 왼쪽, 1은 오른쪽이다. */
interface Zone {
  side: -1 | 1;
  x0: number;
  x1: number;
  w: number;
  /** 벽의 x */
  wall: number;
  /** 벽에 붙여 놓는 가구의 방향 */
  turn: number;
}

class Room {
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly dx: number;
  readonly zones: readonly [Zone, Zone];

  constructor(readonly m: Maker) {
    const { w, d, h, door } = m.site;
    [this.w, this.d, this.h, this.dx] = [w, d, h, door.x];
    const zone = (side: -1 | 1): Zone => {
      const [x0, x1] = side < 0 ? [-w / 2, door.x - AISLE] : [door.x + AISLE, w / 2];
      return { side, x0, x1, w: x1 - x0, wall: (side * w) / 2, turn: side < 0 ? T : -T };
    };
    this.zones = [zone(-1), zone(1)];
  }

  /** 벽을 바라보고 선 좌표. x는 벽을 따라가고 z=0이 벽면이다. */
  onWall(where: Zone | 'back' | 'front', along: number, run: () => void): void {
    if (where === 'back') this.m.at(along, -this.d, 0, run);
    else if (where === 'front') this.m.at(along, 0, Math.PI, run);
    else this.m.at(where.wall, along, where.turn, run);
  }

  /** from에서 to까지(안쪽으로) step 간격으로 나눈 가운데 자리들 */
  rows(from: number, to: number, step: number): number[] {
    const n = Math.max(0, Math.floor((from - to) / step + 0.02));
    return Array.from({ length: n }, (_, i) => from - ((i + 0.5) * (from - to)) / n);
  }

  /** 바닥, 벽, 천장과 앞쪽의 유리 */
  shell({ wall, dado, floor, ceiling = paint('#f0ebe0'), back: plain = wall }: Look): void {
    const { m, w, d, h } = this;
    const back = m.site.basalt ? skin('#7d776f', PAT.stone, 0.95) : plain;
    m.quad([-w / 2, 0, 0.12], [w / 2, 0, 0.12], [w / 2, 0, -d], [-w / 2, 0, -d], floor);
    m.panel([-w / 2, h, -d], [w / 2, h, -d], [-w / 2, h, 0], ceiling, 0.9);
    const side = (x: number, turn: number, s: Skin, length: number, z: number) => m.at(x, z, turn, () => this.wallFace(length, s, dado));
    side(-w / 2, T, wall, d, -d / 2);
    side(w / 2, -T, wall, d, -d / 2);
    const shaft = m.site.lift && liftAt(m.site);
    if (shaft && shaft.z < -d + 0.1) {
      // 승강기 문이 있는 뒷벽
      const half = CABIN.door / 2 + 0.08;
      for (const [x0, x1] of [[-w / 2, shaft.x - half], [shaft.x + half, w / 2]]) m.at((x0 + x1) / 2, -d, 0, () => this.wallFace(x1 - x0, back, dado));
      m.at(shaft.x, -d, 0, () => (m.panel([-half, 2.2, 0], [half, 2.2, 0], [-half, h, 0], back, 0.8), landing(m)));
    } else side(0, 0, back, w, -d);
    if (m.site.glass) this.glassFront();
    else this.solidFront(wall, dado);
  }

  private wallFace(length: number, s: Skin, dado?: Skin): void {
    const { m, h } = this;
    m.panel([-length / 2, 0, 0], [length / 2, 0, 0], [-length / 2, h, 0], s, 0.8);
    if (dado) {
      m.panel([-length / 2, 0, 0.02], [length / 2, 0, 0.02], [-length / 2, 0.95, 0.02], dado, 0.95);
      m.box(-length / 2, 0.95, 0, length / 2, 1, 0.045, dado, 'ftd');
    }
    m.box(-length / 2, 0, 0, length / 2, 0.09, 0.035, dado ?? S.white, 'ft');
    m.box(-length / 2, h - 0.07, 0, length / 2, h, 0.05, S.white, 'fd');
  }

  /** 거리 쪽이 모두 유리인 가게의 앞면. 가운데 칸이 옆으로 밀리며 열린다. */
  private glassFront(): void {
    const { m, w, h } = this;
    const { door, trim } = m.site;
    const s = skin(trim, PAT.none, 0.45, 0.25);
    const [a, b] = [door.x - door.w / 2, door.x + door.w / 2];
    const fixed = (x0: number, x1: number) => {
      if (x1 - x0 < 0.1) return;
      const n = Math.max(1, Math.round((x1 - x0) / 1.3));
      m.box(x0, 0, 0, x1, 0.22, 0.07, s, 'fbt');
      for (let i = 0; i < n; i++) {
        const [l, r] = [x0 + (i * (x1 - x0)) / n, x0 + ((i + 1) * (x1 - x0)) / n];
        m.pane([l, 0.22, 0.03], [r, 0.22, 0.03], [r, h, 0.03], [l, h, 0.03]);
        if (i > 0) m.box(l - 0.03, 0.22, 0, l + 0.03, h, 0.07, s, 'fbrl');
      }
    };
    fixed(-w / 2, a);
    fixed(b, w / 2);
    for (const x of [a, b]) m.box(x - 0.035, 0, 0, x + 0.035, h, 0.08, s, 'fbrl');
    m.box(-w / 2, 2.32, -0.005, w / 2, 2.39, 0.08, s, 'fbtd');
    m.box(-w / 2, h - 0.08, 0, w / 2, h, 0.07, s, 'fbd');
    m.pane([a, 2.39, 0.03], [b, 2.39, 0.03], [b, h, 0.03], [a, h, 0.03]);
    m.moving(MOVE.door, () => {
      const z = -0.05;
      m.pane([a + 0.05, 0.08, z], [b - 0.05, 0.08, z], [b - 0.05, 2.32, z], [a + 0.05, 2.32, z]);
      m.box(a, 0.01, z - 0.02, b, 0.09, z + 0.02, s, 'fbt');
      m.box(a, 2.24, z - 0.02, b, 2.31, z + 0.02, s, 'fbd');
      for (const [l, r] of [[a, a + 0.06], [b - 0.06, b]]) m.box(l, 0.09, z - 0.02, r, 2.24, z + 0.02, s, 'fbrl');
      for (const k of [-0.035, 0.025]) m.box(a + 0.12, 0.85, z + k, a + 0.15, 1.35, z + k + 0.015, S.brass, 'fbrl');
    });
    // 문 앞의 깔개와 영업 안내
    m.flat('rug', door.x, 0.008, -0.75, 1.1, 0.6, { rough: 1 });
    if (m.site.kind !== 'lobby' && m.site.kind !== 'atrium') m.at(door.x > 0 ? a - 0.55 : b + 0.55, 0.075, 0, () => {
      m.picture('open', 0, 1.35, 0.01, 0.5, 0.25, 0, { emit: 0.12 });
      m.picture('open', 0, 1.35, 0, 0.5, 0.25, Math.PI, { emit: 0.12 });
    });
  }

  /** 마을 집의 앞벽. 창이 있는 곳만 비워 둔다. */
  private solidFront(wall: Skin, dado?: Skin): void {
    const { m, w, h } = this;
    const { windows, door, leaf } = m.site;
    // 창틀은 문과 같은 재료이다. 나무 문이나 철문이면 밝은 나무로 짠다.
    const sash = leaf && leaf !== 'half' ? skin(m.site.trim, leaf === 'glass' ? PAT.none : PAT.wood, 0.5, 0.15) : S.pale;
    m.at(0, 0, Math.PI, () => {
      let from = -w / 2;
      const spans: (readonly [number, number, number, number, boolean?])[] = windows.map(([x0, y0, x1, y1]) => [-x1, y0, -x0, y1] as const);
      if (leaf) spans.push([-door.x - 0.47, 0, -door.x + 0.47, 2.06, true]);
      spans.sort((p, q) => p[0] - q[0]);
      for (const [x0, y0, x1, y1, way] of spans) {
        if (way) {
          m.panel([from, 0, 0], [x0, 0, 0], [from, h, 0], wall, 0.8);
          m.panel([x0, y1, 0], [x1, y1, 0], [x0, h, 0], wall, 0.8);
          this.leaf(x0, x1, y1, sash);
          from = x1;
          continue;
        }
        m.panel([from, 0, 0], [x0, 0, 0], [from, h, 0], wall, 0.8);
        m.panel([x0, 0, 0], [x1, 0, 0], [x0, y0, 0], wall, 0.8);
        m.panel([x0, y1, 0], [x1, y1, 0], [x0, h, 0], wall, 0.8);
        // 창틀, 창턱, 유리
        m.box(x0, y0 - 0.04, -0.12, x1, y0, 0.08, sash, 'frlt');
        m.box(x0, y1, -0.12, x1, y1 + 0.05, 0.03, sash, 'frld');
        for (const x of [x0, x1]) m.box(x - 0.03, y0, -0.12, x + 0.03, y1, 0.03, sash, 'frl');
        const bars = leaf === 'paper' ? Math.round((x1 - x0) / 0.2) : Math.max(2, Math.round((x1 - x0) / 1.25));
        for (let i = 1; i < bars; i++) m.box(x0 + ((x1 - x0) * i) / bars - 0.016, y0, -0.06, x0 + ((x1 - x0) * i) / bars + 0.016, y1, -0.02, sash, 'frl');
        m.pane([x0, y0, -0.05], [x1, y0, -0.05], [x1, y1, -0.05], [x0, y1, -0.05]);
        from = x1;
      }
      m.panel([from, 0, 0], [w / 2, 0, 0], [from, h, 0], wall, 0.8);
      m.box(-w / 2, 0, 0, w / 2, 0.09, 0.03, dado ?? S.white, 'ft');
    });
    // 승강기로 오르내리는 집에는 앞벽에 문이 없고, 위층의 집은 계단이 뒷벽 쪽에 있다.
    if (m.site.lift) return;
    const rear = m.site.gate !== undefined;
    if (!leaf) m.at(0, rear ? -this.d : 0, rear ? 0 : Math.PI, () => {
      // 나무 문
      const x = rear ? door.x : -door.x;
      const s = skin(m.site.trim, PAT.wood, 0.6);
      m.box(x - 0.52, 0, 0, x + 0.52, 2.12, 0.05, S.dark, 'frlt');
      m.box(x - 0.45, 0.02, 0.05, x + 0.45, 2.05, 0.07, s, 'frlt');
      for (const [y0, y1] of [[0.2, 0.95], [1.1, 1.9]]) m.box(x - 0.33, y0, 0.07, x + 0.33, y1, 0.085, s, 'frltd');
      m.lathe(x + 0.36, 1, 0.1, [[0.001, 0], [0.028, 0.02], [0.028, 0.035], [0.001, 0.055]], 8, S.brass);
    });
    m.thing('leave', rear ? '계단으로 내려가기' : '밖으로 나가기', door.x, 1.1, rear ? -this.d + 0.1 : -0.1, 1.15);
  }

  /** 앞문의 문짝. 바깥에서 보이는 문과 같은 모양이다. */
  private leaf(x0: number, x1: number, top: number, frame: Skin): void {
    const { m } = this;
    const { leaf, trim } = m.site;
    for (const x of [x0, x1]) m.box(x - 0.04, 0, -0.12, x + 0.04, top, 0.04, frame, 'frl');
    m.box(x0, top, -0.12, x1, top + 0.06, 0.04, frame, 'frld');
    if (leaf === 'none') return;
    const wood = leaf === 'half' ? skin(trim, PAT.none, 0.5) : frame;
    const [a, b, foot] = [x0 + 0.05, x1 - 0.05, leaf === 'half' ? 1.2 : 0.16];
    m.box(a, 0.02, -0.06, b, foot, -0.02, wood, 'frltb');
    m.box(a, top - 0.12, -0.06, b, top, -0.02, wood, 'frldb');
    for (const x of [a, b]) m.box(x === a ? a : b - 0.1, foot, -0.06, x === a ? a + 0.1 : b, top - 0.12, -0.02, wood, 'frlb');
    if (leaf === 'paper') {
      m.panel([a, foot, -0.045], [b, foot, -0.045], [a, top - 0.12, -0.045], skin('#f6ecd4', PAT.none, 1), 1);
      for (let x = a + 0.22; x < b - 0.12; x += 0.13) m.box(x - 0.01, foot, -0.045, x + 0.01, top - 0.12, -0.025, wood, 'frl');
      for (const y of [0.5, 0.9, 1.3, 1.7]) m.box(a, y, -0.045, b, y + 0.02, -0.025, wood, 'ftd');
    } else m.pane([a, foot, -0.04], [b, foot, -0.04], [b, top - 0.12, -0.04], [a, top - 0.12, -0.04]);
    m.box(b - 0.08, 0.9, -0.02, b - 0.05, 1.2, 0.02, S.brass, 'frltd');
  }

  /** 안쪽 벽 앞에 계산대를 가로로 놓는다. 계산대 뒤로는 들어가지 않는다. */
  service(front: Skin, top: Skin, order: string, extra?: (x0: number, x1: number, z: number) => void): number {
    const { m, w, d } = this;
    const z = -d + 1.85;
    counter(m, 0, z, w - 0.1, front, top);
    m.solid(0, -d + 0.92, w / 2, 0.95);
    register(m, this.dx + 0.42, 1, z - 0.25);
    bell(m, this.dx - 0.05, 1, z - 0.1);
    m.thing('order', order, this.dx, 1.05, z + 0.15, 1.5);
    m.thing('bell', '종 울리기', this.dx - 0.75, 1.05, z + 0.1, 0.55);
    extra?.(-w / 2 + 0.05, w / 2 - 0.05, z);
    return z;
  }

  /** 천장의 전등 스위치. 문 옆에 붙인다. */
  switch(): void {
    const { m } = this;
    const zone = this.zones[0].w > this.zones[1].w ? this.zones[1] : this.zones[0];
    this.onWall(zone, -0.42, () => {
      m.box(-0.045, 1.15, 0, 0.045, 1.28, 0.015, S.white, 'frltd');
      m.box(-0.015, 1.19, 0.015, 0.015, 1.24, 0.028, S.cream, 'frltd');
      m.thing('light', '전등', 0, 1.2, 0.2, 0.95);
    });
  }

  /** 천장에 고르게 단 등 */
  lights(kind: 'pendant' | 'spot' | 'panel' | 'lantern', hex: string, power: number, shade: Skin = S.black): void {
    const { m, w, d } = this;
    const nx = Math.max(2, Math.min(4, Math.round(w / 2.6)));
    const nz = Math.max(2, Math.min(3, Math.round(d / 2.9)));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = -w / 2 + ((i + 0.5) * w) / nx;
        const z = -((j + 0.5) * d) / nz;
        if (kind === 'pendant') pendant(m, x, z, 2.15, shade, hex, power);
        else if (kind === 'spot') spot(m, x, z, hex, power);
        else if (kind === 'lantern') lantern(m, x, 2.2, z, 0.34, hex, power);
        else if (i % 2 === 0 || nx === 2) ceilingLight(m, nx === 2 ? x : x + w / nx / 2, z, 1.25, 0.28, hex, power * (nx === 2 ? 1 : 1.6));
      }
    }
  }

  /** 한 구역에 네 사람 또는 두 사람 상을 줄지어 놓는다. */
  dining(zone: Zone, from: number, to: number, top: Skin, frame_: Skin, pad: Skin, dress: (x: number, z: number, y: number) => void, h = 0.72): void {
    const { m } = this;
    const wide = zone.w >= 1.5;
    const tw = wide ? Math.min(zone.w - 0.1, 1.35) : Math.min(zone.w - 0.08, 0.8);
    const columns = zone.w > 3.7 ? 2 : 1;
    for (const z of this.rows(from, to, 1.75)) {
      for (let k = 0; k < columns; k++) {
        const x = columns === 2 ? zone.x0 + zone.w * (k ? 0.76 : 0.24) : zone.side < 0 ? zone.x0 + tw / 2 + 0.06 : zone.x1 - tw / 2 - 0.06;
        table(m, x, z, tw, 0.72, h, top, frame_);
        for (const cx of wide ? [-tw / 4, tw / 4] : [0]) {
          chair(m, x + cx, z + 0.55, Math.PI, frame_, pad, { y: h, ahead: 0.36 });
          chair(m, x + cx, z - 0.55, 0, frame_, pad, { y: h, ahead: 0.36 });
        }
        dress(x, z, h);
      }
    }
  }

  /** 거리를 내다보는 창가 자리 */
  windowBar(zone: Zone, top: Skin, pad: Skin): void {
    const { m } = this;
    const n = Math.min(4, Math.floor(zone.w / 0.68));
    if (n < 1) return;
    m.box(zone.x0 + 0.03, 1, -0.46, zone.x1, 1.05, -0.09, top, 'fbrltd');
    for (const x of [zone.x0 + 0.1, zone.x1 - 0.08]) m.block(x, 0, -0.28, 0.05, 1, 0.3, S.black, 'fbrl');
    m.solid((zone.x0 + zone.x1) / 2, -0.28, zone.w / 2, 0.19);
    for (let i = 0; i < n; i++) stool(m, zone.x0 + ((i + 0.5) * zone.w) / n, -0.75, 0, 0.72, pad, S.steel, { y: 1.05, ahead: 0.42 });
  }

  /** 벽에 거는 그림들 */
  gallery(zone: Zone, from: number, names: readonly PictureName[], edge: Skin = S.dark, gap = 1.5): void {
    names.forEach((name, i) => {
      const z = from - i * gap;
      if (z < -this.d + 0.6) return;
      const [w, h] = name === 'photoA' || name === 'photoB' || name === 'photoC' ? [0.72, 0.48] : name === 'ink' ? [0.8, 0.8] : [0.62, 0.84];
      this.onWall(zone, z, () => frame(this.m, name, 0, 1.35, w, h, edge));
    });
  }
}

/** 뒷벽의 차림표 */
function boards(r: Room, names: readonly PictureName[], y = 1.95, w = 1.25, emit = 0.3): void {
  r.onWall('back', 0, () => names.forEach((name, i) => frame(r.m, name, (i - (names.length - 1) / 2) * (w + 0.12) + r.dx * 0.4, y, w, w * 0.66, S.black, emit)));
}

/** 계산대 뒤의 벽을 선반으로 채운다. 차림표가 걸리는 가운데는 비워 둔다. */
function pantry(r: Room, names: readonly PictureName[], board: Skin, boards_: number): void {
  const { m, w } = r;
  const half = (boards_ * 1.37) / 2 + 0.1;
  const mid = r.dx * 0.4;
  for (const [x0, x1] of [[-w / 2 + 0.15, mid - half], [mid + half, w / 2 - 0.15]]) {
    const n = Math.floor((x1 - x0) / 1.25);
    for (let i = 0; i < n; i++) {
      const [x, each] = [x0 + ((i + 0.5) * (x1 - x0)) / n, Math.min(1.5, (x1 - x0) / n - 0.12)];
      back(r, x, () => [1.35, 1.85].forEach((y, row) => {
        wallShelf(m, 0, y, each, 0.24, board);
        const name = names[(i + row) % names.length];
        if (name === 'leaves') for (let k = 0; k < 3; k++) vase(m, (k - 1) * each * 0.33, y, 0.12, 'leaves', 0.26, k % 2 ? S.white : S.clay);
        else m.picture(name, 0, y, 0.18, each - 0.06, 0.34, 0, { flip: (i + row) % 2 === 1 });
      }));
    }
  }
}

const back = (r: Room, x: number, run: () => void) => r.onWall('back', x, run);
const bright = (r: Room): Zone => (r.zones[0].w >= r.zones[1].w ? r.zones[0] : r.zones[1]);
const other = (r: Room): Zone => (bright(r) === r.zones[0] ? r.zones[1] : r.zones[0]);

function cafe(r: Room, m: Maker): void {
  const tones = [['#e6d9c4', '#a97b52', '#3f5a4c'], ['#dfe3dc', '#c49a6a', '#8a4a3a'], ['#efe2d6', '#8f6440', '#33485c']][toneOf(m.site)];
  const pad = skin(tones[2], PAT.fabric, 0.9);
  r.shell({ wall: paint(tones[0]), back: skin('#b5735a', PAT.brick, 0.9), floor: woodFloor(tones[1]) });
  r.lights('pendant', '#ffd29a', 0.62, skin(tones[2], PAT.none, 0.4));
  const z = r.service(S.wood, S.stone, '마실 것 고르기', (x0, x1, front) => {
    espresso(m, x0 + 0.6, 1, front - 0.32);
    showcaseOnTop(m, x1 - 0.55, front - 0.28, 'cakes');
    cat(m, r.dx - 0.75 - (x0 < -3 ? 0.35 : 0), 1, front - 0.32, 0.4);
  });
  const [menu] = tableOf(m.site);
  const menus: PictureName[] = r.w > 7 ? [menu, 'menuBread'] : [menu];
  boards(r, menus);
  pantry(r, ['bottles', 'leaves', 'booksB'], S.dark, menus.length);
  const [a, b] = [bright(r), other(r)];
  r.windowBar(b, S.wood, pad);
  const top = z + 0.85;
  if (a.w > 1.9) {
    // 창가의 소파 자리
    const x = a.side < 0 ? a.x0 + 0.42 : a.x1 - 0.42;
    sofa(m, x, -1.7, a.turn, 1.9, pad, S.dark, { y: 0.44, ahead: 0.72 });
    table(m, x + a.side * -0.85, -1.7, 0.6, 1.1, 0.42, S.dark, S.black);
    vase(m, x + a.side * -0.85, 0.42, -1.35, 'flowersA', 0.26);
    cup(m, x + a.side * -0.85, 0.42, -1.8, '#e8e0d0', '#5a3420');
    rug(m, x + a.side * -0.6, -1.7, 2, 2.4);
    floorLamp(m, a.side < 0 ? a.x0 + 0.3 : a.x1 - 0.3, -3);
    r.gallery(a, -1.7, ['bridge']);
    r.dining(a, -3.3, top, S.wood, S.black, pad, (x2, z2, y) => cup(m, x2, y, z2, '#f2efe8', '#6b3f28'));
  } else r.dining(a, -0.9, top, S.wood, S.black, pad, (x2, z2, y) => vase(m, x2, y, z2, 'flowersB', 0.2));
  r.dining(b, -1.6, top, S.wood, S.black, pad, (x2, z2, y) => cup(m, x2, y, z2, '#f2efe8', '#6b3f28'));
  r.gallery(b, -2.2, ['sunrise', 'year']);
  r.onWall(a, z + 0.45, () => (shelf(m, 1, 1.5, 0.28, ['booksA', 'booksB', 'booksA'], S.wood), m.thing('read', '책꽂이 보기', 0, 1.1, 0.4, 1.1)));
  potted(m, b.side < 0 ? b.x0 + 0.3 : b.x1 - 0.3, z + 0.35, 1.5, S.white);
}

/** 계산대 위에 올리는 작은 진열장 */
function showcaseOnTop(m: Maker, x: number, z: number, name: PictureName): void {
  m.at(x, z, 0, () => {
    m.block(0, 0, 0, 0.8, 0.04, 0.42, S.white, 'fbrlt');
    m.flat(name, 0, 0.05, 0, 0.74, 0.38, { emit: 0.12 });
    m.picture(name, 0, 0.05, -0.02, 0.74, 0.24, 0, { emit: 0.12 });
    m.block(0, 0.36, 0, 0.8, 0.02, 0.42, S.white, 'fbrlt');
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.block(a * 0.39, 0.04, b * 0.2, 0.015, 0.32, 0.015, S.steel, 'fbrl');
    m.pane([-0.4, 0.04, 0.21], [0.4, 0.04, 0.21], [0.4, 0.36, 0.21], [-0.4, 0.36, 0.21]);
  }, 1);
}

function bakery(r: Room, m: Maker): void {
  r.shell({ wall: paint('#f3e6cf'), dado: S.pale, floor: tileFloor('#e6d8c2') });
  r.lights('pendant', '#ffcf8e', 0.7, S.brass);
  const z = r.service(S.pale, S.white, '빵 고르기', (x0, x1, front) => {
    showcase(m, (x0 + r.dx - 0.75) / 2, front + 0.02, r.dx - 0.75 - x0, 'cakes', S.pale);
    for (let i = 0; i < 3; i++) m.block(x1 - 0.3 - i * 0.14, 1, front - 0.35, 0.11, 0.2 + i * 0.04, 0.09, skin(['#d9b48a', '#f2ead8', '#c98a5a'][i], PAT.plaster, 1), 'fbrlt');
  });
  boards(r, ['menuBread']);
  // 벽돌 오븐
  back(r, r.w / 2 - 1, () => {
    m.box(-0.75, 0, 0, 0.75, 2.1, 0.5, skin('#a8583e', PAT.brick, 0.9), 'frlt');
    m.quad([-0.45, 1.1, 0.505], [0.45, 1.1, 0.505], [0.35, 1.6, 0.505], [-0.35, 1.6, 0.505], skin('#ff8a3a', PAT.fire, 0.5, 0, 1));
    m.lamp(0, 1.3, 0.9, '#ff9a4a', 0.35);
  });
  back(r, -r.w / 2 + 0.85, () => [1.2, 1.6, 2].forEach((y) => (wallShelf(m, 0, y, 1.4, 0.4, S.wood), m.at(0, 0.22, 0, () => m.flat('bread', 0, y + 0.02, 0, 1.3, 0.36)))));
  for (const zone of r.zones) {
    // 집게로 집어 담는 나무 진열대
    const rows = r.rows(-0.9, z + 0.9, 1.5);
    r.onWall(zone, (rows[0] + rows[rows.length - 1]) / 2, () => {
      const w = rows.length * 1.4;
      const d = Math.min(0.85, zone.w - 0.15);
      m.box(-w / 2, 0, 0, w / 2, 0.72, d, S.pale, 'frl');
      m.box(-w / 2 - 0.02, 0.72, 0, w / 2 + 0.02, 0.76, d + 0.03, S.wood, 'frlt');
      m.box(-w / 2, 0.76, 0, w / 2, 1.06, d * 0.45, S.pale, 'frlt');
      const n = Math.round(w / 0.75);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / n;
        m.flat('bread', x, 0.775, d * 0.74, w / n - 0.06, d * 0.46);
        m.flat(i % 3 === 1 ? 'cakes' : 'bread', x, 1.075, d * 0.23, w / n - 0.06, d * 0.4);
        m.picture('price', x, 0.62, d + 0.02, 0.2, 0.1);
      }
      m.solid(0, d / 2, w / 2, d / 2);
      frame(m, zone.side < 0 ? 'year' : 'sunrise', 0, 1.5, 0.62, 0.84, S.pale);
    });
  }
  potted(m, bright(r).side < 0 ? -r.w / 2 + 0.3 : r.w / 2 - 0.3, z + 0.4, 1.2);
}

function icecream(r: Room, m: Maker): void {
  const pink = skin('#f3a9b8', PAT.fabric, 0.7);
  r.shell({ wall: paint('#dff0ec'), back: paint('#f7c9d2'), dado: skin('#ffffff', PAT.tile, 0.25), floor: tileFloor('#f3efe6') });
  r.lights('pendant', '#ffe6c4', 0.7, skin('#ffffff', PAT.none, 0.3));
  const z = r.service(skin('#8fd0c4', PAT.none, 0.4), S.white, '아이스크림 고르기', (x0, x1, front) => {
    showcase(m, (x0 + r.dx - 0.75) / 2, front + 0.02, r.dx - 0.75 - x0, 'tubs', skin('#8fd0c4', PAT.none, 0.4), 2);
    for (let i = 0; i < 6; i++) m.lathe(x1 - 0.25 - i * 0.12, 1, front - 0.3, [[0.012, 0], [0.045, 0.14], [0.001, 0.14]], 7, skin('#d9a05a', PAT.fabric, 0.9));
  });
  boards(r, ['menuIce']);
  pantry(r, ['leaves', 'bottles'], S.white, 1);
  for (const zone of r.zones) {
    r.dining(zone, -0.8, z + 0.9, S.white, S.steel, pink, (x, z2, y) => {
      m.lathe(x, y, z2, [[0.03, 0], [0.03, 0.01], [0.012, 0.03], [0.05, 0.1], [0.055, 0.12]], 10, skin('#e8f4f4', PAT.none, 0.2));
      m.lathe(x, y + 0.1, z2, [[0.05, 0], [0.045, 0.04], [0.001, 0.07]], 10, skin(m.pick(['#f6e7c8', '#e98ba0', '#a6d6a0']), PAT.none, 0.6));
    });
    r.gallery(zone, -1.6, zone.side < 0 ? ['sunrise', 'photoA'] : ['photoB', 'bridge'], S.white);
  }
}

function eatery(r: Room, m: Maker, sea: boolean): void {
  const pad = skin(sea ? '#2f5a72' : '#8a3a2a', PAT.fabric, 0.8);
  r.shell(
    sea
      ? { wall: paint('#dfe8e6'), dado: skin('#3f7f92', PAT.tile, 0.3), floor: skin('#8f9a9a', PAT.floorStone, 0.4) }
      : { wall: paint('#efe3cb'), dado: S.wood, floor: skin('#a89a88', PAT.floorStone, 0.5) },
  );
  r.lights(sea ? 'pendant' : 'lantern', '#ffdcab', 0.68, skin('#2f5a72', PAT.none, 0.4));
  const z = r.service(sea ? skin('#4a7f92', PAT.none, 0.5) : S.dark, sea ? S.stone : S.wood, '음식 고르기', (x0, x1, front) => {
    // 김이 나는 큰 솥과 그릇
    for (let i = 0; i < 2; i++) m.lathe(x0 + 0.45 + i * 0.55, 1, front - 0.32, [[0.2, 0], [0.22, 0.1], [0.22, 0.26], [0.2, 0.26], [0.19, 0.2], [0.001, 0.2]], 14, i ? S.steel : S.black);
    for (let i = 0; i < 5; i++) m.lathe(x1 - 0.35, 1 + i * 0.045, front - 0.32, [[0.05, 0], [0.11, 0.06]], 12, S.white);
    if (!sea) bowl(m, 'sides', x1 - 1, 1, front - 0.2, 0.55, 0.27);
  });
  const [board, ...dishes] = tableOf(m.site);
  boards(r, [board], 1.9, 1.4, 0.12);
  pantry(r, ['bottles', 'leaves'], S.wood, 1.3);
  if (!sea) back(r, r.w / 2 - 0.65, () => fridge(m, 1, ['drinks', 'drinks', 'bottles']));
  const [a, b] = [bright(r), other(r)];
  const dress = (x: number, z2: number, y: number) => {
    const dish = m.pick(dishes);
    bowl(m, dish, x, y, z2, 0.34, dish === 'platter' ? 0.26 : 0.34);
    m.lathe(x + 0.28, y, z2 - 0.05, [[0.03, 0], [0.035, 0.1], [0.02, 0.13], [0.001, 0.14]], 8, skin('#b3372c', PAT.none, 0.4));
    m.block(x + 0.38, y, z2 - 0.05, 0.1, 0.08, 0.14, S.steel, 'fbrlt');
  };
  if (sea) {
    r.onWall(b, -1.75, () => {
      const w = 2.2;
      tank(m, w, 0.62, 0.75, 0.55, skin('#4a7f92', PAT.tile, 0.3));
      m.thing('feed', '물고기 밥 주기', 0, 1.1, 0.75, 1.5);
      m.picture('net', 0, 1.7, 0.03, 1.8, 0.9, 0, { rough: 1 });
      m.picture('buoy', -0.4, 1.85, 0.06, 0.5, 0.5);
    });
    r.dining(b, -3.1, z + 0.85, S.wood, S.dark, pad, dress);
  } else r.dining(b, -0.75, z + 0.85, S.wood, S.dark, pad, dress);
  r.dining(a, -0.75, z + 0.85, S.wood, S.dark, pad, dress);
  r.onWall(a, z + 0.6, () => {
    screen(m, 'tv', 0, 1.75, 0.12, 1.05, 0.52);
    m.thing('tv', '텔레비전', 0, 1.9, 0.5, 1.7);
  });
  r.gallery(a, -1.5, sea ? ['photoA', 'sunrise'] : ['calendar', 'photoB'], S.wood);
  r.gallery(b, sea ? -4 : -1.5, ['year'], S.wood);
}

function mart(r: Room, m: Maker): void {
  const white = skin('#eceae4', PAT.none, 0.5);
  r.shell({ wall: paint('#eef1ee'), dado: skin('#4f9a6a', PAT.none, 0.5), floor: tileFloor('#dfe0da') });
  r.lights('panel', '#f6f8ff', 1.25);
  // 안쪽 벽에는 음료 냉장고가 이어진다.
  const n = Math.max(2, Math.floor((r.w - 0.3) / 1.5));
  for (let i = 0; i < n; i++) back(r, -r.w / 2 + 0.15 + ((i + 0.5) * (r.w - 0.3)) / n, () => fridge(m, (r.w - 0.3) / n - 0.05, ['drinks', 'drinks', i % 2 ? 'ramen' : 'snacksB', 'drinks']));
  const [a, b] = [bright(r), other(r)];
  // 문 옆의 계산대
  const x = (b.x0 + b.x1) / 2;
  m.at(x, -1.55, 0, () => {
    counter(m, 0, 0, b.w - 0.1, skin('#4f9a6a', PAT.none, 0.5), white, 0.95);
    m.solid(0, -0.3, b.w / 2, 0.33);
    register(m, 0.15, 0.95, -0.3);
    bell(m, b.w / 2 - 0.2, 0.95, -0.12);
    m.picture('snacksA', -b.w / 4, 0.95, -0.12, 0.5, 0.18);
    m.thing('order', '살 것 고르기', 0, 1, 0.2, 1.45);
  });
  const deep = -r.d + 1.15;
  r.onWall(b, (-2.75 + deep) / 2 - 0.2, () => shelf(m, Math.min(3.6, -2.95 - deep), 1.9, 0.36, ['snacksA', 'ramen', 'snacksB', 'ramen', 'snacksA'], white, { light: true }));
  r.onWall(a, (-1.9 + deep) / 2, () => shelf(m, -1.9 - deep - 0.2, 1.9, 0.36, ['snacksB', 'snacksA', 'ramen', 'snacksB', 'snacksA'], white, { light: true }));
  if (a.w > 2.3) for (let k = 0; k < Math.floor((a.w - 0.9) / 1.4); k++) gondola(m, a.side < 0 ? a.x1 - 0.42 - k * 1.45 : a.x0 + 0.42 + k * 1.45, (-1.9 + deep) / 2, T, -1.9 - deep - 0.8, ['snacksA', 'ramen', 'snacksB'], white);
  claw(m, a.side < 0 ? a.x0 + 0.55 : a.x1 - 0.55, -0.85, a.turn);
  // 귤 상자
  for (let i = 0; i < Math.min(3, Math.floor((a.w - 1.2) / 0.55)); i++) m.at(a.side < 0 ? a.x1 - 0.3 - i * 0.55 : a.x0 + 0.3 + i * 0.55, -0.42, 0, () => (m.box(-0.24, 0, -0.2, 0.24, 0.42, 0.2, S.pale, 'fbrl'), m.flat('tangerines', 0, 0.4, 0, 0.44, 0.38), m.solid(0, 0, 0.24, 0.2)));
  r.onWall('front', 0, () => undefined);
}

function pharmacy(r: Room, m: Maker): void {
  const white = skin('#f6f8f6', PAT.none, 0.35);
  r.shell({ wall: paint('#eef5f0'), floor: tileFloor('#e3e8e4') });
  r.lights('panel', '#fafcff', 1.2);
  const z = r.service(white, skin('#cfe3d6', PAT.none, 0.3), '따뜻한 것 고르기', (x0, _x1, front) => {
    vase(m, x0 + 0.4, 1, front - 0.3, 'leaves', 0.34);
    m.picture('medicine', x0 + 1, 1, front - 0.05, 0.7, 0.18);
  });
  back(r, 0, () => shelf(m, r.w - 0.2, 2.3, 0.3, ['medicine', 'medicine', 'medicine', 'medicine', 'medicine', 'medicine'], white, { light: true, solid: false }));
  back(r, r.dx, () => m.picture('cross', 0, 2.45, 0.32, 1.3, 0.62, 0, { emit: 0.7 }));
  const [a, b] = [bright(r), other(r)];
  r.onWall(b, (-0.6 + z) / 2 + 0.1, () => shelf(m, -0.9 - z, 1.8, 0.32, ['medicine', 'snacksB', 'medicine', 'medicine'], white, { light: true }));
  // 기다리는 자리
  const w = Math.min(2.6, -z - 1.4);
  sofa(m, a.side < 0 ? a.x0 + 0.42 : a.x1 - 0.42, -0.9 - w / 2, a.turn, w, skin('#7fbfa6', PAT.fabric, 0.8), S.steel);
  r.gallery(a, -0.9 - w / 2, ['calendar', 'notice'], S.pale, 1);
  potted(m, a.side < 0 ? a.x0 + 0.3 : a.x1 - 0.3, -0.45, 1.3, S.white);
  m.at(a.side < 0 ? a.x0 + 0.3 : a.x1 - 0.3, z + 0.4, 0, () => (m.block(0, 0, 0, 0.32, 1, 0.32, white, 'fbrlt'), m.lathe(0, 1, 0, [[0.13, 0], [0.13, 0.32], [0.05, 0.36], [0.001, 0.36]], 12, skin('#a9d4ea', PAT.none, 0.15)), m.solid(0, 0, 0.17, 0.17)));
}

function stationery(r: Room, m: Maker): void {
  r.shell({ wall: paint('#f6ecd2'), dado: skin('#e8b44a', PAT.wood, 0.5), floor: tileFloor('#e6dcc6') });
  r.lights('panel', '#fff4dc', 1.15);
  const z = r.service(skin('#e8b44a', PAT.wood, 0.5), S.white, '선물 고르기', (x0, _x1, front) => {
    m.picture('stationery', x0 + 0.7, 1, front - 0.05, 1, 0.24);
    cat(m, r.dx - 0.62, 1, front - 0.36, -0.5, '#8a8f98');
  });
  back(r, 0, () => shelf(m, r.w - 0.2, 2.2, 0.32, ['stationery', 'booksA', 'stationery', 'stationery', 'booksA'], S.pale, { light: true, solid: false }));
  const [a, b] = [bright(r), other(r)];
  claw(m, b.side < 0 ? b.x0 + 0.55 : b.x1 - 0.55, -0.9, b.turn);
  claw(m, b.side < 0 ? b.x0 + 0.55 : b.x1 - 0.55, -1.95, b.turn);
  r.onWall(b, (-2.6 + z) / 2 + 0.1, () => shelf(m, Math.max(1, -2.9 - z), 1.8, 0.34, ['stationery', 'booksA', 'stationery', 'stationery'], S.pale, { light: true }));
  r.onWall(a, (-0.5 + z) / 2 + 0.2, () => shelf(m, -1.2 - z, 1.8, 0.34, ['stationery', 'stationery', 'booksA', 'stationery'], S.pale, { light: true }));
  if (a.w > 1.7) gondola(m, a.side < 0 ? a.x1 - 0.36 : a.x0 + 0.36, (-0.9 + z) / 2 + 0.1, T, Math.max(1.2, -2.6 - z), ['stationery', 'dolls', 'stationery'], S.pale);
}

function florist(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e4ead9'), back: S.pale, floor: skin('#a7a296', PAT.floorStone, 0.5) });
  r.lights('pendant', '#ffe6bd', 0.7, S.brass);
  const z = r.service(S.pale, S.wood, '꽃다발 고르기', (x0, x1, front) => {
    vase(m, x0 + 0.5, 1, front - 0.32, 'flowersA', 0.5, skin('#7fa6b8', PAT.none, 0.3));
    vase(m, x1 - 0.5, 1, front - 0.32, 'flowersB', 0.5, skin('#c98a6a', PAT.none, 0.3));
    m.block(r.dx - 0.7, 1, front - 0.35, 0.5, 0.06, 0.3, skin('#e9cdb0', PAT.fabric, 1), 'fbrlt');
  });
  back(r, 0, () => [1.25, 1.8].forEach((y) => (wallShelf(m, 0, y, r.w - 0.6, 0.32, S.wood), Array.from({ length: Math.floor((r.w - 0.8) / 0.55) }, (_, i) => vase(m, -r.w / 2 + 0.65 + i * 0.55, y, 0.18, m.pick(['flowersA', 'flowersB', 'leaves']), 0.34, skin(m.pick(['#f2efe8', '#c98a6a', '#7fa6b8', '#e8c86a']), PAT.none, 0.35))))));
  for (const zone of r.zones) {
    const names = ['flowersA', 'leaves', 'flowersB'] as const;
    // 층층이 놓은 양동이마다 꽃이 가득하다.
    r.onWall(zone, (-0.7 + z) / 2 + 0.3, () => {
      const w = -1.4 - z;
      const steps = zone.w > 1.3 ? 3 : 2;
      for (let j = 0; j < steps; j++) {
        const y = 0.5 - j * 0.22;
        m.box(-w / 2, 0, 0, w / 2, y - 0.02, 0.36 * (j + 1), S.wood, 'frlt');
        const n = Math.floor(w / 0.46);
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + ((i + 0.5) * w) / n;
          const depth = 0.36 * j + 0.19;
          m.lathe(x, y - 0.02, depth, [[0.11, 0], [0.15, 0.28], [0.13, 0.28]], 9, skin(m.pick(['#9fb0b6', '#c9d2d4', '#7f97a0']), PAT.none, 0.4, 0.6));
          for (const turn of [0.3, 1.6]) cross(m, names[(i + j) % 3], x, y + 0.14, depth, 0.56, 0.6, turn);
        }
      }
      m.solid(0, 0.18 * steps, w / 2, 0.18 * steps);
      frame(m, zone.side < 0 ? 'ink' : 'sunrise', 0, 1.55, 0.7, 0.8, S.pale);
    });
  }
}

function salon(r: Room, m: Maker): void {
  const chrome = S.steel;
  r.shell({ wall: paint('#f0e4de'), back: skin('#c98f86', PAT.plaster, 0.9), floor: tileFloor('#ded6d0') });
  r.lights('pendant', '#ffeeda', 0.75, skin('#26262a', PAT.none, 0.3));
  const [a, b] = [bright(r), other(r)];
  const zs = r.rows(-0.7, -r.d + 1.5, 1.45).slice(0, 4);
  zs.forEach((z, i) =>
    r.onWall(a, z, () => {
      // 거울과 화장대
      m.box(-0.6, 0.72, 0, 0.6, 0.77, 0.32, S.white, 'frltd');
      m.box(-0.48, 0.95, 0, 0.48, 2.15, 0.03, S.brass, 'frltd');
      m.quad([-0.45, 0.98, 0.035], [0.45, 0.98, 0.035], [0.45, 2.12, 0.035], [-0.45, 2.12, 0.035], skin('#cfd8dc', PAT.none, 0.04, 1));
      for (const k of [-0.4, 0.4]) for (let j = 0; j < 4; j++) m.lathe(k, 1.1 + j * 0.3, 0.05, [[0.001, 0], [0.03, 0.03], [0.001, 0.06]], 6, skin('#fff0d0', PAT.none, 1, 0, 1));
      m.lamp(0, 1.6, 0.4, '#ffeccf', 0.24);
      m.picture('bottles', 0.35, 0.77, 0.12, 0.36, 0.2);
      // 높낮이를 맞추는 의자
      m.at(0, 0.92, Math.PI, () => {
        m.lathe(0, 0, 0, [[0.26, 0], [0.25, 0.04], [0.05, 0.07], [0.05, 0.36]], 14, chrome);
        const pad = skin('#3a3236', PAT.fabric, 0.5);
        m.block(0, 0.36, 0, 0.56, 0.12, 0.52, pad, 'fbrltd');
        m.block(0, 0.48, -0.24, 0.52, 0.55, 0.1, pad, 'fbrlt');
        for (const k of [-0.29, 0.29]) m.block(k, 0.48, 0, 0.05, 0.2, 0.42, pad, 'fbrlt');
        m.shade(0, 0, 0.24, 0.24);
        m.seat(0, 0.48, 0.02, 0);
      });
      if (i === 0) m.thing('mirror', '거울 보고 꾸미기', 0, 1.3, 0.5, 1.7);
      m.solid(0, 0.16, 0.6, 0.16);
    }),
  );
  sofa(m, b.side < 0 ? b.x0 + 0.42 : b.x1 - 0.42, -1.7, b.turn, 1.7, skin('#d9a59a', PAT.fabric, 0.9));
  r.gallery(b, -1.3, ['hair', 'hair'], S.black, 0.85);
  // 머리 감는 자리
  back(r, 0, () => {
    const n = Math.min(3, Math.floor(r.w / 1.6));
    for (let i = 0; i < n; i++) {
      const x = -r.w / 2 + ((i + 0.5) * r.w) / n;
      m.box(x - 0.3, 0, 0, x + 0.3, 0.85, 0.5, S.white, 'frl');
      m.lathe(x, 0.72, 0.32, [[0.001, 0], [0.2, 0.05], [0.24, 0.16], [0.27, 0.16]], 14, S.black);
      m.box(x - 0.27, 0.3, 0.5, x + 0.27, 0.45, 1.35, skin('#3a3236', PAT.fabric, 0.5), 'frlt');
    }
    m.solid(0, 0.65, r.w / 2, 0.68);
    shelfRow(m, r.w - 0.6, 1.5, 'bottles');
    m.picture('eyes', 9, 9, 9, 0.01, 0.01);
  });
  m.at(b.side < 0 ? b.x0 + 0.6 : b.x1 - 0.6, -3.6, b.turn, () => {
    counter(m, 0, 0.4, 1.1, skin('#c98f86', PAT.none, 0.5), S.white);
    register(m, 0, 1, 0.12);
    vase(m, 0.4, 1, 0.1, 'flowersA', 0.3);
    m.solid(0, 0.1, 0.58, 0.33);
    m.thing('order', '마실 것 고르기', 0, 1, 0.55, 1.3);
  });
}

function shelfRow(m: Maker, w: number, y: number, name: PictureName): void {
  wallShelf(m, 0, y, w, 0.24, S.wood);
  const n = Math.max(1, Math.round(w / 1.3));
  for (let i = 0; i < n; i++) m.picture(name, -w / 2 + ((i + 0.5) * w) / n, y, 0.18, w / n - 0.05, 0.36, 0, { flip: i % 2 === 1 });
}

function optician(r: Room, m: Maker): void {
  r.shell({ wall: paint('#ecebe6'), back: skin('#3f5a6c', PAT.plaster, 0.9), floor: woodFloor('#b8946a') });
  r.lights('spot', '#fff4e0', 0.62);
  const z = r.service(skin('#3f5a6c', PAT.none, 0.45), S.white, '마실 것 고르기', (x0, _x1, front) => vase(m, x0 + 0.4, 1, front - 0.3, 'leaves', 0.4));
  back(r, 0, () => {
    const n = Math.floor((r.w - 0.4) / 1.5);
    for (let i = 0; i < n; i++) m.picture('glasses', -r.w / 2 + 0.2 + ((i + 0.5) * (r.w - 0.4)) / n, 1.15, 0.03, 1.3, 0.8, 0, { emit: 0.25 });
  });
  const [a, b] = [bright(r), other(r)];
  r.onWall(a, (-0.5 + z) / 2 + 0.2, () => {
    const w = -1.3 - z;
    const n = Math.max(1, Math.round(w / 1.3));
    for (let i = 0; i < n; i++) frame(m, 'glasses', -w / 2 + ((i + 0.5) * w) / n, 1.05, w / n - 0.16, 1.05, S.white, 0.25);
    m.box(-w / 2, 0.5, 0, w / 2, 0.8, 0.4, S.white, 'frltd');
    m.flat('glasses', 0, 0.81, 0.2, Math.min(w, 1.6), 0.34);
    m.lamp(0, 2, 0.6, '#fff0d8', 0.4);
    m.solid(0, 0.2, w / 2, 0.2);
  });
  // 시력 재기
  r.onWall(b, z + 1.3, () => {
    frame(m, 'eyes', 0, 1.2, 0.78, 1.04, S.black, 0.55);
    m.lamp(0, 2.2, 0.5, '#fff6e4', 0.25);
  });
  r.onWall(b, -1.6, () => m.thing('mirror', '거울 보고 꾸미기', 0, 1.3, 0.35, 1.3));
  r.onWall(b, -1.6, () => (m.box(-0.35, 0.95, 0, 0.35, 1.95, 0.03, S.brass, 'frltd'), m.quad([-0.32, 0.98, 0.035], [0.32, 0.98, 0.035], [0.32, 1.92, 0.035], [-0.32, 1.92, 0.035], skin('#cfd8dc', PAT.none, 0.04, 1))));
  stool(m, (b.x0 + b.x1) / 2, -1.6, b.turn + Math.PI, 0.5, skin('#3f5a6c', PAT.fabric, 0.9));
  if (a.w > 1.9) roundTable(m, a.side < 0 ? a.x1 - 0.6 : a.x0 + 0.6, -1.9, 0.36, 0.7, S.white, S.steel);
  if (a.w > 1.9) for (const k of [-1, 1]) chair(m, a.side < 0 ? a.x1 - 0.6 : a.x0 + 0.6, -1.9 + k * 0.68, k > 0 ? Math.PI : 0, S.steel, skin('#3f5a6c', PAT.fabric, 0.9), { y: 0.7, ahead: 0.45 });
}

function studio(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e9e3d8'), back: paint('#d8cfc0'), floor: woodFloor('#9c7650') });
  r.lights('spot', '#fff0d8', 0.7);
  const w = Math.min(4.2, r.w - 0.6);
  back(r, 0, () => {
    // 배경막과 사진 찍는 단
    m.picture('backdrop', 0, 0.16, 0.12, w, w * 0.6, 0, { rough: 0.95 });
    m.tube([-w / 2 - 0.15, 0.2 + w * 0.6, 0.12], 0.03, [w / 2 + 0.15, 0.2 + w * 0.6, 0.12], 0.03, 8, S.dark);
    m.box(-w / 2, 0, 0, w / 2, 0.02, 1.9, skin('#6a5a72', PAT.carpet, 1), 'frlt');
    for (const [x, h] of [[-0.95, 0.42], [-0.32, 0.5], [0.32, 0.5], [0.95, 0.42]]) stool(m, x * Math.min(1, w / 3), 0.75, 0, h, skin('#7a3438', PAT.fabric, 0.8), S.dark);
    for (const k of [-1, 1]) {
      const x = k * (w / 2 + 0.02);
      m.tube([x, 0, 1.9], 0.012, [x, 1.9, 1.9], 0.012, 5, S.black);
      m.at(x, 1.9, Math.PI - k * 0.7, () => m.box(-0.32, 1.65, 0, 0.32, 2.2, 0.06, skin('#fff6e6', PAT.none, 1, 0, 1), 'fbrltd'));
      m.lamp(x, 1.9, 1.7, '#fff2dc', 0.55);
      m.round(x, 1.9, 0.14);
    }
    m.thing('studio', '가족사진 찍기', 0, 0.9, 2.1, 1.7);
  });
  // 세 발로 선 사진기
  m.at(r.dx + (r.dx > 0 ? -0.9 : 0.9), -r.d + 4, Math.PI, () => {
    for (let i = 0; i < 3; i++) m.tube([Math.sin(i * 2.1) * 0.32, 0, Math.cos(i * 2.1) * 0.32], 0.014, [0, 1.2, 0], 0.014, 5, S.black);
    m.block(0, 1.2, 0, 0.26, 0.2, 0.18, S.black, 'fbrltd');
    m.tube([0, 1.3, 0.09], 0.06, [0, 1.3, 0.24], 0.065, 10, S.black, true);
    m.round(0, 0, 0.2);
  });
  const [a, b] = [bright(r), other(r)];
  r.gallery(a, -1, ['photoA', 'photoC', 'photoB'], S.brass, 1);
  r.gallery(b, -1, ['photoB', 'photoA', 'photoC'], S.brass, 1);
  sofa(m, a.side < 0 ? a.x0 + 0.42 : a.x1 - 0.42, -1.5, a.turn, 1.8, skin('#5a6a72', PAT.fabric, 0.9));
  m.at(b.side < 0 ? b.x0 + 0.65 : b.x1 - 0.65, -1.3, 0, () => {
    counter(m, 0, 0, 1.15, S.wood, S.white);
    register(m, 0, 1, -0.28);
    m.solid(0, -0.3, 0.6, 0.33);
    m.thing('order', '마실 것 고르기', 0, 1, 0.2, 1.2);
  });
}

function books(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e5dcc8'), floor: woodFloor('#8f6a48'), ceiling: paint('#e9e2d2') });
  r.lights('pendant', '#ffd7a0', 0.62, skin('#3b5a4a', PAT.none, 0.4));
  const z = -r.d + 0.4;
  back(r, 0, () => (shelf(m, r.w - 0.2, 2.5, 0.34, ['booksB', 'booksA', 'booksB', 'booksA', 'booksB', 'booksA'], S.dark, { light: true }), m.thing('read', '책 펼치기', 0, 1.2, 0.5, 1.5)));
  const [a, b] = [bright(r), other(r)];
  r.onWall(b, (-2.2 + z) / 2, () => shelf(m, -2.4 - z, 2.3, 0.32, ['booksA', 'booksB', 'booksA', 'booksB', 'booksA'], S.dark, { light: true }));
  r.onWall(a, (-3.4 + z) / 2, () => shelf(m, -3.6 - z, 2.3, 0.32, ['booksB', 'booksA', 'booksB', 'booksA', 'booksB'], S.dark, { light: true }));
  // 창가의 읽는 자리
  const x = a.side < 0 ? a.x0 + 0.42 : a.x1 - 0.42;
  sofa(m, x, -1.9, a.turn, 1.75, skin('#6f4a3a', PAT.fabric, 0.9));
  rug(m, x - a.side * 0.7, -1.9, 1.8, 2.2);
  floorLamp(m, a.side < 0 ? a.x0 + 0.28 : a.x1 - 0.28, -0.7);
  r.gallery(a, -1.9, ['ink'], S.brass);
  if (a.w > 1.6) {
    table(m, x - a.side * 0.95, -1.9, 0.55, 0.9, 0.42, S.dark, S.dark);
    book(m, x - a.side * 0.95, 0.42, -1.75, '#c8553d', 0.4);
    book(m, x - a.side * 0.95, 0.42, -2.1, '#2f6f8f', -0.3);
  }
  // 가운데 책상에 쌓은 새 책
  if (a.w > 2) {
    const tx = a.side < 0 ? a.x1 - 0.5 : a.x0 + 0.5;
    const tz = (-3.6 + z) / 2;
    table(m, tx, tz, 0.9, 1.6, 0.76, S.wood, S.dark);
    for (let i = 0; i < 12; i++) for (let k = 0; k < 1 + (i % 3); k++) book(m, tx - 0.28 + (i % 3) * 0.28, 0.76 + k * 0.026, tz - 0.6 + Math.floor(i / 3) * 0.4, m.pick(['#c8553d', '#2f6f8f', '#e3b04b', '#567d46', '#7d5a94', '#eee4cf']), m.r(-0.12, 0.12));
  }
  m.at((b.x0 + b.x1) / 2, -1.6, 0, () => {
    counter(m, 0, 0, Math.min(1.5, b.w - 0.1), S.dark, S.wood);
    register(m, 0.2, 1, -0.28);
    cat(m, -0.35, 1, -0.3, 0.3, '#ece4d6');
    m.solid(0, -0.3, Math.min(0.78, b.w / 2), 0.33);
    m.thing('order', '차 고르기', 0, 1, 0.2, 1.3);
  });
}

function office(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e8e4da'), dado: S.wood, floor: tileFloor('#d6cfc2') });
  r.lights('panel', '#fff6e2', 1.1);
  const [a, b] = [bright(r), other(r)];
  const green = skin('#3f6a58', PAT.fabric, 0.85);
  const x = a.side < 0 ? a.x0 + 0.42 : a.x1 - 0.42;
  sofa(m, x, -1.9, a.turn, 2.2, green);
  if (a.w > 1.8) {
    table(m, x - a.side * 0.9, -1.9, 0.6, 1.3, 0.42, S.dark, S.dark);
    m.flat('paper', x - a.side * 0.9, 0.428, -2.2, 0.36, 0.36);
    for (const k of [-0.15, 0.2]) cup(m, x - a.side * 0.9, 0.42, -1.8 + k, '#e8e0d0', '#a86a2a');
  }
  r.gallery(a, -1.5, ['notice', 'calendar'], S.wood, 0.9);
  const z = r.service(S.wood, S.dark, '차 고르기', (x0, _x1, front) => (vase(m, x0 + 0.4, 1, front - 0.3, 'leaves', 0.4), m.block(x0 + 1.1, 1, front - 0.35, 0.34, 0.25, 0.04, S.black, 'fbrlt')));
  back(r, 0, () => {
    const n = Math.max(1, Math.floor((r.w - 0.3) / 1.6));
    for (let i = 0; i < n; i++) frame(m, i % 2 ? 'ink' : 'homes', -r.w / 2 + ((i + 0.5) * r.w) / n, 1.3, i % 2 ? 0.9 : 1.35, 0.9, S.wood);
  });
  r.onWall(b, (-0.6 + z) / 2 + 0.2, () => {
    frame(m, 'homes', -0.2, 1.1, 1.9, 1.25, S.wood, 0.08);
    m.thing('read', '새 보금자리 구경하기', 0, 1.5, 0.35, 1.4);
  });
  potted(m, b.side < 0 ? b.x0 + 0.3 : b.x1 - 0.3, -0.5, 1.5);
  potted(m, a.side < 0 ? a.x0 + 0.3 : a.x1 - 0.3, z + 0.4, 1.7, S.white);
}

function laundry(r: Room, m: Maker): void {
  r.shell({ wall: paint('#dfe9ec'), dado: skin('#ffffff', PAT.tile, 0.25), floor: tileFloor('#cfd8da') });
  r.lights('panel', '#f4faff', 1.2);
  const n = Math.min(9, Math.floor((r.w - 0.3) / 0.72));
  back(r, 0, () => {
    for (let i = 0; i < n; i++) for (const y of [0.05, 0.93]) washer(m, (i - (n - 1) / 2) * 0.72, y, (i + (y > 0.5 ? 1 : 0)) % 2 === 0);
    m.box((-n * 0.72) / 2, 1.8, 0, (n * 0.72) / 2, 1.86, 0.66, S.white, 'frlt');
    m.solid(0, 0.33, (n * 0.72) / 2, 0.33);
    m.thing('wash', '세탁기 돌리기', r.dx, 1.1, 0.85, 1.5);
  });
  const [a, b] = [bright(r), other(r)];
  // 옷걸이에 걸린 옷
  r.onWall(a, (-0.8 - r.d) / 2 + 0.3, () => {
    const w = r.d - 2.6;
    m.tube([-w / 2, 1.95, 0.4], 0.02, [w / 2, 1.95, 0.4], 0.02, 6, S.steel);
    const k = Math.max(1, Math.round(w / 1.5));
    for (let i = 0; i < k; i++) for (const turn of [0, Math.PI]) m.picture('clothes', -w / 2 + ((i + 0.5) * w) / k, 0.95, 0.4, w / k, 1.03, turn, { rough: 1 });
    bench(m, 0, 0.02, 0, Math.min(2.2, w), skin('#4a90b8', PAT.fabric, 0.8), S.white);
    m.solid(0, 0.24, Math.min(1.1, w / 2), 0.24);
    for (const x of [-0.6, 0, 0.6]) m.seat(x, 0.47, 0.24, 0);
  });
  r.dining({ ...b }, -0.7, -2.6, S.white, S.steel, skin('#4a90b8', PAT.fabric, 0.8), (x, z, y) => m.flat('paper', x, y + 0.008, z, 0.34, 0.34));
  m.at((b.x0 + b.x1) / 2, -3.7, 0, () => {
    counter(m, 0, 0, b.w - 0.1, skin('#4a90b8', PAT.none, 0.4), S.white);
    for (let i = 0; i < 4; i++) m.block(-0.2, 1 + i * 0.07, -0.3, 0.4, 0.065, 0.3, skin(['#f0e8d8', '#c65b5f', '#4a7a9a', '#e3b04b'][i], PAT.fabric, 1), 'fbrlt');
    m.solid(0, -0.3, b.w / 2, 0.33);
    m.thing('order', '마실 것 고르기', 0, 1, 0.2, 1.3);
  });
  r.gallery(b, -5, ['calendar'], S.white);
}

function classroom(r: Room, m: Maker): void {
  r.shell({ wall: paint('#ecebdc'), dado: skin('#7fa68a', PAT.wood, 0.6), floor: woodFloor('#b8925e') });
  r.lights('panel', '#fbfbf2', 1.2);
  const w = Math.min(3.8, r.w - 0.8);
  back(r, 0, () => {
    frame(m, 'chalk', 0, 0.95, w, Math.min(w * 0.5, 1.6), S.wood);
    m.box(-w / 2, 0.86, 0, w / 2, 0.9, 0.1, S.wood, 'frltd');
    m.thing('read', '칠판에 쓴 새해 계획 읽기', 0, 1.5, 0.6, 1.8);
    m.lamp(0, 2.7, 1, '#fff4dc', 0.4);
  });
  m.at(r.dx + (r.dx > 0 ? -1.2 : 1.2), -r.d + 1.2, 0, () => (m.block(0, 0, 0, 0.7, 1.05, 0.45, S.wood, 'fbrlt'), m.solid(0, 0, 0.35, 0.23), bell(m, 0.15, 1.05, 0), m.thing('bell', '수업 종 울리기', 0, 1.1, 0.4, 1.1)));
  // 칠판을 바라보는 책상
  for (const zone of r.zones) {
    const columns = Math.max(1, Math.floor(zone.w / 0.95));
    for (const z of r.rows(-0.7, -r.d + 2.5, 1.2)) {
      for (let k = 0; k < columns; k++) {
        const x = zone.x0 + ((k + 0.5) * zone.w) / columns;
        table(m, x, z - 0.3, 0.68, 0.45, 0.7, S.pale, S.steel);
        chair(m, x, z + 0.18, Math.PI, S.steel, S.pale, { y: 0.7, ahead: 0.42 });
        if ((k + Math.round(z)) % 2 === 0) book(m, x, 0.7, z - 0.3, m.pick(['#c8553d', '#2f6f8f', '#e3b04b', '#567d46']), m.r(-0.3, 0.3));
      }
    }
    r.gallery(zone, -1.4, zone.side < 0 ? ['calendar', 'notice'] : ['photoA', 'sunrise'], S.pale, 1.9);
  }
}

function hotel(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e9dfcd'), back: skin('#7a5238', PAT.wood, 0.5), floor: skin('#d9cfbf', PAT.floorTile, 0.12), ceiling: paint('#f3ede0') });
  const [a, b] = [bright(r), other(r)];
  // 샹들리에
  for (const x of r.w > 7 ? [-r.w / 4, r.w / 4] : [0]) {
    m.tube([x, 2.75, -r.d / 2], 0.012, [x, r.h, -r.d / 2], 0.012, 5, S.brass);
    m.lathe(x, 2.5, -r.d / 2, [[0.001, 0], [0.1, 0.05], [0.05, 0.25]], 10, S.brass);
    for (let i = 0; i < 8; i++) {
      const q = (i / 8) * Math.PI * 2;
      const [px, pz] = [x + Math.cos(q) * 0.42, -r.d / 2 + Math.sin(q) * 0.42];
      m.tube([x, 2.58, -r.d / 2], 0.01, [px, 2.56, pz], 0.01, 4, S.brass);
      m.lathe(px, 2.56, pz, [[0.03, 0], [0.045, 0.06], [0.001, 0.14]], 7, skin('#ffe6b8', PAT.none, 1, 0, 1));
    }
    m.lamp(x, 2.45, -r.d / 2, '#ffdca4', 1.5);
  }
  const zc = -r.d + 1.85;
  // 승강기가 있는 쪽의 뒷벽은 비워 둔다.
  // 안내대
  const [x0, x1] = b.side < 0 ? [b.x0 + 2.5, r.w / 2 - 0.1] : [-r.w / 2 + 0.1, b.x1 - 2.5];
  counter(m, (x0 + x1) / 2, zc, x1 - x0, S.dark, S.stone, 1.05);
  m.solid((x0 + x1) / 2, -r.d + 0.92, (x1 - x0) / 2, 0.95);
  const cx = Math.max(x0 + 0.8, Math.min(x1 - 0.8, r.dx));
  bell(m, cx, 1.05, zc - 0.1);
  vase(m, cx + 0.8 > x1 - 0.2 ? cx - 0.6 : cx + 0.8, 1.05, zc - 0.3, 'flowersA', 0.55, S.brass);
  m.thing('bell', '안내대 종 울리기', cx, 1.1, zc + 0.1, 0.8);
  m.thing('order', '웰컴 음료 받기', cx + (cx - 1 < x0 ? 1 : -1), 1.1, zc + 0.15, 0.95);
  back(r, (x0 + x1) / 2, () => {
    const n = Math.max(1, Math.floor((x1 - x0) / 1.5));
    for (let i = 0; i < n; i++) frame(m, i % 2 ? 'ink' : 'bridge', -(x1 - x0) / 2 + ((i + 0.5) * (x1 - x0)) / n, 1.4, i % 2 ? 1 : 0.85, 1.1, S.brass, 0.1);
    m.lamp(0, 2.5, 0.8, '#ffdca4', 0.6);
  });
  // 창가의 응접 자리
  const cloth = skin('#4a5f6c', PAT.fabric, 0.9);
  const deep = Math.max(-r.d + 2.7, -4.6);
  if (a.w > 2.5) {
    const x = a.side < 0 ? a.x0 + 0.45 : a.x1 - 0.45;
    sofa(m, x, -2, a.turn, 2.3, cloth, S.brass, { y: 0.42, ahead: 0.8 });
    rug(m, x - a.side * 1.1, -2, 2.6, 2.9);
    roundTable(m, x - a.side * 1.05, -2, 0.42, 0.42, S.stone, S.brass);
    vase(m, x - a.side * 1.05, 0.42, -2, 'flowersB', 0.3, S.brass);
    if (a.w > 3) for (const k of [-0.6, 0.6]) sofa(m, x - a.side * 2.05, -2 + k * 1.05, -a.turn, 0.95, skin('#b98a5a', PAT.fabric, 0.9), S.brass, { y: 0.42, ahead: 0.8 });
    floorLamp(m, a.side < 0 ? a.x0 + 0.3 : a.x1 - 0.3, -3.5);
  } else sofa(m, a.side < 0 ? a.x0 + 0.45 : a.x1 - 0.45, -2, a.turn, 2, cloth, S.brass);
  r.gallery(a, -2, ['ink'], S.brass);
  r.onWall(b, -1.9, () => (m.picture('folding', 0, 0.02, 0.1, 2.4, 1.2, 0, { rough: 0.9 }), m.solid(0, 0.08, 1.2, 0.08)));
  sofa(m, b.side < 0 ? b.x0 + 0.62 : b.x1 - 0.62, -1.9, b.turn, 1.8, cloth, S.brass);
  // 금귤이 달린 새해 나무
  const [px, pz] = [a.side < 0 ? a.x0 + 0.55 : a.x1 - 0.55, deep];
  potted(m, px, pz, 2.1, S.brass);
  for (let i = 0; i < 16; i++) m.lathe(px + m.r(-0.55, 0.55), m.r(0.9, 2), pz + m.r(-0.55, 0.55), [[0.001, 0], [0.04, 0.035], [0.001, 0.075]], 6, skin('#f08a24', PAT.none, 0.5, 0, 0.1));
}

function karaoke(r: Room, m: Maker): void {
  const red = skin('#7a2442', PAT.fabric, 0.8);
  r.shell({ wall: skin('#3a2a52', PAT.party, 0.85), floor: skin('#3a2f48', PAT.carpet, 1), ceiling: skin('#241c34', PAT.party, 0.9) });
  for (const [x, z] of [[-r.w / 4, -r.d * 0.3], [r.w / 4, -r.d * 0.3], [-r.w / 4, -r.d * 0.7], [r.w / 4, -r.d * 0.7]]) spot(m, x, z, m.pick(['#ffb0d4', '#b4ceff', '#ffd9a8']), 0.95);
  back(r, 0, () => {
    const w = Math.min(2.6, r.w - 1.4);
    screen(m, 'karaoke', 0, 1.1, 0.2, w, w * 0.5);
    m.box(-w / 2 - 0.1, 0, 0.05, w / 2 + 0.1, 0.6, 0.5, S.black, 'frlt');
    for (const k of [-1, 1]) m.at(k * (w / 2 + 0.38), 0.05, 0, () => {
      m.box(-0.22, 0, 0, 0.22, 1.5, 0.4, S.black, 'frlt');
      for (const [y, s] of [[0.35, 0.16], [0.8, 0.16], [1.2, 0.08]]) m.at(0, 0.4, 0, () => m.tube([0, y, 0], s, [0, y, 0.02], s * 0.4, 14, skin('#55505a', PAT.none, 0.5, 0.5), true));
    });
    m.box(-0.9, 0, 0.7, 0.9, 0.14, 1.9, skin('#5a48c8', PAT.party, 0.5, 0, 0.2), 'frlt');
    for (const k of [-0.4, 0.4]) {
      m.lathe(k, 0.14, 1.2, [[0.13, 0], [0.12, 0.02], [0.01, 0.03], [0.01, 1.2]], 10, S.black);
      m.tube([k, 1.33, 1.2], 0.016, [k, 1.42, 1.32], 0.024, 8, S.black, true);
      m.lathe(k, 1.4, 1.33, [[0.001, 0], [0.036, 0.03], [0.036, 0.05], [0.001, 0.08]], 8, S.steel);
    }
    m.lamp(0, 1.6, 0.9, '#9fb8ff', 0.6);
    m.solid(0, 0.28, w / 2 + 0.6, 0.28);
    m.thing('karaoke', '노래 고르기', 0, 1.2, 1.5, 1.9);
  });
  // 별빛 공
  m.lathe(0, 2.45, -r.d * 0.45, [[0.001, 0], [0.12, 0.05], [0.17, 0.17], [0.12, 0.29], [0.001, 0.34]], 12, skin('#e8ecf4', PAT.metal, 0.12, 1, 0.15));
  m.tube([0, 2.79, -r.d * 0.45], 0.01, [0, r.h, -r.d * 0.45], 0.01, 4, S.steel);
  for (const zone of r.zones) {
    const x = zone.side < 0 ? zone.x0 + 0.42 : zone.x1 - 0.42;
    const w = Math.min(3.8, r.d - 4.1);
    sofa(m, x, -1 - w / 2, zone.turn, w, red, S.black, { y: 0.44, ahead: 0.78 });
    if (zone.w > 1.5) {
      table(m, x - zone.side * 0.82, -1 - w / 2, 0.55, Math.min(1.6, w - 0.6), 0.44, S.ink, S.black);
      m.flat('sides', x - zone.side * 0.82, 0.448, -1 - w / 2, 0.3, 0.15);
      for (const k of [-0.4, 0.4]) cup(m, x - zone.side * 0.82, 0.44, -1 - w / 2 + k, '#e8f0f4', '#e8a03a');
    }
    r.gallery(zone, -1 - w / 2, [zone.side < 0 ? 'photoA' : 'year'], S.brass);
  }
  m.at(r.zones[1].x1 - 0.5, -0.5, 0, () => undefined);
  const b = other(r);
  r.onWall(b, -r.d + 2.4, () => (m.box(-0.35, 0, 0, 0.35, 1, 0.4, S.dark, 'frlt'), m.picture('drinks', 0, 1, 0.2, 0.66, 0.24, 0, { emit: 0.2 }), m.solid(0, 0.2, 0.35, 0.2), m.thing('order', '마실 것 고르기', 0, 1, 0.5, 1)));
}

/** 온돌방. 벽에 기대어 놓은 병풍과 자개장, 바닥에는 상과 방석이 있다. */
function ondol(r: Room, m: Maker): void {
  r.shell({ wall: paint('#f0e8d6'), floor: skin('#dcb878', PAT.floorHanji, 0.3), ceiling: skin('#e6d8bc', PAT.plaster, 0.95) });
  for (let i = 0; i < Math.round(r.w / 1.1); i++) m.block(-r.w / 2 + (i + 0.5) * 1.1, r.h - 0.14, -r.d / 2, 0.13, 0.14, r.d, S.dark, 'rld');
  lantern(m, 0, r.h - 0.46, -r.d / 2, 0.4, '#ffe2b4', 2.3);
  for (const x of [-r.w / 2 + 0.9, r.w / 2 - 0.9]) m.lamp(x, 1.9, -r.d / 2, '#ffe2b4', 0.6);
  back(r, 0, () => {
    const w = Math.min(3, r.w - 1.7);
    m.picture('folding', 0, 0.02, 0.12, w, Math.min(w * 0.5, 1.4), 0, { rough: 0.9 });
    m.solid(0, 0.08, w / 2, 0.08);
  });
  const [a, b] = [bright(r), other(r)];
  bedding(m, a.side < 0 ? a.x0 : a.x1, Math.max(-r.d + 0.95, -r.d * 0.72), a.turn);
  const z = -r.d * 0.55;
  const sx = 0;
  soban(m, sx, z, 1.3, 0.8);
  bowl(m, 'tangerines', sx - 0.3, 0.345, z, 0.34);
  bowl(m, 'soup', sx + 0.25, 0.345, z + 0.12, 0.26);
  bowl(m, 'sides', sx + 0.2, 0.345, z - 0.22, 0.5, 0.25);
  const t = { y: 0.345, ahead: 0.42 };
  for (const k of [-0.36, 0.36]) {
    cushion(m, sx + k, z + 0.72, Math.PI, t);
    cushion(m, sx + k, z - 0.72, 0, t);
  }
  cushion(m, sx - 1, z, T, t);
  cushion(m, sx + 1, z, -T, t);
  r.onWall(b, -r.d + 0.85, () => {
    m.box(-0.6, 0, 0, 0.6, 0.45, 0.4, S.dark, 'frlt');
    m.picture('pearl', 0, 0.05, 0.41, 1.1, 0.36);
    screen(m, 'tv', 0, 0.52, 0.24, 0.92, 0.46);
    m.solid(0, 0.2, 0.6, 0.2);
    m.thing('tv', '텔레비전', 0, 0.8, 0.5, 1.3);
  });
  r.onWall(a, Math.max(-r.d * 0.35, -1.7), () => (frame(m, 'ink', 0, 1.25, 0.7, 0.7, S.dark), m.thing('warm', '아랫목에서 몸 녹이기', 0, 0.3, 0.6, 1.1)));
  r.onWall(b, Math.max(-r.d * 0.35, -1.7), () => (frame(m, 'photoA', 0, 1.4, 0.8, 0.53, S.wood), m.picture('calendar', 0.75, 1.3, 0.02, 0.42, 0.56)));
  m.site.windows.forEach(([x0, y0, x1, y1]) => curtains(m, (x0 + x1) / 2, y0 - 0.1, 0, x1 - x0, y1 - y0 + 0.25, Math.PI));
}

function farmhouse(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e2d6bc'), dado: S.wood, floor: woodFloor('#9a7048'), ceiling: skin('#a88560', PAT.wood, 0.8) });
  for (let i = 0; i < Math.round(r.w / 1.2); i++) m.block(-r.w / 2 + (i + 0.5) * 1.2, r.h - 0.18, -r.d / 2, 0.16, 0.18, r.d, S.dark, 'rld');
  pendant(m, 0, -r.d * 0.45, 1.95, S.brass, '#ffdcac', 2, 0.2);
  for (const x of [-r.w / 2 + 0.9, r.w / 2 - 0.9]) m.lamp(x, 1.9, -r.d / 2, '#ffdcac', 0.6);
  const [a, b] = [bright(r), other(r)];
  stove(m, (a.side < 0 ? a.x0 : a.x1) - a.side * 0.42, -r.d + 0.75, a.turn);
  table(m, 0, -r.d * 0.45, 1.5, 0.8, 0.72, S.wood, S.dark);
  for (const k of [-0.38, 0.38]) {
    chair(m, k, -r.d * 0.45 + 0.6, Math.PI, S.dark, skin('#8a3a2a', PAT.fabric, 0.9), { y: 0.72, ahead: 0.38 });
    chair(m, k, -r.d * 0.45 - 0.6, 0, S.dark, skin('#8a3a2a', PAT.fabric, 0.9), { y: 0.72, ahead: 0.38 });
  }
  bowl(m, 'tangerines', 0, 0.725, -r.d * 0.45, 0.34);
  // 부뚜막과 찬장
  back(r, a.side * -0.5, () => {
    const w = Math.min(2.4, r.w - 1.9);
    m.box(-w / 2, 0, 0, w / 2, 0.8, 0.55, skin('#b8a88c', PAT.plaster, 0.95), 'frlt');
    m.box(-w / 2 - 0.02, 0.8, 0, w / 2 + 0.02, 0.85, 0.58, S.wood, 'frltd');
    m.lathe(-w / 4, 0.85, 0.3, [[0.17, 0], [0.24, 0.08], [0.24, 0.12], [0.1, 0.17], [0.03, 0.2]], 14, S.black);
    m.lathe(w / 4, 0.85, 0.3, [[0.12, 0], [0.16, 0.14], [0.12, 0.26], [0.09, 0.28]], 12, skin('#6b4630', PAT.none, 0.35));
    wallShelf(m, 0, 1.5, w, 0.26, S.dark);
    for (let i = 0; i < 6; i++) m.lathe(-w / 2 + 0.2 + (i * (w - 0.4)) / 5, 1.5, 0.13, [[0.045, 0], [0.08, 0.06], [0.075, 0.06]], 9, i % 2 ? S.white : skin('#7fa0a8', PAT.none, 0.35));
    m.solid(0, 0.28, w / 2, 0.29);
    m.thing('serve', '떡국 한 그릇 뜨기', 0, 1, 0.75, 1.2);
  });
  r.onWall(b, -r.d * 0.6, () => (shelf(m, 1.1, 1.4, 0.3, ['booksB', 'bottles', 'booksB'], S.dark), frame(m, 'photoB', 0, 1.6, 0.7, 0.46, S.wood)));
  r.onWall(b, -0.9, () => frame(m, 'calendar', 0, 1.25, 0.5, 0.66, S.wood));
  m.site.windows.forEach(([x0, y0, x1, y1]) => curtains(m, (x0 + x1) / 2, y0 - 0.1, 0, x1 - x0, y1 - y0 + 0.25, Math.PI));
}

function living(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e6e0d2'), floor: woodFloor('#b28a5e') });
  r.lights('spot', '#ffe9cc', 0.85);
  const [a, b] = [bright(r), other(r)];
  const z = Math.max(-r.d * 0.52, -2.6);
  const x = (a.side < 0 ? a.x0 : a.x1) - a.side * 0.42;
  sofa(m, x, z, a.turn, Math.min(2.4, r.d - 1.2), skin('#6a7f78', PAT.fabric, 0.9), S.dark, { y: 0.4, ahead: 0.75 });
  rug(m, x - a.side * 1.1, z, 2, 2.4, 'quilt');
  table(m, x - a.side * 0.95, z, 0.6, 1.1, 0.4, S.wood, S.dark);
  bowl(m, 'tangerines', x - a.side * 0.95, 0.405, z + 0.2, 0.3);
  cup(m, x - a.side * 0.95, 0.4, z - 0.25, '#e8e0d0', '#a86a2a');
  r.onWall(b, z, () => {
    m.box(-0.9, 0, 0, 0.9, 0.42, 0.4, S.wood, 'frlt');
    screen(m, 'tv', 0, 0.55, 0.22, 1.35, 0.67);
    m.lathe(0.75, 0.42, 0.2, [[0.05, 0], [0.08, 0.1], [0.04, 0.2]], 9, S.clay);
    m.solid(0, 0.2, 0.9, 0.2);
    m.thing('tv', '텔레비전', 0, 0.9, 0.6, 1.7);
  });
  back(r, a.side * -0.6, () => {
    const w = Math.min(2.4, r.w - 1.2);
    m.box(-w / 2, 0, 0, w / 2, 0.86, 0.58, S.white, 'frl');
    m.box(-w / 2 - 0.02, 0.86, 0, w / 2 + 0.02, 0.9, 0.62, S.stone, 'frltd');
    m.box(-w / 2, 1.55, 0, w / 2, 2.2, 0.34, S.white, 'frltd');
    m.quad([-w / 2, 0.9, 0.01], [w / 2, 0.9, 0.01], [w / 2, 1.55, 0.01], [-w / 2, 1.55, 0.01], skin('#dfe8e2', PAT.tile, 0.25));
    for (let i = 1; i < 4; i++) m.box(-w / 2 + (i * w) / 4 - 0.006, 0.1, 0.58, -w / 2 + (i * w) / 4 + 0.006, 0.8, 0.584, S.steel, 'f');
    espresso(m, -w / 4, 0.9, 0.3);
    m.lathe(w / 4, 0.9, 0.32, [[0.13, 0], [0.14, 0.12], [0.1, 0.14], [0.02, 0.17]], 12, skin('#c65b5f', PAT.none, 0.35));
    m.lamp(0, 1.5, 0.5, '#ffe9c8', 0.35);
    m.solid(0, 0.3, w / 2, 0.31);
    m.thing('order', '마실 것 고르기', 0, 1, 0.8, 1.2);
  });
  floorLamp(m, (a.side < 0 ? a.x0 : a.x1) - a.side * 0.3, Math.max(-r.d + 0.4, z - 1.7));
  r.gallery(a, z, ['photoA'], S.brass);
  potted(m, (b.side < 0 ? b.x0 : b.x1) - b.side * 0.32, -r.d + 0.4, 1.5, S.white);
  m.site.windows.forEach(([x0, y0, x1, y1]) => curtains(m, (x0 + x1) / 2, y0 - 0.1, 0, x1 - x0, y1 - y0 + 0.25, Math.PI));
}

/** 어구를 넣어 두는 창고 */
function shed(r: Room, m: Maker): void {
  r.shell({ wall: skin('#a08a6a', PAT.wood, 0.9), floor: skin('#9a948a', PAT.concrete, 0.9), ceiling: skin('#8a7458', PAT.wood, 0.9) });
  pendant(m, 0, -r.d * 0.5, 1.95, S.black, '#ffdcac', 2.4, 0.17);
  back(r, 0, () => {
    if (!m.site.basalt) {
      m.picture('net', 0, 0.9, 0.04, Math.min(2.4, r.w - 0.6), 1.2, 0, { rough: 1 });
      m.picture('buoy', -0.6, 1.3, 0.08, 0.55, 0.55);
      m.picture('buoy', 0.7, 1.5, 0.08, 0.45, 0.45);
      return;
    }
    // 귤을 담아 쌓아 둔 상자
    const crate = skin('#d8a92f', PAT.none, 0.55);
    for (let i = 0; i < 5; i++) {
      m.at((i - 2) * 0.66, 0.36, (i % 2) * 0.08 - 0.04, () => {
        const high = [3, 2, 4, 3, 2][i];
        for (let k = 0; k < high; k++) m.box(-0.28, k * 0.3, -0.21, 0.28, k * 0.3 + 0.27, 0.21, crate, 'fbrlt');
        bowl(m, 'tangerines', 0, high * 0.3, 0, 0.5, 0.36);
        m.solid(0, 0, 0.29, 0.22);
      });
    }
  });
  const [a, b] = [bright(r), other(r)];
  r.onWall(a, -r.d * 0.6, () => {
    const w = Math.min(1.8, r.d - 1.6);
    m.box(-w / 2, 0.82, 0, w / 2, 0.88, 0.55, S.wood, 'frltd');
    for (const k of [-1, 1]) m.box(k * (w / 2 - 0.06) - 0.04, 0, 0.02, k * (w / 2 - 0.06) + 0.04, 0.82, 0.5, S.dark, 'frl');
    wallShelf(m, 0, 1.55, w, 0.26, S.dark);
    m.picture('bottles', 0, 1.55, 0.2, w - 0.1, 0.34);
    // 라디오
    m.block(0.3, 0.88, 0.28, 0.36, 0.22, 0.14, skin('#8a3a2a', PAT.none, 0.5), 'fbrlt');
    m.lathe(0.2, 0.93, 0.35, [[0.001, 0], [0.05, 0.05], [0.001, 0.1]], 8, S.cream);
    m.thing('radio', '낡은 라디오 켜기', 0.3, 1, 0.6, 1.3);
    m.solid(0, 0.27, w / 2, 0.28);
  });
  r.onWall(b, -r.d * 0.65, () => {
    for (let i = 0; i < 3; i++) m.at(-0.5 + (i % 2) * 0.62, 0.32, i * 0.2, () => (m.box(-0.28, 0, -0.2, 0.28, 0.34, 0.2, skin(['#3a6f9a', '#c8553d', '#e3b04b'][i], PAT.none, 0.6), 'fbrlt'), m.solid(0, 0, 0.28, 0.2)), i === 2 ? 0.34 : 0);
    m.lathe(0.75, 0, 0.3, [[0.2, 0], [0.24, 0.3], [0.2, 0.55], [0.18, 0.55]], 12, S.wood);
    m.round(0.75, 0.3, 0.22);
  });
  stool(m, 0, -r.d * 0.55, Math.PI * 0.8, 0.45, S.wood, S.dark);
  stool(m, -0.75 * a.side * -1, -r.d * 0.4, 2, 0.45, S.wood, S.dark);
}

/** 승강기 문과 부르는 단추. 원점은 문 앞의 바닥 가운데이고 문은 z=0에 있다. */
function landing(m: Maker): void {
  const half = CABIN.door / 2;
  const steel = skin('#b9a98a', PAT.none, 0.22, 0.85);
  for (const side of [-1, 1]) m.box(side < 0 ? -half - 0.1 : half, 0, -0.12, side < 0 ? -half : half + 0.1, 2.2, 0.05, S.brass, 'frl');
  m.box(-half - 0.1, 2.14, -0.12, half + 0.1, 2.26, 0.05, S.brass, 'frltd');
  for (const side of [-1, 1]) m.moving(side < 0 ? MOVE.left : MOVE.right, () => {
    const [a, b] = side < 0 ? [-half, -0.004] : [0.004, half];
    m.box(a, 0.01, -0.09, b, 2.14, -0.06, steel, 'fbrl');
    m.box(a + 0.12, 0.3, -0.06, b - 0.12, 1.9, -0.054, skin('#a39474', PAT.none, 0.3, 0.8), 'f');
  });
  m.box(-0.2, 2.3, 0, 0.2, 2.42, 0.03, skin('#ffcf7a', PAT.none, 1, 0, 0.9), 'frltd');
  m.box(half + 0.2, 1.02, 0, half + 0.28, 1.26, 0.02, S.steel, 'frltd');
  m.lathe(half + 0.24, 1.13, 0.02, [[0.02, 0], [0.02, 0.012]], 8, skin('#fff0c0', PAT.none, 1, 0, 1));
  m.lamp(0, 2.2, 0.7, '#ffdca4', 0.35);
  m.thing('lift', '승강기 부르기', 0, 1.2, 0.5, 1.5);
}

/** 가운데에 선 승강기 탑. 바닥에서 height까지 네모난 벽을 두르고 앞에 문을 낸다. */
function tower(m: Maker, height: number, wall: Skin): void {
  const { x, z } = liftAt(m.site);
  const [hw, d] = [CABIN.w / 2 + SHAFT, CABIN.d + SHAFT];
  const half = CABIN.door / 2;
  m.at(x, z, 0, () => {
    for (const side of [-1, 1]) m.box(side < 0 ? -hw : half, 0, -0.12, side < 0 ? -half : hw, height, 0, wall, 'f');
    m.box(-half, 2.2, -0.12, half, height, 0, wall, 'f');
    m.box(-hw, 0, -d, hw, height, 0, wall, 'brlt');
    landing(m);
  });
}

/** 승강기 칸. 앞쪽(z=0)에 문이 있다. */
function cabin(_r: Room, m: Maker): void {
  const { w, d, h } = m.site;
  const half = CABIN.door / 2;
  const panel = skin('#8a6244', PAT.wood, 0.45);
  const steel = skin('#c9c2b4', PAT.none, 0.25, 0.8);
  m.quad([-w / 2, 0, -0.01], [w / 2, 0, -0.01], [w / 2, 0, -d], [-w / 2, 0, -d], skin('#6d3a34', PAT.carpet, 1));
  m.panel([-w / 2, h, -d], [w / 2, h, -d], [-w / 2, h, 0], S.pale, 0.9);
  const face = (length: number, s: Skin) => (m.panel([-length / 2, 0, 0], [length / 2, 0, 0], [-length / 2, h, 0], s, 0.7), m.box(-length / 2, 0, 0, length / 2, 0.12, 0.02, steel, 'ft'));
  const rail = (length: number) => m.tube([-length / 2 + 0.15, 0.92, 0.07], 0.02, [length / 2 - 0.15, 0.92, 0.07], 0.02, 7, steel);
  m.at(0, -d, 0, () => {
    face(w, panel);
    m.box(-w / 2 + 0.25, 1.05, 0, w / 2 - 0.25, 2.1, 0.02, skin('#dfe6ea', PAT.none, 0.05, 1), 'frltd');
    rail(w);
  });
  for (const side of [-1, 1]) m.at((side * w) / 2, -d / 2, -side * T, () => (face(d, panel), rail(d)));
  m.at(0, -0.2, Math.PI, () => {
    for (const side of [-1, 1]) m.box(side < 0 ? -w / 2 : half, 0, -0.02, side < 0 ? -half : w / 2, h, 0, steel, 'f');
    m.box(-half, 2.14, -0.02, half, h, 0, steel, 'f');
    // 단추판과, 올라가는 만큼 따라 오르는 불빛
    m.at(-half - 0.35, 0, 0, () => {
      m.box(-0.13, 0.85, 0, 0.13, 1.9, 0.02, S.black, 'frltd');
      for (let i = 0; i < 8; i++) m.lathe(0.05, 0.93 + i * 0.12, 0.02, [[0.026, 0], [0.026, 0.01]], 9, skin('#ffe7b0', PAT.none, 1, 0, 0.7));
      m.moving(MOVE.rise, () => m.box(-0.1, 0.92, 0.02, -0.04, 0.98, 0.03, skin('#ff8a5a', PAT.none, 1, 0, 1), 'frltd'));
    });
  });
  for (const side of [-1, 1]) m.moving(side < 0 ? MOVE.left : MOVE.right, () => {
    const [a, b] = side < 0 ? [-half, -0.004] : [0.004, half];
    m.box(a, 0.01, -0.17, b, 2.14, -0.13, steel, 'fbrl');
  });
  for (const x of [-0.7, 0.7]) spot(m, x, -d / 2, '#ffe6c0', 0.8);
  m.thing('floors', '몇 층으로 갈까요?', 0, 1.2, -d / 2, 2.4);
}

/** 옥상. 바닥이 방의 자리와 같다. */
export function roofDeck(_r: Room, m: Maker): void {
  const { w, d } = m.site;
  m.at(0, -d / 2, 0, () => {
    const deck = skin('#a8845c', PAT.floorWood, 0.7);
    m.panel([-w / 2, 0.01, d / 2], [w / 2, 0.01, d / 2], [-w / 2, 0.01, -d / 2], { ...deck, pat: PAT.floorWood }, 0.9);
    // 옥상 위로 올린 마루의 옆면
    m.box(-w / 2, -3, -d / 2, w / 2, 0, d / 2, skin('#6f5a44', PAT.wood, 0.8), 'fbrl');
    // 유리 난간
    const rail = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.5));
      for (let i = 0; i <= n; i++) m.block(ax + ((bx - ax) * i) / n, 0, az + ((bz - az) * i) / n, 0.05, 1.12, 0.05, S.steel, 'fbrl');
      m.pane([ax, 0.1, az], [bx, 0.1, bz], [bx, 1.05, bz], [ax, 1.05, az]);
      m.tube([ax, 1.12, az], 0.03, [bx, 1.12, bz], 0.03, 7, S.wood);
    };
    const [hw, hd] = [w / 2 - 0.1, d / 2 - 0.1];
    rail(-hw, hd, hw, hd);
    rail(-hw, -hd, -hw, hd);
    rail(hw, hd, hw, -hd);
    rail(hw, -hd, -hw, -hd);
    // 바다를 향한 긴 의자와 망원경
    const n = Math.min(3, Math.floor((w - 1) / 2.3));
    for (let i = 0; i < n; i++) sofa(m, -w / 2 + ((i + 0.5) * w) / n, hd - 1.9, 0, 1.9, skin(['#6a7f78', '#b98a5a', '#4a5f6c'][i], PAT.fabric, 0.95), S.dark);
    for (const k of [-1, 1]) m.at(k * (w / 4), hd - 0.5, 0, () => {
      m.lathe(0, 0, 0, [[0.16, 0], [0.15, 0.04], [0.04, 0.08], [0.035, 1.1]], 10, S.steel);
      m.tube([0, 1.2, -0.25], 0.05, [0, 1.26, 0.3], 0.075, 10, skin('#3a6f9a', PAT.none, 0.4, 0.4), true);
      m.round(0, 0, 0.16);
      m.thing('scope', '망원경 보기', 0, 1.25, -0.4, 1.1);
    });
    m.thing('photo', '사진 찍기', 0, 1, hd - 0.7, 1.3);
    // 줄전구
    for (let k = 0; k < 2; k++) {
      const z = k ? -hd * 0.35 : hd - 0.15;
      for (const x of [-hw, hw]) m.tube([x, 0, z], 0.03, [x, 3.3, z], 0.025, 6, S.dark);
      const count = Math.round(w / 0.55);
      const y = (t: number) => 3.25 - 0.35 * 4 * t * (1 - t);
      for (let i = 0; i < count; i++) {
        const [t, u] = [i / count, (i + 1) / count];
        m.tube([-hw + 2 * hw * t, y(t), z], 0.006, [-hw + 2 * hw * u, y(u), z], 0.006, 3, S.black);
        m.lathe(-hw + 2 * hw * u, y(u) - 0.1, z, [[0.001, 0], [0.035, 0.035], [0.012, 0.09]], 6, skin(['#ffd9a0', '#ffc0a0', '#fff0c0'][i % 3], PAT.none, 1, 0, 1));
      }
      for (const t of [0.2, 0.5, 0.8]) m.lamp(-hw + 2 * hw * t, 2, z, '#ffd9a0', 0.6);
    }
    for (const x of [-1, 1]) potted(m, x * (hw - 0.35), hd * 0.15, 1.4, S.white);
    m.at(hw - 0.7, -hd + 0.6, 0, () => (counter(m, 0, 0.3, 1.1, S.wood, S.white), m.solid(0, 0, 0.58, 0.33), cup(m, 0.2, 1, 0), cup(m, 0.34, 1, 0.05), m.thing('order', '따뜻한 것 고르기', 0, 1, 0.5, 1.2)));
  });
  tower(m, 2.7, paint('#d8cfc0'));
}

/** 유리 탑 꼭대기의 전망대. 유리벽이 탑의 둘레를 따라 돌고, 가운데에 승강기 탑이 있다. */
function sky(_r: Room, m: Maker): void {
  const { outline = [], h, w, d } = m.site;
  const floor = skin('#8a6a4c', PAT.floorWood, 0.35);
  const ceiling = skin('#6a6660', PAT.plaster, 0.9);
  const frame_ = skin(m.site.trim, PAT.none, 0.4, 0.3);
  const mid = [0, -d / 2] as const;
  outline.forEach(([x0, z0], i) => {
    const [x1, z1] = outline[(i + 1) % outline.length];
    // 가운데에서 부채처럼 편 바닥과 천장
    for (const [a, b] of [[0, 0.5], [0.5, 1]]) {
      const p = (x: number, z: number, t: number, y: number) => [mid[0] + (x - mid[0]) * t, y, mid[1] + (z - mid[1]) * t] as const;
      m.quad(p(x0, z0, b, 0), p(x0, z0, a, 0), p(x1, z1, a, 0), p(x1, z1, b, 0), floor);
      m.quad(p(x1, z1, b, h), p(x1, z1, a, h), p(x0, z0, a, h), p(x0, z0, b, h), ceiling);
    }
    // 위쪽 유리벽의 안쪽 면이 보이지 않도록 창의 위를 조금 내려 막는다.
    const lintel = h - 0.62;
    m.pane([x1, 0.12, z1], [x0, 0.12, z0], [x0, lintel, z0], [x1, lintel, z1]);
    const length = Math.hypot(x1 - x0, z1 - z0);
    const turn = Math.atan2(-(z1 - z0), x1 - x0);
    m.at((x0 + x1) / 2, (z0 + z1) / 2, turn, () => {
      m.box(-length / 2, 0, -0.05, length / 2, 0.14, 0.06, frame_, 'fbt');
      m.box(-length / 2, lintel, -0.05, length / 2, h, 0.06, ceiling, 'fbd');
      m.box(-length / 2, lintel, 0.06, length / 2, lintel + 0.05, 0.075, S.brass, 'ftd');
      m.box(-length / 2 - 0.03, 0, -0.05, -length / 2 + 0.03, h, 0.05, frame_, 'fbrl');
      m.tube([-length / 2, 1.05, 0.16], 0.025, [length / 2, 1.05, 0.16], 0.025, 7, S.brass);
    });
  });
  tower(m, h, skin('#5a4634', PAT.wood, 0.55));
  // 유리 앞에 둘러 놓은 의자와 망원경
  outline.forEach(([x0, z0], i) => {
    const [x1, z1] = outline[(i + 1) % outline.length];
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 2.2) return;
    const face = Math.atan2(z1 - z0, -(x1 - x0));
    m.at((x0 + x1) / 2, (z0 + z1) / 2, face, () => {
      if (i % 2 === 0) sofa(m, 0, -1.15, 0, Math.min(1.9, length - 0.8), skin(['#6a7f78', '#b98a5a', '#4a5f6c', '#7a4a52'][i % 4], PAT.fabric, 0.95), S.dark);
      else {
        m.lathe(0, 0, -0.55, [[0.16, 0], [0.15, 0.04], [0.04, 0.08], [0.035, 1.1]], 10, S.steel);
        m.tube([0, 1.2, -0.8], 0.05, [0, 1.26, -0.25], 0.075, 10, skin('#3a6f9a', PAT.none, 0.4, 0.4), true);
        m.round(0, -0.55, 0.16);
        m.thing('scope', '망원경 보기', 0, 1.25, -0.95, 1);
      }
    });
  });
  const { x, z } = liftAt(m.site);
  const side = CABIN.w / 2 + SHAFT;
  // 승강기 탑의 옆면에 붙은 작은 찻집과 새해 그림
  m.at(x + side, z - CABIN.d / 2, T, () => {
    counter(m, 0, 0.75, 1.9, S.dark, S.stone);
    m.solid(0, 0.42, 0.95, 0.42);
    espresso(m, -0.55, 1, 0.42);
    for (const k of [0.2, 0.34, 0.48]) cup(m, k, 1, 0.45);
    m.lamp(0, 2.2, 1, '#ffd29a', 0.5);
    m.thing('order', '따뜻한 것 고르기', 0, 1.05, 1.1, 1.3);
  });
  m.at(x - side, z - CABIN.d / 2, -T, () => {
    frame(m, 'sunrise', 0, 1, 1.1, 1.5, S.brass, 0.25);
    m.thing('photo', '사진 찍기', 0, 1.2, 0.6, 1.3);
  });
  // 밤 풍경이 잘 보이도록 등은 낮고 은은하다.
  for (const [u, v] of [[-0.28, 0.3], [0.28, 0.3], [-0.28, 0.7], [0.28, 0.7]]) spot(m, u * w, -v * d, '#ffcf9a', 1.5);
}

/** 아파트의 집. 창 쪽에 거실, 안쪽에 부엌과 침대가 있고, 승강기에서 내리면 바로 현관이다. */
function flat(r: Room, m: Maker): void {
  const [a, b] = [bright(r), other(r)];
  r.shell({ wall: paint('#eae6dc'), floor: woodFloor(['#c19a6b', '#a9825a', '#d0b088'][m.site.seed % 3]), ceiling: paint('#f4f1ea') });
  r.lights('spot', '#ffe9cc', 0.8);
  const cloth = skin(['#6a7f78', '#8a6a5a', '#5a6f8a'][m.site.seed % 3], PAT.fabric, 0.9);
  // 거실: 텔레비전과 마주 보는 소파
  const z = -1.75;
  const x = (a.side < 0 ? a.x0 : a.x1) - a.side * 0.42;
  r.onWall(a, z, () => {
    m.box(-0.95, 0, 0, 0.95, 0.42, 0.4, S.pale, 'frlt');
    screen(m, 'tv', 0, 0.55, 0.22, 1.5, 0.75);
    m.solid(0, 0.2, 0.95, 0.2);
    m.thing('tv', '텔레비전', 0, 0.9, 0.6, 1.7);
  });
  if (a.w > 3) {
    sofa(m, x - a.side * 2.5, z, -a.turn, 2.2, cloth, S.dark, { y: 0.4, ahead: 0.75 });
    rug(m, x - a.side * 1.4, z, 2, 2.4, 'quilt');
    table(m, x - a.side * 1.5, z, 0.6, 1.1, 0.4, S.wood, S.dark);
    bowl(m, 'tangerines', x - a.side * 1.5, 0.405, z + 0.2, 0.3);
    cup(m, x - a.side * 1.5, 0.4, z - 0.25, '#e8e0d0', '#a86a2a');
  }
  // 안쪽의 침대와 책꽂이
  if (r.d > 5) {
    const bx = (a.side < 0 ? a.x0 : a.x1) - a.side * 1.05;
    m.at(bx, -r.d + 0.85, a.turn, () => {
      m.box(-0.75, 0, -1, 0.75, 0.3, 1, S.wood, 'fbrl');
      m.box(-0.72, 0.3, -0.98, 0.72, 0.5, 0.96, S.white, 'fbrlt');
      m.box(-0.75, 0.42, -0.35, 0.75, 0.56, 1, cloth, 'fbrlt');
      for (const k of [-0.36, 0.36]) m.box(k - 0.28, 0.5, -0.92, k + 0.28, 0.62, -0.55, S.cream, 'fbrlt');
      m.box(-0.78, 0, -1.06, 0.78, 0.95, -1, S.wood, 'fbrlt');
      m.solid(0, 0, 0.78, 1.04);
      for (const k of [-0.4, 0.4]) m.seat(k, 0.56, 0.78, 0);
    });
    frameOn(r, a, -r.d + 0.85, 'photoB');
  }
  // 부엌과 식탁
  const kx = (b.x0 + b.x1) / 2;
  const kw = Math.min(b.w - 0.25, 2.6);
  back(r, kx, () => kitchen(m, kw));
  if (r.d > 4.6 && b.w > 1.7) {
    table(m, kx, -r.d * 0.45, Math.min(1.4, b.w - 0.4), 0.78, 0.72, S.pale, S.steel);
    bowl(m, 'sides', kx, 0.725, -r.d * 0.45, 0.4, 0.2);
    for (const k of [-0.34, 0.34]) {
      chair(m, kx + k, -r.d * 0.45 + 0.58, Math.PI, S.steel, cloth, { y: 0.72, ahead: 0.38 });
      chair(m, kx + k, -r.d * 0.45 - 0.58, 0, S.steel, cloth, { y: 0.72, ahead: 0.38 });
    }
    pendant(m, kx, -r.d * 0.45, 1.75, S.brass, '#ffdcac', 0.7, 0.16);
  } else {
    // 좁은 쪽에는 벽에 붙인 두 사람 상을 놓는다.
    const tx = (b.side < 0 ? b.x0 : b.x1) - b.side * 0.45;
    const tz = -r.d * 0.5;
    table(m, tx, tz, 0.78, 0.7, 0.72, S.pale, S.steel);
    bowl(m, 'sides', tx, 0.725, tz, 0.36, 0.18);
    chair(m, tx, tz + 0.58, Math.PI, S.steel, cloth, { y: 0.72, ahead: 0.38 });
    chair(m, tx, tz - 0.58, 0, S.steel, cloth, { y: 0.72, ahead: 0.38 });
    frameOn(r, b, tz, 'photoA');
  }
  r.onWall(b, -1.1, () => (shelf(m, 1.1, 1.5, 0.3, ['booksA', 'booksB', 'booksA'], S.wood), m.thing('read', '책꽂이 보기', 0, 1.1, 0.45, 1.1)));
  potted(m, (b.side < 0 ? b.x0 : b.x1) - b.side * 0.35, -0.4, 1.3, S.white);
  m.site.windows.forEach(([x0, y0, x1, y1]) => curtains(m, (x0 + x1) / 2, y0 - 0.1, 0, x1 - x0, y1 - y0 + 0.2, Math.PI));
}

const frameOn = (r: Room, zone: Zone, z: number, name: PictureName) => r.onWall(zone, z, () => frame(r.m, name, 0, 1.45, 0.8, 0.53, S.wood));

/** 벽에 붙인 부엌. 원점은 벽면의 가운데이다. */
function kitchen(m: Maker, w: number): void {
  m.box(-w / 2, 0, 0, w / 2, 0.86, 0.58, S.white, 'frl');
  m.box(-w / 2 - 0.02, 0.86, 0, w / 2 + 0.02, 0.9, 0.62, S.stone, 'frltd');
  m.box(-w / 2, 1.55, 0, w / 2, 2.2, 0.34, S.white, 'frltd');
  m.quad([-w / 2, 0.9, 0.01], [w / 2, 0.9, 0.01], [w / 2, 1.55, 0.01], [-w / 2, 1.55, 0.01], skin('#dfe8e2', PAT.tile, 0.25));
  for (let i = 1; i < 4; i++) m.box(-w / 2 + (i * w) / 4 - 0.006, 0.1, 0.58, -w / 2 + (i * w) / 4 + 0.006, 0.8, 0.584, S.steel, 'f');
  espresso(m, -w / 4, 0.9, 0.3);
  m.lathe(w / 4, 0.9, 0.32, [[0.13, 0], [0.14, 0.12], [0.1, 0.14], [0.02, 0.17]], 12, skin('#c65b5f', PAT.none, 0.35));
  m.lamp(0, 1.5, 0.5, '#ffe9c8', 0.35);
  m.solid(0, 0.3, w / 2, 0.31);
  m.thing('order', '먹을 것 고르기', 0, 1, 0.8, 1.2);
}

/** 호텔 객실: 침대 둘과 바다를 보는 자리 */
function suite(r: Room, m: Maker): void {
  const [a, b] = [bright(r), other(r)];
  r.shell({ wall: paint('#e6dcc8'), dado: skin('#8a6244', PAT.wood, 0.5), floor: skin('#5f6f7a', PAT.carpet, 1), ceiling: paint('#f3ede0') });
  r.lights('spot', '#ffe2b8', 0.75);
  const cover = skin('#b5503c', PAT.fabric, 0.95);
  for (const z of [-r.d * 0.5, -r.d * 0.5 - 2]) if (z > -r.d + 0.7) m.at((a.side < 0 ? a.x0 : a.x1) - a.side * 1.05, z, a.turn, () => {
    m.box(-0.62, 0, -1, 0.62, 0.34, 1, S.dark, 'fbrl');
    m.box(-0.6, 0.34, -0.98, 0.6, 0.56, 0.98, S.white, 'fbrlt');
    m.box(-0.62, 0.5, 0.35, 0.62, 0.59, 0.85, cover, 'fbrlt');
    m.box(-0.34, 0.56, -0.92, 0.34, 0.7, -0.55, S.white, 'fbrlt');
    m.box(-0.66, 0, -1.06, 0.66, 1.05, -1, S.dark, 'fbrlt');
    m.solid(0, 0, 0.64, 1.04);
    m.seat(0, 0.58, 0.8, 0);
  });
  // 창가의 자리
  const x = (a.side < 0 ? a.x0 : a.x1) - a.side * 1.5;
  roundTable(m, x, -1.1, 0.36, 0.5, S.stone, S.brass);
  bowl(m, 'tangerines', x, 0.505, -1.1, 0.26);
  for (const k of [-1, 1]) sofa(m, x + k * 0.95, -1.1, -k * T, 0.85, skin('#4a5f6c', PAT.fabric, 0.9), S.brass, { y: 0.5, ahead: 0.6 });
  r.onWall(b, -r.d * 0.5, () => {
    m.box(-1, 0, 0, 1, 0.7, 0.45, S.dark, 'frlt');
    screen(m, 'tv', 0, 0.85, 0.12, 1.5, 0.75);
    m.solid(0, 0.22, 1, 0.23);
    m.thing('tv', '텔레비전', 0, 1.1, 0.7, 1.8);
  });
  r.onWall(b, -1.1, () => (m.box(-0.45, 0, 0, 0.45, 0.85, 0.45, S.dark, 'frlt'), espresso(m, -0.15, 0.85, 0.22), cup(m, 0.25, 0.85, 0.25), m.solid(0, 0.22, 0.45, 0.23), m.thing('order', '차와 간식 고르기', 0, 1, 0.6, 1.2)));
  r.gallery(a, -r.d * 0.5, ['bridge'], S.brass);
  floorLamp(m, (a.side < 0 ? a.x0 : a.x1) - a.side * 0.3, -0.5);
  m.site.windows.forEach(([x0, y0, x1, y1]) => curtains(m, (x0 + x1) / 2, y0, 0, x1 - x0, y1 - y0 + 0.12, Math.PI));
}

/** 아파트의 1층 현관: 우편함과 알림판, 기다리는 의자 */
function lobby(r: Room, m: Maker): void {
  r.shell({ wall: paint('#e3ddd0'), back: skin('#8f8577', PAT.granite, 0.35), floor: skin('#cfc8ba', PAT.floorTile, 0.15) });
  r.lights('panel', '#fff1da', 1);
  const [a, b] = [bright(r), other(r)];
  r.onWall(a, -2.6, () => {
    m.box(-1.2, 0.55, 0, 1.2, 1.75, 0.28, skin('#5b6670', PAT.none, 0.4, 0.4), 'frltd');
    for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) m.box(-1.14 + i * 0.385, 0.6 + k * 0.28, 0.28, -0.8 + i * 0.385, 0.84 + k * 0.28, 0.292, skin((i + k) % 5 === 0 ? '#d9a441' : '#a9b2b8', PAT.none, 0.35, 0.5), 'f');
    m.solid(0, 0.14, 1.2, 0.14);
    m.thing('read', '우편함 열어 보기', 0, 1.2, 0.6, 1.4);
  });
  r.onWall(b, -2.4, () => (frame(m, 'notice', 0, 1.25, 1.2, 0.7, S.steel, 0.1), bench(m, 0, 0.02, 0, 1.7, S.wood, S.steel), m.solid(0, 0.24, 0.85, 0.24), [-0.45, 0.45].forEach((k) => m.seat(k, 0.47, 0.24, 0))));
  r.gallery(b, -4.4, ['sunrise'], S.steel);
  for (const zone of r.zones) potted(m, zone.side < 0 ? zone.x0 + 0.4 : zone.x1 - 0.4, -0.6, 1.5, S.white);
  // 새해 인사 금귤나무
  const px = (a.side < 0 ? a.x0 : a.x1) - a.side * 0.55;
  potted(m, px, -r.d + 0.6, 1.8, S.brass);
  for (let i = 0; i < 12; i++) m.lathe(px + m.r(-0.42, 0.42), m.r(0.8, 1.7), -r.d + 0.6 + m.r(-0.42, 0.42), [[0.001, 0], [0.04, 0.035], [0.001, 0.075]], 6, skin('#f08a24', PAT.none, 0.5, 0, 0.1));
}

/** 전망대 건물의 로비: 표를 나눠 주는 안내대와 큰 해돋이 그림 */
function atrium(r: Room, m: Maker): void {
  r.shell({ wall: paint('#dcd6ca'), back: skin('#6b5a48', PAT.wood, 0.5), floor: skin('#bfb8ac', PAT.floorTile, 0.1), ceiling: paint('#ece8de') });
  r.lights('spot', '#ffe2b8', 0.85);
  const [a, b] = [bright(r), other(r)];
  r.onWall(a, -r.d * 0.62, () => {
    counter(m, 0, 1.15, 1.9, S.dark, S.stone);
    m.solid(0, 0.75, 0.95, 0.45);
    bell(m, -0.5, 1, 1);
    vase(m, 0.6, 1, 0.9, 'flowersA', 0.45, S.brass);
    m.thing('order', '전망대 간식 고르기', 0.1, 1.05, 1.4, 1.2);
    m.thing('bell', '안내대 종 울리기', -0.6, 1.05, 1.3, 0.7);
    frame(m, 'bridge', 0, 1.35, 0.95, 1.25, S.brass, 0.2);
  });
  r.onWall(b, -r.d * 0.62, () => (frame(m, 'sunrise', 0, 1, 1.2, 1.6, S.brass, 0.25), m.thing('read', '해돋이 이야기 읽기', 0, 1.4, 0.5, 1.4)));
  sofa(m, (b.side < 0 ? b.x0 : b.x1) - b.side * 0.45, -1.7, b.turn, 1.8, skin('#4a5f6c', PAT.fabric, 0.9), S.brass);
  sofa(m, (a.side < 0 ? a.x0 : a.x1) - a.side * 0.45, -1.5, a.turn, 1.5, skin('#b98a5a', PAT.fabric, 0.9), S.brass);
  for (const zone of r.zones) potted(m, zone.side < 0 ? zone.x0 + 0.4 : zone.x1 - 0.4, -0.45, 1.6, S.brass);
}

const plans: Record<RoomKind, (r: Room, m: Maker) => void> = {
  cafe, lounge: cafe, bakery, icecream, mart, pharmacy, stationery, florist, salon, optician, studio, books, office, laundry, classroom, hotel, karaoke, ondol, farmhouse, living, shed, flat, suite, lobby, atrium, sky, cabin, deck: roofDeck,
  diner: (r, m) => eatery(r, m, false),
  seafood: (r, m) => eatery(r, m, true),
};

/** 방 하나를 꾸민다. drawing이 false이면 자리, 장애물, 할 일만 모은다. */
export function furnish(site: RoomSite, drawing: boolean): Maker {
  const m = new Maker(site, drawing);
  const room = new Room(m);
  plans[site.kind](room, m);
  if (!site.open && site.kind !== 'cabin' && site.kind !== 'sky') room.switch();
  return m;
}
