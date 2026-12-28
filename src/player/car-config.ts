/**
 * 자동차의 치수와 성격. 길이는 m, 각도는 라디안, 속도는 m/s이다.
 * 자리는 차체의 원점(바닥 가운데)을 기준으로 하며, 차가 +z를 볼 때 +x가 차의 왼쪽(운전석)이다.
 */
export const carSeats = {
  /** 앉는 면의 가운데 [x, y, z] */
  driver: [0.4, 0.42, -0.3],
  passenger: [-0.4, 0.42, -0.3],
  /** 등받이에 기대는 각도 */
  recline: 0.1,
  /** 발을 올려놓는 자리. 앉은 자리에서 옆, 바닥에서 위, 앉은 자리에서 앞으로 떨어진 거리이다. */
  foot: [0.09, 0.25, 0.5],
} as const;

/** 핸들의 가운데 [x, y, z], 반지름, 앞으로 기운 각도. 손을 올려놓을 자리를 계산할 때 쓴다. */
export const steeringWheel = { at: [0.4, 0.695, 0.015], radius: 0.165, tilt: 0.43 } as const;

/** 캐릭터 모델에서 앉는 면의 높이. sit 동작에서 원점은 발바닥이다. */
export const SEAT_SURFACE = 0.42;

export const carShape = {
  halfWidth: 0.85,
  halfLength: 1.85,
  /** 부딪힘을 검사하는 원 두 개의 자리(앞뒤)와 반지름 */
  probe: 1.0,
  probeRadius: 0.92,
  wheelBase: 2.25,
  track: 1.44,
  wheelRadius: 0.3,
  /** 내렸을 때 서는 자리(차의 가운데에서 옆으로) */
  doorStep: 1.55,
} as const;

export const carTuning = {
  /** 도로에서 낼 수 있는 가장 빠른 속도. 약 70 km/h */
  topSpeed: 19.5,
  reverseSpeed: 5,
  acceleration: 4.6,
  brake: 9.5,
  handbrake: 6.5,
  /** 가속 페달에서 발을 뗐을 때 줄어드는 빠르기 */
  coast: 0.55,
  /** 가장 많이 꺾은 앞바퀴의 각도. 빠를수록 fastSteer에 가까워진다. */
  slowSteer: 0.58,
  fastSteer: 0.075,
  /** 핸들이 돌아가는 빠르기 */
  steerIn: 3.2,
  steerOut: 5,
  /** 타이어가 버티는 옆 방향 가속도. 넘으면 미끄러진다. */
  grip: 8.2,
  /** 옆으로 미끄러지는 속도가 줄어드는 빠르기 */
  slideOut: 7,
  slideOutHandbrake: 1.5,
} as const;

/** 길 밖에서 낼 수 있는 속도의 비율, 굴러가는 저항(m/s²), 타이어가 버티는 비율 */
export const surfaceFeel: Record<string, { speed: number; drag: number; grip: number }> = {
  road: { speed: 1, drag: 0, grip: 1 },
  wood: { speed: 0.55, drag: 0.4, grip: 0.9 },
  grass: { speed: 0.5, drag: 1.3, grip: 0.7 },
  sand: { speed: 0.4, drag: 2.1, grip: 0.55 },
  wet: { speed: 0.42, drag: 1.7, grip: 0.6 },
  rock: { speed: 0.36, drag: 1.6, grip: 0.8 },
  snow: { speed: 0.42, drag: 1.5, grip: 0.45 },
  water: { speed: 0.12, drag: 5, grip: 0.5 },
};
