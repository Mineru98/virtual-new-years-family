import type { CarData } from '../net/messages';
import { Timeline } from '../net/timeline';
import type { CarBody } from './car-physics';
import { wrapAngle } from './motion';

/** 상태 비트 */
export const CAR_FLAG = { brake: 1, lights: 2, hop: 32 } as const;
/** 세 번째 비트부터 세 자리에는 지금 단이 들어 있다. */
export const GEAR_AT = 2;

/** 새 상태가 오지 않으면 가던 대로 더 움직이면서 점점 느려진다. 끝까지 오지 않으면 이 시간(초)만큼 더 간 곳에서 멈춘다. */
const COAST = 0.55;

/** 다른 사람이 운전하는 차. 받은 위치와 속도를 곡선으로 이어서 끊김 없이 움직인다. */
export class RemoteCar {
  flags = 0;
  /** 마지막 상태를 받고 지난 시간(초) */
  silence = Infinity;
  /** 처음부터 다시 받기 시작할 때마다 커진다. */
  source = 0;
  private readonly timeline = new Timeline(9);
  private from: string | null = null;

  /** 운전하는 사람이 바뀌면 시각도 달라지므로 처음부터 다시 받는다. */
  receive(car: CarData, from: string): void {
    if (from !== this.from) {
      this.timeline.clear();
      this.source++;
    }
    this.from = from;
    this.silence = 0;
    this.timeline.push(car);
  }

  clear(): void {
    this.timeline.clear();
    this.from = null;
    this.silence = Infinity;
  }

  update(dt: number, body: CarBody): boolean {
    this.silence += dt;
    this.timeline.update(dt);
    const segment = this.timeline.sample();
    if (!segment) return false;
    const { from, to, t, span } = segment;
    const fade = Math.exp(-segment.late / COAST);
    const late = COAST * (1 - fade);
    // 메시지 간격이 길면(서 있다가 출발할 때) 속도를 믿지 않고 곧게 잇는다.
    const s = span < 0.5 ? span : 0;
    const heading = wrapAngle(from[3] + wrapAngle(to[3] - from[3]) * t + to[6] * late);
    const before = this.flags;
    this.flags = (t < 0.5 ? from : to)[8];
    if (this.flags & ~before & CAR_FLAG.hop) body.hop();
    body.mirror(dt, curve(from, to, t, s, late, 1), curve(from, to, t, s, late, 2), heading, mix(from, to, t, 4) * fade, mix(from, to, t, 5) * fade, mix(from, to, t, 6) * fade, mix(from, to, t, 7), this.flags & CAR_FLAG.brake ? 1 : 0);
    body.follow((this.flags >> GEAR_AT) & 7);
    return true;
  }
}

const mix = (from: Float64Array, to: Float64Array, t: number, at: number): number => from[at] + (to[at] - from[at]) * t;

/** 월드에서 본 속도. at이 1이면 x, 2이면 z이다. */
const velocity = (row: Float64Array, at: 1 | 2): number => {
  const sin = Math.sin(row[3]);
  const cos = Math.cos(row[3]);
  return at === 1 ? sin * row[4] + cos * row[5] : cos * row[4] - sin * row[5];
};

/** 두 자리와 그때의 속도를 모두 지나는 곡선 */
function curve(from: Float64Array, to: Float64Array, t: number, s: number, late: number, at: 1 | 2): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const smooth = (2 * t3 - 3 * t2 + 1) * from[at] + (t3 - 2 * t2 + t) * s * velocity(from, at) + (3 * t2 - 2 * t3) * to[at] + (t3 - t2) * s * velocity(to, at);
  return (s > 0 ? smooth : mix(from, to, t, at)) + velocity(to, at) * late;
}
