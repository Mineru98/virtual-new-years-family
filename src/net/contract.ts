import type { Emitter } from '../core/emitter';
import type { CarData, ClockData, GameEvent, Letter, LinkStatus, PoseData, Profile, Shared } from './messages';

/** 같은 방에 있는 다른 사람 */
export interface Peer {
  readonly id: string;
  readonly rank: number;
  profile: Profile;
}

export interface SyncEvents {
  status: LinkStatus;
  /** 새로 들어왔거나 다시 이어진 사람 */
  join: Peer;
  leave: Peer;
  /** 다른 사람의 이름이나 색, 자리 비움이 바뀌었을 때 */
  profile: Peer;
  /** 색이 겹쳐서 내 모습이 바뀌었을 때 */
  me: Profile;
  /** 방장이 바뀌었을 때. 내가 방장이면 true */
  host: boolean;
  /** 새 편지가 도착했을 때 */
  letters: void;
  shared: Shared;
  clock: ClockData;
  pose: { from: Peer; pose: PoseData };
  car: { from: Peer; car: CarData };
  event: { from: Peer; event: GameEvent };
}

/** 게임이 연결에서 사용하는 기능. src/net/sync.ts의 Sync가 구현한다. */
export interface SyncApi {
  readonly events: Emitter<SyncEvents>;
  readonly status: LinkStatus;
  /** 내 id */
  readonly id: string;
  readonly me: Profile;
  /** 나를 뺀 사람들. 들어온 순서이다. */
  readonly peers: readonly Peer[];
  peer(id: string): Peer | null;
  /** 의견이 갈릴 때 내가 결정하는지 여부. 혼자 있으면 true이다. */
  readonly host: boolean;
  /** 인사할 때 함께 보낼 하늘의 시간. 시계가 채워 넣는다. */
  readClock: () => ClockData;
  readonly shared: Shared;
  update(change: Partial<Shared>): void;
  /** 표에서 내 숫자를 하나 올린다. */
  count(field: 'strokes' | 'bowls'): void;
  /** 받은 편지와 내가 쓴 편지. 오래된 것부터 정렬되어 있다. */
  readonly letters: readonly Letter[];
  readonly firstUnread: number;
  markRead(letter: Letter): void;
  writeLetter(text: string): void;
  setProfile(change: Partial<Profile>): void;
  sendPose(pose: PoseData): void;
  sendCar(car: CarData): void;
  sendClock(clock: ClockData): void;
  sendEvent(event: GameEvent): void;
  close(): void;
}

export const total = (counts: Record<string, number>): number => Object.values(counts).reduce((sum, count) => sum + count, 0);
