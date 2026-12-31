import type { FigureId } from '../player/family';

/**
 * 한 사람의 모습. tint는 0..7이고 방 안에서 겹치지 않는다. 겹치면 rank가 작은 쪽이 비어 있는 색으로 바꾼다.
 * key는 브라우저에 저장해 두는 번호라서 나갔다가 다시 들어와도 같다. 사람마다 따로 세는 숫자(counts)에 쓴다.
 */
export type Profile = { name: string; figure: FigureId; tint: number; key: string; away: boolean };

export type Vec3 = [number, number, number];

/** at은 보낸 시각이며, key와 함께 편지를 구별하는 번호로도 쓴다. */
export type Letter = { text: string; at: number; key: string; name: string; tint: number };

/** 소원나무에 건 소원지. slot은 걸린 자리의 번호이다. 떼어 내면 text가 빈 채로 남아서, 늦게 온 사람의 화면에서 되살아나지 않는다. */
export type Wish = Letter & { slot: number };

/** 돌탑에 올린 돌. [모양 번호, 가운데에서 벗어난 x, z(m), 돌린 각도] */
export type Stone = [number, number, number, number];

/** 사람마다 자기 숫자만 올리는 표. 키는 Profile.key이고, 합치면 가족 모두의 숫자가 된다. */
export type Counts = Record<string, number>;

/** 0은 가족 버스, 1은 오픈카 */
export const VEHICLES = 2;

/** 거리에 놓을 수 있는 자전거와 오토바이의 수 */
export const BIKES = 12;

export type BikeState = [number, number, number, number, number];

/**
 * 윷놀이 판. step이 큰 쪽이 새것이다. 두 편(0 청, 1 홍)이 말 두 개씩을 쓴다.
 * 말의 자리: 0은 아직 나가지 않은 말, 1..29는 판 위의 자리(src/game/yut-board.ts), 30은 난 말
 */
export interface YutState {
  step: number;
  turn: 0 | 1;
  /** 던져 놓고 아직 쓰지 않은 윷. 1 도, 2 개, 3 걸, 4 윷, 5 모, -1 백도 */
  throws: number[];
  /** 마지막으로 던진 윷과, 화면마다 똑같이 굴러가게 하는 씨앗 */
  last: number;
  seed: number;
  /** 던질 수 있는 횟수 */
  left: number;
  pieces: [number[], number[]];
  /** 이긴 편. 아직이면 -1이다. */
  winner: -1 | 0 | 1;
}

/** 가족이 함께 보고, 다시 들어와도 남아 있는 상태 */
export interface Shared {
  /** 차가 서 있는 자리 [x, z, 방향]. 0은 가족 버스, 1은 오픈카이다. */
  vehicles: [Vec3, Vec3];
  /** 차마다 켜 놓은 라디오 채널. 0이면 꺼져 있다. */
  radio: [number, number];
  /** 찾은 복주머니. i번째 비트가 i번 복주머니이다. */
  pouches: number;
  /** 새해 종을 친 횟수. 모두 합쳐 33번을 채운다. */
  strokes: Counts;
  /** 떡국을 먹은 그릇 수 */
  bowls: Counts;
  /** round는 돌탑을 새로 쌓기 시작할 때마다 커진다. */
  cairn: { round: number; stones: Stone[] };
  yut: YutState | null;
  /** 소원나무의 소원지. 오래된 것부터 정렬되어 있다. */
  wishes?: Wish[];
  /** 건물의 방마다 켜 놓은 것 [바꾼 횟수, 상태]. 승강기 칸이면 상태가 가는 층의 순서이다. 상태의 비트: 1 전등을 끔, 2 화면, 4 색색의 조명, 8 세탁기. 16부터는 틀어 놓은 노래의 번호이다. */
  rooms?: Record<string, [number, number]>;
  /**
   * 처음 있던 곳에서 옮겨진 자전거와 오토바이 [x, z, 방향, 누운 쪽, 바꾼 횟수]. 키는 무대의 bikes 순서이고,
   * 누운 쪽은 -1 왼쪽, 0 서 있음, 1 오른쪽이다.
   */
  bikes?: Record<string, BikeState>;
  /**
   * [버스, 오픈카, 버스 라디오, 오픈카 라디오]를 바꾼 횟수. 따로 세어야 두 사람이 차를 한 대씩 동시에 세워도 둘 다 남는다.
   * Sync가 채우므로 게임은 신경 쓰지 않아도 된다.
   */
  marks?: [number, number, number, number];
}

/** [시간을 직접 고른 횟수, 흐르면 0이고 멈춰 두었으면 1, 하늘의 시간 -2..2] */
export type ClockData = [number, number, number];

/**
 * [보낸 쪽의 시각(ms), x, z, 방향, 동작 번호, 손에 든 물건, 앉은 자리, 손을 잡고 따라가는 사람의 tint + 1(없으면 0),
 *  놀거리마다 뜻이 다른 값 두 개, 서 있는 층의 번호(땅이면 0)]
 */
export type PoseData = [number, number, number, number, number, number, number, number, number, number, number];

/** [보낸 쪽의 시각(ms), x, z, 방향, 앞 속도, 옆 속도, 회전 속도, 핸들, 상태 비트, 번호]. 번호는 0 버스, 1 오픈카, 2부터는 자전거와 오토바이이다. */
export type CarData = [number, number, number, number, number, number, number, number, number, number];

export type FireworkKind = 'chrysanthemum' | 'willow' | 'heart' | 'ring' | 'palm';

export type GestureKind = 'cheer' | 'wave' | 'point' | 'heart' | 'bow' | 'dance';

/** to는 받는 사람의 id이다. to가 있는 사건도 모두에게 보내고, 상대가 아닌 화면은 보여 주기만 한다. */
export type GameEvent =
  /** 손잡기를 청하고 답한다. 잡고 있는 동안에는 따라가는 사람의 PoseData가 누구를 따라가는지 알려 준다. */
  | { type: 'hands'; step: 'ask' | 'accept' | 'decline' | 'release'; to: string }
  | { type: 'gesture'; kind: GestureKind }
  /** 서 있던 자리에서 폴짝 뛰었다. */
  | { type: 'jump' }
  /** 가족사진. 부른 사람이 정한 자리로 모두 모여 선다. line[i]는 i번째 자리에 설 사람의 id이다. */
  | { type: 'gather'; at: Vec3; heading: number; line: string[] }
  | { type: 'pose'; clip: string }
  /** 구운 가래떡이나 새해 봉투처럼 무언가를 건넨다. */
  | { type: 'gift'; kind: 'bread' | 'envelope'; to: string; text: string }
  | { type: 'lantern'; at: Vec3; wish: string }
  | { type: 'firework'; kind: FireworkKind; seed: number; at: Vec3 }
  /** 종을 쳤다. together는 방금 친 다른 사람의 종에 맞춰 함께 쳤다는 뜻이다. */
  | { type: 'strike'; together: boolean }
  /** 그네를 밀었다. 그 순간의 각도와 속도를 보내서 모든 화면의 흔들림을 맞춘다. */
  | { type: 'swing'; angle: number; velocity: number }
  /** 자리 바꾸기 */
  | { type: 'swap'; step: 'ask' | 'accept' | 'decline'; to: string }
  | { type: 'horn'; vehicle: number; down: boolean }
  /** 천천히 가는 자전거나 오토바이의 핸들을 넘겨받는다. 타고 있던 사람은 뒷자리로 옮겨 앉는다. */
  | { type: 'snatch'; bike: number; to: string }
  /** 건물 안에서 한 일. 종 울리기, 물고기 밥 주기, 인형 뽑기, 노래가 끝난 뒤의 박수 */
  | { type: 'room'; room: number; act: 'bell' | 'feed' | 'claw' | 'clap' }
  /** 들고 있는 음식이나 꽃다발을 건넨다. treat은 src/game/treats.ts의 번호이다. */
  | { type: 'treat'; treat: number; to: string };

export type Message =
  /** id는 열려 있는 창마다 다른 번호이다. rank가 가장 큰 사람이 방장이 되어 의견이 갈릴 때 결정한다. */
  | {
      t: 'hello';
      id: string;
      rank: number;
      profile: Profile;
      letters: Letter[];
      version: number;
      shared: Shared;
      clock: ClockData;
      /** 상대의 인사를 받지 못했거나 잠깐 끊겼으니 다시 인사해 달라는 부탁 */
      again?: true;
    }
  | { t: 'profile'; profile: Profile }
  | { t: 'pose'; d: PoseData }
  | { t: 'car'; d: CarData }
  | { t: 'clock'; d: ClockData }
  | { t: 'letter'; letter: Letter }
  /** mail은 가지고 있는 편지들의 요약이다. 서로 다르면 빠진 편지가 있는 것이다. */
  | { t: 'shared'; version: number; shared: Shared; mail?: number }
  | { t: 'event'; event: GameEvent };

export type LinkStatus =
  /** 서버에 접속하는 중이거나, 접속했지만 아직 아무도 없음 */
  | 'searching'
  /** 한 명 이상과 이어져 있음 */
  | 'connected'
  /** 이미 여덟 명이 들어와 있음 */
  | 'full'
  /** 연결 서버에 접속하지 못함 */
  | 'offline';
