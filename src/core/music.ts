import { frequency, type Instrument, type Song } from './songs';

const RATE = 22050;
const LOOKAHEAD = 0.8;
const REST_BETWEEN_SONGS = 6;

/** 악기 소리를 음마다 한 번만 계산해 두고 다시 쓴다. 음원 파일은 내려받지 않는다. */
export class Instruments {
  private readonly cache = new Map<string, AudioBuffer>();

  constructor(private readonly context: BaseAudioContext) {}

  note(instrument: Instrument, pitch: number): AudioBuffer {
    const key = `${instrument}:${pitch.toFixed(1)}`;
    let buffer = this.cache.get(key);
    if (!buffer) {
      buffer = instrument === 'guitar' ? this.pluck(pitch) : this.struck(pitch, instrument);
      this.cache.set(key, buffer);
    }
    return buffer;
  }

  /** 줄을 튕기는 소리(Karplus-Strong). 짧은 잡음이 돌면서 부드러워진다. */
  private pluck(pitch: number): AudioBuffer {
    const seconds = 2.2;
    const buffer = this.context.createBuffer(1, Math.floor(RATE * seconds), RATE);
    const data = buffer.getChannelData(0);
    const period = RATE / pitch - 0.5;
    const size = Math.floor(period);
    const fraction = period - size;
    const line = new Float32Array(size + 1);
    let smooth = 0;
    for (let i = 0; i <= size; i++) {
      smooth += (Math.random() * 2 - 1 - smooth) * 0.45;
      line[i] = smooth;
    }
    const loss = 0.9965 - Math.min(0.006, pitch / 160000);
    let at = 0;
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      const next = (at + 1) % (size + 1);
      const value = line[at] * fraction + line[next] * (1 - fraction);
      line[at] = (value * 0.5 + previous * 0.5) * loss;
      previous = value;
      at = next;
      const fade = Math.min(1, (data.length - i) / (RATE * 0.3));
      data[i] = value * 0.9 * fade;
    }
    return buffer;
  }

  /** 건반과 오르골. 배음마다 세기와 줄어드는 속도가 다르다. */
  private struck(pitch: number, instrument: Instrument): AudioBuffer {
    const box = instrument === 'musicBox';
    const seconds = box ? 1.8 : 3;
    const buffer = this.context.createBuffer(1, Math.floor(RATE * seconds), RATE);
    const data = buffer.getChannelData(0);
    const partials: [number, number, number][] = box
      ? [[1, 0.6, 1.5], [3.01, 0.15, 0.6], [5.4, 0.05, 0.25]]
      : [1, 2, 3, 4, 5, 6].map((n) => [n * Math.sqrt(1 + 0.0004 * n * n), 0.62 / n ** 1.55, 2.4 / n ** 0.75] as [number, number, number]);
    for (const [ratio, level, decay] of partials) {
      const step = (2 * Math.PI * pitch * ratio) / RATE;
      if (step > 2.6) continue;
      // 삼각함수를 매번 계산하지 않고 앞의 두 값으로 다음 값을 구한다.
      const turn = 2 * Math.cos(step);
      const shrink = Math.exp(-1 / (decay * 0.42 * RATE));
      let a = -Math.sin(step);
      let b = 0;
      let volume = level;
      for (let i = 0; i < data.length; i++) {
        data[i] += b * volume;
        const next = turn * b - a;
        a = b;
        b = next;
        volume *= shrink;
      }
    }
    const attack = Math.floor(RATE * (box ? 0.002 : 0.006));
    for (let i = 0; i < attack; i++) data[i] *= i / attack;
    const tail = Math.floor(RATE * 0.2);
    for (let i = 0; i < tail; i++) data[data.length - 1 - i] *= i / tail;
    return buffer;
  }
}

/** 곡 목록을 차례로 반복해서 연주한다. 0.8초 앞까지만 미리 예약한다. */
export class MusicPlayer {
  private song = 0;
  private index = 0;
  private bar = 0;
  private next: number;
  private barAt: number;
  private stopped = false;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly instruments: Instruments,
    readonly output: AudioNode,
    private readonly songs: readonly Song[],
    delay = 0.3,
  ) {
    this.next = context.currentTime + delay;
    this.barAt = this.next + songs[0].pickup * songs[0].beat;
  }

  stop(): void {
    this.stopped = true;
  }

  step(): void {
    if (this.stopped) return;
    const { context } = this;
    // 소리가 멈춰 있다가 돌아오면 밀린 음을 한꺼번에 치지 않는다.
    if (this.next < context.currentTime - 1) {
      const late = context.currentTime - this.next;
      this.next += late;
      this.barAt += late;
    }
    const current = this.songs[this.song % this.songs.length];
    while (this.next < context.currentTime + LOOKAHEAD) {
      const [name, length] = current.melody[this.index];
      if (name !== '-') this.play(current.lead, frequency(name) * (current.lead === 'musicBox' ? 2 : 1), this.next, 0.34);
      this.next += length * current.beat;
      while (this.barAt < this.next - 1e-3 && this.bar < current.chords.length) {
        const chord = current.chords[this.bar];
        for (const [beat, tone] of current.pattern) this.play(current.backing, frequency(chord[tone]), this.barAt + beat * current.beat, tone === 0 ? 0.24 : 0.15);
        this.barAt += current.meter * current.beat;
        this.bar++;
      }
      if (++this.index < current.melody.length) continue;
      this.song++;
      this.index = 0;
      this.bar = 0;
      this.next += REST_BETWEEN_SONGS;
      const following = this.songs[this.song % this.songs.length];
      this.barAt = this.next + following.pickup * following.beat;
      return;
    }
  }

  private play(instrument: Instrument, pitch: number, at: number, level: number): void {
    const { context } = this;
    const source = context.createBufferSource();
    source.buffer = this.instruments.note(instrument, pitch);
    const gain = context.createGain();
    // 사람이 치는 것처럼 세기를 조금씩 다르게 한다.
    gain.gain.value = level * (0.86 + Math.random() * 0.28);
    source.connect(gain).connect(this.output);
    source.start(Math.max(context.currentTime, at + Math.random() * 0.012));
    source.onended = () => gain.disconnect();
  }
}
