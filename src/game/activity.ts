import type { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { Peer, SyncApi } from '../net/contract';
import type { GameEvent, Shared } from '../net/messages';
import type { Avatar, ClipName } from '../player/avatar';
import type { CameraRig } from '../player/camera-rig';
import type { Input } from '../player/input';
import type { Motion } from '../player/motion';
import type { RemotePlayer } from '../player/remote';
import type { IconName } from '../ui/dom';
import type { WorldApi } from '../world/api';
import type { EngineApi } from './host';
import type { Seats } from './seats';

/** 가까이 있는 대상 옆에 띄우는 행동 버튼 */
export interface Prompt {
  label: string;
  at: Vector3;
  distance: number;
  act: () => void;
}

/** 하고 있는 일을 그만두는 행동. 화면 아래의 보조 버튼에 항상 보인다. */
export type Quit = Pick<Prompt, 'label' | 'act'>;

/** 지금 하는 놀이에만 필요한 버튼. 화면 오른쪽 아래에 모인다. */
export interface Action {
  id: string;
  label: string;
  /** 아이콘 아래에 쓰는 짧은 이름. 없으면 label을 쓴다. */
  short?: string;
  icon: IconName;
  /** 누르고 있는 동안 켜지는 버튼이면 뗄 때 down이 false로 불린다. */
  act: (down: boolean) => void;
  hold?: boolean;
  /** 켜짐과 꺼짐이 있는 버튼의 상태 */
  pressed?: boolean;
}

/** 손에 든 물건의 번호. 다른 사람에게 보내서 같은 물건을 들려 준다. */
export const ITEM = { none: 0, roast: 1, sparkler: 2, kite: 3, bread: 4, bowl: 5, envelope: 6, yut: 7, treat: 8 } as const;

/** 같은 방에 있는 다른 가족 한 사람. 화면에 보이는 동안에만 목록에 들어 있다. */
export interface Member {
  readonly peer: Peer;
  readonly id: string;
  readonly name: string;
  /** 위치와 자세, 앉은 자리, 손에 든 물건 */
  readonly player: RemotePlayer;
  readonly avatar: Avatar;
}

/** 놀거리들이 함께 쓰는 게임 기능 */
export interface Stage {
  readonly engine: EngineApi;
  readonly world: WorldApi;
  readonly sound: Sound;
  readonly motion: Motion;
  readonly input: Input;
  readonly rig: CameraRig;
  readonly sync: SyncApi;
  readonly seats: Seats;
  readonly me: Avatar;
  /** 나를 뺀 가족. 매 프레임 새로 만들지 않는 배열이다. */
  readonly family: readonly Member[];
  member(id: string): Member | null;
  /** 내가 손을 잡고 따라가는 사람 */
  leader(): Member | null;
  /** at에서 가장 가까운 사람. range(m)보다 멀면 null이다. accept가 false를 돌려주는 사람은 건너뛴다. */
  nearest(at: Vector3, range: number, accept?: (member: Member) => boolean): Member | null;
  /** 그 자리에 앉아 있는 다른 사람 */
  sitter(place: number): Member | null;
  say(text: string): void;
  /** 월드의 한 자리에서 떠오르는 짧은 글 */
  float(text: string, at: Vector3): void;
  /** 화면을 잠깐 어둡게 한 사이에 run을 한다. 문을 지나 다른 곳으로 옮길 때 쓴다. */
  blink(run: () => void): void;
  /** 걷기 대신 유지하고 있는 동작 */
  readonly held: ClipName | null;
  /** 걷기 대신 정해진 동작을 유지한다. null이면 다시 걷는다. */
  hold(clip: ClipName | null): void;
  /** 내가 앉은 자리. PLACE.ground이면 서 있다. */
  readonly place: number;
  /** 자리에 앉는다. 다른 사람이 있으면 앉지 않고 false를 돌려준다. 서로 자리를 바꿀 때는 force를 쓴다. */
  sit(place: number, force?: boolean): boolean;
  /** 일어나서 (x, z)에 선다. 정하지 않으면 앉아 있던 자리의 앞에 선다. */
  stand(x?: number, z?: number, heading?: number): void;
  /** 정한 자리로 걸어가서 자세를 취한다. 가족사진을 찍을 때 쓴다. */
  walkTo(at: Vector3, heading: number, clip: ClipName | null): void;
  /** 폴짝 뛴다. 앉아 있거나 이미 떠 있으면 false이다. */
  leap(): boolean;
  /** 하던 일을 멈추고 두 손을 비운다. 앉기처럼 새로운 일을 시작할 때 부른다. */
  dropEverything(): void;
  /** 화면 전체를 쓰는 창을 연다. 이미 다른 화면이 열려 있으면 build를 부르지 않고 false를 돌려준다. */
  open(build: (close: () => void) => HTMLElement): boolean;
  ask(text: string, yes: string, no: string, answer: (accepted: boolean) => void): void;
}

/** 탈것의 계기판과 기어 */
export interface Dial {
  /** 지금 단(0부터)과 단의 수 */
  readonly gear: number;
  readonly gears: number;
  /** 시속(km). 뒤로 가면 0보다 작다. */
  readonly speed: number;
  /** 엔진의 회전수(player/gearbox.ts) */
  readonly revs: number;
  /** 스스로 달리는 중이면 true. 단추가 단 대신 달리는 빠르기를 바꾼다. */
  readonly cruising: boolean;
  /** 지금 단을 올리면 좋으면 true */
  readonly ripe: boolean;
  /** 알맞은 때에 단을 올릴 때마다 커진다. */
  readonly crisp: number;
  /** 내가 몰고 있으면 true. 함께 탄 사람은 보기만 한다. */
  readonly driving: boolean;
  shift(step: 1 | -1): void;
}

export interface Activity {
  prompts?(player: Vector3): Prompt[];
  /** 하고 있는 일을 그만두는 행동. 하고 있지 않으면 null이다. */
  quit?(): Quit | null;
  /** 지금 필요한 버튼. 바뀌지 않았으면 같은 배열을 돌려줘야 화면을 다시 만들지 않는다. */
  actions?(): readonly Action[] | null;
  /** 차와 그네처럼 사람을 태우고 움직이는 것을 가장 먼저 옮긴다. 그다음에 앉은 사람을 자리에 맞춘다. */
  move?(dt: number, time: number): void;
  /** 캐릭터가 이번 프레임의 자세를 잡기 전에 부른다. 손을 뻗을 자리를 여기에서 정한다. */
  update(dt: number, time: number): void;
  /** 자세가 정해진 뒤에 부른다. 손에 든 물건처럼 손의 자리가 필요한 것을 여기에서 옮긴다. */
  late?(dt: number, time: number): void;
  /** 다른 사람에게 자세와 함께 보내는 값: 손에 든 물건의 번호와 놀거리마다 뜻이 다른 값 두 개 */
  readonly item?: number;
  readonly a?: number;
  readonly b?: number;
  /** 다른 사람이 보낸 사건. 내가 보낸 것은 오지 않는다. */
  onEvent?(event: GameEvent, from: Member): void;
  /** 누가 나갔을 때 그 사람과 하던 일을 정리한다. */
  onLeave?(id: string): void;
  /**
   * 화면에서 다른 가족을 눌렀을 때 고를 수 있는 일(손잡기, 세배, 가래떡 나누기 등). 지금 할 수 없으면 빈 배열을 돌려준다.
   * 게임이 놀거리마다 모아서 그 사람 옆에 최대 네 개까지 보여 준다.
   */
  toward?(member: Member): readonly Action[];
  /** true이면 자리에 앉아 있을 때도 prompts를 보여 준다. 모닥불과 윷놀이처럼 앉아서 하는 놀이에 쓴다. */
  readonly whileSeated?: boolean;
  onShared?(shared: Shared, first: boolean): void;
  /** 다른 일을 시작하기 전에 정리한다. */
  drop?(): void;
}

export const flatDistance = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
