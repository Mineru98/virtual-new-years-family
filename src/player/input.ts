import { Vector2 } from 'three';

const STICK_RADIUS = 56;
const TAP_DISTANCE = 10;
const TAP_MS = 280;

export interface StickView {
  active: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const isTyping = ({ target }: Event): boolean => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/**
 * 왼쪽 아래를 누르면 그 자리에 조이스틱이 나타나고, 나머지 영역을 끌면 시점이 돈다.
 * 컴퓨터에서는 WASD 또는 방향키로 움직이고 마우스를 끌어 시점을 돌린다. 운전할 때도 같은 입력을 쓴다.
 */
export class Input {
  /** 화면 기준 이동 방향. 위쪽이 +y이고 길이는 0에서 1 사이이다. */
  readonly move = new Vector2();
  /** 지난 프레임 이후 시점을 끈 거리(px). 카메라가 읽고 나서 비운다. */
  readonly look = new Vector2();
  /** 키보드로 누르고 있는 방향. canMove가 false여도 바뀐다. */
  readonly arrows = new Vector2();
  readonly stick: StickView = { active: false, x: 0, y: 0, dx: 0, dy: 0 };
  /** 지난 프레임 이후 마우스 휠을 굴린 양. 카메라가 읽고 나서 비운다. */
  wheel = 0;
  /** false이면 조이스틱을 쓰지 않고 끌기와 탭만 받는다. */
  canMove = true;
  onTap: (x: number, y: number) => void = () => {};
  onStick: (stick: StickView) => void = () => {};
  /** 방향키가 아닌 단축키를 처음 눌렀을 때 */
  onKey: (code: string) => void = () => {};

  private stickId: number | null = null;
  private lookId: number | null = null;
  private readonly start = new Vector2();
  private readonly last = new Vector2();
  private readonly offset = new Vector2();
  private startedAt = 0;
  private readonly keys = new Set<string>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    canvas.addEventListener('pointerdown', (event) => this.down(event));
    canvas.addEventListener('pointermove', (event) => this.drag(event));
    canvas.addEventListener('pointerup', (event) => this.up(event));
    canvas.addEventListener('pointercancel', (event) => this.release(event.pointerId));
    canvas.addEventListener('wheel', (event) => (this.wheel += event.deltaY), { passive: true });
    window.addEventListener('keydown', (event) => this.key(event, true));
    window.addEventListener('keyup', (event) => this.key(event, false));
    window.addEventListener('blur', () => this.reset());
  }

  reset(): void {
    this.keys.clear();
    this.arrows.set(0, 0);
    this.stickId = null;
    this.lookId = null;
    this.setStick(false);
    this.move.set(0, 0);
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** 끌고 있는 손가락이나 마우스가 있으면 true */
  get dragging(): boolean {
    return this.lookId !== null;
  }

  private down(event: PointerEvent): void {
    const inStickArea = event.clientX < this.canvas.clientWidth * 0.5 && event.clientY > this.canvas.clientHeight * 0.4;
    this.canvas.setPointerCapture(event.pointerId);
    if (event.pointerType !== 'mouse' && this.canMove && this.stickId === null && inStickArea) {
      this.stickId = event.pointerId;
      this.stick.x = event.clientX;
      this.stick.y = event.clientY;
      this.setStick(true);
      return;
    }
    if (this.lookId !== null) return;
    this.lookId = event.pointerId;
    this.start.set(event.clientX, event.clientY);
    this.last.copy(this.start);
    this.startedAt = event.timeStamp;
  }

  private drag(event: PointerEvent): void {
    if (event.pointerId === this.stickId) {
      const { offset } = this;
      offset.set(event.clientX - this.stick.x, event.clientY - this.stick.y).clampLength(0, STICK_RADIUS);
      this.move.set(offset.x / STICK_RADIUS, -offset.y / STICK_RADIUS);
      this.setStick(true, offset.x, offset.y);
    } else if (event.pointerId === this.lookId) {
      this.look.x += event.clientX - this.last.x;
      this.look.y += event.clientY - this.last.y;
      this.last.set(event.clientX, event.clientY);
    }
  }

  private up(event: PointerEvent): void {
    const isTap =
      event.pointerId === this.lookId &&
      event.timeStamp - this.startedAt < TAP_MS &&
      Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y) < TAP_DISTANCE;
    this.release(event.pointerId);
    if (isTap) this.onTap(event.clientX, event.clientY);
  }

  private release(pointerId: number): void {
    if (pointerId === this.stickId) {
      this.stickId = null;
      this.move.set(0, 0);
      this.setStick(false);
    }
    if (pointerId === this.lookId) this.lookId = null;
  }

  private setStick(active: boolean, dx = 0, dy = 0): void {
    this.stick.active = active;
    this.stick.dx = dx;
    this.stick.dy = dy;
    this.onStick(this.stick);
  }

  private has(first: string, second: string): number {
    return this.keys.has(first) || this.keys.has(second) ? 1 : 0;
  }

  private key(event: KeyboardEvent, pressed: boolean): void {
    if (isTyping(event)) return;
    const { code } = event;
    if (!pressed) this.keys.delete(code);
    else if (!this.keys.has(code)) {
      // 단추에 초점이 있을 때 스페이스와 엔터는 그 단추를 누르는 데 쓴다.
      const onButton = event.target instanceof HTMLButtonElement && (code === 'Space' || code === 'Enter');
      if (!onButton && !event.ctrlKey && !event.metaKey && !event.altKey) {
        this.keys.add(code);
        this.onKey(code);
      }
    }
    if (!/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(code)) return;
    this.arrows.set(this.has('KeyD', 'ArrowRight') - this.has('KeyA', 'ArrowLeft'), this.has('KeyW', 'ArrowUp') - this.has('KeyS', 'ArrowDown'));
    this.move.copy(this.arrows);
    if (this.move.lengthSq() > 0) this.move.setLength(this.has('ShiftLeft', 'ShiftRight') ? 1 : 0.8);
    if (!this.canMove) this.move.set(0, 0);
  }
}
