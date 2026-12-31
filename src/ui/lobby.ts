import { NAME_LIMIT } from '../net/validate';
import { figureLabels } from '../player/family';
import type { MapId } from '../world/map-choice';
import { h } from './dom';
import { LooksPicker, type Look } from './looks';

export interface LobbyOptions {
  /** 초대 링크로 들어온 경우 true */
  invited: boolean;
  name: string;
  look: Look;
  /** 고를 수 있는 무대와 지금 고른 무대. 초대받은 사람은 방을 만든 사람의 무대로 들어간다. */
  maps: readonly { id: MapId; title: string }[];
  map: MapId;
  onMap: (map: MapId) => void;
  onLook: (look: Look) => void;
  onEnter: (name: string) => void;
}

/** 캐릭터를 세울 수 있는, 글과 버튼이 없는 빈 곳(px) */
export interface Clearing {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 이름을 입력하고 모습과 색을 고르는 화면. 고른 모습이 장면 속에 그대로 서 있다. 불러오는 동안 수평선에서 해가 떠오른다. */
export class LobbyView {
  readonly element: HTMLElement;
  private readonly header: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly submit: HTMLButtonElement;
  private readonly enterLabel: string;
  private readonly dawn: HTMLElement;
  private readonly lead: HTMLElement;
  private readonly picker: LooksPicker;
  private readonly note = h('p', { class: 'lobby-note', attrs: { role: 'status' } });

  constructor(options: LobbyOptions) {
    const { invited, look } = options;
    this.enterLabel = invited ? '들어가기' : '가족 부르기';
    const input = h('input', {
      type: 'text',
      name: 'nickname',
      value: options.name,
      maxLength: NAME_LIMIT,
      enterKeyHint: 'go',
      placeholder: figureLabels[look.figure],
      attrs: { autocomplete: 'nickname' },
    });
    this.picker = new LooksPicker(look, (next) => {
      // 이름을 쓰지 않으면 고른 모습이 이름이 된다. 글자를 치기 어려운 사람도 바로 들어올 수 있다.
      input.placeholder = figureLabels[next.figure];
      options.onLook(next);
    });
    this.submit = h('button', { type: 'submit', class: 'primary', disabled: true }, '불러오는 중');
    this.lead = h('p', { class: 'lobby-lead' }, invited ? '가족이 기다리고 있어요' : '온 가족이 휴대폰으로 모여 드론쇼와 첫 해를 함께 봐요');
    this.dawn = h('div', { class: 'dawn', attrs: { role: 'progressbar', 'aria-label': '불러오는 중', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, h('i'));
    this.header = h(
      'header',
      {},
      h('h1', {}, h('span', {}, '가족'), ' 새해 해돋이'),
      this.dawn,
      this.lead,
    );
    this.panel = h(
      'div',
      { class: 'panel' },
      !invited && this.mapCards(options),
      this.picker.element,
      h('div', { class: 'enter' }, h('label', { class: 'field' }, h('span', {}, '이름'), input), this.submit),
    );
    this.element = h(
      'form',
      {
        class: 'lobby',
        onsubmit: (event: SubmitEvent) => {
          event.preventDefault();
          if (this.submit.disabled) return;
          input.blur();
          options.onEnter(input.value.trim() || input.placeholder);
        },
      },
      this.header,
      this.note,
      this.panel,
    );
  }

  private mapCards({ maps, map, onMap }: LobbyOptions): HTMLElement {
    return h(
      'fieldset',
      { class: 'maps' },
      h('legend', { class: 'visually-hidden' }, '함께 갈 곳'),
      ...maps.map(({ id, title }) => h('label', { class: 'map-card' }, h('input', { type: 'radio', name: 'map', value: id, class: 'visually-hidden', checked: id === map, onchange: () => onMap(id) }), h('span', {}, title))),
    );
  }

  /** 1이 되면 입장 버튼을 누를 수 있다. */
  set progress(ratio: number) {
    const ready = ratio >= 1;
    const percent = Math.round(Math.min(1, ratio) * 100);
    this.submit.disabled = !ready;
    this.submit.textContent = ready ? this.enterLabel : `불러오는 중 ${percent}%`;
    this.dawn.style.setProperty('--rise', String(Math.min(1, ratio)));
    this.dawn.setAttribute('aria-valuenow', String(percent));
    this.element.toggleAttribute('data-ready', ready);
  }

  /** 제목 아래의 한 줄을 바꾼다. */
  set notice(text: string) {
    if (this.lead.textContent !== text) this.lead.textContent = text;
  }

  /** 입장 버튼을 누른 것과 같다. 아직 불러오는 중이면 아무 일도 하지 않으므로 사람이 다시 눌러야 한다. */
  go(): void {
    this.submit.click();
  }

  /** 실행할 수 없을 때 까닭을 알려 주고 입장을 막는다. */
  fail(message: string): void {
    this.note.textContent = message;
    this.submit.disabled = true;
    this.submit.textContent = '열 수 없어요';
    this.element.toggleAttribute('data-failed', true);
  }

  /** 제목과 고르기 사이의 빈 곳. 가로로 넓은 화면에서는 글이 모두 왼쪽에 있으므로 오른쪽이 비어 있다. */
  clearing(): Clearing {
    const { innerWidth: width, innerHeight: height } = window;
    const head = this.header.getBoundingClientRect();
    const panel = this.panel.getBoundingClientRect();
    if (width === 0 || panel.height === 0) return { left: 0, right: width, top: height * 0.3, bottom: height * 0.72 };
    if (panel.right < width * 0.62) return { left: panel.right, right: width, top: 0, bottom: height };
    return { left: 0, right: width, top: Math.min(head.bottom, panel.top), bottom: panel.top };
  }
}
