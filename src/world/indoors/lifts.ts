import type { Collider } from '../api';
import { CABIN, gateOf, inward, type Lift, type RoomSite } from './site';

const DOORS = 1.1;
/** 1초에 오르는 높이(m)와, 가장 짧고 긴 시간(초) */
const PACE = 9;
const RIDE = [2.6, 11] as const;

/** 승강기 한 대를 움직인다. 어느 층으로 갈지는 모두가 함께 보는 상태(Shared.rooms)가 정하고, 움직임은 화면마다 똑같이 계산한다. */
export class LiftRun {
  private stage: 'idle' | 'closing' | 'moving' | 'opening' = 'idle';
  private to = 0;
  private time = 0;
  private from = 0;
  private readonly gates: { gate: Collider; stop: number | null }[];

  constructor(readonly lift: Lift, add: (gate: Collider) => void) {
    this.gates = [{ gate: gateOf(lift.cabin), stop: null }, ...lift.stops.map(({ site }, stop) => ({ gate: gateOf(site), stop }))];
    for (const { gate } of this.gates) add(gate);
    this.latch();
  }

  get moving(): boolean {
    return this.stage !== 'idle';
  }

  /** 문이 닫히고 오르내리는 중이면 가는 층, 멈춰 있으면 지금 층 */
  get target(): number {
    return this.to;
  }

  go(stop: number, now: boolean): void {
    const { lift } = this;
    if (!lift.stops[stop]) return;
    // 움직이는 사이에 가는 층이 바뀌면 지금 높이에서 다시 시작한다.
    if (this.stage === 'moving' && stop !== this.to) [this.from, this.time] = [lift.cabin.y, 0];
    this.to = stop;
    if (now) {
      Object.assign(lift, { at: stop, open: 1 });
      lift.cabin.y = lift.stops[stop].site.y;
      this.stage = 'idle';
      this.level();
      this.latch();
    } else if (this.stage === 'idle' && stop !== lift.at) this.stage = 'closing';
  }

  /** 도착한 순간에 true */
  update(dt: number): boolean {
    const { lift } = this;
    const { cabin, stops } = lift;
    if (this.stage === 'closing') {
      lift.open = Math.max(0, lift.open - dt / DOORS);
      if (lift.open === 0) {
        this.stage = 'moving';
        this.time = 0;
        this.from = cabin.y;
      }
    } else if (this.stage === 'moving') {
      const goal = stops[this.to].site.y;
      const long = Math.max(RIDE[0], Math.min(RIDE[1], Math.abs(goal - this.from) / PACE));
      this.time = Math.min(1, this.time + dt / long);
      const t = this.time;
      cabin.y = this.from + (goal - this.from) * t * t * t * (t * (t * 6 - 15) + 10);
      this.level();
      if (t === 1) {
        lift.at = this.to;
        this.stage = 'opening';
        this.latch();
        return true;
      }
    } else if (this.stage === 'opening') {
      lift.open = Math.min(1, lift.open + dt / DOORS);
      // 문이 열리는 동안 다른 층에서 불렀으면 다 연 뒤에 간다.
      if (lift.open === 1) this.stage = this.to === lift.at ? 'idle' : 'closing';
    }
    this.latch();
    return false;
  }

  private level(): void {
    const { cabin, stops } = this.lift;
    const [low, high] = [stops[0].site.y, stops[stops.length - 1].site.y];
    this.lift.rise = (cabin.y - low) / Math.max(1, high - low);
  }

  private latch(): void {
    const { open, at } = this.lift;
    for (const { gate, stop } of this.gates) gate.ajar = open > 0.55 && (stop === null || stop === at);
  }
}

/** 방이나 승강기 칸에 있던 사람이 발을 옮긴 뒤에 서 있는 곳. 문이 열려 있을 때만 바뀐다. */
export function stepOver(site: RoomSite, x: number, z: number): RoomSite {
  const { lift } = site;
  if (!lift || lift.open < 0.3) return site;
  const p = inward(lift.cabin, x, z);
  const inside = p.z < -0.05 && p.z > -CABIN.d - 0.1 && Math.abs(p.x) < CABIN.w / 2 + 0.1;
  if (site === lift.cabin) return p.z > 0.05 ? lift.stops[lift.at].site : site;
  return inside && lift.stops[lift.at].site === site ? lift.cabin : site;
}
