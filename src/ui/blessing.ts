import { BLESSING_LIMIT } from '../net/validate';
import { h, icon } from './dom';
import { badge, colorOf } from './people';
import { sheet } from './sheets';

/** 고르기만 하면 되는 덕담. 직접 고쳐 쓸 수도 있다. */
export const blessings: readonly string[] = [
  '새해 복 많이 받고 건강하렴',
  '늘 웃는 한 해가 되길 바라요',
  '하고 싶은 일 다 이루어져라',
  '올해도 우리 가족 모두 건강하자',
  '네가 있어서 참 든든하고 고마워',
  '밥 잘 먹고 잠 잘 자고 쑥쑥 크렴',
  '걱정은 줄고 기쁨은 늘어나길',
  '언제나 네 편이야, 새해도 힘내자',
];

/** 받는 사람들의 이름을 이어 쓴다. 많으면 뒤를 줄인다. */
export const listNames = (names: readonly string[]): string => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}명`);

/** 봉투에 넣을 덕담을 고르거나 적는다. */
export function blessingWriter(names: readonly string[], onGive: (text: string) => void, onClose: () => void): HTMLElement {
  const input = h('input', { type: 'text', class: 'handwriting', maxLength: BLESSING_LIMIT, enterKeyHint: 'done', value: blessings[0], attrs: { 'aria-label': '덕담', autocomplete: 'off' } });
  const give = () => {
    const text = input.value.trim();
    if (text) onGive(text);
    else input.focus();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) give();
  });
  const chips = blessings.map((text) => {
    const chip = h('button', { type: 'button', class: 'line', onclick: () => {
      input.value = text;
      mark();
    } }, text);
    return chip;
  });
  const mark = () => chips.forEach((chip) => chip.setAttribute('aria-pressed', String(chip.textContent === input.value)));
  input.addEventListener('input', mark);
  mark();
  const body = h('div', { class: 'blessing' }, h('p', { class: 'note top' }, `${listNames(names)} 님에게 전할 덕담`), h('div', { class: 'lines', attrs: { role: 'group', 'aria-label': '고를 수 있는 덕담' } }, ...chips), input);
  return sheet({ title: '새해 봉투', body, class: 'blessings', action: { label: '봉투 주기', run: give }, onClose });
}

export interface EnvelopeWords {
  name: string;
  tint: number;
  text: string;
}

/** 받은 봉투. 봉투를 누르면 한지 카드가 올라오면서 덕담이 보인다. */
export function envelopeCard({ name, tint, text }: EnvelopeWords, onOpen: () => void, onThanks: () => void, onClose: () => void): HTMLElement {
  const thanks = h('button', { type: 'button', class: 'primary', onclick: onThanks, hidden: true }, '고맙습니다');
  const words = h('p', { class: 'handwriting', attrs: { 'aria-live': 'polite' } });
  const open = () => {
    if (element.hasAttribute('data-open')) return;
    element.setAttribute('data-open', '');
    words.textContent = text;
    thanks.hidden = false;
    onOpen();
  };
  const envelope = h(
    'button',
    { type: 'button', class: 'envelope', onclick: open, attrs: { 'aria-label': `${name} 님이 준 봉투 열기` } },
    h('span', { class: 'card' }, words, h('small', {}, badge(name, tint), `${name} 님이`)),
    h('span', { class: 'pocket', attrs: { 'aria-hidden': 'true' } }, h('b', {}, '복'), h('i')),
    h('span', { class: 'flap', attrs: { 'aria-hidden': 'true' } }),
  );
  envelope.style.setProperty('--ribbon', colorOf(tint));
  const element = h(
    'div',
    { class: 'sheet gift', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': '새해 봉투' } },
    h('p', { class: 'gift-title' }, `${name} 님이 새해 봉투를 주었어요`),
    envelope,
    h('div', { class: 'sheet-actions' }, thanks, h('button', { type: 'button', class: 'round', onclick: onClose, attrs: { 'aria-label': '닫기' } }, icon('close'))),
  );
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onClose();
  });
  // 누르지 않아도 잠시 뒤에 스스로 열린다. 어린아이도 놓치지 않는다.
  window.setTimeout(open, 1800);
  return element;
}
