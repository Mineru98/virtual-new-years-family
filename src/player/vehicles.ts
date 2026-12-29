/**
 * 탈것의 치수와 성격. 길이는 m, 각도는 라디안, 속도는 m/s이다.
 * 자리는 차체의 원점(바닥 가운데)을 기준으로 하며, 차가 +z를 볼 때 +x가 차의 왼쪽(운전석)이다.
 */
export interface BodySpec {
  name: string;
  /** 첫 번째 자리의 번호(PLACE). 0번 자리가 운전석이다. */
  firstPlace: number;
  /** 앉는 면의 가운데 [x, y, z]와 바라보는 방향(차의 앞이 0) */
  seats: readonly { at: readonly [number, number, number]; turn: number }[];
  /** 등받이에 기대는 각도 */
  recline: number;
  halfWidth: number;
  halfLength: number;
  /** 부딪힘을 검사하는 원들의 앞뒤 자리(z)와 반지름 */
  probes: readonly number[];
  probeRadius: number;
  wheelBase: number;
  track: number;
  wheelRadius: number;
  /** 내렸을 때 서는 자리(차의 가운데에서 옆으로) */
  doorStep: number;
  /** 보통 단(HOME)의 빠르기 */
  topSpeed: number;
  /** 단마다 낼 수 있는 가장 빠른 빠르기(m/s). HOME번째가 topSpeed이다. */
  gears: readonly number[];
  /** 단을 올렸을 때 잠깐 더 밀어 주는 힘(m/s²) */
  kick: number;
  /** 단을 바꾸는 동안 엔진의 힘이 끊기는 시간(초) */
  clutch: number;
  /** 폴짝 뛰는 높이(m) */
  hop: number;
  acceleration: number;
  /** 길이가 길수록 천천히 돈다. */
  slowSteer: number;
  /** 1이면 가볍고, 클수록 핸들이 천천히 꺾이고 차체가 느리게 출렁인다. */
  heft: number;
  /** 가벼워서 모래나 풀밭에서도 덜 느려지는 정도(0..1). 적지 않으면 0이다. */
  nimble?: number;
  /** 뒤따르는 카메라의 거리와 높이 */
  camera: { back: number; up: number };
}

export interface VehicleSpec extends BodySpec {
  /** 월드에서 부품을 찾는 이름. part(`${model}.body`) */
  model: 'bus' | 'car';
  /** 바닥이 앉은 면과 가까워서 다리를 앞으로 뻗어야 하는 차에서 발이 놓이는 자리. 앉는 면의 가운데에서 [옆, 아래, 앞]으로 떨어진 거리이다. */
  foot?: readonly [number, number, number];
  steeringWheel: { at: readonly [number, number, number]; radius: number; tilt: number };
}

export const vehicles: readonly [VehicleSpec, VehicleSpec] = [
  {
    model: 'bus',
    name: '가족 버스',
    firstPlace: 10,
    // 두 자리씩 네 줄. 뒤로 갈수록 조금씩 높아서 모두 앞이 보인다. 버스 모델(assets-src/3d-builds/bus)의 의자와 같은 자리이다.
    seats: [
      { at: [0.5, 0.8, 1.55], turn: 0 },
      { at: [-0.5, 0.8, 1.55], turn: 0 },
      { at: [0.5, 0.9, 0.47], turn: 0 },
      { at: [-0.5, 0.9, 0.47], turn: 0 },
      { at: [0.5, 1.0, -0.61], turn: 0 },
      { at: [-0.5, 1.0, -0.61], turn: 0 },
      { at: [0.5, 1.1, -1.69], turn: 0 },
      { at: [-0.5, 1.1, -1.69], turn: 0 },
    ],
    recline: 0.08,
    // 캐릭터의 팔이 짧아서(0.35 m) 핸들을 몸 가까이에 둔다.
    steeringWheel: { at: [0.5, 1.1, 1.86], radius: 0.185, tilt: 0.6 },
    halfWidth: 1.1,
    halfLength: 3.05,
    probes: [2, 0, -2],
    probeRadius: 1.12,
    wheelBase: 3.5,
    track: 1.8,
    wheelRadius: 0.38,
    doorStep: 1.75,
    topSpeed: 16.5,
    gears: [5.5, 9.5, 13, 16.5, 20.5, 24.5, 29],
    kick: 2.6,
    clutch: 0.3,
    hop: 0.34,
    acceleration: 3.4,
    slowSteer: 0.6,
    heft: 1.45,
    camera: { back: 9, up: 3.6 },
  },
  {
    model: 'car',
    name: '오픈카',
    firstPlace: 20,
    seats: [
      { at: [0.4, 0.42, -0.3], turn: 0 },
      { at: [-0.4, 0.42, -0.3], turn: 0 },
    ],
    recline: 0.1,
    foot: [0.09, 0.17, 0.5],
    steeringWheel: { at: [0.4, 0.695, 0.015], radius: 0.165, tilt: 0.43 },
    halfWidth: 0.85,
    halfLength: 1.85,
    probes: [1, -1],
    probeRadius: 0.92,
    wheelBase: 2.25,
    track: 1.44,
    wheelRadius: 0.3,
    doorStep: 1.55,
    topSpeed: 19.5,
    gears: [7, 11.5, 15.5, 19.5, 24, 29.5, 35.5, 42],
    kick: 5,
    clutch: 0.18,
    hop: 0.55,
    acceleration: 4.6,
    slowSteer: 0.58,
    heft: 1,
    camera: { back: 6, up: 2.4 },
  },
];

export type BikeKind = 'bicycle' | 'motorbike';

/** 두 바퀴 탈것. 모델(assets-src/3d-builds/bikes)과 같은 자리를 쓴다. */
export interface BikeSpec extends Omit<BodySpec, 'firstPlace'> {
  /** 핸들이 도는 축의 자리와 뒤로 누운 각도 */
  head: { at: readonly [number, number, number]; rake: number };
  /** 왼손이 잡는 자리와, 앞사람과 뒷사람의 왼발이 놓이는 자리. 오른쪽은 x의 부호를 바꾼다. */
  grip: readonly [number, number, number];
  pegs: readonly [readonly [number, number, number], readonly [number, number, number]];
  /** 페달이 도는 반지름. 0이면 발판에 그대로 올려 둔다. */
  crank: number;
  /** 옆으로 누웠을 때의 각도 */
  fall: number;
}

export const bikeSpecs: Record<BikeKind, BikeSpec> = {
  bicycle: {
    name: '자전거',
    seats: [
      { at: [0, 0.615, -0.15], turn: 0 },
      { at: [0, 0.625, -0.47], turn: 0 },
    ],
    recline: -0.06,
    head: { at: [0, 0.65, 0.366], rake: 0.276 },
    grip: [0.214, 0.89, 0.16],
    pegs: [[0.13, 0.25, -0.06], [0.1, 0.3, -0.42]],
    crank: 0.1,
    fall: 1.3,
    halfWidth: 0.24,
    halfLength: 0.75,
    probes: [0.42, -0.42],
    probeRadius: 0.32,
    wheelBase: 0.92,
    track: 0.3,
    wheelRadius: 0.27,
    doorStep: 0.75,
    topSpeed: 8.6,
    gears: [3, 5, 6.8, 8.6, 10.6, 12.8, 15.2, 18],
    kick: 2.8,
    clutch: 0.12,
    hop: 0.62,
    acceleration: 3.6,
    slowSteer: 0.72,
    heft: 0.6,
    nimble: 0.6,
    camera: { back: 4.1, up: 1.95 },
  },
  motorbike: {
    name: '오토바이',
    seats: [
      { at: [0, 0.62, -0.17], turn: 0 },
      { at: [0, 0.655, -0.47], turn: 0 },
    ],
    recline: -0.08,
    head: { at: [0, 0.72, 0.474], rake: 0.286 },
    grip: [0.28, 0.885, 0.215],
    pegs: [[0.17, 0.26, -0.02], [0.15, 0.35, -0.33]],
    crank: 0,
    fall: 1.22,
    halfWidth: 0.32,
    halfLength: 0.9,
    probes: [0.52, -0.52],
    probeRadius: 0.36,
    wheelBase: 1.16,
    track: 0.34,
    wheelRadius: 0.29,
    doorStep: 0.85,
    topSpeed: 17.5,
    gears: [6, 10.5, 14, 17.5, 22, 27, 32.5, 38.5],
    kick: 5.6,
    clutch: 0.14,
    hop: 0.8,
    acceleration: 5.4,
    slowSteer: 0.62,
    heft: 0.75,
    nimble: 0.55,
    camera: { back: 4.7, up: 2.05 },
  },
};

/** 출발하면 이 단까지는 저절로 올라가고, 그 위의 단은 직접 올려야 들어간다. */
export const HOME = 3;
/** 단마다 처음 밀어 주는 힘의 비율. 낮은 단은 힘이 세고 높은 단은 천천히 빨라진다. */
export const PULL = [1.6, 1.36, 1.16, 1, 0.94, 0.89, 0.85, 0.82] as const;
