/** 떨어지는 빠르기(m/s²)와 뛰어오르는 빠르기(m/s). 0.7초쯤 떠 있고 60 cm쯤 오른다. */
const FALL = 11;
const LIFT = 3.7;
/** 땅에 닿은 뒤 무릎을 굽혔다가 펴는 시간(초) */
const LANDING = 0.2;

/** 한 사람의 점프. 화면마다 따로 계산하고, 언제 뛰었는지만 서로 알려 준다. */
export class Leap {
  /** 땅에서 떨어진 높이(m) */
  height = 0;
  /** 이번 프레임에 땅에 닿았으면 true */
  landed = false;
  private rise = 0;
  private since = Infinity;

  /** 뛰어오른다. 이미 떠 있으면 false이다. */
  start(): boolean {
    if (this.flying) return false;
    this.rise = LIFT;
    this.height = 0.001;
    return true;
  }

  get flying(): boolean {
    return this.height > 0;
  }

  /** 몸이 눌린 정도(0..1). 땅에 닿은 순간에 가장 크다. 뛰어오를 때는 0보다 작아서 몸이 길어진다. */
  get squash(): number {
    if (this.flying) return -0.45 * Math.max(0, this.rise / LIFT);
    return this.since < LANDING ? Math.sin((1 - this.since / LANDING) * Math.PI * 0.5) : 0;
  }

  cancel(): void {
    this.height = this.rise = 0;
    this.since = Infinity;
  }

  update(dt: number): void {
    this.landed = false;
    this.since += dt;
    if (!this.flying) return;
    this.rise -= FALL * dt;
    this.height += this.rise * dt;
    if (this.height > 0) return;
    this.height = this.rise = 0;
    this.landed = true;
    this.since = 0;
  }
}
