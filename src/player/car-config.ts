/** 두 차가 함께 쓰는 성격. 차마다 다른 치수와 속도는 vehicles.ts에 있다. 길이는 m, 각도는 라디안, 속도는 m/s이다. */
export const carTuning = {
  reverseSpeed: 5,
  brake: 9.5,
  handbrake: 6.5,
  /** 가속 페달에서 발을 뗐을 때 줄어드는 빠르기 */
  coast: 0.55,
  /** 빠르게 달릴 때 가장 많이 꺾은 앞바퀴의 각도. 느릴 때의 각도는 차마다 다르다(slowSteer). */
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
