import { figureLabels, type FigureId } from '../player/family';
import { h } from './dom';
import { LooksPicker, type Look } from './looks';
import { badge } from './people';
import { sheet } from './sheets';

export interface FamilyEntry {
  id: string;
  name: string;
  figure: FigureId;
  tint: number;
  away: boolean;
  /** 지금 있는 곳이나 하고 있는 일 */
  where: string;
  /** 그 사람에게 가는 버튼의 이름. 갈 수 없으면 null이다. */
  go: string | null;
}

export interface FamilySheetOptions {
  /** 첫 번째가 나이다. */
  read: () => readonly FamilyEntry[];
  limit: number;
  onGo: (id: string) => void;
  onLook: () => void;
  onInvite: () => void;
  onClose: () => void;
}

const REFRESH_MS = 700;

/** 가족 목록. 누가 어디에 있는지 보고 옆으로 바로 갈 수 있다. */
export function familySheet({ read, limit, onGo, onLook, onInvite, onClose }: FamilySheetOptions): HTMLElement {
  const list = h('ul', { class: 'people' });
  const note = h('p', { class: 'note' });
  let shown = '';
  let timer = 0;
  const close = () => {
    window.clearInterval(timer);
    onClose();
  };
  const leaveTo = (run: () => void) => () => {
    close();
    run();
  };
  const draw = () => {
    const people = read();
    const key = JSON.stringify(people);
    if (key === shown) return;
    shown = key;
    // 목록을 새로 만들어도 누르려던 버튼의 초점을 잃지 않게 한다.
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    list.replaceChildren(
      ...people.map(({ id, name, figure, tint, away, where, go }, i) => {
        const mine = i === 0;
        const action = mine ? '모습 바꾸기' : go;
        const button = action && h('button', { type: 'button', class: 'chip', onclick: leaveTo(mine ? onLook : () => onGo(id)), attrs: { 'aria-label': mine ? action : `${name} 님 ${action}` } }, action);
        if (button) button.dataset.id = id;
        return h('li', {}, badge(name, tint, away), h('span', {}, h('b', {}, mine ? `${name} (나)` : name), h('small', {}, `${figureLabels[figure]}, ${where}`)), button);
      }),
    );
    if (focused) list.querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    note.textContent = people.length === 1 ? '초대 링크를 보내면 가족이 이 바닷가로 바로 들어와요.' : people.length < limit ? `${limit}명까지 함께할 수 있어요.` : '여덟 자리가 모두 찼어요.';
  };
  draw();
  timer = window.setInterval(draw, REFRESH_MS);
  return sheet({ title: '우리 가족', class: 'family-sheet', body: h('div', {}, list, note), action: { label: '가족 부르기', run: onInvite }, onClose: close });
}

/** 놀다가 모습과 색을 바꾼다. 고르는 대로 바로 바뀐다. */
export function lookSheet(look: Look, taken: () => ReadonlyMap<number, string>, onPick: (look: Look) => void, onClose: () => void): HTMLElement {
  const picker = new LooksPicker(look, onPick);
  picker.setTaken(taken());
  const timer = window.setInterval(() => picker.setTaken(taken()), REFRESH_MS);
  const close = () => {
    window.clearInterval(timer);
    onClose();
  };
  return sheet({ title: '모습 바꾸기', class: 'look-sheet', body: picker.element, action: { label: '좋아요', run: close }, onClose: close });
}
