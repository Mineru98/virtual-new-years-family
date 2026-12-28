import type { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { GameEvent, Shared, Together, Who } from '../net/messages';
import type { Sync } from '../net/sync';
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

/** 손에 든 물건의 번호. 상대에게 보내서 같은 물건을 들려 준다. */
export const ITEM = { none: 0, roast: 1, sparkler: 2, kite: 3, bread: 4, bowl: 5 } as const;

/** 놀거리들이 함께 쓰는 게임 기능 */
export interface Stage {
  readonly engine: EngineApi;
  readonly world: WorldApi;
  readonly sound: Sound;
  readonly motion: Motion;
  readonly input: Input;
  readonly rig: CameraRig;
  readonly sync: Sync;
  readonly seats: Seats;
  readonly who: Who;
  readonly me: Avatar;
  readonly partner: RemotePlayer | null;
  readonly partnerName: string;
  say(text: string): void;
  /** 월드의 한 자리에서 떠오르는 짧은 글 */
  float(text: string, at: Vector3): void;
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
  /** 상대의 옆자리로 가서 함께 포즈를 취한다. */
  join(pose: Together): void;
  /** 하던 일을 멈추고 두 손을 비운다. 앉기처럼 새로운 일을 시작할 때 부른다. */
  dropEverything(): void;
  /** 화면 전체를 쓰는 창을 연다. 이미 다른 화면이 열려 있으면 build를 부르지 않고 false를 돌려준다. */
  open(build: (close: () => void) => HTMLElement): boolean;
  ask(text: string, yes: string, no: string, answer: (accepted: boolean) => void): void;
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
  /** 상대에게 자세와 함께 보내는 값: 손에 든 물건의 번호와 놀거리마다 뜻이 다른 값 두 개 */
  readonly item?: number;
  readonly a?: number;
  readonly b?: number;
  onEvent?(event: GameEvent): void;
  onShared?(shared: Shared, first: boolean): void;
  /** 다른 일을 시작하기 전에 정리한다. */
  drop?(): void;
}

export const flatDistance = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
