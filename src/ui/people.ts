import { tints } from '../player/family';
import { h } from './dom';

/** 색 위에 쓰는 글자가 잘 보이도록, 밝은 색에는 짙은 남색을 쓴다. */
const inks = tints.map(({ color }) => {
  const [r, g, b] = [1, 3, 5].map((at) => (parseInt(color.slice(at, at + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#1b1e3a' : '#fffaf0';
});

export const colorOf = (tint: number): string => tints[tint]?.color ?? tints[0].color;
const inkOf = (tint: number): string => inks[tint] ?? inks[0];

/** 이름의 첫 글자. 이모지처럼 여러 코드로 된 글자도 한 글자로 센다. */
const initial = (name: string): string => [...name.trim()][0] ?? '?';

/** 그 사람의 색으로 칠한 동그라미에 이름의 첫 글자를 쓴다. */
export function badge(name: string, tint: number, away = false): HTMLElement {
  const element = h('i', { class: 'badge', attrs: { 'aria-hidden': 'true' } }, initial(name));
  element.style.background = colorOf(tint);
  element.style.color = inkOf(tint);
  element.toggleAttribute('data-away', away);
  return element;
}

/** 그 사람이 쓴 소원지의 색. 글씨가 잘 보이도록 한지의 빛을 많이 섞는다. */
export const paperOf = (tint: number): string => {
  const color = colorOf(tint);
  const mix = [0xff, 0xf6, 0xe4].map((hanji, i) => Math.round(hanji * 0.66 + parseInt(color.slice(1 + i * 2, 3 + i * 2), 16) * 0.34));
  return `rgb(${mix.join(' ')})`;
};
