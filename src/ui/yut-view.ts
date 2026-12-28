import type { Team } from '../game/yut-rules';
import { h, icon } from './dom';

export interface YutActions {
  onThrow: () => void;
  /** 쓸 윷을 고른다. */
  onSelect: (use: number) => void;
  /** 보여 준 수 가운데 index번째를 둔다. */
  onMove: (index: number) => void;
  onAgain: () => void;
  onCheer: () => void;
  onClap: () => void;
  onLeave: () => void;
}

export interface YutScene {
  turn: Team;
  mine: Team;
  /** 편마다 앉아 있는 사람들의 이름 */
  names: readonly [readonly string[], readonly string[]];
  /** 편마다 난 말의 수 */
  done: readonly [number, number];
  phase: 'throw' | 'tumble' | 'move' | 'wait' | 'over';
  /** 아직 쓰지 않은 윷의 이름과, 고른 것의 순서 */
  throws: readonly string[];
  selected: number;
  /** 한 번 더 던지는 차례이면 true */
  again: boolean;
  winner: string;
  /** 판 위의 단추에 쓰는 글. 말의 단추와 도착하는 자리의 단추가 짝을 이룬다. */
  moves: readonly { label: string; best: boolean }[];
}

const teams = ['청', '홍'] as const;

type Screen = { x: number; y: number } | null;

const near = (a: Screen, b: Screen): boolean => a !== null && b !== null && Math.hypot(a.x - b.x, a.y - b.y) < 44;

function move(button: HTMLElement, at: Screen, dx = 0, dy = 0): void {
  button.style.visibility = at ? '' : 'hidden';
  if (at) button.style.transform = `translate(${Math.round(at.x + dx)}px, ${Math.round(at.y + dy)}px) translate(-50%, -50%)`;
}

/** 윷놀이 판을 내려다보는 화면. 말과 도착하는 자리에 큰 단추를 띄워서, 누르기만 하면 말이 움직인다. */
export class YutView {
  readonly element: HTMLElement;
  private readonly sides: HTMLElement[];
  private readonly lead = h('p', { class: 'yut-lead', attrs: { 'aria-live': 'polite' } });
  private readonly tray = h('div', { class: 'yut-tray', attrs: { role: 'group', 'aria-label': '쓸 윷 고르기' } });
  private readonly main: HTMLButtonElement;
  private readonly spots: { piece: HTMLButtonElement; goal: HTMLButtonElement }[];
  private readonly result = h('p', { class: 'yut-result', attrs: { 'aria-live': 'assertive' } });
  private shown = '';
  private act: () => void = () => {};

  constructor(private readonly actions: YutActions) {
    this.sides = teams.map((name) => h('div', { class: `yut-side ${name === '청' ? 'blue' : 'red'}` }));
    this.main = h('button', { type: 'button', class: 'primary yut-main', onclick: () => this.act() });
    // 한 번에 고를 수 있는 말은 두 개까지이다.
    this.spots = [0, 1].map((i) => ({
      piece: h('button', { type: 'button', class: 'yut-spot piece', hidden: true, onclick: () => actions.onMove(i) }),
      goal: h('button', { type: 'button', class: 'yut-spot goal', hidden: true, onclick: () => actions.onMove(i) }),
    }));
    this.element = h(
      'div',
      { class: 'yut', tabIndex: -1, attrs: { role: 'dialog', 'aria-label': '윷놀이' } },
      ...this.spots.flatMap(({ piece, goal }) => [goal, piece]),
      h('button', { type: 'button', class: 'round leave', onclick: actions.onLeave, attrs: { 'aria-label': '일어나기' } }, icon('back')),
      h('div', { class: 'yut-score' }, ...this.sides),
      this.result,
      h(
        'div',
        { class: 'yut-bar' },
        this.lead,
        this.tray,
        h(
          'div',
          { class: 'yut-buttons' },
          h('button', { type: 'button', class: 'round', onclick: actions.onClap, attrs: { 'aria-label': '박수 치기' } }, icon('spark')),
          this.main,
          h('button', { type: 'button', class: 'round', onclick: actions.onCheer, attrs: { 'aria-label': '만세' } }, icon('cheer')),
        ),
      ),
    );
    this.element.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') actions.onLeave();
      else if (event.key === 'e' || event.key === 'E') this.act();
    });
  }

  /** 바뀐 것이 있을 때만 화면을 다시 만든다. */
  render(scene: YutScene): void {
    const key = JSON.stringify(scene);
    if (key === this.shown) return;
    this.shown = key;
    this.sides.forEach((side, i) => {
      const names = scene.names[i];
      side.toggleAttribute('data-turn', scene.phase !== 'over' && scene.turn === i);
      side.replaceChildren(
        h('b', {}, `${teams[i]} 편`),
        h('span', {}, names.length > 0 ? names.join(', ') : '빈자리'),
        h('i', { attrs: { 'aria-label': `난 말 ${scene.done[i]}개` } }, ...[0, 1].map((k) => h('em', { class: k < scene.done[i] ? 'on' : '' }))),
      );
    });
    this.tray.replaceChildren(
      ...scene.throws.map((name, i) =>
        h('button', { type: 'button', class: 'yut-token', disabled: scene.phase !== 'move', onclick: () => this.actions.onSelect(i), attrs: { 'aria-pressed': String(scene.phase === 'move' && i === scene.selected) } }, name),
      ),
    );
    this.lead.textContent = lead(scene);
    this.main.hidden = false;
    this.main.disabled = scene.phase === 'tumble' || scene.phase === 'wait' || scene.phase === 'move';
    this.main.textContent = scene.phase === 'over' ? '한 판 더' : '윷 던지기';
    this.act = scene.phase === 'over' ? this.actions.onAgain : scene.phase === 'throw' ? this.actions.onThrow : () => {};
    // 말을 고를 차례에는 던지는 단추를 감춰서 판 위의 단추만 눈에 들어오게 한다.
    this.element.dataset.phase = scene.phase;
    this.spots.forEach(({ piece, goal }, i) => {
      const move = scene.moves[i];
      for (const button of [piece, goal]) {
        button.hidden = !move;
        button.toggleAttribute('data-best', move?.best ?? false);
      }
      if (!move) return;
      piece.setAttribute('aria-label', `${i + 1}번 말 옮기기: ${move.label}`);
      goal.setAttribute('aria-label', `${i + 1}번 말이 갈 곳: ${move.label}`);
      goal.replaceChildren(h('span', {}, move.label));
    });
  }

  /** 판 위의 단추를 화면의 자리에 맞춘다. 자리가 화면 밖이면 null이다. */
  place(pieces: readonly Screen[], goals: readonly Screen[]): void {
    this.spots.forEach(({ piece, goal }, i) => {
      const [from, to] = [pieces[i] ?? null, goals[i] ?? null];
      const [otherFrom, otherTo] = [pieces[1 - i] ?? null, goals[1 - i] ?? null];
      // 다른 말이 서 있는 자리로 가면 단추 둘이 겹치므로 글자를 위로 올리고, 두 말이 같은 자리로 가면 양옆으로 벌린다.
      const up = near(to, otherFrom) ? 46 : 0;
      const aside = near(to, otherTo) ? (i === 0 ? -30 : 30) : 0;
      move(piece, from);
      move(goal, to, aside, -up);
    });
  }

  /** 던진 결과를 크게 보여 준다. */
  announce(text: string, sub = ''): void {
    this.result.replaceChildren(h('strong', {}, text), sub && h('span', {}, sub));
    this.result.classList.remove('on');
    // 같은 애니메이션을 다시 시작하려면 스타일을 한 번 계산해야 한다.
    void this.result.offsetWidth;
    this.result.classList.add('on');
  }
}

function lead({ phase, turn, mine, again, winner, names }: YutScene): string {
  const team = `${teams[turn]} 편`;
  switch (phase) {
    case 'over':
      return `${winner} 편이 이겼어요!`;
    case 'throw':
      return again ? `${team}, 한 번 더 던지세요!` : turn === mine ? '우리 편 차례예요' : `${team} 차례예요. 대신 던져 주세요`;
    case 'move':
      return '옮길 말을 눌러 주세요';
    case 'tumble':
      return '데구루루...';
    case 'wait':
      return `${team}${names[turn].length > 0 ? `(${names[turn].join(', ')})` : ''} 차례예요`;
  }
}
