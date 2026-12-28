import { CatmullRomCurve3, Vector3 } from 'three';
import { roadLoop } from '../world/layout';
import type { CarInput } from './car-physics';
import { wrapAngle } from './motion';

/** 천천히 해안도로를 도는 속도(m/s). 약 32 km/h */
const CRUISE = 8.9;
/** 오른쪽 차로로 달리기 위해 가운데 선에서 벗어나는 거리(m) */
const LANE = 1.45;
const STEP = 2;

/** 도로의 가운데 선을 약 2 m 간격의 점으로 나눈 것. [x, z]가 이어진다. */
export const roadPath: Float32Array = (() => {
  const curve = new CatmullRomCurve3(roadLoop.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
  curve.arcLengthDivisions = 1200;
  const count = Math.round(curve.getLength() / STEP);
  const path = new Float32Array(count * 2);
  curve.getSpacedPoints(count).slice(0, count).forEach(({ x, z }, i) => path.set([x, z], i * 2));
  return path;
})();

const COUNT = roadPath.length / 2;
const wrap = (index: number): number => ((index % COUNT) + COUNT) % COUNT;

/** 도로에서 (x, z)와 가장 가까운 점의 번호. near를 주면 그 근처만 찾는다. */
export function nearestOnRoad(x: number, z: number, near = -1, range = 40): number {
  let best = 0;
  let least = Infinity;
  const from = near < 0 ? 0 : near - range;
  const to = near < 0 ? COUNT - 1 : near + range;
  for (let i = from; i <= to; i++) {
    const k = wrap(i) * 2;
    const distance = (roadPath[k] - x) ** 2 + (roadPath[k + 1] - z) ** 2;
    if (distance < least) {
      least = distance;
      best = wrap(i);
    }
  }
  return best;
}

export interface RoadPlace {
  x: number;
  z: number;
  heading: number;
}

/** index번 점의 오른쪽 차로 위치. direction이 1이면 점의 순서대로, -1이면 거꾸로 달린다. */
export function laneAt(index: number, direction: 1 | -1, target: RoadPlace): RoadPlace {
  const a = wrap(index - 1) * 2;
  const b = wrap(index + 1) * 2;
  const k = wrap(index) * 2;
  const heading = Math.atan2((roadPath[b] - roadPath[a]) * direction, (roadPath[b + 1] - roadPath[a + 1]) * direction);
  // 진행 방향의 오른쪽은 (-cos, sin)이다.
  target.x = roadPath[k] - Math.cos(heading) * LANE;
  target.z = roadPath[k + 1] + Math.sin(heading) * LANE;
  target.heading = heading;
  return target;
}

/** 해안도로를 따라 부드럽게 달리는 자동 드라이브 */
export class Autopilot {
  private at = -1;
  private direction: 1 | -1 = 1;
  private readonly ahead: RoadPlace = { x: 0, z: 0, heading: 0 };
  private readonly far: RoadPlace = { x: 0, z: 0, heading: 0 };
  private readonly input: CarInput = { throttle: 0, steer: 0, handbrake: false };

  start(x: number, z: number, heading: number): void {
    this.at = nearestOnRoad(x, z);
    const forward = laneAt(this.at, 1, this.ahead).heading;
    this.direction = Math.abs(wrapAngle(forward - heading)) <= Math.PI / 2 ? 1 : -1;
  }

  steer(x: number, z: number, heading: number, speed: number): CarInput {
    this.at = nearestOnRoad(x, z, this.at);
    const look = 5 + Math.max(0, speed) * 0.75;
    const next = laneAt(this.at + this.direction * Math.round(look / STEP), this.direction, this.ahead);
    const dx = next.x - x;
    const dz = next.z - z;
    const turn = wrapAngle(Math.atan2(dx, dz) - heading);
    // 뒤쪽을 봐야 하면 끝까지 꺾는다. 왼쪽으로 돌면 방향이 커지므로 부호를 뒤집는다.
    const { input } = this;
    input.steer = Math.max(-1, Math.min(1, -turn * (speed > 4 ? 2.4 : 1.6)));
    const bend = Math.abs(wrapAngle(laneAt(this.at + this.direction * 14, this.direction, this.far).heading - heading));
    const goal = Math.max(3, CRUISE * (1 - Math.min(0.45, bend * 0.55)) * (Math.abs(turn) > 0.9 ? 0.45 : 1));
    const gap = goal - speed;
    input.throttle = gap > 0 ? Math.min(0.75, 0.12 + gap * 0.35) : gap < -1.5 ? Math.max(-0.4, (gap + 1.5) * 0.15) : 0;
    return input;
  }
}
