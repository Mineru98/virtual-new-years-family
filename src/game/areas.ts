import { map } from '../world/layout';

/** 그 자리의 구역 이름. 겹치면 지도에서 앞에 적은 것을 쓴다. */
export function areaAt(x: number, z: number): string | null {
  return map.areas.find((area) => Math.hypot(x - area.x, z - area.z) < area.r)?.name ?? null;
}
