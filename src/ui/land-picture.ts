import type { WorldApi } from '../world/api';
import type { RoomKind } from '../world/indoors/site';
import { roadLoop } from '../world/layout';
import { currentMap } from '../world/map-choice';
import { mapPages } from './map-pages';

/** 땅의 높이를 읽는 간격(m)과 1 m를 그리는 크기(px) */
const CELL = 4;
export const PX = 1.6;

export const page = mapPages[currentMap()];
export const [WIDTH, HEIGHT] = page.seaUp ? [page.bottom - page.top, page.right - page.left] : [page.right - page.left, page.bottom - page.top];

/** 월드의 자리를 지도의 왼쪽 위에서 잰 거리(m)로 바꾼다. */
export const across = (x: number, z: number): number => (page.seaUp ? z - page.top : x - page.left);
export const down = (x: number, z: number): number => (page.seaUp ? page.right - x : z - page.top);
export const worldX = (u: number, v: number): number => (page.seaUp ? page.right - v : page.left + u);
export const worldZ = (u: number, v: number): number => (page.seaUp ? page.top + u : page.top + v);

const [FOOD, FUN, SHOP, HOME] = ['#eda75f', '#c794d6', '#79b7a6', '#e2a48b'];
/** 들어갈 수 있는 건물의 색. 먹는 곳, 노는 곳, 가게, 집으로 나눈다. */
export const roomColor = (kind: RoomKind): string => {
  if (['cafe', 'seafood', 'diner', 'bakery', 'icecream'].includes(kind)) return FOOD;
  if (['karaoke', 'studio', 'lounge', 'hotel', 'classroom', 'books', 'atrium', 'sky', 'deck'].includes(kind)) return FUN;
  if (['ondol', 'farmhouse', 'living', 'shed', 'flat', 'suite', 'lobby'].includes(kind)) return HOME;
  return SHOP;
};

function shore({ terrain }: WorldApi): HTMLCanvasElement {
  const columns = Math.floor(WIDTH / CELL);
  const rows = Math.floor(HEIGHT / CELL);
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const image = context.createImageData(columns, rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = worldX((column + 0.5) * CELL, (row + 0.5) * CELL);
      const z = worldZ((column + 0.5) * CELL, (row + 0.5) * CELL);
      const height = terrain.heightAt(x, z);
      // 지도의 왼쪽 위에서 빛이 드는 것처럼 비탈에 옅은 그늘을 준다.
      const lower = page.seaUp ? terrain.heightAt(x - CELL, z + CELL) : terrain.heightAt(x + CELL, z + CELL);
      const shade = height > 0 ? Math.max(-1, Math.min(1, (lower - height) * 0.35)) : 0;
      const coast = Math.max(0, Math.min(1, (height + 0.4) / 0.8));
      const depth = Math.max(0, Math.min(1, -height / 9));
      const sea = [168 - depth * 38, 180 - depth * 36, 204 - depth * 26];
      const land = [240 + shade * 14, 226 + shade * 16, 196 + shade * 18];
      const at = (row * columns + column) * 4;
      for (let i = 0; i < 3; i++) image.data[at + i] = sea[i] + (land[i] - sea[i]) * coast;
      image.data[at + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

let picture: HTMLCanvasElement | null = null;

/** 해안선과 길, 건물을 위에서 내려다본 밑그림. 한 번만 그려 큰 지도와 작은 지도가 함께 쓴다. */
export function landPicture(world: WorldApi): HTMLCanvasElement {
  if (picture) return picture;
  const canvas = (picture = document.createElement('canvas'));
  canvas.width = Math.round(WIDTH * PX);
  canvas.height = Math.round(HEIGHT * PX);
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.imageSmoothingEnabled = true;
  context.drawImage(shore(world), 0, 0, canvas.width, canvas.height);
  context.scale(PX, PX);
  context.lineJoin = 'round';
  context.lineCap = 'round';

  for (const [extra, color] of [[1.6, '#cdb88f'], [0, '#fbf3e2']] as const) {
    context.strokeStyle = color;
    for (const { w, points } of world.lanes) {
      context.lineWidth = w + extra;
      context.beginPath();
      points.forEach(([x, z], i) => (i ? context.lineTo(across(x, z), down(x, z)) : context.moveTo(across(x, z), down(x, z))));
      context.stroke();
    }
  }
  const box = (x: number, z: number, hx: number, hz: number, angle: number, fill: string, edge: string) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    context.beginPath();
    for (const [i, j] of [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]) context.lineTo(across(x + i * c + j * s, z - i * s + j * c), down(x + i * c + j * s, z - i * s + j * c));
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    context.strokeStyle = edge;
    context.lineWidth = 0.7;
    context.stroke();
  };
  for (const [x, z, hx, hz, angle] of world.plots) box(x, z, hx, hz, angle, '#d9c7a6', '#bba47c');
  // 위층의 방은 땅에 그리지 않는다.
  for (const { kind, x, z, angle, w, d } of world.rooms.sites.filter(({ aloft }) => !aloft)) box(x - (Math.sin(angle) * d) / 2, z - (Math.cos(angle) * d) / 2, w / 2, d / 2, angle, roomColor(kind), '#fffaf0');

  // 자동차 도로는 꺾인 곳을 둥글게 이어 맨 위에 그린다.
  const count = roadLoop.length;
  const middle = (i: number): [number, number] => {
    const [ax, az] = roadLoop[i % count];
    const [bx, bz] = roadLoop[(i + 1) % count];
    return [across((ax + bx) / 2, (az + bz) / 2), down((ax + bx) / 2, (az + bz) / 2)];
  };
  for (const [width, color] of [[12.5, '#b79d74'], [8, '#fffaf0']] as const) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(...middle(0));
    for (let i = 1; i <= count; i++) {
      const [x, z] = roadLoop[i % count];
      context.quadraticCurveTo(across(x, z), down(x, z), ...middle(i));
    }
    context.closePath();
    context.stroke();
  }
  return canvas;
}
