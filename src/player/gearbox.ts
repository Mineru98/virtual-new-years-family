/** 지금 들어간 단과 단마다의 빠르기. 탈것의 움직임(CarBody)을 그대로 넘긴다. */
export interface GearBox {
  /** 지금 단(0부터) */
  readonly gear: number;
  /** 모래나 풀밭처럼 느린 땅에서 1보다 작아지는, 단마다의 빠르기의 비율 */
  readonly footing?: number;
  readonly spec: { readonly gears: readonly number[] };
}

/** 앞 단의 끝 빠르기에서 이만큼 되는 곳에서 회전수가 시작한다. 그래서 단을 올리면 바늘이 절반쯤으로 떨어진다. */
const START = 0.75;

/** 엔진의 회전수. 0은 겨우 도는 때, 1은 그 단의 끝이고, 단을 막 내렸을 때는 1을 넘는다. */
export function revsOf(speed: number, { gear, footing = 1, spec: { gears } }: GearBox): number {
  const from = gear > 0 ? gears[gear - 1] * START : 0;
  return Math.max(0, Math.min(1.2, (Math.abs(speed) / footing - from) / (gears[gear] - from)));
}

/** 바늘이 이 사이에 있을 때 단을 올리면 가장 힘차게 붙는다. */
export const SWEET = [0.72, 1.01] as const;
