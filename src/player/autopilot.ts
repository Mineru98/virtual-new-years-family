import { CatmullRomCurve3, Vector3 } from 'three';
import { roadLoop } from '../world/layout';
import { widest, type CarBody, type CarInput, type Frame } from './car-physics';
import { wrapAngle } from './motion';

/** 해안도로를 도는 빠르기(m/s). 기어 단추로 하나씩 바꾼다. 처음에는 시속 58 km이다. */
const CRUISES = [6.5, 11, 16, 21, 26, 32, 38] as const;
const USUAL = 2;
/** 굽은 길에서 편하게 돌 수 있는 빠르기에 남겨 두는 여유와, 앞의 사람이나 차에 맞춰 줄이는 정도(m/s²) */
const MARGIN = 0.92;
const GENTLE = 4.6;
/** 앞이 막혔을 때 남기는 거리(m) */
const KEEP_CLEAR = 4.5;
/** 차로에 서 있는 차를 비켜 갈 때 넘어가는 거리(m) */
const PASSING = -1.75;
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

/** 도로의 index번 점에서 떨어진 거리(m) */
export const offRoad = (index: number, x: number, z: number): number => Math.hypot(roadPath[index * 2] - x, roadPath[index * 2 + 1] - z);

/** 타이어가 넉넉히 버티는 옆 방향 가속도와, 굽은 길 앞에서 미리 줄이는 정도(m/s²) */
const EASY_GRIP = 6.2;
const EASY_BRAKE = 5;
/** 도로의 점마다 편하게 돌 수 있는 빠르기(m/s). 앞뒤 8 m 사이에서 방향이 바뀐 만큼으로 정한다. */
const bends: Float32Array = (() => {
  const REACH = 4;
  const headingAt = (i: number) => Math.atan2(roadPath[wrap(i + 1) * 2] - roadPath[wrap(i - 1) * 2], roadPath[wrap(i + 1) * 2 + 1] - roadPath[wrap(i - 1) * 2 + 1]);
  return Float32Array.from({ length: COUNT }, (_, i) => {
    const turn = Math.abs(wrapAngle(headingAt(i + REACH) - headingAt(i - REACH)));
    return Math.sqrt((EASY_GRIP * REACH * 2 * STEP) / Math.max(turn, 1e-3));
  });
})();

const bendsOf = new WeakMap<Frame, Float32Array>();
/** 바퀴 사이가 긴 버스는 빨리 달릴 때 조금밖에 꺾지 못하므로, 굽은 곳마다 핸들로 돌 수 있는 빠르기까지 더 줄인다. */
function bendsFor(spec: Frame): Float32Array {
  let own = bendsOf.get(spec);
  if (own) return own;
  own = bends.map((most) => {
    const curve = EASY_GRIP / most ** 2;
    let speed = Math.min(most, 60);
    while (speed > 3 && Math.tan(widest(spec, speed)) / spec.wheelBase < curve * 1.35) speed *= 0.96;
    return speed;
  });
  bendsOf.set(spec, own);
  return own;
}

/** 도로의 index번 점에서 heading 쪽으로 speed로 달릴 때, 앞의 굽은 길을 편하게 돌 수 있는 지금의 빠르기(m/s) */
export function bendLimit(index: number, heading: number, speed: number, spec?: Frame): number {
  const limits = spec ? bendsFor(spec) : bends;
  const k = wrap(index + 1) * 2;
  const forward = Math.atan2(roadPath[k] - roadPath[index * 2], roadPath[k + 1] - roadPath[index * 2 + 1]);
  const direction = Math.abs(wrapAngle(forward - heading)) <= Math.PI / 2 ? 1 : -1;
  const steps = Math.ceil((speed * speed) / (2 * EASY_BRAKE) / STEP) + 4;
  let most = Infinity;
  for (let i = 0; i <= steps; i++) most = Math.min(most, Math.sqrt(limits[wrap(index + direction * i)] ** 2 + 2 * EASY_BRAKE * i * STEP));
  return most;
}

export interface RoadPlace {
  x: number;
  z: number;
  heading: number;
}

/** index번 점의 오른쪽 차로 위치. direction이 1이면 점의 순서대로, -1이면 거꾸로 달린다. out은 가운데 선에서 오른쪽으로 벗어난 거리이다. */
export function laneAt(index: number, direction: 1 | -1, target: RoadPlace, out = LANE): RoadPlace {
  const a = wrap(index - 1) * 2;
  const b = wrap(index + 1) * 2;
  const k = wrap(index) * 2;
  const heading = Math.atan2((roadPath[b] - roadPath[a]) * direction, (roadPath[b + 1] - roadPath[a + 1]) * direction);
  // 진행 방향의 오른쪽은 (-cos, sin)이다.
  target.x = roadPath[k] - Math.cos(heading) * out;
  target.z = roadPath[k + 1] + Math.sin(heading) * out;
  target.heading = heading;
  return target;
}

/** 해안도로를 따라 부드럽게 달리는 자동 드라이브 */
export class Autopilot {
  /** 앞을 막고 있는 사람이나 차까지의 거리(m). 없으면 Infinity이다. */
  gap = Infinity;
  /** 볼거리가 있으면 1보다 작아져서 천천히 달린다. */
  pace = 1;
  /** 길 옆에 사람이 가까이 있으면 넘지 않을 빠르기(m/s). 없으면 Infinity이다. */
  care = Infinity;
  /** true이면 앞에 서 있는 차를 비켜서 반대쪽 차로로 지나간다. */
  passing = false;
  private at = -1;
  private direction: 1 | -1 = 1;
  /** 고른 빠르기의 순서(CRUISES) */
  private level = USUAL;
  private cruise = 0;
  private out = LANE;
  private readonly ahead: RoadPlace = { x: 0, z: 0, heading: 0 };
  private readonly input: CarInput = { throttle: 0, steer: 0, handbrake: false };

  /** 빠르기를 하나 올리거나 내리고, 그 빠르기(m/s)를 돌려준다. most보다 빠른 것은 고르지 않는다. */
  adjust(step: 1 | -1, most: number): number {
    const top = CRUISES.reduce((best, speed, i) => (speed <= most * 0.97 ? i : best), 0);
    this.level = Math.max(0, Math.min(top, this.level + step));
    return CRUISES[this.level];
  }

  /** 처음보다 빠르게 골랐으면 true. 볼거리가 있어도 늦추지 않는다. */
  get eager(): boolean {
    return this.level > USUAL;
  }

  start(x: number, z: number, heading: number, speed = 0): void {
    this.level = USUAL;
    this.cruise = Math.max(CRUISES[0], speed);
    this.at = nearestOnRoad(x, z);
    const forward = laneAt(this.at, 1, this.ahead).heading;
    this.direction = Math.abs(wrapAngle(forward - heading)) <= Math.PI / 2 ? 1 : -1;
  }

  /** 길을 따라 meters만큼 앞의 차로 */
  lookAhead(meters: number, target: RoadPlace): RoadPlace {
    return laneAt(this.at + this.direction * Math.round(meters / STEP), this.direction, target, this.out);
  }

  steer(car: CarBody, dt = 1 / 60): CarInput {
    const { position: { x, z }, heading, speed } = car;
    this.at = nearestOnRoad(x, z, this.at);
    this.out += ((this.passing ? PASSING : LANE) - this.out) * (1 - Math.exp(-1.6 * dt));
    const look = 4 + Math.max(0, speed) * 0.45;
    const next = this.lookAhead(look, this.ahead);
    const dx = next.x - x;
    const dz = next.z - z;
    const turn = wrapAngle(Math.atan2(dx, dz) - heading);
    // 앞의 한 점을 지나는 원을 그리도록 앞바퀴를 꺾는다. 왼쪽으로 돌면 방향이 커지므로 부호를 뒤집는다.
    const { input } = this;
    const wheel = Math.atan((2 * Math.sin(turn) * car.spec.wheelBase) / Math.max(1, Math.hypot(dx, dz)));
    input.steer = Math.abs(turn) > 1.4 ? -Math.sign(turn) : Math.max(-1, Math.min(1, -wheel / widest(car.spec, speed)));
    // 속도를 갑자기 바꾸지 않도록 고른 빠르기와 볼거리에 맞춘 빠르기는 천천히 따라간다.
    this.cruise += (CRUISES[this.level] * this.pace - this.cruise) * (1 - Math.exp(-0.9 * dt));
    const free = Math.max(0, this.gap - KEEP_CLEAR);
    const bend = bendLimit(this.at, heading, Math.max(speed, 4), car.spec) * MARGIN;
    const clear = Math.max(2.4, Math.min(this.cruise, bend) * (Math.abs(turn) > 0.9 ? 0.45 : 1));
    const goal = Math.min(free * 0.8, Math.sqrt(2 * GENTLE * free), this.care, clear);
    const lack = goal - speed;
    const brake = free < 8 || lack < -3 ? 1 : 0.4;
    input.throttle = lack > 0 ? Math.min(1, 0.15 + lack * 0.4) : goal < clear && free > 8 ? Math.max(-1, lack * 0.35) : lack < -1.5 || free < 6 ? Math.max(-brake, Math.min(0, lack + (free < 6 ? 0 : 1.5)) * (free < 8 ? 0.5 : 0.15)) : 0;
    if (goal < 0.3 && speed < 0.4) input.throttle = 0;
    return input;
  }

}
