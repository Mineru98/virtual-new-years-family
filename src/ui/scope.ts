import { h, icon } from './dom';

/** 망원경의 둥근 시야. 가운데에 들어온 것의 이름을 보여 준다. */
export function scopeView(onClose: () => void): { element: HTMLElement; setName(name: string): void } {
  const label = h('p', { class: 'scope-name', attrs: { 'aria-live': 'polite' } });
  const element = h(
    'div',
    { class: 'scope', attrs: { role: 'dialog', 'aria-label': '망원경' } },
    h('div', { class: 'lens', attrs: { 'aria-hidden': 'true' } }),
    label,
    h('p', { class: 'scope-hint' }, '화면을 끌어서 먼바다를 둘러보세요'),
    h('button', { type: 'button', class: 'round leave', onclick: onClose, attrs: { 'aria-label': '망원경에서 눈 떼기' } }, icon('back')),
  );
  const onkeydown = ({ key }: KeyboardEvent) => {
    if (key !== 'Escape' || !element.isConnected) return;
    window.removeEventListener('keydown', onkeydown);
    onClose();
  };
  window.addEventListener('keydown', onkeydown);
  let shown = '';
  return {
    element,
    setName(name) {
      if (name === shown) return;
      shown = name;
      label.textContent = name;
      label.toggleAttribute('data-visible', name !== '');
    },
  };
}
