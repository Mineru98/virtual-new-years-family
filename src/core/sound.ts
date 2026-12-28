import type { Surface } from '../world/api';
import { Instruments, MusicPlayer } from './music';
import { auldLangSyne, coastRoad, dawnSea, firstLight, stations } from './songs';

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
  private engine!: { tones: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode };
  private road!: Loop;
  private skid!: Loop;
  private hornGain!: GainNode;
  private ambient!: GainNode;
  private radio!: { tone: BiquadFilterNode; gain: GainNode };
  private mood: MusicPlayer | null = null;
  private broadcast: { player: MusicPlayer; gain: GainNode; station: number } | null = null;
  private brightMood = false;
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

    this.ambient = this.gain(0.5, this.master);
    this.ambient.connect(this.gain(0.6, this.room));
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
    this.engine = this.startEngine();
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
      this.mood?.step();
      this.broadcast?.player.step();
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
    if (!this.context) return;
    const [deep, wash, hiss] = this.waves;
    this.set(deep.gain.gain, 0.05 + shore * 0.2, 0.6);
    this.set(wash.gain.gain, 0.015 + shore * 0.13, 0.6);
    this.set(hiss.gain.gain, shore * shore * 0.05, 0.6);
    this.set(this.wind.gain.gain, Math.min(0.12, 0.028 + Math.max(0, height) * 0.0011 + speed * 0.0035), 0.5);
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
   * near는 가까운 정도(0..1), grand는 둘이 함께 쳤을 때이다.
   */
  bell(near: number, grand: boolean): void {
    const { context } = this;
    if (!context || context.state !== 'running' || near < 0.01) return;
    const power = near * (grand ? 1.25 : 0.85);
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
      const stretch = grand ? 1.25 : 1;
      this.chime(pitch, level * power, decay * stretch, 0, 0.012);
      this.chime(pitch + beat, level * power * 0.72, decay * stretch, 0, 0.012);
    }
  }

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

  /** throttle은 0..1, near는 내가 듣는 크기(0..1)이다. */
  setEngine(on: boolean, speed: number, throttle: number, near: number): void {
    const { context } = this;
    if (!context) return;
    // 속도 구간마다 회전수가 다시 떨어져서 변속하는 것처럼 들린다.
    const gears = [0, 4.2, 8.4, 13, 21];
    const v = Math.min(20.9, Math.abs(speed));
    const gear = gears.findIndex((top, i) => i > 0 && v < top);
    const turn = (v - gears[gear - 1]) / (gears[gear] - gears[gear - 1]);
    const pitch = 36 + (gear === 1 ? turn * 42 : 16 + turn * 30) + throttle * 7;
    this.engine.tones.forEach((tone, i) => this.set(tone.frequency, pitch * [1, 2.01, 0.5][i], 0.09));
    this.set(this.engine.filter.frequency, 190 + throttle * 360 + v * 12, 0.12);
    this.set(this.engine.gain.gain, on ? near * (0.075 + throttle * 0.06) : 0, on ? 0.12 : 0.35);
  }

  setTyres(speed: number, offRoad: boolean, skid: number, near: number): void {
    if (!this.context) return;
    const v = Math.abs(speed);
    this.set(this.road.gain.gain, near * Math.min(0.2, v * (offRoad ? 0.022 : 0.0095)), 0.15);
    this.set(this.road.filter.frequency, offRoad ? 900 : 300 + v * 16, 0.2);
    this.set(this.skid.gain.gain, near * Math.min(0.12, Math.max(0, skid - 1.2) * 0.05), 0.06);
  }

  horn(down: boolean, near: number): void {
    if (this.context) this.set(this.hornGain.gain, down ? 0.1 * near : 0, 0.015);
  }

  thump(strength: number): void {
    if (this.context) this.burst(this.context.currentTime, 0.18, 120, 0.8, Math.min(1, strength * 0.16), 'lowpass');
  }

  door(): void {
    const { context } = this;
    if (!context) return;
    this.burst(context.currentTime, 0.05, 900, 3, 0.16);
    this.burst(context.currentTime + 0.05, 0.13, 150, 1, 0.55, 'lowpass');
  }

  // 음악

  /** 라디오를 튼다. near는 차와 가까운 정도, inside는 차 안인지 여부이다. 라디오가 들리면 배경 음악은 작아진다. */
  setRadio(station: number, near: number, inside: boolean): void {
    const { context } = this;
    if (!context) return;
    if (station !== (this.broadcast?.station ?? 0)) this.tune(station);
    const heard = station > 0 ? near : 0;
    this.set(this.radio.gain.gain, heard * 0.75, 0.25);
    this.set(this.radio.tone.frequency, inside ? 7000 : 1100, 0.3);
    this.set(this.ambient.gain, 0.5 * (1 - Math.min(1, heard * 1.4)), 0.5);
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

  /** 해가 떠오른 뒤에는 밝은 곡으로 바꾼다. */
  setMorning(bright: boolean): void {
    if (bright === this.brightMood) return;
    this.brightMood = bright;
    if (this.context) this.playMood(5);
  }

  private playMood(delay = 2.5): void {
    this.mood?.stop();
    const songs = this.brightMood ? [firstLight, auldLangSyne, coastRoad] : [dawnSea];
    this.mood = new MusicPlayer(this.context as AudioContext, this.instruments, this.ambient, songs, delay);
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

  private startEngine(): { tones: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode } {
    const context = this.context as AudioContext;
    const gain = this.gain(0, this.master);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 1.4;
    filter.connect(gain);
    const tones = (['sawtooth', 'triangle', 'square'] as const).map((type, i) => {
      const tone = context.createOscillator();
      tone.type = type;
      tone.frequency.value = 40;
      tone.connect(this.gain([0.6, 0.5, 0.22][i], filter));
      tone.start();
      return tone;
    });
    return { tones, filter, gain };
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
