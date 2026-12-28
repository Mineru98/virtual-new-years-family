import type { WorldApi } from '../world/api';
import { spots } from '../world/layout';
import { h } from './dom';
import { across, down, HEIGHT, landPicture, page, WIDTH, worldX, worldZ } from './land-picture';
import type { MapPlace } from './map-pages';
import { colorOf } from './people';
import { sheet } from './sheets';

/** 화면에서 지도의 너비(px) */
const SHOWN = 380;
const REFRESH_MS = 400;

export interface MapPerson {
  x: number;
  z: number;
  name: string;
  tint: number;
}

export interface MapState {
  me: { x: number; z: number; heading: number; tint: number };
  family: readonly MapPerson[];
  cars: readonly { x: number; z: number; name: string }[];
  pouches: readonly { x: number; z: number }[];
}

export interface MapActions {
  /** 빛기둥을 따라 걸어간다. */
  onGuide: (place: MapPlace) => void;
  /** 그 자리로 바로 옮긴다. */
  onJump: (place: MapPlace) => void;
  onClose: () => void;
}

/** 한지에 그린 지도. 갈 곳을 고르면 그 자리에 빛기둥이 서고, 바로 옮겨 갈 수도 있다. */
export function mapSheet(world: WorldApi, read: () => MapState, { onGuide, onJump, onClose }: MapActions): HTMLElement {
  const { places, labels } = page;
  const land = landPicture(world);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const canvas = h('canvas', { width: SHOWN * ratio, height: Math.round((SHOWN * HEIGHT) / WIDTH) * ratio, attrs: { role: 'img', 'aria-label': page.title } });
  const scale = canvas.width / WIDTH;
  const px = (x: number, z: number) => across(x, z) * scale;
  const py = (x: number, z: number) => down(x, z) * scale;
  const what = h('p', { class: 'note', attrs: { 'aria-live': 'polite' } }, '가고 싶은 곳을 골라 보세요. 색칠한 건물에는 들어갈 수 있어요.');
  let chosen: MapPlace | null = null;
  let timer = 0;
  const close = () => {
    window.clearInterval(timer);
    onClose();
  };
  const leave = (run: (place: MapPlace) => void) => () => {
    if (!chosen) return;
    close();
    run(chosen);
  };
  const chips = places.map((place) => h('button', { type: 'button', class: 'chip', onclick: () => choose(place), attrs: { 'aria-pressed': 'false' } }, place.name));
  const jump = h('button', { type: 'button', class: 'secondary', disabled: true, onclick: leave(onJump) }, '바로 가기');

  const choose = (place: MapPlace) => {
    chosen = place;
    chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(places[i] === place)));
    chips[places.indexOf(place)].scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    const { me } = read();
    const away = Math.round(Math.hypot(spots[place.spot].x - me.x, spots[place.spot].z - me.z) / 10) * 10;
    what.textContent = `${place.what}, ${away} m`;
    go.disabled = false;
    jump.disabled = false;
    draw();
  };

  const draw = () => {
    const context = canvas.getContext('2d');
    if (!context) return;
    const { me, family, cars, pouches } = read();
    const unit = canvas.width / SHOWN;
    context.imageSmoothingEnabled = true;
    context.drawImage(land, 0, 0, canvas.width, canvas.height);

    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `${13.5 * unit}px 'Gowun Batang', 'Gowun Dodum', serif`;
    context.fillStyle = 'rgb(38 42 77 / 0.72)';
    for (const [name, x, z] of labels) context.fillText(name, px(x, z), py(x, z));

    const dot = (x: number, z: number, radius: number, fill: string, edge: string) => {
      context.beginPath();
      context.arc(px(x, z), py(x, z), radius * unit, 0, Math.PI * 2);
      context.fillStyle = fill;
      context.fill();
      context.strokeStyle = edge;
      context.lineWidth = 1.4 * unit;
      context.stroke();
    };
    for (const place of places) {
      const { x, z } = spots[place.spot];
      const on = place === chosen;
      if (on) dot(x, z, 11, 'rgb(233 148 58 / 0.28)', 'transparent');
      dot(x, z, on ? 6 : 3.4, on ? '#e08a2c' : '#262a4d', '#fffaf0');
    }
    for (const { x, z } of pouches) dot(x, z, 2.8, '#e9b04a', '#8a5a1c');

    // 차는 네모, 가족은 그 사람의 색으로 칠한 동그라미, 나는 방향이 보이는 화살표로 그린다.
    context.fillStyle = '#262a4d';
    context.strokeStyle = '#fffaf0';
    context.lineWidth = 1.4 * unit;
    cars.forEach(({ x, z }, i) => {
      const [w, l] = i === 0 ? [13, 8] : [10, 7];
      context.beginPath();
      context.rect(px(x, z) - (w / 2) * unit, py(x, z) - (l / 2) * unit, w * unit, l * unit);
      context.fill();
      context.stroke();
    });
    for (const { x, z, tint } of family) dot(x, z, 6, colorOf(tint), '#fffaf0');
    context.save();
    context.translate(px(me.x, me.z), py(me.x, me.z));
    context.rotate(page.seaUp ? Math.PI / 2 - me.heading : Math.PI - me.heading);
    context.beginPath();
    context.moveTo(0, -10 * unit);
    context.lineTo(7 * unit, 7 * unit);
    context.lineTo(0, 3.4 * unit);
    context.lineTo(-7 * unit, 7 * unit);
    context.closePath();
    context.fillStyle = colorOf(me.tint);
    context.fill();
    context.lineWidth = 1.8 * unit;
    context.stroke();
    context.restore();
  };

  canvas.onclick = (event) => {
    const box = canvas.getBoundingClientRect();
    // 창보다 긴 지도는 비율을 지키며 가운데에 줄여서 보여 준다.
    const shrink = Math.min(box.width / WIDTH, box.height / HEIGHT);
    const u = (event.clientX - box.left - (box.width - WIDTH * shrink) / 2) / shrink;
    const v = (event.clientY - box.top - (box.height - HEIGHT * shrink) / 2) / shrink;
    const x = worldX(u, v);
    const z = worldZ(u, v);
    const distance = ({ spot }: MapPlace) => Math.hypot(spots[spot].x - x, spots[spot].z - z);
    choose(places.reduce((best, place) => (distance(place) < distance(best) ? place : best)));
  };

  const { me, family, cars } = read();
  const mark = (name: string, tint: number, kind = '') => {
    const element = h('span', { class: kind }, name);
    element.style.setProperty('--tint', colorOf(tint));
    return element;
  };
  const legend = h('p', { class: 'legend' }, mark('나', me.tint, 'me'), ...family.map(({ name, tint }) => mark(name, tint)), ...cars.map(({ name }) => h('span', { class: 'car' }, name)));
  const element = sheet({
    title: page.title,
    class: 'map',
    body: h('div', {}, canvas, legend, h('div', { class: 'chips', attrs: { role: 'group', 'aria-label': '갈 곳' } }, ...chips), what),
    action: { label: '길 안내', run: leave(onGuide) },
    extra: jump,
    onClose: close,
  });
  const go = element.querySelector('.primary') as HTMLButtonElement;
  go.disabled = true;
  draw();
  timer = window.setInterval(draw, REFRESH_MS);
  return element;
}
