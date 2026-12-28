import { BufferAttribute, BufferGeometry, Color } from 'three';
import type { Collider } from '../api';
import { cellOf, type PictureName } from './pictures';
import { floorOf, outward, SEATS_PER_ROOM, type RoomSite } from './site';

/** kit의 무늬 번호(materials.ts)와, 실내에만 있는 무늬 */
export const PAT = { none: 0, plaster: 1, wood: 2, brick: 3, metal: 5, stone: 6, fabric: 7, rope: 9, concrete: 10, paint: 12, granite: 15, picture: 20, floorWood: 21, floorTile: 22, floorStone: 23, floorHanji: 24, carpet: 25, tile: 26, screen: 27, water: 28, party: 29, fire: 30 } as const;

export interface Skin {
  hex: string;
  rough?: number;
  metal?: number;
  /** 스스로 내는 빛(0..1) */
  emit?: number;
  pat?: number;
}

type V3 = readonly [number, number, number];

/** 앉는 자리 */
export interface SeatPlan {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** 자리 앞에 있는 상의 높이와 거리. 음식을 여기에 놓는다. */
  table?: { y: number; ahead: number };
  floor?: boolean;
}

export type ThingKind = 'order' | 'serve' | 'light' | 'tv' | 'karaoke' | 'claw' | 'bell' | 'lift' | 'read' | 'studio' | 'warm' | 'feed' | 'wash' | 'mirror' | 'arcade' | 'radio' | 'leave' | 'floors' | 'photo' | 'scope';

/** 방 안에서 할 수 있는 일 */
export interface ThingPlan {
  kind: ThingKind;
  label: string;
  x: number;
  y: number;
  z: number;
  reach: number;
}

export interface LampPlan {
  x: number;
  y: number;
  z: number;
  color: string;
  power: number;
}

/** 문, 물고기처럼 셰이더가 움직이는 부분. 번호는 material.ts와 같아야 한다. */
export const MOVE = { none: 0, door: 1, swim: 2, spin: 3, left: 4, right: 5, rise: 6 } as const;

const FLOOR_MAP = 64;
/** 구워 넣는 등불의 밝기의 가장 큰 값 */
export const LIT_MAX = 2;
const color = new Color();
const white = new Color(1, 1, 1);

/** 가구를 놓는 도구. 모양을 만들지 않고 자리와 장애물만 모을 수도 있다. */
export class Maker {
  readonly seats: SeatPlan[] = [];
  readonly things: ThingPlan[] = [];
  readonly solids: Collider[] = [];
  readonly lamps: LampPlan[] = [];
  /** 바닥에 그늘을 드리우는 것 [x, z, 폭의 절반, 깊이의 절반, 각도, 바닥에서 뜬 높이] */
  private readonly shades: [number, number, number, number, number, number][] = [];
  private position: number[] = [];
  private normal: number[] = [];
  private tint: number[] = [];
  private surf: number[] = [];
  private uv: number[] = [];
  private index: number[] = [];
  private readonly panes: { position: number[]; move: number[]; index: number[] } = { position: [], move: [], index: [] };
  // 지금 놓는 자리
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private c = 1;
  private s = 0;
  private angle = 0;
  private mover: number = MOVE.none;
  private phase = 0;
  private readonly random: () => number;

  constructor(
    readonly site: RoomSite,
    readonly drawing: boolean,
  ) {
    let seed = (site.seed * 7919 + 13) % 2147483646 + 1;
    this.random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  }

  r(from = 0, to = 1): number {
    return from + (to - from) * this.random();
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.min(list.length - 1, Math.floor(this.random() * list.length))];
  }

  /** (x, z)로 옮기고 angle만큼 돌린 좌표에서 run을 한다. */
  at(x: number, z: number, angle: number, run: () => void, y = 0): void {
    const { ox, oy, oz, c, s, angle: before } = this;
    this.ox = ox + x * c + z * s;
    this.oz = oz - x * s + z * c;
    this.oy = oy + y;
    this.angle = before + angle;
    this.c = Math.cos(this.angle);
    this.s = Math.sin(this.angle);
    run();
    Object.assign(this, { ox, oy, oz, c, s, angle: before });
  }

  moving(kind: number, run: () => void, phase = 0): void {
    this.mover = kind;
    this.phase = phase;
    run();
    this.mover = MOVE.none;
    this.phase = 0;
  }

  private place([x, y, z]: V3): [number, number, number] {
    return [this.ox + x * this.c + z * this.s, this.oy + y, this.oz - x * this.s + z * this.c];
  }

  // 자리와 할 일

  seat(x: number, y: number, z: number, heading: number, extra: Pick<SeatPlan, 'table' | 'floor'> = {}): void {
    if (this.seats.length >= SEATS_PER_ROOM) return;
    const p = this.place([x, y, z]);
    this.seats.push({ x: p[0], y: p[1], z: p[2], heading: heading + this.angle, ...extra });
  }

  thing(kind: ThingKind, label: string, x: number, y: number, z: number, reach = 1.5): void {
    const p = this.place([x, y, z]);
    this.things.push({ kind, label, x: p[0], y: p[1], z: p[2], reach });
  }

  solid(x: number, z: number, hx: number, hz: number): void {
    const p = this.place([x, 0, z]);
    this.solids.push({ type: 'box', ...outward(this.site, p[0], p[2]), half: [hx, hz], angle: this.site.angle + this.angle, for: 'body', floor: floorOf(this.site) });
    this.shade(x, z, hx, hz);
  }

  round(x: number, z: number, r: number): void {
    const p = this.place([x, 0, z]);
    this.solids.push({ type: 'circle', ...outward(this.site, p[0], p[2]), r, for: 'body', floor: floorOf(this.site) });
    this.shade(x, z, r * 0.8, r * 0.8);
  }

  shade(x: number, z: number, hx: number, hz: number, lift = 0): void {
    const p = this.place([x, 0, z]);
    this.shades.push([p[0], p[2], hx, hz, this.angle, lift]);
  }

  lamp(x: number, y: number, z: number, hex: string, power: number): void {
    const p = this.place([x, y, z]);
    this.lamps.push({ x: p[0], y: p[1], z: p[2], color: hex, power });
  }

  // 모양

  private vertex(p: readonly [number, number, number], n: readonly [number, number, number], u: number, v: number, skin: Skin, ao: number): number {
    const i = this.position.length / 3;
    this.position.push(...p);
    this.normal.push(n[0], n[1], n[2], this.mover / 127);
    const { r, g, b } = color.set(skin.hex);
    this.tint.push(Math.sqrt(r), Math.sqrt(g), Math.sqrt(b), this.mover ? this.phase : ao);
    this.surf.push(skin.rough ?? 0.75, skin.metal ?? 0, skin.emit ?? 0, (skin.pat ?? 0) / 255);
    this.uv.push(u, v);
    return i;
  }

  /** 앞에서 볼 때 왼쪽 아래, 오른쪽 아래, 오른쪽 위, 왼쪽 위 */
  quad(a: V3, b: V3, c: V3, d: V3, skin: Skin, uv: readonly [number, number, number, number] = [0, 0, 1, 1], normals?: readonly [V3, V3, V3, V3]): void {
    if (!this.drawing) return;
    const p = [a, b, c, d].map((v) => this.place(v));
    let n: [number, number, number] = [0, 1, 0];
    if (!normals) {
      const [ux, uy, uz] = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
      const [vx, vy, vz] = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
      n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(...n) || 1;
      n = [n[0] / l, n[1] / l, n[2] / l];
    }
    const us = [uv[0], uv[2], uv[2], uv[0]];
    const vs = [uv[1], uv[1], uv[3], uv[3]];
    const first = this.position.length / 3;
    p.forEach((v, i) => {
      const own = normals ? this.turn(normals[i]) : n;
      this.vertex(v, own, us[i], vs[i], skin, 1);
    });
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  private turn([x, y, z]: V3): [number, number, number] {
    const l = Math.hypot(x, y, z) || 1;
    return [(x * this.c + z * this.s) / l, y / l, (-x * this.s + z * this.c) / l];
  }

  /** 넓은 면. 등불의 빛이 자연스럽게 번지도록 step(m)마다 나눈다. */
  panel(a: V3, b: V3, d: V3, skin: Skin, step = 1): void {
    if (!this.drawing) return;
    const across = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
    const up = Math.max(1, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / step));
    const p = (i: number, j: number): V3 => [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * i) / across + ((d[k] - a[k]) * j) / up) as unknown as V3;
    for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) this.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), skin);
  }

  /** 상자. faces는 만들 면이다: f 앞(+z), b 뒤, r 오른쪽(+x), l 왼쪽, t 위, d 아래 */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skin: Skin, faces = 'fbrlt'): void {
    for (const face of faces) {
      if (face === 'f') this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], skin);
      else if (face === 'b') this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], skin);
      else if (face === 'r') this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], skin);
      else if (face === 'l') this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], skin);
      else if (face === 't') this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], skin);
      else this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], skin);
    }
  }

  /** 가운데의 바닥(x, y, z)과 크기로 적는 상자 */
  block(x: number, y: number, z: number, w: number, h: number, d: number, skin: Skin, faces = 'fbrlt'): void {
    this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skin, faces);
  }

  tube(from: V3, r0: number, to: V3, r1: number, sides: number, skin: Skin, cap = false): void {
    if (!this.drawing) return;
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const [dx, dy, dz] = [d[0] / l, d[1] / l, d[2] / l];
    const flat = Math.abs(dy) > 0.9;
    let [ux, uy, uz] = flat ? [1 - dx * dx, -dx * dy, -dx * dz] : [dz, 0, -dx];
    const ul = Math.hypot(ux, uy, uz);
    [ux, uy, uz] = [ux / ul, uy / ul, uz / ul];
    const [wx, wy, wz] = [uy * dz - uz * dy, uz * dx - ux * dz, ux * dy - uy * dx];
    const out = (a: number): V3 => [ux * Math.cos(a) + wx * Math.sin(a), uy * Math.cos(a) + wy * Math.sin(a), uz * Math.cos(a) + wz * Math.sin(a)];
    const ring = (p: V3, r: number, a: number): V3 => {
      const o = out(a);
      return [p[0] + o[0] * r, p[1] + o[1] * r, p[2] + o[2] * r];
    };
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const b = ((i + 1) / sides) * Math.PI * 2;
      this.quad(ring(from, r0, b), ring(from, r0, a), ring(to, r1, a), ring(to, r1, b), skin, [0, 0, 1, 1], [out(b), out(a), out(a), out(b)]);
      if (cap && i > 0 && i < sides - 1) this.quad(ring(to, r1, 0), ring(to, r1, -a), ring(to, r1, -b), ring(to, r1, -b), skin, [0, 0, 1, 1], [[dx, dy, dz], [dx, dy, dz], [dx, dy, dz], [dx, dy, dz]]);
    }
  }

  /** 세로로 선 회전체. profile은 아래에서 위로 적은 [반지름, 높이]이다. */
  lathe(x: number, y: number, z: number, profile: readonly (readonly [number, number])[], sides: number, skin: Skin): void {
    if (!this.drawing) return;
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i];
      const [r1, y1] = profile[i + 1];
      const l = Math.hypot(y1 - y0, r0 - r1) || 1;
      const [out, up] = [(y1 - y0) / l, (r0 - r1) / l];
      for (let k = 0; k < sides; k++) {
        const [a, b] = [(k / sides) * Math.PI * 2, ((k + 1) / sides) * Math.PI * 2];
        const at = (r: number, h: number, t: number): V3 => [x + Math.sin(t) * r, y + h, z + Math.cos(t) * r];
        const n = (t: number): V3 => [Math.sin(t) * out, up, Math.cos(t) * out];
        this.quad(at(r0, y0, a), at(r0, y0, b), at(r1, y1, b), at(r1, y1, a), skin, [0, 0, 1, 1], [n(a), n(b), n(b), n(a)]);
      }
    }
  }

  /** 벽에 붙이거나 세워 둔 그림. angle은 바라보는 방향이다. */
  picture(name: PictureName, x: number, y: number, z: number, w: number, h: number, angle = 0, { emit = 0, rough = 0.6, pat = PAT.picture, hex = '#ffffff', flip = false }: { emit?: number; rough?: number; pat?: number; hex?: string; flip?: boolean } = {}): void {
    if (!this.drawing) return;
    const [u0, v0, u1, v1] = cellOf(name);
    this.at(x, z, angle, () => this.quad([-w / 2, y, 0], [w / 2, y, 0], [w / 2, y + h, 0], [-w / 2, y + h, 0], { hex, emit, rough, pat }, flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1]));
  }

  /** 위를 보고 누워 있는 그림 */
  flat(name: PictureName, x: number, y: number, z: number, w: number, d: number, { emit = 0, rough = 0.6 }: { emit?: number; rough?: number } = {}): void {
    if (!this.drawing) return;
    const [u0, v0, u1, v1] = cellOf(name);
    this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], { hex: '#ffffff', emit, rough, pat: PAT.picture }, [u0, v0, u1, v1]);
  }

  /** 투명한 유리 한 장 */
  pane(a: V3, b: V3, c: V3, d: V3): void {
    if (!this.drawing) return;
    const { position, move, index } = this.panes;
    const first = position.length / 3;
    for (const p of [a, b, c, d]) position.push(...this.place(p));
    move.push(this.mover, this.mover, this.mover, this.mover);
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  // 빛 굽기

  private readonly lampList = (): { x: number; y: number; z: number; r: number; g: number; b: number }[] =>
    this.lamps.map(({ x, y, z, color: hex, power }) => {
      // 눈은 방의 불빛에 익숙해지므로 등의 색을 조금 옅게 한다.
      const { r, g, b } = color.set(hex).lerp(white, 0.4);
      return { x, y, z, r: r * power, g: g * power, b: b * power };
    });

  /** 방 한가운데의 밝기. 사람이 받는 빛이다. */
  glow(): { r: number; g: number; b: number } {
    const { w, d } = this.site;
    const sum = { r: 0, g: 0, b: 0 };
    const spots = [[0, 0.5], [-0.28, 0.3], [0.28, 0.3], [-0.28, 0.7], [0.28, 0.7]];
    for (const lamp of this.lampList()) {
      for (const [u, v] of spots) {
        const k = (0.62 / ((lamp.x - u * w) ** 2 + (lamp.y - 1.1) ** 2 + (lamp.z + v * d) ** 2 + 0.7) + 0.05) / spots.length;
        sum.r += lamp.r * k;
        sum.g += lamp.g * k;
        sum.b += lamp.b * k;
      }
    }
    return sum;
  }

  /** 창에서 들어오는 하늘빛의 양(0..1) */
  private skyAt(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const { windows, w } = this.site;
    let sum = 0;
    for (const [x0, y0, x1, y1] of windows) {
      const dx = Math.max(x0, Math.min(x1, x)) - x;
      const dy = (y0 + y1) / 2 - y;
      const dz = 0.25 - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const face = (nx * dx + ny * dy + nz * dz) / Math.sqrt(d2 + 0.01);
      const area = Math.min((x1 - x0) * (y1 - y0), 9);
      sum += ((area / 9) * Math.max(0, face + 0.35)) / 1.35 / (0.35 + d2 * 0.16);
    }
    return Math.min(1, sum * 0.62 + (windows.length ? 0.03 : 0) * Math.min(1, 6 / w));
  }

  /** 벽과 바닥이 만나는 구석은 조금 어둡다. */
  private corner(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const { w, d, h } = this.site;
    let ao = 1;
    const near = (distance: number, facing: number) => {
      if (Math.abs(facing) < 0.7) ao *= 1 - 0.34 * Math.exp(-Math.max(0, distance) / 0.32);
    };
    near(x + w / 2, nx);
    near(w / 2 - x, nx);
    near(z + d, nz);
    near(y, ny);
    near(h - y, ny);
    return ao;
  }

  /** 불투명한 모양과 유리. 다 놓은 뒤에 한 번 부른다. */
  build(): { solid: BufferGeometry; glass: BufferGeometry; floor: Uint8Array<ArrayBuffer> } {
    const { position, normal, tint, surf, uv, index } = this;
    const count = position.length / 3;
    const lamps = this.lampList();
    const lit = new Uint8Array(count * 4);
    const paint = new Uint8Array(count * 4);
    const encode = (v: number) => Math.round(Math.sqrt(Math.min(1, v / LIT_MAX)) * 255);
    const light = (x: number, y: number, z: number, nx: number, ny: number, nz: number): [number, number, number] => {
      let [r, g, b] = [0, 0, 0];
      for (const lamp of lamps) {
        const [dx, dy, dz] = [lamp.x - x, lamp.y - y, lamp.z - z];
        const d2 = dx * dx + dy * dy + dz * dz;
        const face = Math.max(0, (nx * dx + ny * dy + nz * dz) / Math.sqrt(d2 + 1e-3) + 0.3) / 1.3;
        // 벽과 천장에 부딪혀 돌아오는 빛까지 어림하여 멀리까지 부드럽게 번지게 한다.
        const k = face / (d2 + 0.7) + 0.05;
        r += lamp.r * k;
        g += lamp.g * k;
        b += lamp.b * k;
      }
      return [r, g, b];
    };
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
      const [nx, ny, nz] = [normal[i * 4], normal[i * 4 + 1], normal[i * 4 + 2]];
      const l = light(x, y, z, nx, ny, nz);
      const moving = normal[i * 4 + 3] > 0;
      const ao = moving ? 1 : this.corner(x, y, z, nx, ny, nz);
      for (let k = 0; k < 3; k++) lit[i * 4 + k] = encode(l[k] * ao);
      lit[i * 4 + 3] = Math.round(this.skyAt(x, y, z, nx, ny, nz) * ao * 255);
      for (let k = 0; k < 3; k++) paint[i * 4 + k] = Math.round(tint[i * 4 + k] * 255);
      paint[i * 4 + 3] = Math.round((moving ? tint[i * 4 + 3] : ao) * 255);
    }
    const solid = new BufferGeometry();
    solid.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    solid.setAttribute('facing', new BufferAttribute(Int8Array.from(normal, (v) => Math.round(v * 127)), 4, true));
    solid.setAttribute('tint', new BufferAttribute(paint, 4, true));
    solid.setAttribute('surf', new BufferAttribute(Uint8Array.from(surf, (v) => Math.round(Math.min(1, v) * 255)), 4, true));
    solid.setAttribute('lit', new BufferAttribute(lit, 4, true));
    solid.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    solid.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    solid.computeBoundingSphere();
    const glass = new BufferGeometry();
    glass.setAttribute('position', new BufferAttribute(new Float32Array(this.panes.position), 3));
    glass.setAttribute('move', new BufferAttribute(new Float32Array(this.panes.move), 1));
    glass.setIndex(this.panes.index);
    const floor = this.bakeFloor(light, encode);
    this.position = this.normal = this.tint = this.surf = this.uv = this.index = [];
    return { solid, glass, floor };
  }

  /** 바닥의 빛과 가구 밑의 그늘을 작은 그림 한 장에 굽는다. */
  private bakeFloor(light: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number], encode: (v: number) => number): Uint8Array<ArrayBuffer> {
    const { w, d } = this.site;
    const out = new Uint8Array(FLOOR_MAP * FLOOR_MAP * 4);
    const shades = this.shades.map(([x, z, hx, hz, angle, lift]) => ({ x, z, hx, hz, c: Math.cos(angle), s: Math.sin(angle), soft: 0.16 + lift * 0.5, dark: 0.78 / (1 + lift * 1.6) }));
    for (let j = 0; j < FLOOR_MAP; j++) {
      for (let i = 0; i < FLOOR_MAP; i++) {
        const x = ((i + 0.5) / FLOOR_MAP - 0.5) * w;
        const z = -d + ((j + 0.5) / FLOOR_MAP) * d;
        let ao = this.corner(x, 9, z, 0, 1, 0);
        for (const shade of shades) {
          const dx = x - shade.x;
          const dz = z - shade.z;
          const u = Math.max(0, Math.abs(dx * shade.c - dz * shade.s) - shade.hx);
          const v = Math.max(0, Math.abs(dx * shade.s + dz * shade.c) - shade.hz);
          const gap = Math.hypot(u, v) / shade.soft;
          if (gap < 4) ao *= 1 - shade.dark * Math.exp(-gap * 1.4);
        }
        const l = light(x, 0, z, 0, 1, 0);
        const at = (j * FLOOR_MAP + i) * 4;
        for (let k = 0; k < 3; k++) out[at + k] = encode(l[k] * ao);
        out[at + 3] = Math.round(this.skyAt(x, 0, z, 0, 1, 0) * ao * 255);
      }
    }
    return out;
  }
}

export const FLOOR_SIZE = FLOOR_MAP;
