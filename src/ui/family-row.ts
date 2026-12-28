import { h, icon } from './dom';
import { badge } from './people';

export interface RowPerson {
  name: string;
  tint: number;
  away: boolean;
}

/** 아직 이어지지 않은 까닭 */
export interface RowNote {
  title: string;
  text: string;
}

/** 겹쳐서 보여 주는 동그라미의 수. 더 있으면 숫자로 줄인다. */
const SHOWN = 4;

/** 화면 왼쪽 위의 가족 줄. 누르면 가족 목록이 열리고, 옆의 버튼으로 언제든 가족을 부를 수 있다. */
export class FamilyRow {
  readonly element: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly badges = h('span', { class: 'badges' });
  private readonly title = h('b');
  private readonly note = h('small');
  private shown = '';

  constructor(actions: { onFamily: () => void; onInvite: () => void }) {
    this.button = h('button', { type: 'button', class: 'family', onclick: actions.onFamily }, this.badges, h('span', { class: 'words' }, this.title, this.note));
    const invite = h('button', { type: 'button', class: 'invite', onclick: actions.onInvite, attrs: { 'aria-label': '가족 부르기' } }, icon('invite'), h('span', {}, '가족 부르기'));
    this.element = h('div', { class: 'crew' }, this.button, invite);
  }

  /** people의 첫 번째는 나이다. note가 있으면 아직 이어지지 않은 까닭을 보여 준다. */
  set(people: readonly RowPerson[], note: RowNote | null): void {
    const key = JSON.stringify([people, note]);
    if (key === this.shown) return;
    this.shown = key;
    const alone = people.length === 1;
    this.element.toggleAttribute('data-alone', alone);
    const rest = people.length - SHOWN;
    this.badges.replaceChildren(
      ...people.slice(0, rest > 0 ? SHOWN - 1 : SHOWN).map(({ name, tint, away }) => badge(name, tint, away)),
      ...(rest > 0 ? [h('i', { class: 'badge more', attrs: { 'aria-hidden': 'true' } }, `+${rest + 1}`)] : []),
    );
    this.title.textContent = alone ? (note?.title ?? '가족을 기다려요') : `${people.length}명`;
    this.note.textContent = alone ? (note?.text ?? '링크를 보내면 바로 만나요') : '함께 있어요';
    this.button.setAttribute('aria-label', alone ? `${this.title.textContent}. 가족 목록 열기` : `가족 ${people.length}명. 목록 열기`);
  }
}
