import type { Collider, WorldApi } from '../world/api';
import type { RoomSite } from '../world/indoors/site';
import { spots } from '../world/layout';
import { h } from './dom';
import { across, down, landPicture, page, PX, roomColor } from './land-picture';
import type { MapPerson } from './map-sheet';
import { colorOf } from './people';

const REFRESH = 1 / 20;
/** 지도에 보이는 반지름(m) */
const REACH = { walk: 52, bike: 78, car: 120 };
const INK = '#262a4d';
const PAPER = '#fffaf0';

/** 지금 들어가 있는 방의 평면도 */
export interface FloorPlan {
  site: RoomSite;
  solids: readonly Collider[];
  seats: readonly { x: number; z: number }[];
  things: readonly { x: number; z: number }[];
}

export interface CornerState {
  me: { x: number; z: number; heading: number; tint: number };
  /** 화면이 바라보는 방향. 지도의 위쪽이 된다. */
  yaw: number;
  riding: keyof typeof REACH;
  family: readonly MapPerson[];
  cars: readonly { x: number; z: number; long: boolean }[];
  bikes: readonly { x: number; z: number }[];
  goal: { x: number; z: number } | null;
  plan: FloorPlan | null;
}

/** 놀이 화면의 오른쪽 아래에 늘 떠 있는 작은 지도. 보는 방향이 위로 오고, 방에 들어가면 평면도로 바뀐다. */
export class CornerMap {
  private readonly canvas = h('canvas');
  readonly element: HTMLButtonElement;
  private land: HTMLCanvasElement | null = null;
  private reach = REACH.walk;
  private since = REFRESH;

  constructor(onOpen: () => void) {
    this.element = h('button', { type: 'button', class: 'corner-map', onclick: onOpen, attrs: { 'aria-label': '지도 크게 보기' } }, this.canvas);
  }

  /** 밑그림을 미리 그려 둔다. */
  prepare(world: WorldApi): void {
    this.land = landPicture(world);
  }

  update(dt: number, read: () => CornerState): void {
    this.since += dt;
    if (this.since < REFRESH || !this.land) return;
    const state = read();
    const to = state.plan ? Math.max(state.plan.site.w, state.plan.site.d) * 0.62 + 1 : REACH[state.riding];
    this.reach += (to - this.reach) * Math.min(1, this.since * 5);
    this.since = 0;
    this.draw(state, this.land);
  }

  private draw({ me, yaw, family, cars, bikes, goal, plan }: CornerState, land: HTMLCanvasElement): void {
    const { canvas } = this;
    const shown = this.element.clientWidth || 108;
    const size = Math.round(shown * Math.min(2, window.devicePixelRatio || 1));
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return;
    const unit = size / shown;
    const half = size / 2;
    const scale = (half - 2 * unit) / this.reach;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    /** 월드의 자리를 화면의 자리로 바꾼다. 보는 방향이 위쪽이다. */
    const spot = (x: number, z: number): [number, number] => {
      const [dx, dz] = [x - me.x, z - me.z];
      return [half + (dz * s - dx * c) * scale, half - (dx * s + dz * c) * scale];
    };
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'source-over';
    context.clearRect(0, 0, size, size);
    context.save();
    context.beginPath();
    context.arc(half, half, half - unit, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = plan ? '#cfc2ab' : '#8290b2';
    context.fillRect(0, 0, size, size);
    if (plan) {
      this.drawPlan(context, plan, spot, scale, unit);
    } else {
      const [x0, y0] = spot(me.x, me.z);
      const k = scale / PX;
      // 밑그림의 가로와 세로가 화면에서 어느 쪽으로 가는지 정한다.
      if (page.seaUp) context.setTransform(s * k, -c * k, c * k, s * k, x0, y0);
      else context.setTransform(-c * k, -s * k, s * k, -c * k, x0, y0);
      context.imageSmoothingEnabled = true;
      context.drawImage(land, -across(me.x, me.z) * PX, -down(me.x, me.z) * PX);
      context.setTransform(1, 0, 0, 1, 0, 0);
    }

    const dot = (x: number, y: number, radius: number, fill: string, edge = PAPER, line = 1.3) => {
      context.beginPath();
      context.arc(x, y, radius * unit, 0, Math.PI * 2);
      context.fillStyle = fill;
      context.fill();
      context.strokeStyle = edge;
      context.lineWidth = line * unit;
      context.stroke();
    };
    if (!plan) {
      for (const { spot: name } of page.places) dot(...spot(spots[name].x, spots[name].z), 3.2, INK);
      for (const { x, z } of bikes) dot(...spot(x, z), 2.6, '#2f9c8f');
      context.fillStyle = INK;
      context.strokeStyle = PAPER;
      context.lineWidth = 1.2 * unit;
      for (const { x, z, long } of cars) {
        const [px, py] = spot(x, z);
        const [w, l] = long ? [6, 10] : [5, 8];
        context.beginPath();
        context.rect(px - (w / 2) * unit, py - (l / 2) * unit, w * unit, l * unit);
        context.fill();
        context.stroke();
      }
    }
    // 가족과 가려는 곳은 지도 밖에 있어도 가장자리에 방향을 남긴다.
    const rim = (x: number, z: number, margin: number): [number, number, boolean] => {
      const [px, py] = spot(x, z);
      const away = Math.hypot(px - half, py - half);
      const most = half - margin * unit;
      return away > most ? [half + ((px - half) / away) * most, half + ((py - half) / away) * most, true] : [px, py, false];
    };
    if (goal) {
      const [x, y] = rim(goal.x, goal.z, 8);
      dot(x, y, 7, 'rgb(233 148 58 / 0.35)', 'transparent');
      dot(x, y, 4, '#e08a2c');
    }
    for (const { x, z, tint } of family) {
      const [px, py, far] = rim(x, z, 6);
      dot(px, py, far ? 3.6 : 4.8, colorOf(tint));
    }
    context.translate(half, half);
    context.rotate(yaw - me.heading);
    context.beginPath();
    for (const [x, y] of [[0, -8], [5.6, 5.6], [0, 2.8], [-5.6, 5.6]]) context.lineTo(x * unit, y * unit);
    context.closePath();
    context.fillStyle = colorOf(me.tint);
    context.fill();
    context.strokeStyle = PAPER;
    context.lineWidth = 1.6 * unit;
    context.stroke();
    context.restore();
  }

  private drawPlan(context: CanvasRenderingContext2D, { site, solids, seats, things }: FloorPlan, spot: (x: number, z: number) => [number, number], scale: number, unit: number): void {
    const [s, c] = [Math.sin(site.angle), Math.cos(site.angle)];
    const at = (x: number, z: number): [number, number] => spot(site.x + x * c + z * s, site.z - x * s + z * c);
    const box = (corners: readonly (readonly [number, number])[], to: (x: number, z: number) => [number, number]) => {
      context.beginPath();
      for (const [x, z] of corners) context.lineTo(...to(x, z));
      context.closePath();
    };
    const { w, d, door } = site;
    box([[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]], at);
    context.fillStyle = '#f7ecd6';
    context.fill();
    context.strokeStyle = INK;
    context.lineWidth = 2.4 * unit;
    context.stroke();
    // 문이 있는 곳은 벽을 끊고 색으로 표시한다.
    context.strokeStyle = '#e08a2c';
    context.lineWidth = 3.4 * unit;
    context.beginPath();
    context.moveTo(...at(door.x - door.w / 2, 0));
    context.lineTo(...at(door.x + door.w / 2, 0));
    context.stroke();
    context.fillStyle = roomColor(site.kind);
    for (const solid of solids) {
      if (solid.type === 'circle') {
        context.beginPath();
        context.arc(...spot(solid.x, solid.z), solid.r * scale, 0, Math.PI * 2);
      } else {
        const [ss, cc] = [Math.sin(solid.angle), Math.cos(solid.angle)];
        const [hx, hz] = solid.half;
        box([[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]], (x, z) => spot(solid.x + x * cc + z * ss, solid.z - x * ss + z * cc));
      }
      context.fill();
    }
    context.fillStyle = '#b98a58';
    for (const { x, z } of seats) {
      context.beginPath();
      context.arc(...spot(x, z), Math.max(1.6 * unit, 0.2 * scale), 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = INK;
    for (const { x, z } of things) {
      const [px, py] = spot(x, z);
      box([[0, -3.2], [3.2, 0], [0, 3.2], [-3.2, 0]], (i, j) => [px + i * unit, py + j * unit]);
      context.fill();
    }
  }
}
