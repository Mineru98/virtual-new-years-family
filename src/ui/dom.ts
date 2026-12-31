type Child = Node | string | null | undefined | false;

type Props<T> = Partial<Omit<T, 'style' | 'children'>> & {
  class?: string;
  /** aria-*, data-* 같은 속성 */
  attrs?: Record<string, string>;
};

/** 요소를 만들고 자식을 붙인다. 문자열은 항상 텍스트로만 들어간다. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  const { class: className, attrs, ...rest } = props;
  if (className) element.className = className;
  for (const [name, value] of Object.entries(attrs ?? {})) element.setAttribute(name, value);
  Object.assign(element, rest);
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

/** 기기에서 동작 줄이기를 켰는지 확인한다. */
export const prefersReducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 마우스와 키보드를 쓰는 기기인지 확인한다. */
export const hasKeyboard = (): boolean => matchMedia('(hover: hover) and (pointer: fine)').matches;

const paths = {
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  next: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  menu: '<path d="M5 7.5h14M5 12h14M5 16.5h9"/>',
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  letter: '<path d="M3.5 6.5h17v11h-17z"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
  wish: '<path d="M3.5 5.5c5 2.2 12 2.2 17 0"/><path d="M7 7v11.5h10V7"/><path d="M10 11.5h4M10 14.8h4"/>',
  sound: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  map: '<path d="m4 6.5 5-2 6 2 5-2v13l-5 2-6-2-5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
  view: '<path d="M3 17.5 8.5 10l4 5 2.5-3 6 5.5z"/><circle cx="16.5" cy="7" r="2"/>',
  model: '<path d="m12 3.5 7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="m4.5 7.7 7.5 4.3 7.5-4.3M12 12v8.5"/>',
  sun: '<path d="M3 17h18M7 17a5 5 0 0 1 10 0M12 5.5V8M5.2 9.2l1.6 1.6M18.8 9.2l-1.6 1.6"/>',
  car: '<path d="M4 16v-3.5l2-1 2-4.5h7l3 4.5 2.5 1V16z"/><circle cx="8" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>',
  pouch: '<path d="M9 8.5C5.5 11 4.5 13.5 4.5 15.5c0 2.8 3 4 7.5 4s7.5-1.2 7.5-4c0-2-1-4.5-4.5-7z"/><path d="M8 8.5h8M9 8.5 7.5 5c1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0L15 8.5"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.8M12 16.5h.01"/>',
  wave: '<path d="M8 12.5V6.8a1.3 1.3 0 0 1 2.6 0V11m0-5.7a1.3 1.3 0 0 1 2.6 0V11m0-4.7a1.3 1.3 0 0 1 2.6 0v6.7c0 4-2 6.5-5 6.5-2.5 0-3.7-1.3-5-3.8l-1.4-2.8c-.7-1.4 1.1-2.4 2-1.2z"/><path d="M18.5 5a5 5 0 0 1 1.8 3.5"/>',
  cheer: '<circle cx="12" cy="8.5" r="2.5"/><path d="M12 11v5m0 0-2.5 4.5M12 16l2.5 4.5M12 12.5 6 5m6 7.5L18 5"/>',
  hold: '<path d="M3.5 9.5 8 6.5l4 2 4-2 4.5 3M5 11.5l5.4 5.4c1 1 2.2 1 3.2 0L19 11.5"/><path d="m12 8.5-3 3c1.3 1.3 2.7 1 4-.3l3.5 3.3"/>',
  heart: '<path d="M12 19.5C6.5 15.5 4 12.6 4 9.3A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 8 1.8c0 3.3-2.5 6.2-8 10.2z"/>',
  point: '<path d="M4 12h13M12.5 7.5 17 12l-4.5 4.5"/><circle cx="20" cy="12" r="0.8"/>',
  smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 13.5a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  horn: '<path d="M4 10v4h3l8 4.5v-13L7 10z"/><path d="M18 9.5a4 4 0 0 1 0 5"/>',
  lamp: '<path d="M4 7.5c5 0 8 1.5 8 4.5s-3 4.5-8 4.5z"/><path d="M15 8.5l5-1M15.5 12H21M15 15.5l5 1"/>',
  radio: '<path d="M4 9.5h16v10H4z"/><circle cx="9" cy="14.5" r="2.5"/><path d="M14.5 13h3M14.5 16h3M7 9.5 16.5 5"/>',
  eye: '<path d="M3 12c2.5-4 5.5-6 9-6s6.5 2 9 6c-2.5 4-5.5 6-9 6s-6.5-2-9-6z"/><circle cx="12" cy="12" r="2.6"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M3.8 11h6.3M13.9 11h6.3M12 14v6.5"/>',
  swap: '<path d="M4 9h14l-3.5-3.5M20 15H6l3.5 3.5"/>',
  pull: '<path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M6 19.5h12"/>',
  release: '<path d="M12 19.5v-11M7.5 13 12 8.5 16.5 13M6 4.5h12"/>',
  push: '<path d="M5 5c0 8 3 12 7 12s7-4 7-12"/><path d="m9 13.5 3 3.5 3-3.5"/>',
  spark: '<path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
  family: '<circle cx="8.5" cy="8.5" r="2.8"/><circle cx="16.3" cy="10" r="2.2"/><path d="M3 18.5c0-3.4 2.3-5.5 5.5-5.5s5.5 2.1 5.5 5.5M16 14.5c2.8 0 4.8 1.4 5 4"/>',
  invite: '<circle cx="9.5" cy="8" r="3.2"/><path d="M3.5 19c0-3.8 2.5-6 6-6s6 2.2 6 6M18.5 7v6M15.5 10h6"/>',
  bus: '<path d="M3.5 7.5h17v9.5h-17zM3.5 12.5h17M9 7.5v5M14.5 7.5v5"/><circle cx="7.5" cy="17.5" r="1.7"/><circle cx="16.5" cy="17.5" r="1.7"/>',
  wheel: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M3.8 11h6.3M13.9 11h6.3M12 14v6.5"/>',
  text: '<path d="m3.5 18 5-12 5 12M5.3 14h6.4M15 18l3-7.5 3 7.5M16 15.7h4"/>',
  bow: '<circle cx="16.5" cy="10" r="2.3"/><path d="M14.5 11.5 8 12.5l-3.5 5M8 12.5l4 5h7M3.5 20h17"/>',
  dance: '<circle cx="12" cy="6" r="2.3"/><path d="M12 8.5v5.5M12 14l-3.5 5.5M12 14l3.5 5.5M12 10.5 7 8.5 5 11M12 10.5l5-1.5 2-3"/>',
  walk: '<circle cx="12.5" cy="5.5" r="2.2"/><path d="M12.5 8 11 14l3.5 6M11 14l-3.5 5.5M12 9.5 8 12M12.2 9.5l3.8 3"/>',
  gift: '<path d="M4.5 6.5h15v12h-15z"/><path d="m4.5 7 7.5 5.5L19.5 7"/><circle cx="12" cy="13.2" r="1.8"/>',
  dice: '<path d="M7 4v16M11 4v16M15.5 4.5l3.5 15M5.5 8H8.5M9.5 15h3"/>',
  jump: '<circle cx="13" cy="4.6" r="2"/><path d="M5.5 8.5 11 9l1.5 4.5 3.5 1-1 4M11 9l5-1.5L19 5M12.5 13.5 9 15l-3-1.5M7 21h10"/>',
  up: '<path d="m6 14.5 6-6 6 6"/>',
  down: '<path d="m6 9.5 6 6 6-6"/>',
  arrow: '<path d="M12 4.5 17.5 19 12 15.5 6.5 19z"/>',
} as const;

export type IconName = keyof typeof paths;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.innerHTML = paths[name];
  return svg;
}
