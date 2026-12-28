import type { GestureKind } from '../net/messages';
import { h, icon } from './dom';

export type GroupPose = GestureKind | 'smile';

const poses: readonly [GroupPose, string][] = [
  ['smile', '미소'],
  ['heart', '하트'],
  ['cheer', '만세'],
  ['wave', '손 흔들기'],
];

/** 가족이 모여 서는 동안 보여 주는 화면. 셋을 세고 나면 찍은 사진으로 바뀐다. */
export class GroupPhotoView {
  readonly element: HTMLElement;
  /** 사진에 담기는 범위 */
  readonly frame = h('div', { class: 'frame', attrs: { 'aria-hidden': 'true' } });
  private readonly number = h('p', { class: 'countdown', attrs: { 'aria-live': 'assertive' } });
  private readonly flash = h('div', { class: 'flash', attrs: { 'aria-hidden': 'true' } });
  private readonly chips: Map<GroupPose, HTMLButtonElement>;
  private readonly bar: HTMLElement;
  private readonly leave: HTMLButtonElement;
  private shown: number | null = null;

  constructor(actions: { onPose: (pose: GroupPose) => void; onClose: () => void }) {
    this.chips = new Map(poses.map(([pose, label]) => [pose, h('button', { type: 'button', class: 'chip', onclick: () => actions.onPose(pose), attrs: { 'aria-pressed': String(pose === 'smile') } }, label)]));
    this.leave = h('button', { type: 'button', class: 'round leave', onclick: actions.onClose, attrs: { 'aria-label': '돌아가기' } }, icon('back'));
    this.bar = h(
      'div',
      { class: 'photo-bar group' },
      h('p', { class: 'group-lead' }, '모두 모여 주세요. 곧 찍을게요!'),
      h('div', { class: 'poses', attrs: { role: 'group', 'aria-label': '다 함께 할 포즈' } }, ...this.chips.values()),
    );
    this.element = h('div', { class: 'photo group-photo', tabIndex: -1, attrs: { role: 'dialog', 'aria-label': '가족사진' } }, this.leave, this.frame, this.number, this.bar, this.flash);
    this.element.addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') actions.onClose();
    });
  }

  setPose(pose: GroupPose): void {
    for (const [name, chip] of this.chips) chip.setAttribute('aria-pressed', String(name === pose));
  }

  /** 남은 수를 보여 준다. 바뀌었으면 true이다. */
  count(left: number | null): boolean {
    if (left === this.shown) return false;
    this.shown = left;
    this.number.replaceChildren(...(left === null ? [] : [h('span', {}, ['', '하나', '둘', '셋'][left] ?? String(left))]));
    return true;
  }

  blink(): void {
    this.flash.classList.add('on');
  }

  /** 찍은 사진을 보여 준다. */
  show(result: HTMLElement): void {
    for (const part of [this.leave, this.frame, this.number, this.bar]) part.hidden = true;
    this.element.append(result);
    result.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  }
}
