import { revsOf, type GearBox } from '../player/gearbox';
import type { Surface } from '../world/api';
import { HOUR, showSeconds } from '../world/timeline';
import { Instruments, MusicPlayer } from './music';
import { Orchestra, ScorePlayer } from './orchestra';
import { writeScore } from './score';
import { auldLangSyne, coastRoad, dawnSea, eveningLights, firstLight, stations, type Song } from './songs';

/** 모든 소리가 겹쳐도 최댓값이 1을 넘지 않도록 마지막에 압축기를 거친다. */
const VOLUME = 1.1;
/** 소리의 속도(m/s). 먼 불꽃은 빛보다 늦게 들린다. */
const SOUND_SPEED = 340;

/** 발소리: [중심 주파수, 길이(초), 세기, 두 번 나는지] */
const steps: Record<Surface, [number, number, number, boolean]> = {
  sand: [900, 0.1, 0.075, true],
  wet: [620, 0.12, 0.1, true],
  grass: [1500, 0.09, 0.06, true],
  road: [1100, 0.045, 0.07, false],
  rock: [1700, 0.04, 0.075, false],
  snow: [2100, 0.085, 0.09, true],
  wood: [260, 0.07, 0.2, false],
  water: [700, 0.2, 0.13, true],
};

interface Loop {
  gain: GainNode;
  filter: BiquadFilterNode;
}

interface Motor {
  tones: OscillatorNode[];
  filter: BiquadFilterNode;
  gain: GainNode;
}

/** 배경 음악의 분위기. show이면 드론쇼의 곡이 흐른다. */
type Mood = 'evening' | 'show' | 'stars' | 'morning';

const moods: Record<Exclude<Mood, 'show'>, Song[]> = {
  evening: [eveningLights, dawnSea],
  stars: [dawnSea],
  morning: [firstLight, auldLangSyne, coastRoad],
};

/** 차의 번호. 0은 가족 버스, 1은 오픈카이다. */
const BUS = 0;
const ROADSTER = 1;
const MOTORBIKE = 2;
const QUIET: GearBox = { gear: 3, spec: { gears: [4.2, 8.4, 13, 21] } };
const AMBIENT = 0.5;
const SHOW = 0.62;

/** 하늘의 시간마다 해변에 모인 사람이 얼마나 북적이는지. 드론쇼와 해돋이 때 가장 많다. */
const crowds: readonly [number, number][] = [
  [HOUR.dusk, 0.62], [HOUR.showStart, 0.9], [HOUR.showEnd, 0.9], [HOUR.stars, 0.35], [0, 0.12], [HOUR.dawn, 0.3], [HOUR.sunrise, 0.7], [1.3, 0.55], [HOUR.morning, 0.32],
];

function crowdAt(clock: number): number {
  const next = crowds.findIndex(([at]) => at > clock);
  if (next < 0) return crowds[crowds.length - 1][1];
  if (next === 0) return crowds[0][1];
  const [fromAt, from] = crowds[next - 1];
  const [toAt, to] = crowds[next];
  return from + ((to - from) * (clock - fromAt)) / (toAt - fromAt);
}

/** 자연의 소리와 물건의 소리를 모두 WebAudio로 합성한다. 음원 파일을 내려받지 않는다. */
export class Sound {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private room!: GainNode;
  private noise!: AudioBuffer;
  private instruments!: Instruments;
  private waves!: Loop[];
  private wind!: Loop;
  private fire!: GainNode;
  private sparks!: Loop;
  /** 멀리서 들리는 도시와, 해변에 모인 사람들의 나직한 말소리. 저녁에 처음 필요할 때 만든다. */
  private city: { hum: Loop; crowd: GainNode } | null = null;
  private readonly motors: (Motor | null)[] = [null, null, null];
  private busMoving = false;
  private readonly tyres = [0, 1].map(() => ({ speed: 0, offRoad: false, skid: 0, near: 0 }));
  private road!: Loop;
  private skid!: Loop;
  private hornGain!: GainNode;
  private ambient!: GainNode;
  private radio!: { tone: BiquadFilterNode; gain: GainNode };
  private readonly radios = [0, 1, 2].map(() => ({ station: 0, near: 0, inside: false }));
  /** 라디오가 얼마나 크게 들리는지(0..1). 그만큼 다른 음악을 줄인다. */
  private radioHeard = 0;
  private music: MusicPlayer | null = null;
  private broadcast: { player: MusicPlayer; gain: GainNode; station: number } | null = null;
  private show!: { gain: GainNode; player: ScorePlayer };
  private mood: Mood = 'stars';
  /** 하늘의 시간을 한 번이라도 받았으면 분위기를 그 시간으로 정한다. */
  private sky: { clock: number; flowing: boolean; since: number } | null = null;
  private shore = 0;
  private crowd = 0;
  private isMuted = false;
  private readonly targets = new WeakMap<AudioParam, number>();

  /** 모바일 브라우저는 사용자가 화면을 누른 뒤에만 소리를 허용한다. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (this.context) {
      void this.context.resume();
      return;
    }
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 6;
    limiter.connect(context.destination);
    this.master = this.gain(this.isMuted ? 0 : VOLUME, limiter);

    const reverb = context.createConvolver();
    reverb.buffer = this.impulse(2.4);
    reverb.connect(this.gain(0.4, this.master));
    this.room = this.gain(1, reverb);
    this.instruments = new Instruments(context);
    this.noise = this.whiteNoise(3);

    this.ambient = this.gain(AMBIENT, this.master);
    this.ambient.connect(this.gain(0.6, this.room));
    const showGain = this.gain(SHOW, this.master);
    showGain.connect(this.gain(0.7, this.room));
    this.show = { gain: showGain, player: new ScorePlayer(context, new Orchestra(context, this.instruments), showGain, writeScore()) };
    const radioGain = this.gain(0, this.master);
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 6000;
    tone.connect(radioGain);
    this.radio = { tone, gain: radioGain };

    this.waves = this.startWaves();
    this.wind = this.startWind();
    this.fire = this.startFire();
    this.sparks = this.loop('highpass', 4200, 0);
    this.road = this.loop('lowpass', 420, 0);
    this.skid = this.loop('bandpass', 980, 0);
    this.skid.filter.Q.value = 3.5;
    this.hornGain = this.startHorn();
    this.playMood();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void context.suspend();
      else void context.resume();
    });
    // 전화를 받거나 다른 앱의 소리가 끼어들면 멈춘 채로 남을 때가 있다. 화면을 누르면 다시 잇는다.
    document.addEventListener('pointerdown', () => {
      if (context.state !== 'running') void context.resume();
    });
    void context.resume();
    setInterval(() => {
      if (context.state !== 'running') return;
      this.music?.step();
      this.broadcast?.player.step();
      this.stepShow();
    }, 200);
  }

  get muted(): boolean {
    return this.isMuted;
  }

  set muted(value: boolean) {
    this.isMuted = value;
    if (this.context) this.set(this.master.gain, value ? 0 : VOLUME, 0.08);
  }

  // 자연

  /** shore는 물가에 가까운 정도(0..1), height는 땅의 높이(m)이다. 높은 언덕에서는 바람이 세진다. */
  setPlace(shore: number, height: number, speed: number): void {
    this.shore = shore;
    if (!this.context) return;
    const [deep, wash, hiss] = this.waves;
    this.set(deep.gain.gain, 0.05 + shore * 0.2, 0.6);
    this.set(wash.gain.gain, 0.015 + shore * 0.13, 0.6);
    this.set(hiss.gain.gain, shore * shore * 0.05, 0.6);
    this.set(this.wind.gain.gain, Math.min(0.12, 0.028 + Math.max(0, height) * 0.0011 + speed * 0.0035), 0.5);
  }

  /**
   * 하늘의 시간에 맞춰 배경 소리와 음악을 바꾼다. 매 프레임 불러도 된다. flowing이 false이면 시간이 멈춰 있다.
   * 드론쇼의 곡은 쇼가 시작하고 지난 시간에 맞춰 흐르므로 중간에 들어와도 같은 대목이 들린다.
   */
  setSky(clock: number, flowing = true): void {
    if (this.sky) {
      this.sky.clock = clock;
      this.sky.flowing = flowing;
    } else this.sky = { clock, flowing, since: 0 };
    this.sky.since = this.context?.currentTime ?? 0;
    const inShow = showSeconds(clock) !== null;
    this.changeMood(inShow && flowing ? 'show' : clock < HOUR.showEnd ? 'evening' : clock < HOUR.sunrise ? 'stars' : 'morning');
    if (!this.context) return;
    const crowd = crowdAt(clock);
    // 밤에는 도시가 깨어 있고, 새벽에는 거의 들리지 않는다.
    const awake = Math.max(0, Math.min(1, 1 - (clock - HOUR.showEnd) / 0.5)) + Math.max(0, clock - 1) * 0.6;
    if (!this.city && crowd > 0) this.city = this.startCity();
    if (!this.city) return;
    this.crowd = crowd * (0.25 + 0.75 * this.shore);
    this.set(this.city.crowd.gain, 0.05 * this.crowd * (inShow ? 0.6 : 1), 0.8);
    this.set(this.city.hum.gain.gain, 0.03 + 0.05 * Math.min(1, awake), 1.2);
  }

  footstep(surface: Surface, strength: number): void {
    const { context } = this;
    if (!context) return;
    const [pitch, length, level, twice] = steps[surface] ?? steps.sand;
    const now = context.currentTime;
    const vary = 0.85 + Math.random() * 0.3;
    this.burst(now, length, pitch * vary, surface === 'wood' ? 3 : 0.9, level * strength);
    if (twice) this.burst(now + 0.05, length * 0.9, pitch * vary * 1.3, 0.8, level * strength * 0.5);
  }

  /** 갈매기 울음. 짧게 꺾이는 소리를 몇 번 되풀이한다. */
  gull(near: number): void {
    const { context } = this;
    if (!context || context.state !== 'running' || near < 0.03) return;
    const calls = 2 + Math.floor(Math.random() * 3);
    const base = 1050 + Math.random() * 260;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = base * 1.6;
    filter.Q.value = 1.1;
    const out = this.gain(0.055 * near, this.master);
    out.connect(this.room);
    filter.connect(out);
    const start = context.currentTime + 0.02;
    for (let i = 0; i < calls; i++) {
      const at = start + i * (0.27 + Math.random() * 0.05);
      const length = i === 0 ? 0.34 : 0.2;
      const tone = context.createOscillator();
      tone.type = 'sawtooth';
      tone.frequency.setValueAtTime(base * 0.86, at);
      tone.frequency.linearRampToValueAtTime(base * 1.28, at + length * 0.28);
      tone.frequency.exponentialRampToValueAtTime(base * 0.74, at + length);
      const envelope = this.gain(0, filter);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(1, at + 0.03);
      envelope.gain.linearRampToValueAtTime(0, at + length);
      tone.connect(envelope);
      tone.start(at);
      tone.stop(at + length + 0.02);
      if (i === calls - 1) tone.onended = () => out.disconnect();
    }
  }

  // 놀거리

  setFire(near: number): void {
    if (this.context) this.set(this.fire.gain, near * 0.5, 0.3);
  }

  setSparkler(level: number): void {
    if (this.context) this.set(this.sparks.gain.gain, level * 0.05, 0.08);
  }

  sparkle(): void {
    [1047, 1319, 1568, 2093, 2637].forEach((pitch, i) => this.chime(pitch, 0.05, 1.7, i * 0.085));
  }

  pop(): void {
    [784, 1175].forEach((pitch, i) => this.chime(pitch, 0.06, 0.7, i * 0.07));
  }

  click(): void {
    if (this.context) this.burst(this.context.currentTime, 0.05, 420, 2.5, 0.45);
  }

  /** 사진기의 셔터 소리 */
  shutter(): void {
    const { context } = this;
    if (!context) return;
    this.burst(context.currentTime, 0.03, 2600, 2, 0.5);
    this.burst(context.currentTime + 0.075, 0.045, 1500, 1.6, 0.42);
  }

  whoosh(): void {
    if (this.context) this.burst(this.context.currentTime, 0.3, 800, 0.7, 0.14);
  }

  stone(): void {
    const { context } = this;
    if (!context) return;
    this.burst(context.currentTime, 0.05, 1450, 6, 0.6);
    this.burst(context.currentTime + 0.07, 0.04, 1900, 7, 0.28);
    this.chime(520, 0.04, 0.12, 0);
  }

  slurp(): void {
    const { context } = this;
    if (!context) return;
    this.burst(context.currentTime, 0.22, 2300, 2.2, 0.06);
  }

  /** 카운트다운. 마지막에 가까울수록 높아진다. */
  tick(left: number): void {
    this.chime(left <= 3 ? 1047 : 784, 0.05, 0.9, 0);
  }

  /**
   * 새해 종. 아주 가까운 두 음을 함께 울려서 소리가 천천히 커졌다 작아지게 한다(맥놀이).
   * near는 가까운 정도(0..1), grand는 함께 친 사람이 많을수록 커지는 값(0..1)이다. true는 1과 같다. size는 종의 크기이며 클수록 낮게 울린다.
   */
  bell(near: number, grand: boolean | number, size = 1): void {
    const { context } = this;
    if (!context || context.state !== 'running' || near < 0.01) return;
    const many = Math.max(0, Math.min(1, Number(grand)));
    const power = near * (0.85 + 0.4 * many);
    this.burst(context.currentTime, 0.09, 190, 1.2, 1.1 * power);
    const partials: [number, number, number, number][] = [
      [64.1, 0.42, 0.33, 13],
      [168.4, 0.34, 0.41, 11],
      [205.6, 0.1, 0.6, 7],
      [337.8, 0.15, 0.9, 5.5],
      [482, 0.09, 1.1, 3.6],
      [711, 0.05, 1.6, 2.2],
      [1063, 0.025, 2, 1.1],
    ];
    for (const [pitch, level, beat, decay] of partials) {
      const stretch = 1 + 0.25 * many;
      this.chime(pitch / size, level * power, decay * stretch, 0, 0.012);
      this.chime(pitch / size + beat, level * power * 0.72, decay * stretch, 0, 0.012);
    }
  }

  /** 윷가락이 바닥이나 서로에게 부딪히는 소리. strength는 0..1이다. */
  clack(strength: number): void {
    const { context } = this;
    if (!context || strength < 0.03) return;
    const now = context.currentTime;
    const pitch = 1250 + Math.random() * 700;
    this.burst(now, 0.035, pitch, 9, 0.9 * strength);
    this.burst(now, 0.05, pitch * 0.46, 5, 0.6 * strength);
    this.chime(pitch * 0.72, 0.05 * strength, 0.09, 0, 0.002);
  }

  /** 한지 봉투를 건네고 펴는 소리 */
  paper(): void {
    const { context } = this;
    if (!context) return;
    const now = context.currentTime;
    for (const [at, length, pitch, level] of [[0, 0.09, 3400, 0.1], [0.07, 0.16, 2600, 0.13], [0.26, 0.07, 4300, 0.08], [0.34, 0.2, 3000, 0.1]] as const) this.burst(now + at, length, pitch * (0.9 + Math.random() * 0.2), 0.8, level);
  }

  /** 모여 있는 사람들의 박수. strength는 0..1이고, 클수록 여럿이 오래 친다. */
  applause(strength: number): void {
    const { context } = this;
    if (!context || context.state !== 'running' || strength <= 0) return;
    this.clapping ??= this.clapBuffer(3.6);
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.clapping;
    source.playbackRate.value = 0.94 + Math.random() * 0.12;
    const envelope = this.gain(0, this.master);
    envelope.connect(this.room);
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(0.34 * strength, now + 0.35);
    envelope.gain.setValueAtTime(0.34 * strength, now + 1.2 + strength);
    envelope.gain.linearRampToValueAtTime(0, now + 2.2 + strength);
    source.connect(envelope);
    source.start(now, Math.random() * 0.4);
    source.stop(now + 2.3 + strength);
    source.onended = () => envelope.disconnect();
  }
  private clapping: AudioBuffer | null = null;

  /** 불꽃이 올라가는 소리 */
  whistle(distance: number): void {
    const { context } = this;
    if (!context || context.state !== 'running') return;
    const at = context.currentTime + distance / SOUND_SPEED;
    const level = 0.05 / (1 + (distance / 140) ** 2);
    const tone = context.createOscillator();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(620, at);
    tone.frequency.exponentialRampToValueAtTime(1500, at + 1.2);
    const envelope = this.gain(0, this.master);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + 0.15);
    envelope.gain.linearRampToValueAtTime(0, at + 1.3);
    tone.connect(envelope);
    tone.start(at);
    tone.stop(at + 1.35);
    tone.onended = () => envelope.disconnect();
  }

  /** 불꽃이 터지는 소리. 멀수록 늦고 낮게 들리며, 뒤이어 타닥거린다. */
  boom(distance: number, crackle: boolean): void {
    const { context } = this;
    if (!context || context.state !== 'running') return;
    const at = context.currentTime + distance / SOUND_SPEED;
    const level = 1.5 / (1 + (distance / 170) ** 2);
    this.burst(at, 0.9, 85, 0.5, level, 'lowpass');
    this.burst(at, 0.22, 340, 0.6, level * 0.35);
    if (!crackle) return;
    for (let i = 0; i < 14; i++) this.burst(at + 0.7 + Math.random() * 1.3, 0.03, 2400 + Math.random() * 2600, 2, level * 0.09);
  }

  // 자동차

  /** 단을 바꾸는 소리. 클러치를 밟고(철컥), 바람이 빠지고(피슝), 새 단이 물린다(쿵). power는 실린 힘(0..1)이다. */
  shift(up: boolean, near: number, power = 0.5, clutch = 0.16): void {
    const { context } = this;
    if (!context || near < 0.05) return;
    const now = context.currentTime;
    this.burst(now, 0.03, up ? 2500 : 1700, 3, 0.15 * near);
    this.burst(now + clutch * 0.55, 0.045, up ? 1150 : 760, 2.4, 0.15 * near);
    this.burst(now + clutch, 0.11, 135, 0.9, (0.2 + power * 0.3) * near, 'lowpass');
    if (up) this.burst(now + 0.02, 0.18 + power * 0.22, 2900, 0.6, (0.02 + power * 0.06) * near);
    if (up) this.burst(now + clutch, 0.5 + power * 0.4, 430, 0.7, (0.03 + power * 0.07) * near);
  }

  /** throttle은 0..1, near는 내가 듣는 크기(0..1), vehicle은 0이 가족 버스, 1이 오픈카이다. */
  setEngine(on: boolean, speed: number, throttle: number, near: number, vehicle = ROADSTER, box: GearBox = QUIET): void {
    const { context } = this;
    if (!context) return;
    let motor = this.motors[vehicle];
    if (!motor) {
      if (!on || near < 0.02) return;
      motor = this.motors[vehicle] = this.startMotor(vehicle);
    }
    const v = Math.abs(speed);
    const bus = vehicle === BUS;
    // 단을 올리면 회전수가 뚝 떨어졌다가 다시 차오르고, 내리면 확 솟는다. 버스는 낮고 느긋하게 돈다.
    const bike = vehicle === MOTORBIKE;
    const revs = revsOf(speed, box);
    const pitch = bus ? 25 + revs * 34 + throttle * 4 : (bike ? 44 : 36) + (revs * 58 + box.gear * 1.6) * (bike ? 1.25 : 1) + throttle * 7;
    motor.tones.forEach((tone, i) => this.set(tone.frequency, pitch * [1, 2.01, bus ? 3.02 : 0.5][i], bus ? 0.09 : 0.05));
    this.set(motor.filter.frequency, bus ? 150 + throttle * 210 + v * 9 : 190 + throttle * 360 + v * 12, 0.12);
    this.set(motor.gain.gain, on ? near * (bus ? 0.12 + throttle * 0.07 : 0.075 + throttle * 0.06) : 0, on ? 0.12 : 0.35);
    if (!bus) return;
    // 버스가 멈춰 서면 브레이크에서 바람이 빠진다.
    if (on && this.busMoving && v < 0.15 && near > 0.05) {
      this.burst(context.currentTime + 0.12, 0.42, 3600, 0.5, 0.09 * near);
      this.burst(context.currentTime + 0.5, 0.16, 2600, 0.6, 0.04 * near);
    }
    this.busMoving = v > 1.2 || (this.busMoving && v >= 0.15);
  }

  setTyres(speed: number, offRoad: boolean, skid: number, near: number, vehicle = ROADSTER): void {
    if (!this.context) return;
    Object.assign(this.tyres[vehicle], { speed, offRoad, skid, near });
    // 두 대가 함께 달려도 크게 들리는 쪽만 낸다.
    const heard = this.tyres[0].near * Math.abs(this.tyres[0].speed) >= this.tyres[1].near * Math.abs(this.tyres[1].speed) ? this.tyres[0] : this.tyres[1];
    const v = Math.abs(heard.speed);
    this.set(this.road.gain.gain, heard.near * Math.min(0.2, v * (heard.offRoad ? 0.022 : 0.0095)), 0.15);
    this.set(this.road.filter.frequency, heard.offRoad ? 900 : 300 + v * 16, 0.2);
    this.set(this.skid.gain.gain, heard.near * Math.min(0.12, Math.max(0, heard.skid - 1.2) * 0.05), 0.06);
  }

  /** 오픈카는 누르고 있는 동안 울리고, 가족 버스는 누를 때마다 종처럼 '땡땡' 울린다. */
  horn(down: boolean, near: number, vehicle = ROADSTER): void {
    if (!this.context) return;
    if (vehicle !== BUS) {
      this.set(this.hornGain.gain, down ? 0.1 * near : 0, 0.015);
      return;
    }
    if (!down) return;
    for (const wait of [0, 0.24]) {
      for (const [ratio, level, decay] of [[1, 0.13, 1.1], [2.41, 0.055, 0.6], [3.9, 0.03, 0.32], [5.8, 0.014, 0.16]] as const) this.chime(784 * ratio, level * near, decay, wait, 0.003);
    }
  }

  /** 폴짝 뛰어오른다. heavy이면 차의 스프링이 튕긴다. */
  leap(heavy: boolean): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    this.burst(now, 0.16, heavy ? 420 : 900, 0.8, heavy ? 0.12 : 0.07);
    this.burst(now + 0.04, 0.22, heavy ? 760 : 1500, 0.9, heavy ? 0.06 : 0.04);
  }

  thump(strength: number): void {
    if (this.context) this.burst(this.context.currentTime, 0.18, 120, 0.8, Math.min(1, strength * 0.16), 'lowpass');
  }

  /** 가게의 유리문이 옆으로 미끄러진다. */
  slide(near: number): void {
    const { context } = this;
    if (!context) return;
    this.burst(context.currentTime, 0.42, 900, 0.7, 0.05 * near);
    this.burst(context.currentTime + 0.36, 0.09, 240, 1, 0.08 * near);
  }

  /** 계산대의 작은 종 */
  ding(near: number): void {
    if (!this.context) return;
    this.chime(2093, 0.09 * near, 0.9, 0);
    this.chime(4228, 0.03 * near, 0.4, 0);
  }

  door(): void {
    const { context } = this;
    if (!context) return;
    this.burst(context.currentTime, 0.05, 900, 3, 0.16);
    this.burst(context.currentTime + 0.05, 0.13, 150, 1, 0.55, 'lowpass');
  }

  // 음악

  /** 차마다 라디오를 튼다. near는 그 차와 가까운 정도, inside는 내가 그 차 안에 있는지 여부이다. 크게 들리는 한 대의 소리만 난다. */
  /** vehicle은 0 버스, 1 오픈카이고 2는 내가 들어와 있는 방이다. */
  setRadio(station: number, near: number, inside: boolean, vehicle = BUS): void {
    Object.assign(this.radios[vehicle], { station, near: station > 0 ? near : 0, inside });
    if (!this.context) return;
    const best = this.radios.reduce((found, radio) => (radio.near > found.near ? radio : found));
    if (best.station !== (this.broadcast?.station ?? 0)) this.tune(best.station);
    this.set(this.radio.gain.gain, best.near * 0.75, 0.25);
    this.set(this.radio.tone.frequency, best.inside ? 7000 : 1100, 0.3);
    this.radioHeard = Math.min(1, best.near * 1.4);
    this.set(this.ambient.gain, AMBIENT * (1 - this.radioHeard), 0.5);
    this.set(this.show.gain.gain, SHOW * (1 - this.radioHeard), 0.5);
  }

  private tune(station: number): void {
    const context = this.context as AudioContext;
    if (this.broadcast) {
      const { player, gain } = this.broadcast;
      player.stop();
      this.set(gain.gain, 0, 0.12);
      setTimeout(() => gain.disconnect(), 1500);
      this.broadcast = null;
    }
    const songs = stations[station]?.songs ?? [];
    if (songs.length === 0) return;
    // 채널을 돌리는 지직거리는 소리
    this.burst(context.currentTime, 0.28, 2600, 0.6, 0.05);
    const gain = this.gain(1, this.radio.tone);
    this.broadcast = { player: new MusicPlayer(context, this.instruments, gain, songs, 0.45), gain, station };
  }

  /** 해가 떠오른 뒤에는 밝은 곡으로 바꾼다. setSky를 쓰면 그쪽이 정한다. */
  setMorning(bright: boolean): void {
    if (!this.sky) this.changeMood(bright ? 'morning' : 'stars');
  }

  private changeMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (this.context) this.playMood(mood === 'evening' ? 2 : 5);
  }

  private playMood(delay = 2.5): void {
    this.music?.stop();
    const { mood } = this;
    this.music = mood === 'show' ? null : new MusicPlayer(this.context as AudioContext, this.instruments, this.ambient, moods[mood], delay);
  }

  /** 드론쇼의 곡을 지금 자리까지 이어 간다. 쇼가 가까워지면 악기 소리를 미리 만들어 둔다. */
  private stepShow(): void {
    const { sky, context } = this;
    if (!sky || !context) return;
    const seconds = this.mood === 'show' ? showSeconds(sky.clock) : null;
    this.show.player.step(seconds === null ? null : seconds + Math.min(0.5, context.currentTime - sky.since));
    if (seconds === null && sky.clock < HOUR.showStart) this.show.player.prepare();
  }

  // 합성에 쓰는 부품

  /** 값이 거의 같으면 예약하지 않는다. 매 프레임 불러도 부담이 없다. */
  private set(param: AudioParam, value: number, ease: number): void {
    const context = this.context as AudioContext;
    const before = this.targets.get(param);
    if (before !== undefined && Math.abs(before - value) <= Math.max(1e-4, Math.abs(value) * 0.01)) return;
    this.targets.set(param, value);
    param.setTargetAtTime(value, context.currentTime, ease);
  }

  private gain(value: number, target: AudioNode): GainNode {
    const node = (this.context as AudioContext).createGain();
    node.gain.value = value;
    node.connect(target);
    return node;
  }

  private chime(pitch: number, level: number, decay: number, delay: number, attack = 0.004): void {
    const { context } = this;
    if (!context || context.state !== 'running') return;
    const start = context.currentTime + delay;
    const envelope = this.gain(0, this.master);
    envelope.connect(this.room);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    const tone = context.createOscillator();
    tone.frequency.value = pitch;
    tone.connect(envelope);
    tone.start(start);
    tone.stop(start + decay);
    tone.onended = () => envelope.disconnect();
  }

  private burst(start: number, length: number, pitch: number, q: number, level: number, type: BiquadFilterType = 'bandpass'): void {
    const context = this.context as AudioContext;
    if (context.state !== 'running' || level < 0.0005) return;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = pitch;
    filter.Q.value = q;
    const envelope = this.gain(0, this.master);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + Math.min(0.02, length * 0.15));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(envelope);
    source.start(start, Math.random() * 1.5, length + 0.02);
    source.onended = () => envelope.disconnect();
  }

  private loop(filterType: BiquadFilterType, pitch: number, level: number): Loop {
    const context = this.context as AudioContext;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = pitch;
    const gain = this.gain(level, this.master);
    source.connect(filter).connect(gain);
    source.start(0, Math.random() * 2);
    return { gain, filter };
  }

  /** 값을 천천히 흔든다. */
  private sway(param: AudioParam, rate: number, depth: number): void {
    const context = this.context as AudioContext;
    const slow = context.createOscillator();
    slow.frequency.value = rate;
    const amount = context.createGain();
    amount.gain.value = depth;
    slow.connect(amount).connect(param);
    slow.start();
  }

  /** 파도: 낮게 깔리는 울림, 밀려오는 물, 모래에 스며드는 거품. 주기가 서로 달라서 똑같이 반복되지 않는다. */
  private startWaves(): Loop[] {
    const swell = (loop: Loop, rates: [number, number][]) => {
      // 세기를 정하는 gain과 따로, 앞에서 물결치는 gain을 하나 더 거친다.
      const context = this.context as AudioContext;
      const tide = context.createGain();
      tide.gain.value = 0.55;
      loop.filter.disconnect();
      loop.filter.connect(tide).connect(loop.gain);
      for (const [rate, depth] of rates) this.sway(tide.gain, rate, depth);
    };
    const wash = this.loop('bandpass', 560, 0.015);
    wash.filter.Q.value = 0.5;
    swell(wash, [[0.093, 0.3], [0.061, 0.18]]);
    this.sway(wash.filter.frequency, 0.093, 190);
    const hiss = this.loop('highpass', 2600, 0);
    swell(hiss, [[0.093, 0.32], [0.137, 0.14]]);
    const deep = this.loop('lowpass', 170, 0.05);
    swell(deep, [[0.047, 0.22]]);
    return [deep, wash, hiss];
  }

  private startWind(): Loop {
    const wind = this.loop('bandpass', 380, 0.03);
    wind.filter.Q.value = 0.7;
    this.sway(wind.filter.frequency, 0.071, 150);
    this.sway(wind.filter.frequency, 0.19, 60);
    return wind;
  }

  private startMotor(vehicle: number): Motor {
    const context = this.context as AudioContext;
    const gain = this.gain(0, this.master);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = vehicle === BUS ? 0.9 : 1.4;
    filter.connect(gain);
    const kinds = vehicle === BUS ? (['sawtooth', 'triangle', 'sine'] as const) : (['sawtooth', 'triangle', 'square'] as const);
    const levels = vehicle === BUS ? [0.5, 0.7, 0.3] : [0.6, 0.5, 0.22];
    const tones = kinds.map((type, i) => {
      const tone = context.createOscillator();
      tone.type = type;
      tone.frequency.value = 40;
      tone.connect(this.gain(levels[i], filter));
      tone.start();
      return tone;
    });
    return { tones, filter, gain };
  }

  /** 도시의 낮은 울림과 사람들의 말소리. 말소리는 알아들을 수 없는 웅성거림이다. */
  private startCity(): { hum: Loop; crowd: GainNode } {
    const context = this.context as AudioContext;
    const hum = this.loop('lowpass', 210, 0);
    this.sway(hum.filter.frequency, 0.043, 55);
    const source = context.createBufferSource();
    source.buffer = this.murmur(6);
    source.loop = true;
    const muffle = context.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 1350;
    const crowd = this.gain(0, this.master);
    crowd.connect(this.gain(0.5, this.room));
    source.connect(muffle).connect(crowd);
    source.start(0, Math.random() * 5);
    return { hum, crowd };
  }

  private startHorn(): GainNode {
    const context = this.context as AudioContext;
    const gain = this.gain(0, this.master);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1700;
    filter.connect(gain);
    for (const pitch of [392, 493.9]) {
      const tone = context.createOscillator();
      tone.type = 'square';
      tone.frequency.value = pitch;
      tone.connect(filter);
      tone.start();
    }
    return gain;
  }

  /** 장작 타는 소리: 낮은 잡음에 불규칙한 튀는 소리를 섞는다. */
  private startFire(): GainNode {
    const context = this.context as AudioContext;
    const length = Math.floor(context.sampleRate * 4);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < length; i++) {
      low += ((Math.random() * 2 - 1) * 0.12 - low) * 0.05;
      data[i] = low * 3;
    }
    for (let k = 0; k < 46; k++) {
      const at = Math.floor(Math.random() * (length - 1200));
      const strength = Math.random() ** 2 * 0.9;
      for (let i = 0; i < 700; i++) data[at + i] += (Math.random() * 2 - 1) * strength * Math.exp(-i / 90);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.gain(0, this.master);
    source.connect(gain);
    source.start();
    return gain;
  }

  /** 여러 사람이 멀리서 이야기하는 소리. 사람마다 목소리의 높이와 말하는 빠르기가 다르다. 처음과 끝이 이어진다. */
  private murmur(seconds: number): AudioBuffer {
    const context = this.context as AudioContext;
    const rate = 11025;
    const length = Math.floor(rate * seconds);
    const buffer = context.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    for (let person = 0; person < 16; person++) {
      const voice = (person % 2 ? 205 : 118) * (0.86 + Math.random() * 0.3);
      let at = Math.random() * length;
      const stop = at + length;
      while (at < stop) {
        const size = Math.floor(rate * (0.09 + Math.random() * 0.14));
        const pitch = voice * (0.88 + Math.random() * 0.26);
        const vowel = 380 + Math.random() * 520;
        const strength = 0.1 + Math.random() * 0.16;
        // 목청이 한 번 떨릴 때마다 모음의 울림이 짧게 난다.
        const period = rate / pitch;
        for (let pulse = 0; pulse < size; pulse += period) {
          const swell = Math.sin((Math.PI * pulse) / size) * strength;
          const from = Math.floor(at + pulse);
          for (let i = 0; i < 90; i++) data[(from + i) % length] += Math.sin((2 * Math.PI * vowel * i) / rate) * Math.exp(-i / 24) * swell;
        }
        at += size * (1.05 + Math.random() * 0.4) + (Math.random() < 0.16 ? rate * (0.4 + Math.random() * 1.1) : 0);
      }
    }
    return buffer;
  }

  private clapBuffer(seconds: number): AudioBuffer {
    const context = this.context as AudioContext;
    const rate = 22050;
    const buffer = context.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let person = 0; person < 22; person++) {
      const every = 0.2 + Math.random() * 0.12;
      const pitch = 900 + Math.random() * 1100;
      const strength = 0.12 + Math.random() * 0.2;
      for (let at = Math.random() * every; at < seconds - 0.05; at += every * (0.93 + Math.random() * 0.14)) {
        const from = Math.floor(at * rate);
        for (let i = 0; i < 420 && from + i < data.length; i++) data[from + i] += (Math.random() * 2 - 1) * Math.sin((2 * Math.PI * pitch * i) / rate + person) * Math.exp(-i / 70) * strength;
      }
    }
    return buffer;
  }

  private whiteNoise(seconds: number): AudioBuffer {
    const context = this.context as AudioContext;
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private impulse(seconds: number): AudioBuffer {
    const context = this.context as AudioContext;
    const length = Math.floor(context.sampleRate * seconds);
    const buffer = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2;
    }
    return buffer;
  }
}
