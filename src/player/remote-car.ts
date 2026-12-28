import type { CarData } from '../net/messages';
import { Timeline } from '../net/timeline';
import type { CarBody } from './car-physics';
import { wrapAngle } from './motion';

/** 상태 비트 */
export const CAR_FLAG = { brake: 1, lights: 2 } as const;

/** 새 상태가 오지 않을 때 가던 대로 더 움직여 보는 시간(초) */
const COAST = 0.35;

/** 상대가 운전하는 차. 받은 위치와 속도를 곡선으로 이어서 끊김 없이 움직인다. */
export class RemoteCar {
  flags = 0;
  private readonly timeline = new Timeline(9);

  receive(car: CarData): void {
    this.timeline.push(car);
  }

  clear(): void {
    this.timeline.clear();
  }

  update(dt: number, body: CarBody): boolean {
    this.timeline.update(dt);
    const segment = this.timeline.sample();
    if (!segment) return false;
    const { from, to, t, span } = segment;
    const late = Math.min(COAST, segment.late);
    const velocity = (row: Float64Array, axis: 0 | 1) => {
      const sin = Math.sin(row[3]);
      const cos = Math.cos(row[3]);
      return axis === 0 ? sin * row[4] + cos * row[5] : cos * row[4] - sin * row[5];
    };
    const curve = (at: 1 | 2, axis: 0 | 1) => {
      const t2 = t * t;
      const t3 = t2 * t;
      // 메시지 간격이 길면(서 있다가 출발할 때) 속도를 믿지 않고 곧게 잇는다.
      const s = span < 0.5 ? span : 0;
      const straight = from[at] + (to[at] - from[at]) * t;
      const smooth = (2 * t3 - 3 * t2 + 1) * from[at] + (t3 - 2 * t2 + t) * s * velocity(from, axis) + (3 * t2 - 2 * t3) * to[at] + (t3 - t2) * s * velocity(to, axis);
      return (s > 0 ? smooth : straight) + velocity(to, axis) * late;
    };
    const mix = (at: number) => from[at] + (to[at] - from[at]) * t;
    const heading = wrapAngle(from[3] + wrapAngle(to[3] - from[3]) * t + to[6] * late);
    this.flags = (t < 0.5 ? from : to)[8];
    body.mirror(dt, curve(1, 0), curve(2, 1), heading, mix(4), mix(5), mix(6), mix(7), this.flags & CAR_FLAG.brake ? 1 : 0);
    return true;
  }
}
