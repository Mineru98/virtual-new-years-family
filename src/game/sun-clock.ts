import type { ClockData } from '../net/messages';
import type { SkyClock } from '../world/api';
import { HOUR, SHOW_RATE, showSeconds } from '../world/timeline';

/** 드론쇼는 누군가 시작하기를 누를 때까지 밤에서 기다린다. 저절로 시작하지 않으므로 드론이 원하지 않을 때 떠 있지 않는다. */
export const SHOW_WAIT_AT = HOUR.showStart - 0.02;
const SHOW_GO_AT = HOUR.showStart - 0.015;

/** 여명에서 가족을 기다린다. 둘 이상이 있으면 잠시 머물렀다가(LINGER) 해돋이로 흐른다. */
export const WAIT_AT = HOUR.dawn;
export const GO_AT = HOUR.dawn + 0.01;

/** 구간마다 걸리는 시간(초) */
const DUSK = 50;
const NIGHT = 20;
const STARS = 45;
const LINGER = 25;
const TO_SUNRISE = 150;
const TO_MORNING = 300;

/** 보여 주는 시간이 실제 시간을 따라가는 빠르기 */
const EASE = 1.5;
/** 다른 화면이 이보다 많이(초) 뒤처져 있으면 내 시간을 알려 준다. */
const LATE = 0.12;

export type SkyScene = 'dusk' | 'show' | 'stars' | 'dawn' | 'sunrise' | 'morning';

/** 고를 수 있는 하늘. 드론쇼는 곧바로 시작하고, 해돋이는 해가 뜨기 25초쯤 전부터 이어서 흐른다. */
export const skyScenes: Record<SkyScene, { label: string; value: number; held: boolean }> = {
  dusk: { label: '저녁 노을', value: HOUR.dusk, held: false },
  show: { label: '드론쇼', value: SHOW_GO_AT, held: false },
  stars: { label: '별밤', value: HOUR.stars, held: true },
  dawn: { label: '여명', value: 0.64, held: true },
  sunrise: { label: '해돋이', value: 0.927, held: false },
  morning: { label: '아침', value: 1.85, held: true },
};

/** 1초에 흐르는 양. 시간의 위치만으로 정해지므로 모든 화면이 같은 빠르기로 흐른다. */
function skyRate(value: number, together: boolean, held: boolean): number {
  if (held || value >= HOUR.morning) return 0;
  if (value >= HOUR.sunrise) return (HOUR.morning - HOUR.sunrise) / TO_MORNING;
  if (value >= GO_AT) return (HOUR.sunrise - GO_AT) / TO_SUNRISE;
  if (value >= WAIT_AT) return together ? (GO_AT - WAIT_AT) / LINGER : 0;
  if (value >= HOUR.showEnd) return (WAIT_AT - HOUR.showEnd) / STARS;
  if (value >= HOUR.showStart) return SHOW_RATE;
  if (value >= SHOW_GO_AT) return (HOUR.showStart - HOUR.night) / NIGHT;
  if (value >= SHOW_WAIT_AT) return 0;
  if (value >= HOUR.night) return (HOUR.showStart - HOUR.night) / NIGHT;
  return (HOUR.night - HOUR.dusk) / DUSK;
}

/** 빠르기가 바뀌는 곳 */
const EDGES = [HOUR.night, SHOW_WAIT_AT, HOUR.showStart, HOUR.showEnd, WAIT_AT, GO_AT, HOUR.sunrise, HOUR.morning];

/** dt초 뒤의 시간. 구간이 바뀌는 곳을 정확히 나누어 계산하므로 화면이 느린 휴대폰에서도 같은 때에 도착한다. */
export function flow(value: number, dt: number, together: boolean, held: boolean): number {
  let now = value;
  let left = dt;
  while (left > 0) {
    const rate = skyRate(now, together, held);
    if (rate === 0) break;
    const at = now;
    const edge = EDGES.find((candidate) => candidate > at) ?? HOUR.morning;
    const needed = (edge - now) / rate;
    if (needed > left) return now + rate * left;
    now = edge;
    left -= needed;
  }
  return now;
}

/** 들어온 때에 어울리는 하늘. 오후 4시부터 새벽 5시까지는 저녁 노을, 그 밖에는 해뜨기 전이다. */
export const startHour = (now: Date): number => (now.getHours() >= 16 || now.getHours() < 5 ? HOUR.dusk : 0.1);

/**
 * 저녁부터 아침까지 흐르는 시간. value는 가족이 함께 맞추는 시간이고 shown은 화면에 보이는 시간이다.
 * 시간을 직접 고를 때마다 epoch가 커진다. epoch가 같으면 시간은 앞으로만 흐르므로, 더 앞선 쪽을 따르면 항상 같아진다.
 * 그래서 한 사람의 휴대폰이 잠깐 멈추거나 새로 고쳐도 하늘이 거꾸로 돌아가지 않는다.
 * 막 들어온 사람의 epoch는 0이라서 먼저 와 있던 사람의 시간을 그대로 따르고, 방의 시간을 바꾸지 않는다.
 */
export class SunClock {
  value = 0;
  shown = 0;
  held = false;
  private epoch = 0;
  /** 새해 카운트다운 행사가 정한 하늘의 시간. 행사를 하는 동안 방의 시간은 멈춰 있다. */
  private staged: number | null = null;

  constructor(private readonly sky: SkyClock) {}

  get data(): ClockData {
    return [this.epoch, this.held ? 1 : 0, Math.round(this.value * 1e6) / 1e6];
  }

  /** 이 방의 시간을 내가 정한다. 새 방을 만들었거나, 기다려도 아무도 없을 때 부른다. */
  settle(): void {
    if (this.epoch === 0) this.epoch = 1;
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

  /** 새해 카운트다운 행사를 하는 동안 모든 방이 같은 하늘을 본다. now는 새해 0시를 0으로 하는 시각(초)이다. */
  celebrate(now: number, value: number): void {
    this.staged = value;
    this.sky.gala = now;
  }

  /** 행사가 끝나면 별밤으로 이어진다. 같은 방의 사람은 모두 같은 때에 부르므로 epoch도 함께 커진다. */
  disperse(): void {
    if (this.staged === null) return;
    this.staged = this.sky.gala = null;
    this.epoch += 1;
    this.held = false;
    this.value = this.shown = HOUR.showEnd + 0.002;
  }

  get celebrating(): boolean {
    return this.staged !== null;
  }

  /** 누군가 시작하기를 기다리는 장면. 밤에는 드론쇼, 여명에는 해돋이이다. */
  get waiting(): 'show' | 'sunrise' | null {
    const { value } = this;
    if (this.held || this.staged !== null) return null;
    if (value >= SHOW_WAIT_AT && value < SHOW_GO_AT) return 'show';
    return value >= WAIT_AT && value < GO_AT ? 'sunrise' : null;
  }

  /** 기다리던 장면으로 넘어간다. */
  go(): void {
    const next = this.waiting === 'show' ? SHOW_GO_AT : GO_AT;
    this.epoch += 1;
    this.held = false;
    this.value = Math.max(this.value, next);
  }

  /** 다른 사람의 시간을 받는다. 내 시간이 더 최신이면 true를 돌려주므로 답장을 보내야 한다. */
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
    return this.value - value > skyRate(value, true, false) * LATE;
  }

  /** 화면의 하늘을 실제 시간으로 바로 옮긴다. 방에 막 들어왔을 때 쓴다. */
  snap(): void {
    this.shown = this.value;
  }

  /** 해가 떠오르는 순간을 0으로 하는 시간(초). 떠오르기 전이면 음수이다. 아직 여명 전이거나 하늘을 새로 고르는 중이면 null이다. */
  get sinceSunrise(): number | null {
    const { shown } = this;
    if (this.staged !== null || !this.steady || shown < GO_AT) return null;
    return ((shown - HOUR.sunrise) * (shown < HOUR.sunrise ? TO_SUNRISE : TO_MORNING)) / (shown < HOUR.sunrise ? HOUR.sunrise - GO_AT : HOUR.morning - HOUR.sunrise);
  }

  /** 화면에 보이는 드론쇼의 시간(초). 쇼를 하지 않거나 시간을 멈추면 null이다. 다시 감는 동안 스쳐 지나가는 것은 세지 않는다. */
  get show(): number | null {
    return this.staged === null && this.steady && !this.held ? showSeconds(this.shown) : null;
  }

  /** 화면에 보이는 시간이 실제 시간과 거의 같으면 true. 하늘을 새로 고르면 따라잡는 동안 false이다. */
  get steady(): boolean {
    return Math.abs(this.value - this.shown) < Math.max(0.004, this.sky.rate * 1.2);
  }

  update(dt: number, together: boolean): void {
    if (this.staged !== null) {
      this.shown = this.sky.value = this.staged;
      this.sky.rate = 0;
      this.sky.running = true;
      return;
    }
    const before = this.value;
    this.value = flow(before, dt, together, this.held);
    const flowed = this.shown + (this.value - before);
    const gap = this.value - flowed;
    // 같은 빠르기로 흐르면서 남은 차이만 줄여야 따라잡은 뒤에 뒤처지지 않는다.
    this.shown = Math.abs(gap) < 1e-5 ? this.value : flowed + gap * (1 - Math.exp(-EASE * dt));
    this.sky.value = this.shown;
    this.sky.rate = skyRate(this.value, together, this.held);
    this.sky.running = this.steady && !this.held;
  }
}
