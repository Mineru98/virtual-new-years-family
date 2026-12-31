import { clockText, EVENT, TOLLS } from '../game/new-year';
import { h, icon } from './dom';

/** 붉은 해를 등지고 선 양. 새해 행사의 표지 그림이다. */
const picture = `<svg viewBox="0 0 220 190" aria-hidden="true">
<g fill="none" stroke="#ffcf6b" stroke-width="3" stroke-linecap="round">${Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  const [near, far] = i % 2 ? [82, 90] : [82, 96];
  return `<path d="M${(110 + Math.cos(a) * near).toFixed(1)} ${(96 + Math.sin(a) * near).toFixed(1)}L${(110 + Math.cos(a) * far).toFixed(1)} ${(96 + Math.sin(a) * far).toFixed(1)}"/>`;
}).join('')}</g>
<circle cx="110" cy="96" r="74" fill="#ffb74f"/><circle cx="110" cy="96" r="66" fill="#ffd27c"/>
<g fill="#8e1420"><rect x="76" y="126" width="9" height="28" rx="4"/><rect x="94" y="128" width="9" height="28" rx="4"/><rect x="120" y="128" width="9" height="28" rx="4"/><rect x="136" y="126" width="9" height="28" rx="4"/></g>
<g fill="#d8293a">${[[72, 98, 18], [84, 82, 18], [104, 76, 19], [124, 80, 18], [140, 94, 18], [140, 114, 17], [122, 124, 18], [100, 126, 18], [80, 118, 18]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}<rect x="76" y="82" width="62" height="42"/></g>
<g fill="none" stroke="#ff8a7a" stroke-width="3" stroke-linecap="round"><path d="M78 96a8 8 0 1 1 8 8M104 90a8 8 0 1 1 8 8M92 116a7 7 0 1 1 7 7"/></g>
<path d="M139 62c-16-8-26 10-14 18 9 5 16-7 8-11M169 62c16-8 26 10 14 18-9 5-16-7-8-11" fill="none" stroke="#a8651a" stroke-width="9" stroke-linecap="round"/><path d="M139 62c-16-8-26 10-14 18 9 5 16-7 8-11M169 62c16-8 26 10 14 18-9 5-16-7-8-11" fill="none" stroke="#ffe08a" stroke-width="5.4" stroke-linecap="round"/>
<path d="M134 72c0-12 9-19 20-19s20 7 20 19c0 15-9 28-20 28s-20-13-20-28z" fill="#ffe9d2"/>
<circle cx="154" cy="53" r="8" fill="#d8293a"/><circle cx="145" cy="55" r="6" fill="#d8293a"/><circle cx="163" cy="55" r="6" fill="#d8293a"/>
<path d="M145 75q3-4 6 0M157 75q3-4 6 0" fill="none" stroke="#4a1220" stroke-width="2.4" stroke-linecap="round"/>
<path d="M151 87h6l-3 3zM154 90v2m-4 1q4 3 8 0" fill="none" stroke="#a8323e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="142" cy="83" r="3.4" fill="#ff9a92"/><circle cx="166" cy="83" r="3.4" fill="#ff9a92"/></svg>`;

const program = ['드론이 밤하늘에서 세는 카운트다운', '서른세 번 울리는 커다란 새해 종', '붉은 양 드론쇼와 불꽃놀이', '다 함께 찍는 단체 사진'];

export interface Invitation {
  lead: string;
  /** 광장으로 가는 버튼과, 지금 방에 그대로 있는 버튼 */
  go: string;
  stay: string;
  onGo: () => void;
  onStay: () => void;
}

/** 새해 카운트다운 행사의 화면: 대문 광고를 겸한 초대장, 남은 시간, 단체 사진의 작은 그림 */
export class GalaView {
  private poster: { element: HTMLElement; clock: HTMLElement } | null = null;
  private readonly time = h('b', {});
  private readonly label = h('span', {});
  private readonly crowd = h('span', { class: 'gala-crowd' });
  private readonly turn = h('button', { type: 'button', class: 'gala-turn', hidden: true });
  private readonly pill = h('div', { class: 'gala-pill', hidden: true }, h('p', {}, this.label, this.time, this.crowd), this.turn);
  private readonly flash = h('div', { class: 'flash', attrs: { 'aria-hidden': 'true' } });
  private shown = '';
  private card: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement) {
    root.append(this.pill, this.flash);
  }

  /** 광장으로 부르는 초대장. 가족끼리 있고 싶은 사람은 지금 방에 그대로 있을 수 있다. */
  openPoster({ lead, go, stay, onGo, onStay }: Invitation): void {
    if (this.poster) return;
    const clock = h('p', { class: 'gala-clock', attrs: { role: 'timer', 'aria-label': '새해까지 남은 시간' } });
    const art = h('div', { class: 'gala-art' });
    art.innerHTML = picture;
    const choose = (then: () => void) => () => {
      this.closePoster();
      then();
    };
    const element = h(
      'section',
      { class: 'gala-poster', tabIndex: -1, attrs: { role: 'dialog', 'aria-label': '새해 카운트다운 초대장' } },
      h(
        'div',
        { class: 'gala-sheet' },
        h('p', { class: 'gala-year' }, '2027 정미년 초대장'),
        art,
        h('div', { class: 'gala-text' }, h('h2', {}, '붉은 양의 해', h('br'), '새해 카운트다운'), clock, h('p', { class: 'gala-lead' }, lead), h('ul', {}, ...program.map((line) => h('li', {}, line)))),
        h('div', { class: 'gala-actions' }, h('button', { type: 'button', class: 'primary', onclick: choose(onGo) }, go), h('button', { type: 'button', class: 'secondary', onclick: choose(onStay) }, stay)),
      ),
    );
    this.poster = { element, clock };
    this.root.append(element);
    element.focus({ preventScroll: true });
  }

  /** 마음을 바꿀 수 있는 작은 버튼. null이면 숨긴다. */
  setTurn(label: string | null, act: () => void = () => {}): void {
    this.turn.hidden = label === null;
    this.turn.textContent = label ?? '';
    this.turn.onclick = act;
  }

  get posterOpen(): boolean {
    return this.poster !== null;
  }

  closePoster(): void {
    const element = this.poster?.element;
    this.poster = null;
    if (!element) return;
    element.dataset.gone = '';
    window.setTimeout(() => element.remove(), 420);
  }

  /** 초대장에 적힌 남은 시간을 바꾼다. */
  tick(now: number): void {
    if (this.poster) this.poster.clock.textContent = now < 0 ? clockText(-now) : '새해!';
  }

  /** 방 안의 화면에 남은 시간을 보여 준다. now는 새해 0시를 0으로 하는 시각(초), people은 광장에 함께 있는 사람의 수이다. */
  tell(now: number, people: number | null): void {
    this.tick(now);
    const before = now < 0;
    const tolled = before ? 0 : Math.min(TOLLS, Math.floor(now / EVENT.toll) + 1);
    const [label, time] = before ? ['새해까지', clockText(-now)] : tolled < TOLLS ? ['새해 종', `${tolled}번`] : ['붉은 양의 해', '2027'];
    const crowd = people !== null && people > 1 ? `함께 ${people}명` : '';
    const text = `${label}${time}${crowd}`;
    this.pill.hidden = false;
    if (text === this.shown) return;
    this.shown = text;
    this.label.textContent = label;
    this.time.textContent = time;
    this.crowd.textContent = crowd;
    this.crowd.hidden = crowd === '';
  }

  hide(): void {
    this.pill.hidden = true;
    this.shown = '';
    this.closePoster();
  }

  /** 새해가 되는 순간처럼 큰 글을 잠시 보여 준다. */
  title(text: string, sub: string): void {
    const element = h('div', { class: 'gala-title', attrs: { role: 'status' } }, h('strong', {}, text), h('span', {}, sub));
    this.root.append(element);
    window.setTimeout(() => element.remove(), 8000);
  }

  blink(): void {
    this.flash.classList.remove('on');
    void this.flash.offsetWidth;
    this.flash.classList.add('on');
  }

  /** 막 찍힌 단체 사진을 작게 보여 준다. 누르면 크게 보고 저장할 수 있다. 쇼를 가리지 않게 구석에 둔다. */
  showCard(image: Blob, onOpen: () => void): void {
    this.card?.remove();
    const url = URL.createObjectURL(image);
    const drop = () => {
      URL.revokeObjectURL(url);
      card.remove();
      if (this.card === card) this.card = null;
    };
    const card = h(
      'div',
      { class: 'gala-card' },
      h('button', { type: 'button', class: 'gala-open', onclick: () => {
        drop();
        onOpen();
      } }, h('img', { src: url, alt: '새해 단체 사진' }), h('span', {}, '단체 사진 저장')),
      h('button', { type: 'button', class: 'gala-close', onclick: drop, attrs: { 'aria-label': '사진 닫기' } }, icon('close')),
    );
    this.card = card;
    this.root.append(card);
  }
}
