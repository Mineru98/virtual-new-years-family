import type { Action, Dial } from '../game/activity';
import type { GestureKind } from '../net/messages';
import type { StickView } from '../player/input';
import { CornerMap } from './corner-map';
import { DialView } from './dial';
import { h, hasKeyboard, icon, prefersReducedMotion, type IconName } from './dom';
import { FamilyRow } from './family-row';
import { badge } from './people';

export interface HudActions {
  onFamily: () => void;
  onInvite: () => void;
  onMap: () => void;
  onPhoto: () => void;
  onLetter: () => void;
  onWish: () => void;
  onTour: () => void;
  onModels: () => void;
  onSky: () => void;
  onCar: () => void;
  onPouches: () => void;
  onHelp: () => void;
  onMute: (muted: boolean) => void;
  onLarge: (large: boolean) => void;
  onGesture: (kind: GestureKind) => void;
  onJump: () => void;
  onGuideEnd: () => void;
}

/** 처음에 켜져 있는 설정 */
export interface HudSettings {
  muted: boolean;
  large: boolean;
}

/** 화면에서 누른 가족에게 할 수 있는 일 */
export interface Greeting {
  name: string;
  tint: number;
  actions: readonly Action[];
}

const QUIET_AFTER_MS = 4000;
const TOAST_MS = 3800;
const ASK_MS = 11000;
const HINT_MS = 7000;
const PLACE_MS = 3400;
const CAPTION_MS = 5200;
/** CSS의 .blackout이 어두워지는 시간과 같다. */
const BLINK_MS = 260;
const GREETING_MS = 7000;
/** 잇따라 들어온 사람을 한 번에 알리려고 기다리는 시간과, 다음 알림까지 두는 간격 */
const NEWS_WAIT_MS = 900;
const NEWS_GAP_MS = 600;
/** 행동 버튼과 화면 가장자리 사이에 남기는 간격(px) */
const PROMPT_MARGIN = 14;

const gestures: readonly [GestureKind, string, IconName][] = [
  ['wave', '인사', 'wave'],
  ['cheer', '만세', 'cheer'],
  ['heart', '하트', 'heart'],
  ['point', '저기 봐', 'point'],
  ['bow', '큰절', 'bow'],
  ['dance', '춤추기', 'dance'],
];

/** 버튼 하나와 그 버튼이 나타내는 행동 */
interface ActionButton {
  action: Action;
  element: HTMLButtonElement;
  label: HTMLElement;
  shown: string;
}

/** 돌아다닐 때의 화면. 평소에는 가족 줄과 작은 버튼 두 개만 보인다. */
export class HudView {
  readonly element: HTMLElement;
  /** 다른 화면에서도 보이도록 HUD 바깥에 따로 붙인다. */
  readonly overlay: HTMLElement;
  /** 가족의 이름표가 들어가는 곳 */
  readonly tags = h('div', { class: 'tags', attrs: { 'aria-hidden': 'true' } });
  readonly crew: FamilyRow;
  /** 다른 사람의 요청에 답하는 중이면 true */
  asking = false;

  private readonly prompt: HTMLButtonElement;
  private readonly promptText = h('span');
  private readonly side: HTMLButtonElement;
  private readonly stick: HTMLElement;
  private readonly knob = h('i');
  private readonly hint = h('p', { class: 'hint' }, hasKeyboard() ? 'WASD나 방향키로 걷고, 마우스를 끌어 둘러보세요' : '왼쪽 아래를 끌어서 걸어 보세요');
  private readonly menuToggle = h('button', { type: 'button', class: 'round', attrs: { 'aria-label': '메뉴', 'aria-expanded': 'false' } }, icon('menu'));
  private readonly menuItems: HTMLElement;
  private readonly pouches = h('small', {}, '0 / 12');
  private readonly cluster = h('div', { class: 'cluster', hidden: true });
  private readonly emotes: HTMLElement;
  /** 오른쪽 아래의 작은 지도 */
  readonly map: CornerMap;
  /** 탈것의 기어와 빠르기 */
  private readonly dial = new DialView();
  /** 걸어 다닐 때의 점프 단추 */
  private readonly jump: HTMLButtonElement;
  private readonly emoteList: HTMLElement;
  private readonly emoteToggle: HTMLButtonElement;
  private readonly place = h('p', { class: 'place', attrs: { 'aria-live': 'polite', 'data-visible': 'false' } });
  private readonly guide: HTMLButtonElement;
  private readonly guideArrow = h('i', {}, icon('arrow'));
  private readonly guideText = h('span');
  private readonly caption = h('p', { class: 'caption-line', attrs: { role: 'status', 'data-visible': 'false' } });
  private readonly offerText = h('span');
  private readonly offerButton = h('button', { type: 'button', class: 'offer', hidden: true, onclick: () => this.takeOffer() }, icon('view'), this.offerText);
  private readonly greeting = h('div', { class: 'greeting', hidden: true, attrs: { role: 'group' } });
  private readonly dark = h('div', { class: 'blackout', attrs: { 'aria-hidden': 'true' } });
  private readonly toast = h('p', { class: 'toast', attrs: { role: 'status', 'data-visible': 'false' } });
  private readonly count = h('p', { class: 'countdown', hidden: true, attrs: { 'aria-live': 'assertive' } });
  private buttons: ActionButton[] = [];
  private shownActions: readonly Action[] | null = null;
  private act: () => void = () => {};
  private sideAct: () => void = () => {};
  private hintTimer = 0;
  private promptLabel = '';
  private promptHalf = 0;
  private quietTimer = 0;
  private toastTimer = 0;
  private placeTimer = 0;
  private captionTimer = 0;
  private offerTimer = 0;
  private offerAct: () => void = () => {};
  private greetingTimer = 0;
  private readonly news: { what: string; names: string[] }[] = [];
  private newsTimer = 0;
  private toastUntil = 0;
  private dismissAsk: () => void = () => {};

  constructor(actions: HudActions, settings: HudSettings) {
    this.crew = new FamilyRow(actions);
    this.map = new CornerMap(actions.onMap);
    this.prompt = h('button', { type: 'button', class: 'prompt', hidden: true, onclick: () => this.act() }, hasKeyboard() && h('kbd', { attrs: { 'aria-hidden': 'true' } }, 'E'), this.promptText);
    this.side = h('button', { type: 'button', class: 'side', hidden: true, onclick: () => this.sideAct() });
    this.stick = h('div', { class: 'stick', hidden: true, attrs: { 'aria-hidden': 'true' } }, this.knob);
    this.menuItems = this.buildMenu(actions, settings);
    this.emoteList = h('div', { class: 'emote-list', hidden: true, attrs: { role: 'group', 'aria-label': '인사' } }, ...gestures.map(([kind, label, name]) => this.tool(label, name, () => this.pickGesture(kind, actions))));
    this.emoteToggle = h('button', { type: 'button', class: 'round', onclick: () => this.setEmotes(this.emoteList.hidden === true), attrs: { 'aria-label': '인사하기', 'aria-expanded': 'false' } }, icon('smile'));
    this.emotes = h('div', { class: 'emotes' }, this.emoteList, this.emoteToggle);
    this.jump = h('button', { type: 'button', class: 'tool jump', hidden: true, attrs: { 'aria-label': '점프하기' } }, h('i', {}, icon('jump')), h('span', { attrs: { 'aria-hidden': 'true' } }, '점프'));
    // 조이스틱을 잡은 채로 다른 엄지로 누르므로 손가락이 닿는 순간에 뛴다.
    this.jump.addEventListener('pointerdown', () => actions.onJump());
    this.jump.addEventListener('click', ({ detail }) => {
      if (detail === 0) actions.onJump();
    });
    this.jump.addEventListener('contextmenu', (event) => event.preventDefault());
    this.guide = h('button', { type: 'button', class: 'guide', hidden: true, onclick: actions.onGuideEnd, attrs: { 'aria-label': '길 안내 끝내기' } }, this.guideArrow, this.guideText);
    this.element = h(
      'div',
      { class: 'hud' },
      this.tags,
      this.crew.element,
      h('div', { class: 'menu', onkeydown: (event) => this.onMenuKey(event) }, this.menuToggle, this.menuItems),
      h('div', { class: 'tips' }, this.guide, this.offerButton),
      this.place,
      this.stick,
      this.hint,
      this.prompt,
      this.greeting,
      this.side,
      this.map.element,
      this.cluster,
      this.dial.element,
      this.jump,
      this.emotes,
    );
    this.menuToggle.onclick = () => this.setMenu(this.menuItems.hidden === true);
    this.overlay = h('div', { class: 'overlay' }, this.dark, this.count, this.caption, this.toast);
    window.addEventListener('pointerdown', () => this.wake(), { passive: true });
    this.wake();
  }

  private tool(label: string, name: IconName, run: () => void): HTMLButtonElement {
    return h('button', { type: 'button', class: 'tool', onclick: run }, h('i', {}, icon(name)), h('span', {}, label));
  }

  private pickGesture(kind: GestureKind, actions: HudActions): void {
    this.setEmotes(false);
    actions.onGesture(kind);
  }

  private setEmotes(open: boolean): void {
    this.emoteList.hidden = !open;
    this.emoteToggle.setAttribute('aria-expanded', String(open));
    this.emoteToggle.replaceChildren(icon(open ? 'close' : 'smile'));
  }

  private buildMenu(actions: HudActions, settings: HudSettings): HTMLElement {
    const item = (name: IconName, text: string, run: () => void, extra?: HTMLElement) =>
      h(
        'button',
        {
          type: 'button',
          class: 'item',
          onclick: () => {
            this.setMenu(false);
            run();
          },
        },
        icon(name),
        h('span', {}, text),
        extra,
      );
    /** 누를 때마다 켜고 끄는 항목. 지금 누르면 일어날 일을 이름으로 보여 준다. */
    const toggle = (on: boolean, faces: readonly [off: [IconName, string], on: [IconName, string]], change: (on: boolean) => void) => {
      let state = on;
      const show = () => {
        const [name, text] = faces[state ? 1 : 0];
        element.replaceChildren(icon(name), h('span', {}, text));
      };
      const element = item(faces[0][0], faces[0][1], () => {
        state = !state;
        show();
        change(state);
      });
      show();
      return element;
    };
    const sound = toggle(settings.muted, [['sound', '소리 끄기'], ['mute', '소리 켜기']], actions.onMute);
    const large = toggle(settings.large, [['text', '글자 크게'], ['text', '글자 원래대로']], actions.onLarge);
    return h(
      'div',
      { class: 'items', hidden: true },
      item('map', '지도', actions.onMap),
      item('car', '차 부르기', actions.onCar),
      item('camera', '사진 찍기', actions.onPhoto),
      item('sun', '하늘 시간', actions.onSky),
      item('view', '풍경 감상', actions.onTour),
      item('model', '모형 감상', actions.onModels),
      item('wish', '소원 적기', actions.onWish),
      item('letter', '편지 쓰기', actions.onLetter),
      item('pouch', '복주머니', actions.onPouches, this.pouches),
      large,
      sound,
      item('help', '조작 방법', actions.onHelp),
    );
  }

  private setMenu(open: boolean): void {
    this.menuItems.hidden = !open;
    this.menuToggle.setAttribute('aria-expanded', String(open));
    this.menuToggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴');
    this.menuToggle.replaceChildren(icon(open ? 'close' : 'menu'));
  }

  private onMenuKey({ key }: KeyboardEvent): void {
    if (key === 'Escape' && !this.menuItems.hidden) {
      this.setMenu(false);
      this.menuToggle.focus();
    }
  }

  /** 열려 있던 메뉴를 닫는다. 화면의 빈 곳을 눌렀을 때 부른다. */
  closeMenus(): void {
    if (!this.menuItems.hidden) this.setMenu(false);
    if (!this.emoteList.hidden) this.setEmotes(false);
    this.greet(null);
  }

  /** 가족을 누르면 그 사람 옆에 할 수 있는 일을 보여 준다. null이면 닫는다. */
  greet(greeting: Greeting | null, x = 0, y = 0): void {
    const { greeting: element } = this;
    window.clearTimeout(this.greetingTimer);
    element.hidden = greeting === null;
    if (!greeting) return;
    const { name, tint, actions } = greeting;
    element.setAttribute('aria-label', `${name} 님에게`);
    element.replaceChildren(
      h('p', {}, badge(name, tint), h('span', {}, name)),
      ...actions.map((action) => {
        const button = this.tool(action.short ?? action.label, action.icon, () => {
          this.greet(null);
          action.act(true);
        });
        button.setAttribute('aria-label', `${name} 님에게 ${action.label}`);
        return button;
      }),
    );
    const { offsetWidth: width, offsetHeight: height } = element;
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, x - width / 2));
    const top = Math.max(76, Math.min(window.innerHeight - height - 90, y));
    element.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    this.greetingTimer = window.setTimeout(() => this.greet(null), GREETING_MS);
  }

  /** 한 번 누르면 되는 제안. 화면 위쪽에 잠시 보인다. seconds가 없으면 누르거나 null을 줄 때까지 남아 있다. */
  offer(label: string | null, act: () => void = () => {}, seconds = 0): void {
    window.clearTimeout(this.offerTimer);
    this.offerAct = act;
    this.offerButton.hidden = label === null;
    if (label !== null && label !== this.offerText.textContent) this.offerText.textContent = label;
    if (label !== null && seconds > 0) this.offerTimer = window.setTimeout(() => (this.offerButton.hidden = true), seconds * 1000);
  }

  private takeOffer(): void {
    this.offerButton.hidden = true;
    window.clearTimeout(this.offerTimer);
    this.offerAct();
  }

  /** 화면을 잠깐 어둡게 했다가 밝힌다. 먼 곳으로 바로 옮길 때 눈을 감았다 뜨는 것처럼 보인다. */
  blink(run: () => void): void {
    if (prefersReducedMotion()) {
      run();
      return;
    }
    this.dark.toggleAttribute('data-on', true);
    window.setTimeout(() => {
      run();
      window.setTimeout(() => this.dark.toggleAttribute('data-on', false), 120);
    }, BLINK_MS);
  }

  /** 큰 볼거리가 시작될 때 화면 위쪽에 천천히 떠오르는 한 줄 */
  showCaption(text: string): void {
    this.caption.textContent = text;
    this.caption.dataset.visible = 'true';
    window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => (this.caption.dataset.visible = 'false'), CAPTION_MS);
  }

  setPouches(found: number, total: number): void {
    this.pouches.textContent = `${found} / ${total}`;
  }

  setStick(stick: StickView): void {
    this.stick.hidden = !stick.active;
    if (!stick.active) return;
    this.hideHint();
    this.stick.style.transform = `translate(${stick.x}px, ${stick.y}px)`;
    this.knob.style.transform = `translate(${stick.dx}px, ${stick.dy}px)`;
  }

  /** 들어온 직후에 걷는 방법을 알려 준다. */
  showHint(): void {
    this.hintTimer = window.setTimeout(() => this.hideHint(), HINT_MS);
  }

  /** 걷는 방법을 알려 주는 중이면 true */
  get hinting(): boolean {
    return !this.hint.hidden;
  }

  hideHint(): void {
    window.clearTimeout(this.hintTimer);
    this.hint.hidden = true;
  }

  /** 가까이 있는 대상 옆에 행동 버튼을 띄운다. label이 null이면 숨긴다. */
  setPrompt(label: string | null, act: () => void = () => {}): void {
    this.act = act;
    if (label === (this.prompt.hidden ? null : this.promptLabel)) return;
    this.promptLabel = label ?? '';
    this.promptText.textContent = this.promptLabel;
    this.prompt.hidden = label === null;
    this.promptHalf = this.prompt.offsetWidth / 2;
  }

  movePrompt(x: number, y: number): void {
    const edge = this.promptHalf + PROMPT_MARGIN;
    const level = Math.max(130, Math.min(window.innerHeight - 120, y));
    // 오른쪽 아래에서는 작은 지도와 인사 버튼을 가리지 않는 데까지만 간다.
    const { offsetWidth: map } = this.map.element;
    const right = level > window.innerHeight - map - 110 ? map + 24 : 0;
    const inside = Math.max(edge, Math.min(window.innerWidth - right - edge, x));
    this.prompt.style.transform = `translate(${Math.round(inside)}px, ${Math.round(level)}px) translate(-50%, -50%)`;
  }

  /** 화면 아래 가운데의 보조 버튼. 하던 일을 그만두거나, 가까이 있는 다른 행동을 보여 준다. */
  setSide(label: string | null, act: () => void = () => {}): void {
    this.sideAct = act;
    if (label === (this.side.hidden ? null : this.side.textContent)) return;
    this.side.hidden = label === null;
    this.side.textContent = label;
    if (label !== null) this.hideHint();
  }

  pressPrompt(): void {
    if (!this.prompt.hidden) this.act();
  }

  pressSide(): void {
    if (!this.side.hidden) this.sideAct();
  }

  /** 탈것에 탄 동안의 계기판. 타고 있지 않으면 null이다. */
  setDial(dial: Dial | null): void {
    this.dial.set(dial);
    this.element.toggleAttribute('data-dial', dial !== null);
  }

  /** 서 있을 때만 점프 단추를 보인다. 탈것에서는 놀이 버튼에 함께 있다. */
  setJump(visible: boolean): void {
    if (this.jump.hidden === visible) this.jump.hidden = !visible;
  }

  /** 지금 하는 놀이의 버튼들. 같은 배열이면 켜짐 표시와 이름만 바꾼다. */
  setActions(actions: readonly Action[] | null): void {
    if (actions !== this.shownActions) {
      this.shownActions = actions;
      this.buttons = (actions ?? []).map((action) => this.actionButton(action));
      this.cluster.replaceChildren(...this.buttons.map(({ element }) => element));
      this.cluster.hidden = this.buttons.length === 0;
      this.emotes.hidden = this.buttons.length > 0;
      this.element.toggleAttribute('data-busy', this.buttons.length > 0);
      this.setEmotes(false);
    }
    for (const button of this.buttons) {
      const { action, element, label } = button;
      const key = `${action.label}${action.pressed ?? ''}`;
      if (key === button.shown) continue;
      button.shown = key;
      element.setAttribute('aria-label', action.label);
      label.textContent = action.short ?? action.label;
      if (action.pressed !== undefined) element.setAttribute('aria-pressed', String(action.pressed));
    }
  }

  private actionButton(action: Action): ActionButton {
    const label = h('span', { attrs: { 'aria-hidden': 'true' } });
    const element = h('button', { type: 'button', class: 'tool' }, h('i', {}, icon(action.icon)), label);
    if (!action.hold) element.onclick = () => action.act(true);
    else {
      let down = false;
      const set = (next: boolean) => {
        if (next === down) return;
        down = next;
        element.toggleAttribute('data-down', next);
        action.act(next);
      };
      element.addEventListener('pointerdown', (event) => {
        element.setPointerCapture?.(event.pointerId);
        set(true);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'] as const) element.addEventListener(type, () => set(false));
      element.addEventListener('keydown', ({ key, repeat }) => {
        if (!repeat && (key === ' ' || key === 'Enter')) set(true);
      });
      element.addEventListener('keyup', () => set(false));
      element.addEventListener('contextmenu', (event) => event.preventDefault());
    }
    return { action, element, label, shown: '' };
  }

  /** 새로운 구역에 들어서면 이름이 잠깐 떠오른다. */
  showPlace(name: string): void {
    this.place.textContent = name;
    this.place.dataset.visible = 'true';
    window.clearTimeout(this.placeTimer);
    this.placeTimer = window.setTimeout(() => (this.place.dataset.visible = 'false'), PLACE_MS);
  }

  /** 지도에서 고른 곳까지의 거리와 방향. angle은 화면 위쪽에서 시계 방향으로 돈 각도이다. */
  setGuide(name: string | null, distance = 0, angle = 0): void {
    if (this.guide.hidden !== (name === null)) this.guide.hidden = name === null;
    if (name === null) return;
    const text = `${name} ${distance < 1000 ? `${Math.round(distance / 5) * 5} m` : `${(distance / 1000).toFixed(1)} km`}`;
    if (text !== this.guideText.textContent) this.guideText.textContent = text;
    this.guideArrow.style.transform = `rotate(${angle.toFixed(2)}rad)`;
  }

  say(text: string): void {
    this.toast.textContent = text;
    this.toast.dataset.visible = 'true';
    window.clearTimeout(this.toastTimer);
    const length = TOAST_MS + text.length * 30;
    this.toastUntil = performance.now() + length;
    this.toastTimer = window.setTimeout(() => (this.toast.dataset.visible = 'false'), length);
  }

  /** 급하지 않은 소식. 지금 보고 있는 알림이 사라진 다음에 보여 주고, 잇따라 온 같은 소식은 하나로 묶는다. */
  announce(name: string, what: string): void {
    const same = this.news.find((line) => line.what === what);
    if (same) same.names.push(name);
    else this.news.push({ what, names: [name] });
    if (this.newsTimer === 0) this.newsTimer = window.setTimeout(() => this.tellNews(), NEWS_WAIT_MS);
  }

  private tellNews(): void {
    this.newsTimer = 0;
    const wait = this.toastUntil - performance.now();
    if (wait > 0) {
      this.newsTimer = window.setTimeout(() => this.tellNews(), wait + NEWS_GAP_MS);
      return;
    }
    const line = this.news.shift();
    if (!line) return;
    const { names, what } = line;
    this.say(`${names[0]} 님${names.length > 1 ? ` 외 ${names.length - 1}명` : ''}이 ${what}`);
    if (this.news.length > 0) this.newsTimer = window.setTimeout(() => this.tellNews(), NEWS_WAIT_MS);
  }

  /** 화면의 한 자리에서 떠오르며 사라지는 글 */
  float(text: string, x: number, y: number): void {
    const element = h('p', { class: 'float' }, text);
    element.style.left = `${Math.round(x)}px`;
    element.style.top = `${Math.round(y)}px`;
    this.overlay.append(element);
    window.setTimeout(() => element.remove(), 2600);
  }

  /** 새해와 해돋이를 기다리는 초읽기. null이면 숨긴다. quiet이면 하늘의 숫자를 가리지 않게 작게 보여 준다. */
  countdown(left: number | null, quiet = false): void {
    this.count.hidden = left === null;
    if (left === null) return;
    this.count.toggleAttribute('data-quiet', quiet);
    // 숫자마다 새 요소를 넣어서 같은 움직임이 처음부터 다시 시작하게 한다.
    this.count.replaceChildren(h('span', {}, String(left)));
  }

  /** 화면 가운데의 큰 글 */
  title(text: string, sub: string): void {
    const element = h('div', { class: 'title', attrs: { role: 'status' } }, h('strong', {}, text), h('span', {}, sub));
    this.overlay.append(element);
    window.setTimeout(() => element.remove(), prefersReducedMotion() ? 6000 : 8000);
  }

  /** 다른 사람의 요청에 답한다. 답하지 않으면 거절로 처리한다. */
  ask(text: string, yes: string, no: string, answer: (accepted: boolean) => void): void {
    this.dismissAsk();
    let timer = 0;
    this.asking = true;
    const finish = (accepted: boolean) => {
      this.asking = false;
      window.clearTimeout(timer);
      card.remove();
      this.dismissAsk = () => {};
      answer(accepted);
    };
    const card = h(
      'div',
      { class: 'ask', tabIndex: -1, attrs: { role: 'alertdialog', 'aria-label': text } },
      h('p', {}, text),
      h('button', { type: 'button', class: 'secondary', onclick: () => finish(false) }, no),
      h('button', { type: 'button', class: 'primary', onclick: () => finish(true) }, yes),
    );
    timer = window.setTimeout(() => finish(false), ASK_MS);
    this.dismissAsk = () => finish(false);
    this.overlay.append(card);
    card.focus({ preventScroll: true });
  }

  /** 창을 닫은 뒤 초점을 창을 열었던 버튼으로 돌려준다. 그 버튼이 사라졌으면 메뉴로 옮긴다. */
  restoreFocus(opener: Element | null): void {
    const visible = opener instanceof HTMLElement && this.element.contains(opener) && opener.offsetParent !== null;
    (visible ? opener : this.menuToggle).focus({ preventScroll: true });
  }

  private wake(): void {
    this.element.dataset.quiet = 'false';
    window.clearTimeout(this.quietTimer);
    this.quietTimer = window.setTimeout(() => (this.element.dataset.quiet = 'true'), QUIET_AFTER_MS);
  }
}
