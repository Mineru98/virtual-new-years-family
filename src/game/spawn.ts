import type { Terrain } from '../world/api';
import { FAMILY_LIMIT } from '../player/family';
import { RADIUS } from '../player/motion';
import { Vector3 } from 'three';

/** 반원의 반지름(m)과 펼쳐지는 각도. 이웃한 두 사람은 1.1 m쯤 떨어진다. */
const ARC = { radius: 3, spread: (150 * Math.PI) / 180 } as const;
/** 가운데부터 채운다. 두세 명만 와도 흩어지지 않고 나란히 선다. */
const order = [3, 4, 2, 5, 1, 6, 0, 7];

export interface Standing {
  x: number;
  z: number;
  heading: number;
}

/**
 * 여덟 명까지 center의 뒤쪽에 반원으로 서서 heading을 함께 바라본다. index는 사람마다 다른 색의 번호(0..7)이므로,
 * 서로 물어보지 않아도 같은 자리에 서는 사람이 없다.
 */
export function arcPlace(center: { x: number; z: number }, heading: number, index: number): Standing {
  const turn = (order[index % FAMILY_LIMIT] / (FAMILY_LIMIT - 1) - 0.5) * ARC.spread;
  const back = -Math.cos(turn) * ARC.radius;
  const left = -Math.sin(turn) * ARC.radius;
  return {
    x: center.x + Math.sin(heading) * back + Math.cos(heading) * left,
    z: center.z + Math.cos(heading) * back - Math.sin(heading) * left,
    // 가운데를 살짝 바라보면 서로의 얼굴도 보인다.
    heading: heading + turn * 0.3,
  };
}

const probe = new Vector3();

/** 장애물과 겹치면 가까운 빈 곳으로 옮긴다. */
export function clearOf(terrain: Terrain, place: Standing): Standing {
  probe.set(place.x, terrain.heightAt(place.x, place.z), place.z);
  for (let i = 0; i < 4 && terrain.resolve(probe, RADIUS); i++);
  return { x: probe.x, z: probe.z, heading: place.heading };
}
