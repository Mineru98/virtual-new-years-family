import type { Color, Group, Object3D, Vector3 } from 'three';
import type { RoomSwitches } from './indoors/keeper';
import type { RoomMap, RoomSite } from './indoors/site';
import type { SpotName } from './layout';
import type { BikeSpot } from './maps/types';

/** 발밑의 재질. 발소리와 먼지, 차의 속도를 정할 때 쓴다. */
export type Surface = 'sand' | 'wet' | 'grass' | 'road' | 'rock' | 'snow' | 'wood' | 'water';

/** 원기둥이나 돌린 상자 모양의 장애물. y는 보지 않는다. */
export type Collider =
  | ({ type: 'circle'; x: number; z: number; r: number } & Reach)
  /** half는 가로와 세로의 절반, angle은 y축으로 돌린 각도이다. */
  | ({ type: 'box'; x: number; z: number; half: [number, number]; angle: number } & Reach);

interface Reach {
  for?: Blocks;
  /** 그 층에 있는 사람만 막는다. 적지 않거나 0이면 땅에 있다. */
  floor?: number;
  /** 열린 문처럼 잠시 막지 않는다. */
  ajar?: boolean;
}

/** 몸만 막거나 카메라만 막는 장애물. 적지 않으면 둘 다 막는다. 들어갈 수 있는 건물은 벽이 몸을, 건물 전체가 카메라를 막는다. */
type Blocks = 'body' | 'camera';

export interface Terrain {
  /** 내가 서 있는 층의 번호(indoors/site.ts의 floorOf). 땅이면 0이다. */
  floor: number;
  /** 위층 바닥의 높이를 찾는다. 월드가 채워 넣는다. */
  storey: (floor: number, x: number, z: number) => number | null;
  /** floor를 적지 않으면 내가 있는 층으로 본다. */
  heightAt(x: number, z: number, floor?: number): number;
  /** 땅의 법선을 target에 넣어 돌려준다. */
  normalAt(x: number, z: number, target: Vector3): Vector3;
  surfaceAt(x: number, z: number): Surface;
  /** 도로 위이면 1, 도로에서 멀면 0 */
  roadAt(x: number, z: number): number;
  /** position의 x, z를 장애물과 깊은 물, 월드의 끝에서 밀어낸다. 부딪혔으면 true이다. */
  resolve(position: Vector3, radius: number): boolean;
  /** a에서 b로 가는 선이 장애물이나 언덕에 막히기 전까지의 비율(0..1). 카메라가 사용한다. */
  clearance(from: Vector3, to: Vector3, radius: number): number;
  add(collider: Collider): void;
  /** 땅 위로 올라가서 걸을 수 있는 판을 놓는다. angle은 상자 장애물과 같다. */
  addPlatform?(platform: { x: number; z: number; half: [number, number]; angle: number; y: number; surface: Surface }): void;
}

/** 저녁부터 새해 아침까지의 시간. 값의 뜻은 timeline.ts에 있다. */
export interface SkyClock {
  value: number;
  /** 1초에 value가 늘어나는 양. 0이면 멈춘다. */
  rate: number;
  /** 시간이 제 빠르기로 흐르고 있으면 true. 멈추거나 다시 감는 동안에는 드론이 하늘에 남지 않는다. */
  running: boolean;
  /** 해의 고도(라디안). 수평선 아래이면 음수이다. */
  readonly elevation: number;
  readonly sunDirection: Vector3;
  /** 새해 카운트다운 행사를 하는 동안, 새해 0시를 0으로 하는 시각(초). 이때는 드론이 행사의 그림을 그린다. 행사가 없으면 null이다. */
  gala: number | null;
}

export interface ParticleOptions {
  at: Vector3;
  velocity?: Vector3;
  /** 퍼지는 정도(m/s) */
  spread?: number;
  color: Color | string;
  size?: number;
  life?: number;
  gravity?: number;
  count?: number;
  /** true이면 빛나는 점, false이면 연기나 먼지 */
  glow?: boolean;
}

/** 게임이 월드에서 사용하는 기능 */
/** 자전거나 오토바이 한 대의 모델. 게임이 부품을 움직이고, 멀어지면 월드가 가벼운 모양으로 바꾼다. */
export interface BikeModel {
  readonly spot: BikeSpot;
  readonly root: Object3D;
  /** 핸들과 앞바퀴, 뒷바퀴, 페달. 오토바이에는 페달이 없다. */
  readonly steering: Object3D;
  readonly front: Object3D;
  readonly rear: Object3D;
  readonly crank: Object3D | null;
}

export interface WorldApi {
  readonly group: Group;
  readonly terrain: Terrain;
  readonly clock: SkyClock;
  /** 땅 위의 높이까지 계산한 자리 */
  readonly spots: Record<SpotName, Vector3>;
  readonly headings: Record<SpotName, number>;
  readonly pouches: readonly Vector3[];
  /** 거리에 놓인 자전거와 오토바이 */
  readonly bikes: readonly BikeModel[];
  /** 지도에 그리는 건물 자리 [x, z, 폭의 절반, 깊이의 절반, 방향, …]와 골목 */
  readonly plots: readonly (readonly number[])[];
  readonly lanes: readonly { w: number; points: readonly (readonly [number, number])[] }[];
  /** 들어갈 수 있는 건물의 방 */
  readonly rooms: RoomMap;
  /** 방의 등과 화면을 켜고 끈다. */
  switchRoom(id: number, switches: RoomSwitches): void;
  /** 가까이 가면 가게의 문이 열리는 사람들의 자리 */
  guests: readonly Vector3[];
  /** 가게의 문이 열리거나 닫힐 때 부른다. */
  onDoor: ((site: RoomSite, open: boolean) => void) | null;
  /** 해변 바다의 높이(파도 포함) */
  waterAt(x: number, z: number): number;
  /** props.glb의 이름으로 새 물체를 만든다. 게임이 group에 직접 붙인다. */
  prop(name: string): Object3D;
  /** 월드에 놓인 모델에서 움직이는 부품. 예: 'bell.bell', 'swing.seat', 'car.wheel-fl', 'bus.body' */
  part(name: string): Object3D | null;
  /** 월드가 이미 놓아 둔 소품의 이름('campfire-pot', 'bench', 'letter-box'). 여기에 있으면 게임은 같은 자리에 놓지 않는다. */
  readonly placed?: ReadonlySet<string>;
  readonly particles: { emit(options: ParticleOptions): void };
  readonly hearts: { emit(at: Vector3, height: number): void };
  readonly prints: { stamp(x: number, y: number, z: number, heading: number): void };
  /** 모닥불, 불꽃처럼 주변을 비추는 빛. 가까운 것 몇 개만 실제로 비춘다. intensity가 0이면 꺼진다. */
  light(id: string, at: Vector3, color: string, intensity: number, radius: number): void;
  /** 하늘 전체가 잠깐 밝아지는 효과(불꽃놀이) */
  flash(color: string, strength: number): void;
  /** 차의 전조등과 후미등. vehicle은 0이 가족 버스, 1이 오픈카이고 brake는 0..1이다. */
  setCarLights(vehicle: number, on: boolean, brake: number): void;
  update(dt: number, time: number, camera: Vector3, focus: Vector3): void;
}
