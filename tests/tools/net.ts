import { vi } from 'vitest';
import { Emitter } from '../../src/core/emitter';
import type { LinkStatus, Message } from '../../src/net/messages';
import type { Transport, TransportEvents } from '../../src/net/transport';

export class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

const copy = (message: Message): Message => JSON.parse(JSON.stringify(message)) as Message;

/** 두 통로를 메모리에서 잇는다. 메시지는 쌓아 두었다가 deliver를 부를 때 실제 통신처럼 JSON으로 바꿔 전달한다. */
export class Wire {
  readonly sent: Message[] = [];
  private readonly queue: (() => void)[] = [];
  private online = false;
  readonly left: Transport;
  readonly right: Transport;

  constructor() {
    const make = (): Transport => ({ events: new Emitter<TransportEvents>(), send: () => {}, close: () => {} });
    this.left = make();
    this.right = make();
    this.left.send = (message) => this.push(message, this.right);
    this.right.send = (message) => this.push(message, this.left);
  }

  private push(message: Message, to: Transport): void {
    if (!this.online) return;
    this.sent.push(message);
    this.queue.push(() => to.events.emit('message', copy(message)));
  }

  deliver(): void {
    while (this.queue.length) this.queue.shift()?.();
  }

  setStatus(status: LinkStatus): void {
    this.online = status === 'connected';
    if (!this.online) this.queue.length = 0;
    this.left.events.emit('status', status);
    this.right.events.emit('status', status);
    this.deliver();
  }
}

/** 받은 메시지를 구독자 모두에게 돌려주는 가짜 MQTT 서버 */
export class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  static down = false;
  readyState = 0;
  frozen = false;
  binaryType = '';
  onopen: () => void = () => {};
  onmessage: (event: { data: ArrayBuffer }) => void = () => {};
  onclose: () => void = () => {};

  constructor() {
    FakeSocket.all.push(this);
    setTimeout(() => {
      if (FakeSocket.down) {
        this.close();
        return;
      }
      this.readyState = 1;
      this.onopen();
    }, 10);
  }

  send(packet: Uint8Array): void {
    if (this.frozen) return;
    const reply = (...bytes: number[]) => this.receive(Uint8Array.from(bytes));
    const type = packet[0] >> 4;
    if (type === 1) reply(0x20, 2, 0, 0);
    if (type === 8) reply(0x90, 3, 0, 1, 0);
    if (type === 3) for (const socket of FakeSocket.all) if (socket.readyState === 1 && !socket.frozen) socket.receive(packet);
  }

  receive(bytes: Uint8Array): void {
    this.onmessage({ data: Uint8Array.from(bytes).buffer });
  }

  close(): void {
    this.readyState = 3;
    // 멈춘 소켓은 닫아 달라고 해도 알림이 오지 않을 수 있다.
    if (!this.frozen) this.onclose();
  }
}

/** 화면이 없는 환경에서 쓰는 window와 document. 이벤트를 직접 일으킬 수 있다. */
export function fakePage() {
  const listeners = new Map<string, Set<() => void>>();
  const target = {
    addEventListener: (type: string, listener: () => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type))?.add(listener),
    removeEventListener: (type: string, listener: () => void) => void listeners.get(type)?.delete(listener),
  };
  const page = {
    hidden: false,
    fire: (type: string) => listeners.get(type)?.forEach((listener) => listener()),
  };
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', Object.defineProperty({ ...target }, 'hidden', { get: () => page.hidden }));
  return page;
}

export const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
