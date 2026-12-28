/**
 * 월드의 지도. 좌표 단위는 m이고 +x가 동쪽(바다), +z가 남쪽, +y가 위쪽이다. 바다 높이는 y = 0이다.
 * 지형은 x, z가 모두 -512에서 512까지이다.
 */
export const WORLD_HALF = 512;

/** 해가 떠오르는 방위각. +x에서 +z 쪽으로 도는 각도(라디안)이다. */
export const SUN_AZIMUTH = (20 * Math.PI) / 180;

/** heading은 캐릭터와 같은 규칙이다. 0이면 +z, π/2이면 +x(바다)를 바라본다. */
export interface Spot {
  x: number;
  z: number;
  heading: number;
}

const SEA = Math.PI / 2;
const LAND = -Math.PI / 2;
const NORTH = Math.PI;
const SOUTH = 0;

export const spots = {
  /** 자동차가 처음 서 있는 해변 주차장 */
  car: { x: 101, z: 14, heading: SEA },
  spawnA: { x: 111, z: 5.5, heading: SEA },
  spawnB: { x: 111, z: 6.7, heading: SEA },
  /** 바다를 등지고 육지를 바라보는 2027 조형물. 사람은 서쪽에서 바라본다. */
  sculpture: { x: 131, z: -12, heading: LAND },
  foodtruck: { x: 103, z: -30, heading: SEA },
  campfire: { x: 126, z: 34, heading: LAND },
  lanterns: { x: 137, z: 20, heading: SEA },
  sparklers: { x: 121, z: -36, heading: SEA },
  fireworks: { x: 140, z: 48, heading: SEA },
  kite: { x: 137, z: -72, heading: SEA },
  cairn: { x: 131, z: 98, heading: SEA },
  pier: { x: 172, z: -214, heading: SEA },
  swing: { x: 322, z: 244, heading: 1.22 },
  mailbox: { x: 352, z: 286, heading: LAND },
  telescope: { x: 384, z: 262, heading: 1.22 },
  lighthouse: { x: 396, z: 296, heading: LAND },
  bell: { x: -206, z: 138, heading: SEA },
  benchNorth: { x: 113, z: -92, heading: SEA },
  benchSouth: { x: 112, z: 72, heading: SEA },
  benchHill: { x: -190, z: 156, heading: SEA },
  harbor: { x: 128, z: -246, heading: SEA },
  boatA: { x: 176, z: -262, heading: NORTH },
  boatB: { x: 190, z: -240, heading: SOUTH },
  boatC: { x: 420, z: -60, heading: -2.4 },
  /** 해돋이 방향에 있는 촛대바위 */
  candleRock: { x: 322, z: 88, heading: 0 },
} satisfies Record<string, Spot>;

export type SpotName = keyof typeof spots;

/** 두 사람이 함께 찾는 복주머니 12개의 자리. 십이지 순서(쥐, 소, 호랑이, 토끼, 용, 뱀, 말, 양, 원숭이, 닭, 개, 돼지)이다. */
export const pouchSpots: readonly { x: number; z: number }[] = [
  { x: 92, z: -52 }, { x: 58, z: -262 }, { x: -96, z: -318 }, { x: -214, z: -226 },
  { x: -268, z: -84 }, { x: -222, z: 122 }, { x: -98, z: 196 }, { x: 24, z: 226 },
  { x: 148, z: 128 }, { x: 236, z: 318 }, { x: 404, z: 316 }, { x: 206, z: -204 },
];

/** 순환 도로의 중심선(x, z). 닫힌 곡선이며 차는 어느 쪽으로든 달릴 수 있다. */
export const roadLoop: readonly [number, number][] = [
  [92, 14], [90, -50], [84, -118], [92, -178], [104, -232], [78, -286], [14, -314], [-62, -318],
  [-140, -292], [-204, -232], [-244, -158], [-262, -74], [-252, 8], [-222, 84], [-172, 146], [-108, 190],
  [-38, 222], [36, 244], [104, 270], [176, 304], [252, 326], [322, 318], [362, 284], [336, 254],
  [270, 246], [206, 234], [150, 198], [112, 140], [98, 76],
];

/** 도로 폭의 절반(m) */
export const ROAD_HALF_WIDTH = 3.4;
