import type { Terrain } from '../world/api';
import { roadLoop, spots, type SpotName } from '../world/layout';
import { h } from './dom';
import { sheet } from './sheets';

/** 지도에 보이는 범위(m) */
const VIEW = { left: -300, right: 450, top: -350, bottom: 356 } as const;
const WIDTH = VIEW.right - VIEW.left;
const HEIGHT = VIEW.bottom - VIEW.top;
/** 땅과 바다를 나누어 보는 간격(m) */
const CELL = 5;

export interface MapPlace {
  spot: SpotName;
  name: string;
  what: string;
}

export const mapPlaces: readonly MapPlace[] = [
  { spot: 'car', name: '해변 주차장', what: '처음에 차가 서 있던 곳' },
  { spot: 'campfire', name: '모닥불', what: '나란히 앉아 가래떡 굽기' },
  { spot: 'foodtruck', name: '떡국 푸드트럭', what: '떡국 먹고 한 살 더 먹기' },
  { spot: 'lanterns', name: '소원 등불', what: '소원을 적어 하늘로 띄우기' },
  { spot: 'sparklers', name: '불꽃막대', what: '밤하늘에 빛으로 그림 그리기' },
  { spot: 'fireworks', name: '불꽃놀이', what: '바다 위로 불꽃 쏘아 올리기' },
  { spot: 'kite', name: '연날리기', what: '바닷바람에 방패연 날리기' },
  { spot: 'cairn', name: '소원 돌탑', what: '번갈아 돌을 쌓으며 소원 빌기' },
  { spot: 'pier', name: '방파제', what: '갈매기에게 과자 주기' },
  { spot: 'swing', name: '흔들그네', what: '바다를 보며 함께 흔들리기' },
  { spot: 'mailbox', name: '소망우체통', what: '편지를 써서 넣고 꺼내 읽기' },
  { spot: 'telescope', name: '망원경', what: '촛대바위와 먼바다 보기' },
  { spot: 'bell', name: '새해 종각', what: '둘이 함께 종 치기' },
  { spot: 'benchHill', name: '언덕 벤치', what: '마을이 내려다보이는 자리' },
];

const areaNames: readonly [string, number, number][] = [
  ['항구마을', 40, -276],
  ['해변', 62, 26],
  ['등대곶', 300, 292],
  ['종각 언덕', -196, 108],
  ['갈대밭', 16, 212],
];

export interface MapState {
  me: { x: number; z: number; heading: number };
  partner: { x: number; z: number } | null;
  partnerName: string;
  car: { x: number; z: number };
  pouches: readonly { x: number; z: number }[];
}

/** 땅의 높이를 읽어 해안선을 그린 밑그림. 한 번만 만든다. */
let base: HTMLCanvasElement | null = null;

function drawBase(terrain: Terrain): HTMLCanvasElement {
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
      const x = VIEW.left + (column + 0.5) * CELL;
      const z = VIEW.top + (row + 0.5) * CELL;
      const height = terrain.heightAt(x, z);
      // 서쪽에서 빛이 드는 것처럼 비탈에 옅은 그늘을 준다.
      const shade = height > 0 ? Math.max(-1, Math.min(1, (terrain.heightAt(x + CELL, z + CELL) - height) * 0.35)) : 0;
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

/** 한지에 그린 지도. 갈 곳을 고르면 그 자리에 빛기둥이 선다. */
export function mapSheet(terrain: Terrain, read: () => MapState, onGo: (place: MapPlace) => void, onClose: () => void): HTMLElement {
  base ??= drawBase(terrain);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const canvas = h('canvas', { width: 380 * ratio, height: Math.round((380 * HEIGHT) / WIDTH) * ratio, attrs: { role: 'img', 'aria-label': '마을 지도' } });
  const scale = canvas.width / WIDTH;
  const px = (x: number) => (x - VIEW.left) * scale;
  const py = (z: number) => (z - VIEW.top) * scale;
  const what = h('p', { class: 'note', attrs: { 'aria-live': 'polite' } }, '가고 싶은 곳을 골라 보세요.');
  let chosen: MapPlace | null = null;
  let timer = 0;
  const close = () => {
    window.clearInterval(timer);
    onClose();
  };
  const chips = mapPlaces.map((place) => h('button', { type: 'button', class: 'chip', onclick: () => choose(place), attrs: { 'aria-pressed': 'false' } }, place.name));

  const choose = (place: MapPlace) => {
    chosen = place;
    chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(mapPlaces[i] === place)));
    chips[mapPlaces.indexOf(place)].scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    const { me } = read();
    const away = Math.round(Math.hypot(spots[place.spot].x - me.x, spots[place.spot].z - me.z) / 10) * 10;
    what.textContent = `${place.what}, ${away} m`;
    go.disabled = false;
    draw();
  };

  const draw = () => {
    const context = canvas.getContext('2d');
    if (!context || !base) return;
    const { me, partner, car, pouches } = read();
    const unit = canvas.width / 380;
    context.imageSmoothingEnabled = true;
    context.drawImage(base, 0, 0, canvas.width, canvas.height);

    context.lineJoin = 'round';
    for (const [width, color] of [[5.5, '#b79d74'], [3.4, '#fffaf0']] as const) {
      context.strokeStyle = color;
      context.lineWidth = width * unit;
      context.beginPath();
      // 꺾인 곳을 둥글게 잇는다.
      const middle = (i: number): [number, number] => {
        const a = roadLoop[i % roadLoop.length];
        const b = roadLoop[(i + 1) % roadLoop.length];
        return [px((a[0] + b[0]) / 2), py((a[1] + b[1]) / 2)];
      };
      context.moveTo(...middle(0));
      for (let i = 1; i <= roadLoop.length; i++) context.quadraticCurveTo(px(roadLoop[i % roadLoop.length][0]), py(roadLoop[i % roadLoop.length][1]), ...middle(i));
      context.closePath();
      context.stroke();
    }

    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `${13.5 * unit}px 'Gowun Batang', 'Gowun Dodum', serif`;
    context.fillStyle = 'rgb(38 42 77 / 0.72)';
    for (const [name, x, z] of areaNames) context.fillText(name, px(x), py(z));

    const dot = (x: number, z: number, radius: number, fill: string, edge: string) => {
      context.beginPath();
      context.arc(px(x), py(z), radius * unit, 0, Math.PI * 2);
      context.fillStyle = fill;
      context.fill();
      context.strokeStyle = edge;
      context.lineWidth = 1.4 * unit;
      context.stroke();
    };
    for (const place of mapPlaces) {
      const { x, z } = spots[place.spot];
      const on = place === chosen;
      if (on) dot(x, z, 11, 'rgb(233 148 58 / 0.28)', 'transparent');
      dot(x, z, on ? 6 : 3.6, on ? '#e08a2c' : '#262a4d', '#fffaf0');
    }
    for (const { x, z } of pouches) dot(x, z, 2.8, '#e9b04a', '#8a5a1c');

    // 차는 네모, 나는 방향이 보이는 화살표, 상대는 동그라미로 그린다.
    context.fillStyle = '#262a4d';
    context.strokeStyle = '#fffaf0';
    context.lineWidth = 1.4 * unit;
    context.beginPath();
    context.rect(px(car.x) - 5 * unit, py(car.z) - 3.5 * unit, 10 * unit, 7 * unit);
    context.fill();
    context.stroke();
    if (partner) dot(partner.x, partner.z, 5.5, '#fffaf0', '#e08a2c');
    context.save();
    context.translate(px(me.x), py(me.z));
    // 방향 0은 +z(지도 아래쪽)이다.
    context.rotate(Math.PI - me.heading);
    context.beginPath();
    context.moveTo(0, -9 * unit);
    context.lineTo(6 * unit, 6.5 * unit);
    context.lineTo(0, 3 * unit);
    context.lineTo(-6 * unit, 6.5 * unit);
    context.closePath();
    context.fillStyle = '#e08a2c';
    context.fill();
    context.stroke();
    context.restore();
  };

  canvas.onclick = (event) => {
    const box = canvas.getBoundingClientRect();
    const x = VIEW.left + ((event.clientX - box.left) / box.width) * WIDTH;
    const z = VIEW.top + ((event.clientY - box.top) / box.height) * HEIGHT;
    const near = mapPlaces.reduce((best, place) => {
      const distance = (candidate: MapPlace) => Math.hypot(spots[candidate.spot].x - x, spots[candidate.spot].z - z);
      return distance(place) < distance(best) ? place : best;
    });
    choose(near);
  };

  const { partnerName, partner } = read();
  const legend = h('p', { class: 'legend' }, h('span', { class: 'me' }, '나'), partner && h('span', { class: 'partner' }, partnerName), h('span', { class: 'car' }, '차'));
  const element = sheet({
    title: '새해 마을 지도',
    class: 'map',
    body: h('div', {}, canvas, legend, h('div', { class: 'chips', attrs: { role: 'group', 'aria-label': '갈 곳' } }, ...chips), what),
    action: {
      label: '여기로 가기',
      run: () => {
        if (!chosen) return;
        close();
        onGo(chosen);
      },
    },
    onClose: close,
  });
  const go = element.querySelector('.primary') as HTMLButtonElement;
  go.disabled = true;
  draw();
  timer = window.setInterval(draw, 400);
  return element;
}
