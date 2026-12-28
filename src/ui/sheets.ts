import { skyScenes, type SkyScene } from '../game/sun-clock';
import type { Letter } from '../net/messages';
import { LETTER_LIMIT, POUCHES, WISH_LIMIT } from '../net/validate';
import { h, hasKeyboard, icon } from './dom';

interface SheetOptions {
  title: string;
  body: HTMLElement;
  class?: string;
  /** 아래쪽 버튼. 없으면 닫기만 표시한다. */
  action?: { label: string; run: () => void };
  onClose: () => void;
}

/** 위쪽에서 해가 떠오르는 한지 한 장 */
export function sheet({ title, body, action, onClose, class: name = '' }: SheetOptions): HTMLElement {
  const element = h(
    'div',
    { class: `sheet ${name}`.trim(), attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } },
    h('div', { class: 'paper' }, h('h2', {}, title), body),
    h(
      'div',
      { class: 'sheet-actions' },
      action && h('button', { type: 'button', class: 'primary', onclick: action.run }, action.label),
      h('button', { type: 'button', class: 'round', onclick: onClose, attrs: { 'aria-label': '닫기' } }, icon('close')),
    ),
  );
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onClose();
  });
  return element;
}

interface ReaderOptions {
  name: string;
  letters: readonly Letter[];
  /** 처음에 펼칠 편지의 순서 */
  start: number;
  onShow: (letter: Letter) => void;
  onReply: () => void;
  onClose: () => void;
}

/** 받은 편지를 펼친다. 두 통 이상이면 아래쪽에서 앞뒤로 넘긴다. */
export function letterReader({ name, letters, start, onShow, onReply, onClose }: ReaderOptions): HTMLElement {
  const text = h('p', { class: 'handwriting', tabIndex: 0, attrs: { 'aria-live': 'polite' } });
  const count = h('span');
  const turn = (step: number, label: string, name: 'back' | 'next') => h('button', { type: 'button', onclick: () => show(at + step), attrs: { 'aria-label': label } }, icon(name));
  const previous = turn(-1, '이전 편지', 'back');
  const next = turn(1, '다음 편지', 'next');
  let at = start;
  const show = (index: number) => {
    at = index;
    text.textContent = letters[at].text;
    text.scrollTop = 0;
    count.textContent = `${at + 1} / ${letters.length}`;
    previous.disabled = at === 0;
    next.disabled = at === letters.length - 1;
    onShow(letters[at]);
  };
  show(start);
  const body = h('div', { class: 'letter' }, text, letters.length > 1 && h('div', { class: 'pager' }, previous, count, next));
  return sheet({ title: `${name}에게서 온 편지`, body, action: { label: '답장 쓰기', run: onReply }, onClose });
}

/** onClose에는 쓰던 글을 넘겨서 다시 열었을 때 이어 쓸 수 있게 한다. */
export function letterWriter(name: string, draft: string, onSend: (text: string) => void, onClose: (draft: string) => void): HTMLElement {
  const input = h('textarea', { class: 'handwriting', maxLength: LETTER_LIMIT, value: draft, placeholder: '올해 함께하고 싶은 일을 적어 보세요', attrs: { 'aria-label': '편지 내용' } });
  const send = () => {
    const text = input.value.trim();
    if (text) onSend(text);
    else input.focus();
  };
  return sheet({ title: `${name}에게 쓰는 편지`, body: input, action: { label: '우체통에 넣기', run: send }, onClose: () => onClose(input.value) });
}

export function wishWriter(onRelease: (wish: string) => void, onClose: () => void): HTMLElement {
  const input = h('input', { type: 'text', class: 'handwriting wish', maxLength: WISH_LIMIT, enterKeyHint: 'done', placeholder: '새해 소원을 적어 보세요', attrs: { 'aria-label': '소원', autocomplete: 'off' } });
  const release = () => {
    const wish = input.value.trim();
    if (wish) onRelease(wish);
    else input.focus();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) release();
  });
  return sheet({ title: '소원 등불', body: input, action: { label: '등불 띄우기', run: release }, onClose });
}

export function pouchReader(animal: string, text: string, found: number, onClose: () => void): HTMLElement {
  const body = h('div', { class: 'pouch-note' }, h('p', { class: 'handwriting' }, text), h('small', {}, `찾은 복주머니 ${found} / ${POUCHES}`));
  return sheet({ title: `${animal}띠 복주머니`, body, action: { label: '고이 간직하기', run: onClose }, onClose });
}

/** 찾은 복주머니를 다시 열어 보는 창. 아직 찾지 못한 것은 이름을 가린다. */
export function pouchList(animals: readonly string[], isFound: (index: number) => boolean, onRead: (index: number) => void, onClose: () => void): HTMLElement {
  const found = animals.filter((_, i) => isFound(i)).length;
  const items = animals.map((animal, i) =>
    h('li', {}, h('button', { type: 'button', disabled: !isFound(i), onclick: () => onRead(i), attrs: { 'aria-label': isFound(i) ? `${animal}띠 복주머니 다시 읽기` : '아직 찾지 못한 복주머니' } }, icon('pouch'), h('span', {}, isFound(i) ? animal : '?'))),
  );
  const note = found === animals.length ? '모두 찾았어요. 새해 복이 가득 찼어요.' : '길가와 언덕, 마을 곳곳에 숨어 있어요.';
  return sheet({ title: `복주머니 ${found} / ${animals.length}`, body: h('div', {}, h('ul', { class: 'pouch-list' }, ...items), h('p', { class: 'note' }, note)), onClose });
}

/** 하늘의 시간을 고른다. 두 사람의 하늘이 함께 바뀐다. */
export function skySheet(held: boolean, onPick: (scene: SkyScene) => void, onHold: (held: boolean) => void, onClose: () => void): HTMLElement {
  const entries = Object.entries(skyScenes) as [SkyScene, (typeof skyScenes)[SkyScene]][];
  const scenes = entries.map(([scene, { label }]) =>
    h(
      'button',
      {
        type: 'button',
        class: `sky sky-${scene}`,
        onclick: () => {
          onPick(scene);
          onClose();
        },
      },
      h('i', { attrs: { 'aria-hidden': 'true' } }),
      label,
    ),
  );
  const hold = h('input', { type: 'checkbox', checked: !held, onchange: () => onHold(!hold.checked) });
  return sheet({
    title: '하늘 시간',
    body: h('div', {}, h('div', { class: 'skies' }, ...scenes), h('label', { class: 'check' }, hold, h('span', {}, '시간이 흐르게 하기')), h('p', { class: 'note' }, '두 사람의 하늘이 함께 바뀌어요.')),
    onClose,
  });
}

/** 조작 방법. 지금 쓰는 기기에 맞는 것만 보여 준다. */
export function helpSheet(onClose: () => void): HTMLElement {
  const rows: [string, string][] = hasKeyboard()
    ? [
        ['WASD, 방향키', '걷기, 운전하기'],
        ['Shift', '달리기'],
        ['마우스 끌기', '둘러보기'],
        ['E', '가까이 있는 버튼 누르기'],
        ['Q', '그만두기, 내리기'],
        ['Space', '차의 손 브레이크'],
        ['H, L, R', '경적, 전조등, 라디오'],
        ['V', '차 안에서 보기'],
        ['M', '지도'],
      ]
    : [
        ['왼쪽 아래 끌기', '걷기. 끝까지 밀면 달려요'],
        ['오른쪽 끌기', '둘러보기'],
        ['금색 버튼', '가까이 있는 것과 놀기'],
        ['운전할 때', '조이스틱을 위로 밀면 출발, 아래로 당기면 멈춤'],
        ['자동 버튼', '해안도로를 알아서 달려요'],
      ];
  const list = h('dl', { class: 'keys' }, ...rows.flatMap(([key, what]) => [h('dt', {}, key), h('dd', {}, what)]));
  return sheet({ title: '조작 방법', body: list, onClose });
}
