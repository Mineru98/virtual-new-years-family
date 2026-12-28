import type { Emitter } from '../core/emitter';
import type { Message } from './messages';

/** searching은 방에 들어가는 중이거나 방 안에서 혼자 기다리는 중이다. */
export type RoomState = 'searching' | 'full' | 'offline';

export interface TransportEvents {
  state: RoomState;
  /** 이제부터 이야기를 나눌 수 있는 사람의 id. 양쪽에서 함께 일어나므로 서로 먼저 인사하면 된다. */
  join: string;
  leave: string;
  /** 잠깐 끊겼거나 길이 바뀐 사람. 그 사이에 빠진 말이 있을 수 있으므로 다시 인사한다. */
  resume: string;
  message: { from: string; message: Message };
}

/** 한 방에 있는 여러 사람과 메시지를 주고받는 통로 */
export interface Transport {
  /** 이 창의 번호 */
  readonly id: string;
  readonly events: Emitter<TransportEvents>;
  /** 방을 만든 사람이 가장 크고, 나머지는 먼저 들어온 사람이 크다. 방에 들어갈 때 정해진다. */
  readonly rank: number;
  /** 방에 들어간다. creator는 방을 만든 사람인지 여부이고, key가 같은 사람은 새로 고친 같은 사람으로 본다. */
  open(who: { key: string; creator: boolean }): void;
  /** 한 브라우저에서 창을 두 개 열면 한쪽의 key를 바꾼다. */
  rename(key: string): void;
  /** 그 사람이 나보다 먼저 들어와 있었는지 여부 */
  earlier(id: string): boolean;
  /** to를 정하지 않으면 모두에게 보낸다. */
  send(message: Message, to?: readonly string[]): void;
  close(): void;
}

export type Stream = Extract<Message, { t: 'pose' | 'car' }>;

/** 자주 보내는 메시지. 늦게 온 것보다 새것이 중요하므로 잃어버려도 다시 보내지 않는다. */
export const isStream = (message: Message): message is Stream => message.t === 'pose' || message.t === 'car';
