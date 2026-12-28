import { vi } from 'vitest';
import { Emitter } from '../../src/core/emitter';
import type { Message, Profile } from '../../src/net/messages';
import type { Page } from '../../src/net/page';
import type { RoomState, Transport, TransportEvents } from '../../src/net/transport';
import { isId, isMessage } from '../../src/net/validate';

export class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

export const profile = (name: string, change: Partial<Profile> = {}): Profile => ({ name, figure: 'dad', tint: 0, key: `key-${name.codePointAt(0)}`, away: false, ...change });

/** Hub에 들어온 한 사람의 통로 */
export class HubLine implements Transport {
  readonly events = new Emitter<TransportEvents>();
  inside = false;
  order = 0;
  private creator = false;

  constructor(
    private readonly hub: Hub,
    readonly id: string,
  ) {}

  get rank(): number {
    return (this.creator ? 1 : 0) + 0.5 - this.order / 1000;
  }
  open({ creator }: { creator: boolean }): void {
    this.creator = creator;
    this.hub.enter(this);
  }
  rename(): void {}
  earlier(id: string): boolean {
    const other = this.hub.lines.find((line) => line.id === id);
    return other !== undefined && other.order < this.order;
  }
  send(message: Message, to?: readonly string[]): void {
    this.hub.push(this, message, to);
  }
  close(): void {
    this.hub.leave(this);
  }
  state(state: RoomState): void {
    this.events.emit('state', state);
  }
}

/**
 * 여러 사람의 Sync를 메모리에서 잇는 방. 통신 없이 게임과 상태 맞추기만 시험할 때 쓴다.
 *   const hub = new Hub();
 *   const a = new Sync(hub.line('a'), 'room', true, profile('가'), new MemoryStorage());
 * 메시지는 쌓아 두었다가 deliver를 부를 때 실제 통신처럼 JSON으로 바꿔 전달한다. 게임의 시험에서는 매 프레임 부르면 된다.
 * Sync는 인사를 타이머로 조금 늦게 보내므로, 가짜 시계를 쓰면 0.3초쯤 흘려보낸 뒤에 서로 만난다. (settle이 대신해 준다)
 */
export class Hub {
  readonly lines: HubLine[] = [];
  readonly sent: { from: string; message: Message }[] = [];
  private queue: { from: HubLine; to: HubLine; text: string }[] = [];
  private entered = 0;

  /** id는 영어 글자와 숫자로만 짓는다. */
  line(id: string): HubLine {
    if (!isId(id)) throw new Error(`id로 쓸 수 없습니다: ${id}`);
    const line = new HubLine(this, id);
    this.lines.push(line);
    return line;
  }

  enter(line: HubLine): void {
    if (line.inside) return;
    line.inside = true;
    line.order = ++this.entered;
    for (const other of this.lines) {
      if (other === line || !other.inside) continue;
      other.events.emit('join', line.id);
      line.events.emit('join', other.id);
    }
  }

  leave(line: HubLine): void {
    if (!line.inside) return;
    line.inside = false;
    this.queue = this.queue.filter(({ from, to }) => from !== line && to !== line);
    for (const other of this.lines) {
      if (other === line || !other.inside) continue;
      other.events.emit('leave', line.id);
      line.events.emit('leave', other.id);
    }
  }

  push(from: HubLine, message: Message, to?: readonly string[]): void {
    if (!from.inside) return;
    this.sent.push({ from: from.id, message });
    const text = JSON.stringify(message);
    for (const line of this.lines) if (line !== from && line.inside && (!to || to.includes(line.id))) this.queue.push({ from, to: line, text });
  }

  deliver(): void {
    for (let next = this.queue.shift(); next; next = this.queue.shift()) {
      const message = JSON.parse(next.text) as unknown;
      if (!isMessage(message)) throw new Error(`모양이 틀린 메시지입니다: ${next.text}`);
      if (next.to.inside) next.to.events.emit('message', { from: next.from.id, message });
    }
  }

  /** 가짜 시계를 흘려보내면서 메시지를 전달한다. */
  settle(ms = 400): void {
    for (let t = 0; t < ms; t += 20) {
      vi.advanceTimersByTime(20);
      this.deliver();
    }
  }
}

/** 한 사람의 창. 이벤트를 직접 일으킬 수 있다. */
export class FakePage implements Page {
  hidden = false;
  private readonly listeners = new Map<string, Set<() => void>>();

  on(type: string, listener: () => void): () => void {
    const set = this.listeners.get(type) ?? new Set();
    this.listeners.set(type, set.add(listener));
    return () => void set.delete(listener);
  }

  fire(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }

  show(visible: boolean): void {
    this.hidden = !visible;
    this.fire('visibilitychange');
  }
}

export const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
