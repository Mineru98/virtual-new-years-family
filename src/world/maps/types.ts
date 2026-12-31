import type { BikeKind } from '../../player/vehicles';

/** heading은 캐릭터와 같은 규칙이다. 0이면 +z, π/2이면 +x(바다)를 바라본다. */
export interface Spot {
  x: number;
  z: number;
  heading: number;
}

/** 모든 무대에 있는 자리. 게임은 이 이름만 알고, 좌표는 무대마다 다르다. */
export const spotNames = [
  /** 처음 들어오는 자리. 여덟 명까지 이 자리를 가운데에 두고 바다를 보며 반원으로 선다. */
  'spawn',
  /** 가족 버스와 오픈카가 처음 서 있는 자리 */
  'bus', 'car',
  'sculpture', 'foodtruck', 'campfire', 'lanterns', 'wishes', 'sparklers', 'fireworks', 'kite', 'cairn', 'yut',
  'pier', 'swing', 'mailbox', 'telescope', 'lighthouse', 'bell',
  'benchNorth', 'benchSouth', 'benchHill',
  'harbor', 'boatA', 'boatB', 'boatC', 'candleRock',
  /** 드론쇼와 해돋이가 가장 잘 보이는 자리 */
  'view',
  /** 들어가 볼 만한 건물의 문 앞. 광안리는 전망대가 있는 가장 높은 탑, 마을은 카페이다. */
  'visit',
] as const;

export type SpotName = (typeof spotNames)[number];

/** 바다 위에서 드론쇼와 불꽃놀이가 펼쳐지는 곳 */
export interface SkyStage {
  x: number;
  z: number;
  /** 드론 그림의 가운데 높이와 너비(m) */
  y: number;
  width: number;
}

/** 거리에 놓인 자전거나 오토바이. down은 -1이면 왼쪽, 1이면 오른쪽으로 누워 있고 0이면 서 있다. */
export interface BikeSpot extends Spot {
  kind: BikeKind;
  down: -1 | 0 | 1;
  /** 칠한 색. 적지 않으면 모델의 색 그대로이다. */
  paint?: string;
}

export interface Area {
  name: string;
  x: number;
  z: number;
  r: number;
}

/** 바다를 건너는 현수교. 다리는 z축을 따라 곧게 뻗고, 도로의 이 구간은 땅이 아니라 상판 위를 지난다. */
export interface Bridge {
  /** 상판 가운데의 x */
  x: number;
  /** 주탑 두 개의 z */
  towers: [number, number];
  /** 주케이블이 내려와 묶이는 앵커리지의 z */
  anchors: [number, number];
  /** 도로가 땅을 떠나는 곳과 다시 닿는 곳의 z */
  landings: [number, number];
  /** 주탑 꼭대기의 높이 */
  towerTop: number;
  /** 상판의 폭의 절반(난간 안쪽)과 트러스의 높이 */
  halfWidth: number;
  truss: number;
  /** 케이블이 가장 낮은 곳(가운데)이 상판보다 얼마나 높은지 */
  cableGap: number;
}

export interface WorldMap {
  /** 화면에 보이는 이름 */
  title: string;
  /** 해가 떠오르는 방위각. +x에서 +z 쪽으로 도는 각도(라디안)이다. */
  sunAzimuth: number;
  spots: Record<SpotName, Spot>;
  /** 함께 찾는 복주머니 12개의 자리. 십이지 순서(쥐, 소, 호랑이, 토끼, 용, 뱀, 말, 양, 원숭이, 닭, 개, 돼지)이다. */
  pouches: readonly { x: number; z: number }[];
  /** 순환 도로의 중심선 [x, z, 높이]. 닫힌 곡선이며 차는 어느 쪽으로든 달릴 수 있다. */
  road: readonly (readonly [number, number, number])[];
  stage: SkyStage;
  areas: readonly Area[];
  bikes: readonly BikeSpot[];
  bridge: Bridge | null;
}
