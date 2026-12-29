import type { FigureId } from '../family';

/** 두 캐릭터 모델 가운데 어느 것으로 만드는지. a는 스웨터와 바지, b는 코트와 긴 머리이다. */
export type Base = 'a' | 'b';

/** 원래 모델의 엉덩이 높이, 엉덩이에서 머리 뼈까지, 엉덩이에서 어깨까지, 머리 뼈에서 눈까지, 어깨에서 손목까지의 길이(m) */
const lengths: Record<Base, { hips: number; back: number; shoulder: number; eye: number; arm: number }> = {
  a: { hips: 0.47, back: 0.46, shoulder: 0.35, eye: 0.136, arm: 0.35 },
  b: { hips: 0.43, back: 0.42, shoulder: 0.32, eye: 0.136, arm: 0.32 },
};

interface Proportion {
  readonly base: Base;
  /** 모자와 머리 장식까지 잰 키(m) */
  readonly height: number;
  /** 머리 뼈에서 가장 높은 곳까지의 길이(m). build-figures.mjs가 잰 값이다. */
  readonly crown: number;
  /** 다리 길이. 엉덩이의 높이도 함께 바뀌므로 발은 늘 땅에 닿는다. */
  readonly leg: number;
  readonly torso: number;
  readonly arm: number;
  readonly head: number;
  /** 등이 앞으로 굽은 정도(라디안) */
  readonly stoop?: number;
}

/**
 * 모습마다 다른 몸의 비율. 모두 원래 모델에 대한 배율이고, 뼈를 고르게 키우고 줄이는 것이라서 어떤 동작에서도 찌그러지지 않는다.
 * scale은 정한 키가 되도록 몸 전체에 곱하는 값이다.
 */
export interface Build extends Proportion {
  readonly scale: number;
}

const fit = (shape: Proportion): Build => {
  const { hips, back } = lengths[shape.base];
  return { ...shape, scale: shape.height / (hips * shape.leg + back * shape.torso + shape.crown * shape.head) };
};

export const builds: Record<FigureId, Build> = {
  grandpa: fit({ base: 'a', height: 1.44, crown: 0.434, leg: 0.92, torso: 1, arm: 0.98, head: 1.03, stoop: 0.09 }),
  grandma: fit({ base: 'b', height: 1.36, crown: 0.454, leg: 0.9, torso: 0.98, arm: 0.96, head: 1.03, stoop: 0.11 }),
  dad: fit({ base: 'a', height: 1.55, crown: 0.404, leg: 1.06, torso: 1.03, arm: 1.04, head: 0.96 }),
  mom: fit({ base: 'b', height: 1.47, crown: 0.455, leg: 1.06, torso: 1, arm: 1.01, head: 0.97 }),
  uncle: fit({ base: 'a', height: 1.52, crown: 0.438, leg: 1.09, torso: 1, arm: 1.03, head: 0.98 }),
  aunt: fit({ base: 'b', height: 1.45, crown: 0.422, leg: 1.07, torso: 0.98, arm: 1, head: 0.99 }),
  elderSon: fit({ base: 'a', height: 1.33, crown: 0.404, leg: 0.98, torso: 0.95, arm: 0.96, head: 1.03 }),
  elderDaughter: fit({ base: 'b', height: 1.36, crown: 0.572, leg: 0.98, torso: 0.94, arm: 0.95, head: 1.03 }),
  son: fit({ base: 'a', height: 1.06, crown: 0.57, leg: 0.8, torso: 0.86, arm: 0.84, head: 1.12 }),
  daughter: fit({ base: 'b', height: 1, crown: 0.519, leg: 0.8, torso: 0.86, arm: 0.84, head: 1.12 }),
  youngerSon: fit({ base: 'a', height: 0.9, crown: 0.57, leg: 0.68, torso: 0.8, arm: 0.76, head: 1.2 }),
  youngerDaughter: fit({ base: 'b', height: 0.83, crown: 0.432, leg: 0.68, torso: 0.8, arm: 0.76, head: 1.2 }),
};

/** 바닥에 앉았을 때 엉덩이 뼈의 높이. 몸 전체의 배율을 곱하기 전의 값(m)이다. */
export const floorHips = ({ base, leg, torso }: Build): number => 0.112 * (0.4 * leg + 0.6 * torso) * (base === 'a' ? 1 : 0.915);

/** 발바닥에서 눈까지의 높이(m). 서 있을 때와 의자에 앉을 때는 거의 같고, 바닥에 앉으면 다리 길이만큼 낮다. */
export function eyeHeightOf(build: Build, onFloor = false): number {
  const { base, scale, leg, torso, head } = build;
  const { hips, back, eye } = lengths[base];
  return scale * ((onFloor ? floorHips(build) : hips * leg) + back * torso + eye * head);
}

/** 서 있을 때 어깨의 높이(m) */
export const shoulderOf = ({ base, scale, leg, torso }: Build): number => scale * (lengths[base].hips * leg + lengths[base].shoulder * torso);

/** 어깨에서 손목까지의 길이(m) */
export const armOf = ({ base, scale, arm }: Build): number => scale * arm * lengths[base].arm;

/** 앉아 있을 때 발바닥에서 앉은 면까지의 높이(m). 바닥에 앉으면 옷이 눌리는 만큼만 남는다. */
export const seatHeightOf = ({ scale, leg }: Build, onFloor: boolean): number => (onFloor ? 0.015 : 0.42 * scale * leg);

type Joint = 'root' | 'hips' | 'upper-leg' | 'upper-arm' | 'head';

/**
 * 뼈마다의 배율. 뼈의 배율은 자식에게 이어지므로 부모의 배율로 나눈다.
 * root를 줄이면 엉덩이의 이동까지 함께 줄어서, 동작 파일을 고치지 않아도 발이 땅에 닿는다.
 */
export const jointScales = ({ leg, torso, arm, head }: Build): Record<Joint, number> => ({
  root: leg,
  hips: torso / leg,
  'upper-leg': leg / torso,
  'upper-arm': arm / torso,
  head: head / torso,
});
