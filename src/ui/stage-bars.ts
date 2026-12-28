import { h, icon } from './dom';

interface ShowActions {
  onStep: (step: 1 | -1) => void;
  onClose: () => void;
}

const onArrows = (element: HTMLElement, { onStep, onClose }: ShowActions): void => {
  element.tabIndex = -1;
  element.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape') onClose();
    if (key === 'ArrowRight') onStep(1);
    if (key === 'ArrowLeft') onStep(-1);
  });
};

/** 풍경 감상 화면. 위아래에 검은 띠가 생기고, 장소의 이름이 천천히 떠오른다. 화면을 누르면 끝난다. */
export class TourView {
  readonly element: HTMLElement;
  private readonly dip = h('div', { class: 'dip', attrs: { 'aria-hidden': 'true' } });
  private readonly caption = h('p', { class: 'caption', attrs: { 'aria-live': 'polite' } });

  constructor(actions: ShowActions) {
    this.element = h(
      'div',
      { class: 'tour', attrs: { role: 'dialog', 'aria-label': '풍경 감상' }, onclick: actions.onClose },
      this.dip,
      h('div', { class: 'bar top' }),
      h('div', { class: 'bar bottom' }, this.caption, h('small', {}, '화면을 누르면 돌아가요')),
    );
    onArrows(this.element, actions);
  }

  setScene(title: string, index: number, total: number): void {
    this.caption.replaceChildren(h('span', {}, title), h('small', {}, `${index + 1} / ${total}`));
  }

  setDip(dark: number): void {
    this.dip.style.opacity = dark.toFixed(2);
  }
}

/** 모형 감상 화면. 아래쪽에서 이름을 보고 앞뒤로 넘긴다. */
export class ModelView {
  readonly element: HTMLElement;
  private readonly name = h('strong');
  private readonly note = h('span');

  constructor(actions: ShowActions) {
    this.element = h(
      'div',
      { class: 'models', attrs: { role: 'dialog', 'aria-label': '모형 감상' } },
      h('button', { type: 'button', class: 'round leave', onclick: actions.onClose, attrs: { 'aria-label': '돌아가기' } }, icon('back')),
      h(
        'div',
        { class: 'plate' },
        h('button', { type: 'button', class: 'round', onclick: () => actions.onStep(-1), attrs: { 'aria-label': '이전 모형' } }, icon('back')),
        h('p', { attrs: { 'aria-live': 'polite' } }, this.name, this.note),
        h('button', { type: 'button', class: 'round', onclick: () => actions.onStep(1), attrs: { 'aria-label': '다음 모형' } }, icon('next')),
      ),
    );
    onArrows(this.element, actions);
  }

  setHero(name: string, note: string): void {
    this.name.textContent = name;
    this.note.textContent = note;
  }
}
