import type { Dial } from '../game/activity';
import { h, icon } from './dom';

/** 기어를 올리고 내리는 단추와 지금의 빠르기. 엄지가 닿는 오른쪽 아래에 있고, 함께 탄 사람에게는 빠르기만 보인다. */
export class DialView {
  private readonly gear = h('b');
  private readonly speed = h('small');
  private readonly pips = h('i', { class: 'pips' });
  private readonly down = this.button('기어 내리기', 'down', -1);
  private readonly up = this.button('기어 올리기', 'up', 1);
  readonly element = h('div', { class: 'dial', hidden: true, attrs: { role: 'group', 'aria-label': '기어' } }, this.down, h('p', { attrs: { 'aria-live': 'off' } }, this.gear, this.speed, this.pips), this.up);
  private dial: Dial | null = null;
  private shown = '';

  set(dial: Dial | null): void {
    this.dial = dial;
    const key = dial ? `${dial.gear}/${dial.gears}/${dial.speed}/${dial.driving}` : '';
    if (key === this.shown) return;
    const before = this.shown;
    this.shown = key;
    this.element.hidden = !dial;
    if (!dial) return;
    const { gear, gears, speed, driving } = dial;
    this.speed.textContent = `${speed} km/h`;
    if (before.replace(/\/\d+\/(\w+)$/, '/$1') === key.replace(/\/\d+\/(\w+)$/, '/$1')) return;
    this.gear.textContent = `${gear + 1}단`;
    this.element.toggleAttribute('data-aboard', !driving);
    this.pips.replaceChildren(...Array.from({ length: gears }, (_, i) => h('s', { attrs: i <= gear ? { 'data-on': '' } : {} })));
    this.up.setAttribute('aria-disabled', String(gear === gears - 1));
    this.down.setAttribute('aria-disabled', String(gear === 0));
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
