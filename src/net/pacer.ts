import type { Stream } from './transport';

/**
 * 자주 바뀌는 위치를 일정한 간격으로 보낸다. 그 사이에 여러 번 바뀌면 마지막 것만 보내며,
 * 자세와 차의 상태는 한 번에 묶는다. 멈춘 자리처럼 마지막 상태가 사라지지 않게 한다.
 */
export class Pacer {
  private readonly next = new Map<Stream['t'], Stream>();
  private at = 0;
  private timer = 0;

  constructor(
    private readonly gap: () => number,
    private readonly flush: (batch: Stream[]) => void,
  ) {}

  push(message: Stream): void {
    this.next.set(message.t, message);
    // 바로 보낼 수 있어도 한 박자 기다려서, 같은 프레임에 온 자세와 차를 함께 담는다.
    this.timer ||= Number(setTimeout(() => this.send(), Math.max(0, this.at + this.gap() - Date.now())));
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = 0;
    this.next.clear();
  }

  private send(): void {
    this.timer = 0;
    this.at = Date.now();
    const batch = [...this.next.values()];
    this.next.clear();
    this.flush(batch);
  }
}
