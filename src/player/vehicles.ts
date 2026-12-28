/**
 * 차의 치수와 성격. 길이는 m, 각도는 라디안, 속도는 m/s이다.
 * 자리는 차체의 원점(바닥 가운데)을 기준으로 하며, 차가 +z를 볼 때 +x가 차의 왼쪽(운전석)이다.
 */
export interface VehicleSpec {
  /** 월드에서 부품을 찾는 이름. part(`${model}.body`) */
  model: 'bus' | 'car';
  name: string;
  /** 첫 번째 자리의 번호(PLACE). 0번 자리가 운전석이다. */
  firstPlace: number;
  /** 앉는 면의 가운데 [x, y, z]와 바라보는 방향(차의 앞이 0) */
  seats: readonly { at: readonly [number, number, number]; turn: number }[];
  /** 등받이에 기대는 각도 */
  recline: number;
  /** 바닥이 앉은 면과 가까워서 다리를 앞으로 뻗어야 하는 차에서 발이 놓이는 자리. 앉는 면의 가운데에서 [옆, 아래, 앞]으로 떨어진 거리이다. */
  foot?: readonly [number, number, number];
  steeringWheel: { at: readonly [number, number, number]; radius: number; tilt: number };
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
  topSpeed: number;
  acceleration: number;
  /** 길이가 길수록 천천히 돈다. */
  slowSteer: number;
  /** 1이면 가볍고, 클수록 핸들이 천천히 꺾이고 차체가 느리게 출렁인다. */
  heft: number;
  /** 뒤따르는 카메라의 거리와 높이 */
  camera: { back: number; up: number };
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
    acceleration: 4.6,
    slowSteer: 0.58,
    heft: 1,
    camera: { back: 6, up: 2.4 },
  },
];
