import type { Dial } from '../game/activity';
import { SWEET } from '../player/gearbox';
import { h, icon } from './dom';

/** 회전계의 반원. 왼쪽 끝이 0, 오른쪽 끝이 1이고 빨간 곳까지 조금 더 간다. */
const ARC = 'M6 46A40 40 0 0 1 86 46';
/** 반원의 끝에 놓인 회전수. 단을 막 내려서 1을 넘으면 바늘이 빨간 곳에 머문다. */
const FULL = 1.12;
const part = (from: number, to: number): string => `stroke-dasharray="${(((to - from) / FULL) * 100).toFixed(1)} 200" stroke-dashoffset="${((-from / FULL) * 100).toFixed(1)}"`;

/** 기어 단추와 회전계. 엄지가 닿는 오른쪽 아래에 있고, 함께 탄 사람에게는 회전계만 보인다. */
export class DialView {
  private readonly gear = h('b');
  private readonly speed = h('small');
  private readonly meter = h('i', { class: 'meter', attrs: { 'aria-hidden': 'true' } });
  private readonly down = this.button('기어 내리기', 'down', -1);
  private readonly up = this.button('기어 올리기', 'up', 1);
  readonly element = h('div', { class: 'dial', hidden: true, attrs: { role: 'group', 'aria-label': '기어' } }, this.down, h('p', { attrs: { 'aria-live': 'off' } }, this.meter, this.gear, this.speed), this.up);
  private dial: Dial | null = null;
  private shown = '';
  private shownGear = -1;
  private needle = -1;
  private crisp = 0;

  constructor() {
    this.meter.innerHTML = `<svg viewBox="0 0 92 50"><path d="${ARC}" pathLength="100"/><path class="sweet" d="${ARC}" pathLength="100" ${part(SWEET[0], 1)}/><path class="red" d="${ARC}" pathLength="100" ${part(1, FULL)}/><path class="hand" d="M3 46h9"/></svg>`;
  }

  set(dial: Dial | null): void {
    this.dial = dial;
    if (this.element.hidden !== (dial === null)) {
      this.element.hidden = dial === null;
      this.crisp = dial?.crisp ?? 0;
      this.shownGear = dial?.gear ?? -1;
      this.shown = '';
    }
    if (!dial) return;
    const { gear, gears, speed, revs, driving, cruising, ripe, crisp } = dial;
    const needle = Math.round(Math.min(1, revs / FULL) * 90) * 2;
    if (needle !== this.needle) {
      this.needle = needle;
      this.element.style.setProperty('--needle', `${needle}deg`);
    }
    const key = `${gear}/${gears}/${speed}/${driving}/${cruising}/${ripe}`;
    if (key === this.shown) return;
    this.shown = key;
    this.gear.textContent = speed < -1 ? '후진' : `${gear + 1}단`;
    this.speed.textContent = `${Math.abs(speed)} km/h`;
    this.element.toggleAttribute('data-aboard', !driving);
    this.element.toggleAttribute('data-ripe', ripe);
    this.up.setAttribute('aria-disabled', String(!cruising && gear === gears - 1));
    this.down.setAttribute('aria-disabled', String(!cruising && gear === 0));
    if (gear !== this.shownGear) this.turn(gear > this.shownGear, crisp !== this.crisp);
    this.shownGear = gear;
    this.crisp = crisp;
  }

  /** 단이 바뀌면 숫자가 레버를 미는 쪽으로 넘어가고, 알맞은 때였으면 계기판이 한 번 빛난다. */
  private turn(up: boolean, crisp: boolean): void {
    this.gear.animate?.([{ transform: `translateY(${up ? 70 : -70}%) scale(0.7)`, opacity: 0 }, { transform: 'translateY(0) scale(1.24)', opacity: 1, offset: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
    if (crisp) this.element.animate?.([{ boxShadow: '0 0 0 0 rgb(255 190 92 / 0.95)' }, { boxShadow: '0 0 0 16px rgb(255 190 92 / 0)' }], { duration: 520, easing: 'ease-out' });
  }

  private button(label: string, name: 'up' | 'down', step: 1 | -1): HTMLButtonElement {
    const element = h('button', { type: 'button', class: name, attrs: { 'aria-label': label } }, icon(name));
    // 조이스틱을 잡은 채로 다른 엄지로 누르므로 손가락이 닿는 순간에 바꾼다.
    element.addEventListener('pointerdown', () => this.dial?.shift(step));
    element.addEventListener('click', ({ detail }) => {
      if (detail === 0) this.dial?.shift(step);
    });
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    return element;
  }
}
