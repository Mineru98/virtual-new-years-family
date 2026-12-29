import { figureIds, figureLabels, tints, type FigureId } from '../player/family';
import { h } from './dom';

export interface Look {
  figure: FigureId;
  tint: number;
}

let count = 0;

/** 모습과 색을 고른다. 모습은 다른 가족과 같아도 된다. 다른 가족이 쓰고 있는 색은 고를 수 없다. */
export class LooksPicker {
  readonly element: HTMLElement;
  private readonly figures: HTMLInputElement[];
  private readonly colors: { input: HTMLInputElement; label: HTMLLabelElement }[];
  private readonly look: Look;

  constructor(look: Look, onPick: (look: Look) => void) {
    this.look = { ...look };
    const group = `look-${count++}`;
    const change = (next: Partial<Look>) => {
      Object.assign(this.look, next);
      onPick({ ...this.look });
    };
    const radio = (kind: string, value: string, checked: boolean, onchange: () => void, label?: string) =>
      h('input', { type: 'radio', name: `${group}-${kind}`, value, checked, onchange, class: 'visually-hidden', attrs: label ? { 'aria-label': label } : {} });
    this.figures = figureIds.map((figure) => radio('figure', figure, figure === look.figure, () => change({ figure })));
    this.colors = tints.map(({ name, color }, tint) => {
      const input = radio('tint', String(tint), tint === look.tint, () => change({ tint }), name);
      const label = h('label', { class: 'swatch', title: name }, input, h('i'));
      label.style.setProperty('--tint', color);
      return { input, label };
    });
    this.element = h(
      'div',
      { class: 'looks' },
      h('fieldset', { class: 'figures' }, h('legend', { class: 'visually-hidden' }, '내 모습'), ...this.figures.map((input, i) => h('label', { class: 'figure' }, input, h('span', {}, figureLabels[figureIds[i]])))),
      h('fieldset', { class: 'swatches' }, h('legend', { class: 'visually-hidden' }, '내 색'), ...this.colors.map(({ label }) => label)),
    );
  }

  set(look: Look): void {
    Object.assign(this.look, look);
    this.figures[figureIds.indexOf(look.figure)].checked = true;
    this.colors[look.tint].input.checked = true;
  }

  /** taken은 색의 번호와 그 색을 쓰는 사람의 이름이다. */
  setTaken(taken: ReadonlyMap<number, string>): void {
    this.colors.forEach(({ input, label }, tint) => {
      const who = taken.get(tint);
      input.disabled = who !== undefined;
      label.toggleAttribute('data-taken', who !== undefined);
      const { name } = tints[tint];
      label.title = who === undefined ? name : `${name}, ${who} 님이 쓰는 색`;
      input.setAttribute('aria-label', label.title);
    });
  }
}
