import type { Who } from '../net/messages';
import { NAME_LIMIT } from '../net/validate';
import { h } from './dom';

export interface LobbyOptions {
  /** 초대 링크로 들어온 경우 true */
  invited: boolean;
  name: string;
  who: Who;
  onPick: (who: Who) => void;
  onEnter: (name: string) => void;
}

/** 이름을 입력하고, 장면 속 캐릭터를 눌러 고르는 화면. 불러오는 동안 수평선에서 해가 떠오른다. */
export class LobbyView {
  readonly element: HTMLElement;
  private readonly picks: Record<Who, HTMLLabelElement>;
  private readonly submit: HTMLButtonElement;
  private readonly enterLabel: string;
  private readonly dawn: HTMLElement;
  private readonly note = h('p', { class: 'lobby-note', attrs: { role: 'status' } });

  constructor(options: LobbyOptions) {
    this.enterLabel = options.invited ? '들어가기' : '초대하기';
    const pick = (who: Who, text: string) =>
      h(
        'label',
        { class: 'pick' },
        h('input', { type: 'radio', name: 'who', value: who, class: 'visually-hidden', checked: options.who === who, onchange: () => options.onPick(who) }),
        text,
      );
    this.picks = { a: pick('a', '남자'), b: pick('b', '여자') };
    const input = h('input', {
      type: 'text',
      name: 'nickname',
      value: options.name,
      maxLength: NAME_LIMIT,
      enterKeyHint: 'go',
      placeholder: '상대에게 보일 이름',
      required: true,
      attrs: { autocomplete: 'nickname' },
    });
    this.submit = h('button', { type: 'submit', class: 'primary', disabled: true }, '불러오는 중');
    this.dawn = h('div', { class: 'dawn', attrs: { role: 'progressbar', 'aria-label': '불러오는 중', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, h('i'));
    this.element = h(
      'form',
      {
        class: 'lobby',
        onsubmit: (event: SubmitEvent) => {
          event.preventDefault();
          const name = input.value.trim();
          if (!name) {
            input.focus();
            return;
          }
          input.blur();
          options.onEnter(name);
        },
      },
      h('header', {}, h('h1', {}, h('span', {}, '둘만의'), ' 새해 해돋이'), this.dawn, h('p', { class: 'lobby-lead' }, options.invited ? '함께 첫 해를 보러 와 주셨네요' : '좋아하는 사람을 초대해서 첫 해를 함께 맞이하세요')),
      h('fieldset', {}, h('legend', { class: 'visually-hidden' }, '내 캐릭터'), this.picks.a, this.picks.b),
      this.note,
      h('div', { class: 'enter' }, h('label', { class: 'field' }, h('span', {}, '이름'), input), this.submit),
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

  /** 실행할 수 없을 때 까닭을 알려 주고 입장을 막는다. */
  fail(message: string): void {
    this.note.textContent = message;
    this.submit.disabled = true;
    this.submit.textContent = '열 수 없어요';
    this.element.toggleAttribute('data-failed', true);
  }

  choose(who: Who): void {
    (this.picks[who].firstElementChild as HTMLInputElement).checked = true;
  }

  /** 캐릭터 발밑에 이름표를 맞춘다. */
  movePick(who: Who, x: number, y: number): void {
    this.picks[who].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0)`;
  }
}
