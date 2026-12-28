import type { Collider } from './api';
import type { CityData } from './city-data';
import { BOARDS } from './city-material';
import { portraitOf, type RoomSite } from './indoors/site';
import { Frame, KIND, tintOf, type Paint, type Shell, type V3 } from './city-mesh';

/** 부품이 함께 쓰는 색 */
export const plain = (hex: string, { rough = 0.8, metal = 0, e = 0, layer = -1, ao }: { rough?: number; metal?: number; e?: number; layer?: number; ao?: readonly [number, number] } = {}): Paint => ({
  kind: KIND.plain,
  a: layer + 1,
  b: Math.round(rough * 255),
  c: Math.round(metal * 255),
  tint: tintOf(hex),
  e,
  ao,
});

export const METAL = plain('#8d9196', { rough: 0.42, metal: 0.55 });
export const DARK = plain('#25272a', { rough: 0.5, metal: 0.2 });
export const WHITE = plain('#dcdad4', { rough: 0.65 });
export const FROST = plain('#b9cdd0', { rough: 0.16 });
export const WOOD = plain('#8a5f3c', { rough: 0.7 });
export const BULB = plain('#ffd9a0', { e: 1 });

export interface Glow {
  at: V3;
  color: readonly [number, number, number];
  /** 번지는 크기(m)와 세기, 움직임(0 늘 켜짐, 1 깜빡이는 경고등, 2 반짝이는 꼬마전구, 3 노란 점멸, 4 가운데 점 없이 번지기만 하는 빛) */
  size: number;
  power: number;
  mode?: number;
}

export interface SignStyle {
  size: number;
  vertical?: boolean;
  /** 0 속에서 빛나는 판, 1 네온 글자, 2 칠한 글자 */
  mode: number;
  /** BOARDS의 번호 */
  board: number;
  ink: string;
  power?: number;
  /** 판의 길이. 글자보다 길면 양쪽을 비워 둔다. */
  length?: number;
  depth?: number;
  pulse?: number;
  icon?: string;
  /** false이면 둘레의 번짐을 그리지 않는다. */
  halo?: boolean;
}

/** 벽의 무늬와 글자의 번호를 아는 조립 도구 */
export class Parts {
  private readonly layerIds = new Map<string, number>();
  private readonly glyphIds = new Map<string, number>();
  readonly glows: Glow[] = [];
  /** 가게 앞의 화분과 탁자처럼 작은 장애물 */
  readonly solids: Collider[] = [];

  constructor(readonly data: CityData) {
    data.layers.forEach(([name], i) => this.layerIds.set(name, i));
    data.glyphs.names.forEach((name, i) => this.glyphIds.set(name, i));
  }

  layer(name: string): number {
    return this.layerIds.get(name) ?? 0;
  }

  cell(name: string): readonly [number, number] {
    const [, w, h] = this.data.layers[this.layer(name)];
    return [w, h];
  }

  /** 두 점 사이에 선 벽. 바깥에서 볼 때 왼쪽에서 오른쪽으로 적는다. 높은 벽은 나누어서 그늘이 자연스럽게 이어지게 한다. */
  wall(shell: Shell, frame: Frame, [x0, z0]: readonly [number, number], [x1, z1]: readonly [number, number], y0: number, y1: number, name: string, floors: number, tint: readonly [number, number, number], lit: number, seed: number): void {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const bays = Math.max(1, Math.round(length / this.cell(name)[0]));
    const parts = Math.max(1, Math.round((y1 - y0) / 16));
    const paint: Paint = { kind: KIND.wall, a: this.layer(name), b: seed & 255, tint, e: lit };
    for (let k = 0; k < parts; k++) {
      const f0 = Math.round((floors * k) / parts);
      const f1 = Math.round((floors * (k + 1)) / parts);
      const a = y0 + ((y1 - y0) * f0) / floors;
      const b = y0 + ((y1 - y0) * f1) / floors;
      shell.quad(frame, [x0, a, z0], [x1, a, z1], [x1, b, z1], [x0, b, z0], [0, f0, bays, f1], paint);
    }
  }

  /** 네 벽. names와 lits는 앞, 오른쪽, 뒤, 왼쪽의 순서이다. */
  body(shell: Shell, frame: Frame, [x0, z0, x1, z1]: readonly [number, number, number, number], y0: number, y1: number, floors: number, names: readonly [string, string, string, string], tint: readonly [number, number, number], lit: number, seed: number, sides?: readonly [number, number, number]): void {
    const c: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    names.forEach((name, i) => {
      if (name) this.wall(shell, frame, c[i], c[(i + 1) % 4], y0, y1, name, floors, i && sides ? sides : tint, lit * (i ? 0.7 : 1), seed + i * 37);
    });
  }

  private glyphUv(name: string, u0: number, v0: number, u1: number, v1: number): [number, number, number, number] {
    const { columns, margin } = this.data.glyphs;
    const k = this.glyphIds.get(name) ?? 0;
    const at = (v: number) => (v + margin) / (1 + 2 * margin);
    const col = k % columns;
    const row = Math.floor(k / columns);
    return [(col + at(u0)) / columns, (row + 1 - at(v0)) / columns, (col + at(u1)) / columns, (row + 1 - at(v1)) / columns];
  }

  /** 간판. frame의 +z가 읽는 쪽이고 원점은 판의 가운데이다. 판의 [길이, 높이]를 돌려준다. */
  sign(shell: Shell, frame: Frame, word: string, { size, vertical = false, mode, board, ink, power = 0.8, length = 0, depth = 0.16, pulse = 0, icon, halo = true }: SignStyle): [number, number] {
    const letters = [...(icon ? [icon] : []), ...word].filter((c) => c === ' ' || this.glyphIds.has(c));
    const pitch = size * (vertical ? 1.14 : 1.12);
    const thick = size * 1.32;
    const along = Math.max(length, letters.length * pitch + size * 0.4);
    const paint: Paint = { kind: KIND.sign, a: mode, b: board, c: pulse, tint: tintOf(ink), e: power };
    const blank = this.glyphUv('', 0.4, 0.4, 0.6, 0.6);
    const z = depth / 2;
    const face = (from: number, to: number, uv: [number, number, number, number]) => {
      if (vertical) shell.quad(frame, [-thick / 2, along / 2 - to, z], [thick / 2, along / 2 - to, z], [thick / 2, along / 2 - from, z], [-thick / 2, along / 2 - from, z], uv, paint);
      else shell.quad(frame, [from - along / 2, -thick / 2, z], [to - along / 2, -thick / 2, z], [to - along / 2, thick / 2, z], [from - along / 2, thick / 2, z], uv, paint);
    };
    let at = (along - letters.length * pitch) / 2;
    face(0, at, blank);
    const wide = pitch / size / 2;
    for (const letter of letters) {
      const uv = letter === ' ' ? blank : vertical ? this.glyphUv(letter, 0.5 - 0.66, 0.5 - wide, 0.5 + 0.66, 0.5 + wide) : this.glyphUv(letter, 0.5 - wide, 0.5 - 0.66, 0.5 + wide, 0.5 + 0.66);
      face(at, at + pitch, uv);
      at += pitch;
    }
    face(at, along, blank);
    const [w, h] = vertical ? [thick, along] : [along, thick];
    if (depth > 0.05) shell.box(frame, -w / 2, -h / 2, -z, w / 2, h / 2, z, plain(BOARDS[board], { rough: 0.6, e: mode === 0 ? power * 0.3 : 0 }), 'lrtd');
    if (mode < 2 && halo) this.glow(frame, [0, 0, z + 0.4], mode === 0 ? BOARDS[board] : ink, Math.min(w, h) * 1.5 + Math.max(w, h) * 0.55, 0.2 * power, 4);
    return [w, h];
  }

  glow(frame: Frame, at: V3, hex: string, size: number, power: number, mode = 0): void {
    const [r, g, b] = tintOf(hex);
    this.glows.push({ at: frame.at(at), color: [r * r, g * g, b * b], size, power, mode });
  }

  /** 가게 한 칸의 유리. 폭은 x0..x1, 높이는 3.1 m. 방이 없으면 불이 꺼진 가게이다. */
  shop(shell: Shell, frame: Frame, x0: number, x1: number, y: number, z: number, room: RoomSite | undefined, open: number, seed: number): void {
    const id = room ? portraitOf(room) : 0;
    const w = x1 - x0;
    shell.quad(frame, [x0, y, z], [x1, y, z], [x1, y + 3.1, z], [x0, y + 3.1, z], [0, 0, w, 3.1], { kind: KIND.shop, a: id, b: seed & 63, c: Math.min(255, Math.round(w * 8)), tint: tintOf(room?.trim ?? '#3b3632'), e: open });
  }

  /** 비스듬한 천 차양 */
  awning(shell: Shell, frame: Frame, x0: number, x1: number, y: number, z: number, hex: string, other: string, reach = 1.15): void {
    const stripes = Math.max(2, Math.round((x1 - x0) / 0.55));
    const step = (x1 - x0) / stripes;
    for (let i = 0; i < stripes; i++) {
      const paint = plain(i % 2 ? other : hex, { rough: 0.9, e: 0.03 });
      const a = x0 + i * step;
      const b = a + step;
      shell.quad(frame, [a, y - 0.42, z + reach], [b, y - 0.42, z + reach], [b, y, z], [a, y, z], [0, 0, 1, 1], paint);
      shell.quad(frame, [a, y - 0.66, z + reach], [b, y - 0.66, z + reach], [b, y - 0.42, z + reach], [a, y - 0.42, z + reach], [0, 0, 1, 1], paint);
    }
    shell.quad(frame, [x0, y - 0.03, z], [x1, y - 0.03, z], [x1, y - 0.45, z + reach], [x0, y - 0.45, z + reach], [0, 0, 1, 1], plain(other, { rough: 0.9, e: 0.12, ao: [0.6, 0.8] }));
  }

  /** 앞으로 튀어나온 긴 발코니. 젖빛 유리 난간과 칸막이 */
  balcony(shell: Shell, frame: Frame, x0: number, x1: number, y: number, z: number, reach: number, slab: Paint, rail: Paint, walls: number): void {
    const f = z + reach;
    shell.quad(frame, [x0, y - 0.14, f], [x1, y - 0.14, f], [x1, y + 0.05, f], [x0, y + 0.05, f], [0, 0, 1, 1], slab);
    shell.quad(frame, [x0, y - 0.14, z], [x1, y - 0.14, z], [x1, y - 0.14, f], [x0, y - 0.14, f], [0, 0, 1, 1], { ...slab, ao: [0.55, 0.8] });
    shell.quad(frame, [x0, y + 0.05, f], [x1, y + 0.05, f], [x1, y + 0.05, z], [x0, y + 0.05, z], [0, 0, 1, 1], { ...slab, ao: [0.85, 0.55] });
    shell.quad(frame, [x0, y + 0.1, f - 0.03], [x1, y + 0.1, f - 0.03], [x1, y + 1.02, f - 0.03], [x0, y + 1.02, f - 0.03], [0, 0, 1, 1], rail);
    shell.quad(frame, [x1, y + 0.1, f - 0.06], [x0, y + 0.1, f - 0.06], [x0, y + 1.02, f - 0.06], [x1, y + 1.02, f - 0.06], [0, 0, 1, 1], { ...rail, ao: [0.6, 0.8] });
    shell.box(frame, x0, y + 1.02, f - 0.09, x1, y + 1.07, f, METAL, 'fbt');
    for (const x of [x0, x1]) {
      const [a, b] = x === x0 ? [z, f] : [f, z];
      shell.quad(frame, [x, y - 0.14, a], [x, y - 0.14, b], [x, y + 1.05, b], [x, y + 1.05, a], [0, 0, 1, 1], rail);
    }
    for (let i = 1; i < walls; i++) {
      const x = x0 + ((x1 - x0) * i) / walls;
      shell.box(frame, x - 0.05, y + 0.05, z, x + 0.05, y + 2.3, f - 0.1, { ...slab, ao: [0.7, 0.8] }, 'lrf');
    }
  }

  /** 벽에 매단 에어컨 실외기 */
  condenser(shell: Shell, frame: Frame, x: number, y: number, z: number): void {
    shell.box(frame, x - 0.42, y, z + 0.06, x + 0.42, y + 0.62, z + 0.4, plain('#d3d4d0', { rough: 0.6 }), 'frlt');
    shell.tube(frame, [x - 0.08, y + 0.31, z + 0.4], 0.24, [x - 0.08, y + 0.31, z + 0.415], 0.2, 8, plain('#3b3e42', { rough: 0.7 }), true);
  }

  /** 옥상의 난간벽 안쪽과 바닥, 계단실 */
  roof(shell: Shell, frame: Frame, [x0, z0, x1, z1]: readonly [number, number, number, number], y: number, rim: number, floor: string, trim: Paint): void {
    const t = 0.22;
    const inner = { ...trim, ao: [0.6, 0.95] as const };
    shell.quad(frame, [x0 + t, y, z1 - t], [x1 - t, y, z1 - t], [x1 - t, y, z0 + t], [x0 + t, y, z0 + t], [0, 0, (x1 - x0) / 5, (z1 - z0) / 5], plain(floor, { rough: 0.75, layer: this.layer('roof'), ao: [0.8, 0.8] }));
    if (rim <= 0) return;
    const top = y + rim;
    shell.quad(frame, [x1 - t, y, z1 - t], [x0 + t, y, z1 - t], [x0 + t, top, z1 - t], [x1 - t, top, z1 - t], [0, 0, 1, 1], inner);
    shell.quad(frame, [x0 + t, y, z0 + t], [x1 - t, y, z0 + t], [x1 - t, top, z0 + t], [x0 + t, top, z0 + t], [0, 0, 1, 1], inner);
    shell.quad(frame, [x0 + t, y, z1 - t], [x0 + t, y, z0 + t], [x0 + t, top, z0 + t], [x0 + t, top, z1 - t], [0, 0, 1, 1], inner);
    shell.quad(frame, [x1 - t, y, z0 + t], [x1 - t, y, z1 - t], [x1 - t, top, z1 - t], [x1 - t, top, z0 + t], [0, 0, 1, 1], inner);
    shell.quad(frame, [x0, top, z1], [x1, top, z1], [x1 - t, top, z1 - t], [x0 + t, top, z1 - t], [0, 0, 1, 1], trim);
    shell.quad(frame, [x0 + t, top, z0 + t], [x1 - t, top, z0 + t], [x1, top, z0], [x0, top, z0], [0, 0, 1, 1], trim);
    shell.quad(frame, [x0, top, z1], [x0 + t, top, z1 - t], [x0 + t, top, z0 + t], [x0, top, z0], [0, 0, 1, 1], trim);
    shell.quad(frame, [x1 - t, top, z1 - t], [x1, top, z1], [x1, top, z0], [x1 - t, top, z0 + t], [0, 0, 1, 1], trim);
  }

  /** 옥상에 얹은 계단실 */
  hut(shell: Shell, frame: Frame, x: number, z: number, y: number, w: number, d: number, h: number, hex: string): void {
    const paint = plain(hex, { layer: this.layer('panel') });
    shell.box(frame, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, paint, 'fbrl', 3.2);
    shell.box(frame, x - w / 2 - 0.12, y + h, z - d / 2 - 0.12, x + w / 2 + 0.12, y + h + 0.16, z + d / 2 + 0.12, WHITE);
  }

  /** 옥상 물탱크 */
  tank(shell: Shell, frame: Frame, x: number, z: number, y: number, r: number, hex: string, sides = 9): void {
    const paint = plain(hex, { rough: 0.45 });
    shell.tube(frame, [x, y + 0.3, z], r, [x, y + 0.3 + r * 1.7, z], r, sides, paint);
    shell.tube(frame, [x, y + 0.3 + r * 1.7, z], r, [x, y + 0.3 + r * 2, z], r * 0.45, sides, paint, true);
  }

  /** 꼭짓점 사이로 늘어진 꼬마전구 줄 */
  bulbs(frame: Frame, from: V3, to: V3, sag: number, gap: number, shell?: Shell): void {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const count = Math.max(2, Math.round(length / gap));
    let before: V3 = from;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p: V3 = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t];
      if (i && i < count) this.glow(frame, p, '#ffb866', 0.34, 0.9);
      if (shell && i) shell.quad(frame, before, [p[0], p[1], p[2]], [p[0], p[1] + 0.02, p[2]], [before[0], before[1] + 0.02, before[2]], [0, 0, 1, 1], DARK);
      before = p;
    }
  }
}
