import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/core/sound';
import { Instruments, MusicPlayer } from '../src/core/music';
import { Orchestra, ScorePlayer } from '../src/core/orchestra';
import { writeScore } from '../src/core/score';
import { auldLangSyne, coastRoad, dawnSea, firstLight, frequency, stations, type Song } from '../src/core/songs';

class FakeBuffer {
  private readonly data: Float32Array;
  constructor(
    _channels: number,
    length: number,
    readonly sampleRate: number,
  ) {
    this.data = new Float32Array(length);
  }
  get duration(): number {
    return this.data.length / this.sampleRate;
  }
  getChannelData(): Float32Array {
    return this.data;
  }
}

const starts: number[] = [];
const fakeContext = () => {
  const node = () => ({ gain: { value: 0 }, connect: (next: unknown) => next, disconnect: () => {}, start: (at: number) => starts.push(at), buffer: null, onended: null });
  return { currentTime: 0, createBuffer: (c: number, l: number, r: number) => new FakeBuffer(c, l, r), createBufferSource: node, createGain: node };
};

/** near에서 가장 가까운 배음의 봉우리가 몇 센트 벗어났는지 잰다. */
function detune(data: Float32Array, rate: number, near: number): number {
  const size = 11025;
  let best = 0;
  let found = 0;
  for (let cents = -40; cents <= 40; cents += 2) {
    const step = (2 * Math.PI * near * 2 ** (cents / 1200)) / rate;
    let re = 0;
    let im = 0;
    for (let i = 0; i < size; i++) {
      const value = data[i + 1500] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
      re += value * Math.cos(step * i);
      im += value * Math.sin(step * i);
    }
    const power = re * re + im * im;
    if (power > best) {
      best = power;
      found = cents;
    }
  }
  return found;
}

describe('곡', () => {
  it('음 이름을 주파수로 바꾼다', () => {
    expect(frequency('A4')).toBeCloseTo(440, 6);
    expect(frequency('C4')).toBeCloseTo(261.626, 2);
    expect(frequency('F#4')).toBeCloseTo(369.994, 2);
    expect(frequency('Bb3')).toBeCloseTo(233.082, 2);
    expect(frequency('B3')).toBeCloseTo(246.942, 2);
  });

  it('멜로디의 길이가 마디 수와 맞고, 화음의 순서가 모두 있다', () => {
    const songs: Song[] = [auldLangSyne, dawnSea, coastRoad, firstLight, ...stations.flatMap((station) => station.songs)];
    for (const song of songs) {
      const beats = song.melody.reduce((sum, [name, length]) => {
        expect(name === '-' || Number.isFinite(frequency(name)), `${song.title} ${name}`).toBe(true);
        return sum + length;
      }, 0);
      const full = song.pickup + song.chords.length * song.meter;
      // 못갖춘마디로 시작한 곡은 마지막 마디가 그만큼 짧을 수 있다.
      expect([full, full - song.pickup], song.title).toContain(beats);
      for (const chord of song.chords) {
        expect(chord, song.title).toBeDefined();
        for (const [beat, tone] of song.pattern) {
          expect(chord[tone]).toBeDefined();
          expect(beat).toBeLessThan(song.meter);
        }
      }
    }
    expect(stations.map(({ songs: list }) => list.length > 0)).toEqual([false, true, true, true]);
  });
});

describe('악기', () => {
  const instruments = new Instruments(fakeContext() as unknown as BaseAudioContext);

  it('기타 줄의 높이가 정확하다', () => {
    for (const name of ['G2', 'E3', 'B3', 'F#4', 'E5', 'G5']) {
      const pitch = frequency(name);
      const buffer = instruments.note('guitar', pitch);
      expect(Math.abs(detune(buffer.getChannelData(0), buffer.sampleRate, pitch)), name).toBeLessThanOrEqual(4);
    }
  });

  it('건반과 오르골의 높이가 정확하고 소리가 찢어지지 않는다', () => {
    for (const [instrument, name] of [['piano', 'G2'], ['piano', 'A4'], ['piano', 'F5'], ['musicBox', 'C5'], ['musicBox', 'D6']] as const) {
      const pitch = frequency(name);
      const buffer = instruments.note(instrument, pitch);
      const data = buffer.getChannelData(0);
      expect(Math.abs(detune(data, buffer.sampleRate, pitch)), `${instrument} ${name}`).toBeLessThanOrEqual(6);
      const peak = data.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
      expect(peak).toBeGreaterThan(0.2);
      expect(peak).toBeLessThan(1.6);
      expect(Math.abs(data[data.length - 1])).toBeLessThan(0.01);
    }
  });

  it('조금 앞의 음만 예약하고, 멈췄다가 돌아와도 밀린 음을 쏟아 내지 않는다', () => {
    const context = fakeContext();
    const player = new MusicPlayer(context as unknown as BaseAudioContext, new Instruments(context as unknown as BaseAudioContext), {} as AudioNode, [auldLangSyne]);
    starts.length = 0;
    let least = Infinity;
    for (let t = 0; t < 60; t += 0.2) {
      context.currentTime = t;
      const before = starts.length;
      player.step();
      for (const at of starts.slice(before)) {
        least = Math.min(least, at - t);
        expect(at - t).toBeLessThan(4);
      }
    }
    expect(starts.length).toBeGreaterThan(100);
    expect(least).toBeGreaterThanOrEqual(0);
    const count = starts.length;
    context.currentTime = 400;
    player.step();
    expect(starts.length - count).toBeLessThan(12);
    player.stop();
    context.currentTime = 500;
    const stopped = starts.length;
    player.step();
    expect(starts.length).toBe(stopped);
  });
});

/** 브라우저처럼 잘못된 값을 넣으면 오류를 내는 소리 장치 */
function strictContext() {
  const finite = (...values: number[]) => {
    for (const value of values) if (!Number.isFinite(value)) throw new TypeError(`숫자가 아닙니다: ${value}`);
  };
  class Param {
    current = 0;
    get value() {
      return this.current;
    }
    set value(value: number) {
      finite(value);
      this.current = value;
    }
    setValueAtTime(value: number, at: number) {
      finite(value, at);
      if (at < 0) throw new RangeError('지난 시각입니다');
      this.current = value;
    }
    linearRampToValueAtTime = this.setValueAtTime;
    exponentialRampToValueAtTime(value: number, at: number) {
      finite(value, at);
      if (value === 0) throw new RangeError('0으로는 갈 수 없습니다');
    }
    setTargetAtTime(value: number, at: number, ease: number) {
      finite(value, at, ease);
      if (ease < 0) throw new RangeError('시간이 음수입니다');
      this.current = value;
    }
    cancelScheduledValues(at: number) {
      finite(at);
    }
  }
  const made: { started: number; kind: string }[] = [];
  const node = (kind: string) => {
    const self = {
      kind,
      started: 0,
      gain: new Param(), frequency: new Param(), Q: new Param(), threshold: new Param(), ratio: new Param(), playbackRate: new Param(), pan: new Param(),
      buffer: null, loop: false, type: '', onended: null,
      connect(next: unknown) {
        if (!next) throw new TypeError('이을 곳이 없습니다');
        return next;
      },
      disconnect() {},
      start(...args: number[]) {
        finite(...args);
        if (self.started++ > 0) throw new Error('두 번 시작했습니다');
      },
      stop(at: number) {
        finite(at);
        if (!self.started) throw new Error('시작하지 않았습니다');
      },
    };
    made.push(self);
    return self;
  };
  const context = {
    state: 'running', currentTime: 1, sampleRate: 48000, destination: node('destination'), made,
    createGain: () => node('gain'), createBiquadFilter: () => node('filter'), createOscillator: () => node('tone'), createBufferSource: () => node('source'),
    createStereoPanner: () => node('pan'), createConvolver: () => node('reverb'), createDynamicsCompressor: () => node('limiter'),
    createBuffer: (channels: number, length: number, rate: number) => new FakeBuffer(channels, length, rate),
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
  };
  return context;
}

describe('소리', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('어떤 값으로 불러도 브라우저가 거절하는 값을 넣지 않는다', () => {
    vi.useFakeTimers();
    const context = strictContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return context;
    });
    vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
    const sound = new Sound();
    // 소리를 허용받기 전에 불러도 조용히 지나간다.
    sound.setPlace(1, 3, 0);
    sound.bell(1, true);
    sound.unlock();
    const surfaces = ['sand', 'wet', 'grass', 'road', 'rock', 'snow', 'wood', 'water'] as const;
    for (const near of [0, 0.004, 0.3, 1]) {
      sound.setPlace(near, near * 40, near * 20);
      sound.gull(near);
      sound.setFire(near);
      sound.setSparkler(near);
      sound.bell(near, near > 0.5);
      sound.horn(near > 0, near);
      for (const vehicle of [0, 1]) {
        sound.horn(near > 0, near, vehicle);
        for (const speed of [-6, 0, 4.2, 8.4, 13, 19.5, 40]) {
          sound.setEngine(near > 0, speed, near, near, vehicle);
          sound.setTyres(speed, near > 0.5, near * 6, near, vehicle);
        }
      }
      sound.bell(near, near);
      sound.clack(near);
      sound.applause(near);
      for (const surface of surfaces) sound.footstep(surface, near);
      sound.thump(near * 12);
    }
    for (const distance of [0, 3, 180, 900]) {
      sound.whistle(distance);
      sound.boom(distance, distance > 100);
    }
    for (const name of ['sparkle', 'pop', 'click', 'whoosh', 'stone', 'slurp', 'door', 'paper', 'shutter'] as const) sound[name]();
    for (let left = 10; left > 0; left--) sound.tick(left);
    for (const station of [1, 2, 3, 0]) {
      sound.setRadio(station, 1, true, 0);
      sound.setRadio(stations.length - 1 - station, 0.4, false, 1);
      for (let i = 0; i < 40; i++) {
        context.currentTime += 0.2;
        vi.advanceTimersByTime(200);
      }
    }
    // 저녁부터 아침까지 하늘이 흐르는 동안 부른다. 쇼의 가운데로 건너뛰거나 되돌려도 괜찮다.
    for (const clock of [-1.45, -1.2, -1, -0.9, -0.95, -0.6, -0.2, 0.4, 1, 1.4, -1.1]) {
      sound.setSky(clock);
      context.currentTime += 0.5;
      vi.advanceTimersByTime(500);
      sound.setSky(clock + 1e-4, false);
      vi.advanceTimersByTime(200);
    }
    sound.muted = true;
    sound.muted = false;
    vi.advanceTimersByTime(4000);
    expect(context.made.filter(({ kind, started }) => kind === 'source' && started).length).toBeGreaterThan(60);
    expect(context.resume).toHaveBeenCalled();
  });

  it('드론쇼 음악은 중간에 들어와도 그 자리부터 이어지고, 어긋나면 다시 맞춘다', () => {
    const context = strictContext();
    const audio = context as unknown as AudioContext;
    const orchestra = new Orchestra(audio, new Instruments(audio));
    const player = new ScorePlayer(audio, orchestra, context.destination as unknown as AudioNode, writeScore());
    const sources = () => context.made.filter(({ kind, started }) => kind === 'source' && started).length;
    while (!player.prepare());
    const play = (from: number, seconds: number) => {
      for (let t = 0; t < seconds; t += 0.2) {
        player.step(from + t);
        context.currentTime += 0.2;
      }
    };
    play(90, 4);
    expect(player.playing).toBe(true);
    const begun = sources();
    expect(begun).toBeGreaterThan(20);
    // 같은 자리를 계속 듣고 있으면 이미 낸 음을 다시 내지 않는다.
    play(94, 0.2);
    expect(sources() - begun).toBeLessThan(20);
    // 다른 사람이 시간을 옮기면 새 자리에서 다시 시작한다.
    const before = sources();
    play(148, 4);
    expect(sources()).toBeGreaterThan(before + 20);
    player.step(null);
    expect(player.playing).toBe(false);
    const stopped = sources();
    context.currentTime += 5;
    player.step(null);
    expect(sources()).toBe(stopped);
  });
});
