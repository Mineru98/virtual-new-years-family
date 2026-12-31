import type { Wish } from '../net/messages';
import { PAPER_LIMIT } from '../net/validate';
import { h } from './dom';
import { paperOf } from './people';
import { sheet } from './sheets';

interface PaperOptions {
  /** 지금 걸려 있는 소원지의 수 */
  count: number;
  tint: number;
  onHang: (text: string) => void;
  onRead: () => void;
  onClose: () => void;
}

/** 내 색의 소원지에 소원을 적는다. */
export function wishPaper({ count, tint, onHang, onRead, onClose }: PaperOptions): HTMLElement {
  const input = h('textarea', { class: 'handwriting wish-paper', maxLength: PAPER_LIMIT, enterKeyHint: 'done', placeholder: '새해 소원을 적어 보세요', attrs: { 'aria-label': '소원', autocomplete: 'off' } });
  input.style.background = paperOf(tint);
  const left = h('small', { attrs: { 'aria-live': 'off' } });
  const measure = () => {
    left.textContent = `${input.value.length} / ${PAPER_LIMIT}`;
  };
  const hang = () => {
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (text) onHang(text);
    else input.focus();
  };
  input.addEventListener('input', measure);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    hang();
  });
  measure();
  const read = count > 0 && h('button', { type: 'button', class: 'secondary', onclick: onRead }, `걸린 소원 ${count}개`);
  return sheet({ title: '소원 적기', body: h('div', { class: 'wish-writer' }, input, left), extra: read || undefined, action: { label: '소원나무에 걸기', run: hang }, onClose });
}

interface WishReaderOptions {
  /** 새로 건 것부터 */
  wishes: readonly Wish[];
  mine: (wish: Wish) => boolean;
  onTake: (wish: Wish) => void;
  onWrite: () => void;
  onClose: () => void;
}

/** 소원나무에 걸린 소원지를 모두 펼쳐 본다. 내가 건 것은 떼어 낼 수 있다. */
export function wishReader({ wishes, mine, onTake, onWrite, onClose }: WishReaderOptions): HTMLElement {
  const empty = h('p', { class: 'note', hidden: wishes.length > 0 }, '아직 걸린 소원이 없어요.');
  const list = h(
    'ul',
    { class: 'wish-list' },
    ...wishes.map((wish) => {
      const card = h('li', {}, h('p', {}, wish.text), h('small', {}, wish.name));
      card.style.background = paperOf(wish.tint);
      if (mine(wish)) {
        const take = () => {
          onTake(wish);
          card.remove();
          empty.hidden = list.children.length > 0;
        };
        card.append(h('button', { type: 'button', onclick: take, attrs: { 'aria-label': `'${wish.text}' 소원지 떼기` } }, '떼기'));
      }
      return card;
    }),
  );
  return sheet({ title: '가족의 소원', body: h('div', {}, list, empty), action: { label: '소원 적기', run: onWrite }, onClose });
}
