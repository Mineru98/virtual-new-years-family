/** 받은 상태를 보관하는 개수 */
const KEEP = 24;
const MIN_DELAY = 0.09;
const MAX_DELAY = 0.6;
/** 가만히 있을 때는 가끔만 보내므로, 이보다 긴 간격은 보내는 간격으로 치지 않는다(초). */
const PAUSE = 0.6;
/** 재생 시각을 맞출 때 빠르거나 느려지는 정도의 한계. 갑자기 건너뛰면 차가 튀어 보인다. */
const SLEW = 0.15;
const JUMP = 0.5;

export interface Segment {
  from: Float64Array;
  to: Float64Array;
  /** from과 to 사이의 위치(0..1) */
  t: number;
  /** from과 to 사이의 시간(초) */
  span: number;
  /** 마지막 상태보다 지나간 시간(초). 새 상태가 제때 오면 0이다. */
  late: number;
}

/**
 * 상대가 보낸 상태를 보낸 시각에 맞춰 다시 재생한다. 통신이 들쭉날쭉한 만큼 조금 늦게 보여 준다.
 * 각 줄의 첫 번째 값은 보낸 쪽의 시각(ms)이다. 매 프레임 새 객체를 만들지 않는다.
 */
export class Timeline {
  private readonly rows: Float64Array[];
  private head = 0;
  private count = 0;
  private clock = 0;
  /** 보낸 쪽의 시각에서 내 시각을 뺀 값 */
  private offset = 0;
  /** 지금 보여 주는 때(보낸 쪽의 시각, 초) */
  private playing = 0;
  private jitter = 0.02;
  /** 상태가 오는 간격(초). 직접 이어졌으면 0.1초쯤이고, 여럿이 서버를 거치면 0.27초쯤이다. */
  private spacing = MIN_DELAY;
  private readonly segment: Segment;

  constructor(private readonly width: number) {
    this.rows = Array.from({ length: KEEP }, () => new Float64Array(width));
    this.segment = { from: this.rows[0], to: this.rows[0], t: 1, span: 0, late: 0 };
  }

  get active(): boolean {
    return this.count > 0;
  }

  clear(): void {
    this.count = 0;
  }

  /** 마지막으로 받은 상태 */
  get latest(): Float64Array {
    return this.rows[(this.head + KEEP - 1) % KEEP];
  }

  push(values: readonly number[]): void {
    if (this.count > 0 && values[0] <= this.latest[0]) {
      // 새로 고친 상대는 시각이 처음부터 다시 시작한다.
      if (this.latest[0] - values[0] < 3000) return;
      this.clear();
    }
    if (this.count > 0) {
      const step = (values[0] - this.latest[0]) / 1000;
      if (step < PAUSE) this.spacing += (step - this.spacing) * 0.15;
    }
    const row = this.rows[this.head];
    for (let i = 0; i < this.width; i++) row[i] = values[i] ?? 0;
    this.head = (this.head + 1) % KEEP;
    this.count = Math.min(KEEP, this.count + 1);
    const raw = values[0] / 1000 - this.clock;
    if (this.count === 1 || Math.abs(raw - this.offset) > 1) {
      this.offset = raw;
      this.playing = this.goal;
      return;
    }
    const gap = raw - this.offset;
    this.jitter += (Math.abs(gap) - this.jitter) * 0.08;
    // 빨리 도착한 것이 실제 시간에 가깝다. 늦은 것은 조금만 반영한다.
    this.offset += gap * (gap > 0 ? 0.3 : 0.03);
  }

  private get goal(): number {
    // 다음 상태가 올 때까지 이어서 움직일 수 있도록, 오는 간격만큼은 늦게 보여 준다.
    return this.clock + this.offset - Math.min(MAX_DELAY, Math.max(MIN_DELAY, this.spacing) + this.jitter * 2.5);
  }

  update(dt: number): void {
    this.clock += dt;
    this.playing += dt;
    const error = this.goal - this.playing;
    this.playing += Math.abs(error) > JUMP ? error : Math.max(-SLEW * dt, Math.min(SLEW * dt, error));
  }

  sample(): Segment | null {
    if (this.count === 0) return null;
    const { segment, playing: now } = this;
    let to = this.latest;
    segment.late = Math.max(0, now - to[0] / 1000);
    for (let i = 2; i <= this.count; i++) {
      const from = this.rows[(this.head + KEEP - i) % KEEP];
      if (from[0] / 1000 <= now || i === this.count) {
        segment.from = from;
        segment.to = to;
        segment.span = (to[0] - from[0]) / 1000;
        segment.t = segment.span > 0 ? Math.max(0, Math.min(1, (now - from[0] / 1000) / segment.span)) : 1;
        return segment;
      }
      to = from;
    }
    segment.from = to;
    segment.to = to;
    segment.span = 0;
    segment.t = 1;
    return segment;
  }
}
