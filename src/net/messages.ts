export type Who = 'a' | 'b';

export type Profile = { name: string; who: Who; away: boolean };

export type Vec3 = [number, number, number];

/** at은 보낸 시각이며, 편지를 구별하는 번호로도 쓴다. */
export type Letter = { text: string; at: number };

/** 돌탑에 올린 돌. [모양 번호, 가운데에서 벗어난 x, z(m), 돌린 각도] */
export type Stone = [number, number, number, number];

/** 두 사람이 함께 보고, 다시 들어와도 남아 있는 상태 */
export interface Shared {
  /** 차가 서 있는 자리 [x, z, 방향] */
  car: Vec3;
  /** 라디오 채널. 0이면 꺼져 있다. */
  radio: number;
  /** 찾은 복주머니. i번째 비트가 i번 복주머니이다. */
  pouches: number;
  /** 새해 종을 친 횟수 [a, b]. 각자 자기 숫자만 올린다. */
  strokes: [number, number];
  /** 떡국을 먹은 그릇 수 [a, b] */
  bowls: [number, number];
  /** round는 돌탑을 새로 쌓기 시작할 때마다 커진다. */
  cairn: { round: number; stones: Stone[] };
}

/** [시간을 직접 고른 횟수, 흐르면 0이고 멈춰 두었으면 1, 하늘의 시간 0..2] */
export type ClockData = [number, number, number];

/** [보낸 쪽의 시각(ms), x, z, 방향, 동작 번호, 손에 든 물건, 앉은 자리, 놀거리마다 뜻이 다른 값 두 개] */
export type PoseData = [number, number, number, number, number, number, number, number, number];

/** [보낸 쪽의 시각(ms), x, z, 방향, 앞 속도, 옆 속도, 회전 속도, 핸들, 상태 비트] */
export type CarData = [number, number, number, number, number, number, number, number, number];

/** 사진을 함께 찍도록 알려 주는 옆자리와 포즈 */
export type Together = { at: Vec3; heading: number; clip: string };

export type FireworkKind = 'chrysanthemum' | 'willow' | 'heart' | 'ring' | 'palm';

export type GestureKind = 'cheer' | 'wave' | 'point' | 'heart';

export type GameEvent =
  | { type: 'hands'; step: 'ask' | 'accept' | 'decline' | 'release' | 'lead' }
  | { type: 'pose'; clip: string }
  | { type: 'gesture'; kind: GestureKind }
  | ({ type: 'together' } & Together)
  | { type: 'treat' }
  | { type: 'lantern'; at: Vec3; wish: string }
  | { type: 'firework'; kind: FireworkKind; seed: number; at: Vec3 }
  /** 종을 쳤다. together는 상대가 방금 친 종에 맞춰 쳤다는 뜻이다. */
  | { type: 'strike'; together: boolean }
  /** 그네를 밀었다. 그 순간의 각도와 속도를 보내서 두 화면의 흔들림을 맞춘다. */
  | { type: 'swing'; angle: number; velocity: number }
  /** 자리 바꾸기 */
  | { type: 'swap'; step: 'ask' | 'accept' | 'decline' }
  /** 내릴 때 차가 서 있는 자리를 바로 알린다. */
  | { type: 'horn'; down: boolean };

export type Message =
  /** id는 열려 있는 창마다 다른 번호이다. rank가 큰 쪽이 의견이 갈릴 때 결정권을 가진다. */
  | { t: 'hello'; id: string; rank: number; profile: Profile; letters: Letter[]; version: number; shared: Shared; clock: ClockData }
  | { t: 'profile'; profile: Profile }
  | { t: 'pose'; d: PoseData }
  | { t: 'car'; d: CarData }
  | { t: 'clock'; d: ClockData }
  | { t: 'letter'; letter: Letter }
  | { t: 'shared'; version: number; shared: Shared }
  | { t: 'event'; event: GameEvent };

export type LinkStatus =
  /** 상대를 기다리는 중 */
  | 'searching'
  | 'connected'
  /** 이미 두 명이 들어와 있음 */
  | 'full'
  /** 연결 서버에 접속하지 못함 */
  | 'offline';
