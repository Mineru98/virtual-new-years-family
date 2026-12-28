import type { Emitter } from '../core/emitter';
import type { LinkStatus, Message } from './messages';
import type { Signal } from './validate';

export interface TransportEvents {
  status: LinkStatus;
  message: Message;
}

/** 두 사람 사이에서 메시지를 주고받는 통로 */
export interface Transport {
  readonly events: Emitter<TransportEvents>;
  send(message: Message): void;
  close(): void;
}

/** 직접 연결을 맺는 데 필요한 신호를 주고받는 길. 짝이 정해진 우회로가 맡는다. */
export interface Signaling {
  readonly me: string;
  readonly events: Emitter<{ peer: string | null; signal: Signal }>;
  signal(signal: Signal): void;
}

/** 자주 보내는 메시지. 늦게 온 것보다 새것이 중요하므로 잃어버려도 다시 보내지 않는다. */
export const isStream = (message: Message): message is Extract<Message, { t: 'pose' | 'car' }> => message.t === 'pose' || message.t === 'car';
