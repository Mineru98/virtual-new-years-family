import type { ClockData } from '../net/messages';
import type { SkyClock } from '../world/api';

/** 혼자 있을 때는 여명에서 상대를 기다린다. */
export const WAIT_AT = 0.55;
/** 둘이 만난 뒤(여명) 해가 떠오를 때까지, 그 뒤 아침이 될 때까지 걸리는 시간(초) */
const TO_SUNRISE = 210;
const TO_MORNING = 300;
/** 별밤에서 여명까지 걸리는 시간(초). 둘이 함께 있으면 조금 빠르다. */
const NIGHT_ALONE = 80;
const NIGHT_TOGETHER = 40;
/** 보여 주는 시간이 실제 시간을 따라가는 빠르기 */
const EASE = 1.5;

export type SkyScene = 'stars' | 'dawn' | 'sunrise' | 'morning';

/** 고른 하늘의 시간과 멈춤 여부. 해돋이는 해가 뜨기 30초쯤 전부터 이어서 흐른다. */
export const skyScenes: Record<SkyScene, { label: string; value: number; held: boolean }> = {
  stars: { label: '별밤', value: 0.05, held: true },
  dawn: { label: '여명', value: 0.64, held: true },
  sunrise: { label: '해돋이', value: 0.93, held: false },
  morning: { label: '아침', value: 1.85, held: true },
};

/** 1초에 흐르는 양. 시간의 위치만으로 정해지므로 두 화면이 같은 빠르기로 흐른다. */
export function skyRate(value: number, together: boolean, held: boolean): number {
  if (held || value >= 2) return 0;
  if (value >= 1) return 1 / TO_MORNING;
  if (value < WAIT_AT) return WAIT_AT / (together ? NIGHT_TOGETHER : NIGHT_ALONE);
  return together ? (1 - WAIT_AT) / TO_SUNRISE : 0;
}

/**
 * 새벽부터 아침까지 흐르는 시간. value는 두 사람이 맞추는 시간이고 shown은 화면에 보이는 시간이다.
 * 시간을 직접 고를 때마다 epoch가 커진다. epoch가 같으면 시간은 앞으로만 흐르므로, 더 앞선 쪽을 따르면 항상 같아진다.
 * 그래서 한 사람의 휴대폰이 잠깐 멈추거나 새로 고쳐도 하늘이 거꾸로 돌아가지 않는다.
 */
export class SunClock {
  value = 0;
  shown = 0;
  held = false;
  private epoch = 0;

  constructor(private readonly sky: SkyClock) {}

  get data(): ClockData {
    return [this.epoch, this.held ? 1 : 0, Math.round(this.value * 1e5) / 1e5];
  }

  choose(scene: SkyScene): void {
    const { value, held } = skyScenes[scene];
    this.epoch += 1;
    this.value = value;
    this.held = held;
  }

  hold(held: boolean): void {
    if (held === this.held) return;
    this.epoch += 1;
    this.held = held;
  }

  /** 상대의 시간을 받는다. 내 시간이 더 최신이면 true를 돌려주므로 답장을 보내야 한다. */
  receive([epoch, held, value]: ClockData): boolean {
    if (epoch < this.epoch) return true;
    if (epoch > this.epoch) {
      this.epoch = epoch;
      this.held = held === 1;
      this.value = value;
      return false;
    }
    this.held ||= held === 1;
    if (value > this.value) this.value = value;
    return this.value - value > 0.01;
  }

  /** 화면의 하늘을 실제 시간으로 바로 옮긴다. 방에 막 들어왔을 때 쓴다. */
  snap(): void {
    this.shown = this.value;
  }

  /** 해가 떠오를 때까지 남은 시간(초). 시간이 멈춰 있거나 이미 떠올랐으면 null이다. */
  untilSunrise(together: boolean): number | null {
    if (this.shown >= 1) return null;
    const rate = skyRate(Math.max(this.value, WAIT_AT), together, this.held);
    return rate > 0 && this.value >= WAIT_AT ? (1 - this.shown) / rate : null;
  }

  /** 해가 떠오르는 순간이면 true를 돌려준다. 아침을 직접 골라서 건너뛸 때는 해당하지 않는다. */
  update(dt: number, together: boolean): boolean {
    const rate = skyRate(this.value, together, this.held);
    const limit = this.value < WAIT_AT && !together ? WAIT_AT : 2;
    this.value = Math.min(limit, this.value + rate * dt);
    const before = this.shown;
    // 같은 빠르기로 흐르면서 남은 차이만 줄여야 따라잡은 뒤에 뒤처지지 않는다.
    const next = before + rate * dt;
    const gap = this.value - next;
    this.shown = Math.abs(gap) < 1e-4 ? this.value : next + gap * (1 - Math.exp(-EASE * dt));
    this.sky.value = this.shown;
    this.sky.rate = rate;
    return before < 1 && this.shown >= 1 && gap < 0.05;
  }
}
