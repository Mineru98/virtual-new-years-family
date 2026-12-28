import type { Instruments } from './music';
import { struck, sustained, type Cue, type Drum, type Struck, type Sustained } from './score';

const RATE = 22050;
/** 길게 이어지는 소리는 이 길이(초)로 되풀이한다. 배음의 주파수를 모두 1/LOOP의 배수로 맞춰서 이어지는 자리가 들리지 않는다. */
const LOOP = 2;
/** 계산해 두는 음의 간격(반음). 사이의 음은 재생 속도를 바꿔서 낸다. */
const GRID = 3;
/** 한 번에 미리 계산하는 소리의 수. 많으면 화면이 끊긴다. */
const RENDER_AT_ONCE = 3;
const LOOKAHEAD = 0.7;
const PREPARE_AHEAD = 5;
/** 듣는 자리와 이만큼(초) 어긋나면 곡의 자리를 다시 맞춘다. */
const SLIP = 0.18;

export const pitchOf = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** 소리마다 배음의 세기와, 겹치는 연주자들의 음정 차이(LOOP의 배수로 어긋난 칸 수) */
const tones: Record<Sustained, { partials: (n: number, pitch: number) => number; players: readonly number[]; top: number; gain: number }> = {
  strings: { partials: (n) => 1 / n ** 1.35, players: [0, 1, -2, 3], top: 9, gain: 0.3 },
  horn: { partials: (n) => [1, 0.82, 0.5, 0.24, 0.11, 0.05][n - 1] ?? 0, players: [0, -1], top: 6, gain: 0.34 },
  // '아' 소리의 울림통(600, 1050, 2500 Hz)에 가까운 배음이 크다.
  choir: { partials: (n, pitch) => (formant(n * pitch, 620, 180) + 0.62 * formant(n * pitch, 1060, 220) + 0.16 * formant(n * pitch, 2500, 420) + 0.06) / n ** 0.55, players: [0, 2, -3, 5], top: 12, gain: 0.34 },
};

const formant = (pitch: number, center: number, width: number): number => Math.exp(-(((pitch - center) / width) ** 2));

export interface Sample {
  buffer: AudioBuffer;
  /** 원하는 높이로 들리게 하는 재생 속도 */
  rate: number;
}

/** 드론쇼 음악의 악기들. 필요한 소리를 처음 쓸 때 한 번만 계산한다. */
export class Orchestra {
  private readonly cache = new Map<string, AudioBuffer>();

  constructor(
    private readonly context: BaseAudioContext,
    private readonly instruments: Instruments,
  ) {}

  /** 이미 계산해 둔 소리인지 */
  ready(cue: Cue): boolean {
    return this.cache.has(this.keyOf(cue));
  }

  private keyOf({ voice, pitch }: Cue): string {
    return pitch === 0 ? voice : `${voice}:${Math.round(pitch / GRID)}`;
  }

  sample(cue: Cue): Sample {
    const key = this.keyOf(cue);
    const { voice, pitch } = cue;
    const base = Math.round(pitch / GRID) * GRID;
    let buffer = this.cache.get(key);
    if (!buffer) {
      if (sustained.includes(voice)) buffer = this.sustain(voice as Sustained, pitchOf(base));
      else if (struck.includes(voice)) buffer = this.instruments.note(({ piano: 'piano', harp: 'guitar', bell: 'musicBox' } as const)[voice as Struck], pitchOf(base));
      else buffer = this.drum(voice as Drum);
      this.cache.set(key, buffer);
    }
    return { buffer, rate: pitch === 0 ? 1 : 2 ** ((pitch - base) / 12) };
  }

  private blank(seconds: number): { buffer: AudioBuffer; data: Float32Array } {
    const buffer = this.context.createBuffer(1, Math.floor(RATE * seconds), RATE);
    return { buffer, data: buffer.getChannelData(0) };
  }

  private sustain(voice: Sustained, pitch: number): AudioBuffer {
    const { buffer, data } = this.blank(LOOP);
    const { partials, players, top, gain } = tones[voice];
    let loudness = 0;
    players.forEach((shift, player) => {
      const base = Math.round(pitch * LOOP);
      for (let n = 1; n <= top; n++) {
        const level = partials(n, pitch);
        const step = (2 * Math.PI * (base + shift) * n) / data.length;
        if (step > 2.4 || level < 0.004) continue;
        loudness += level * level;
        const turn = 2 * Math.cos(step);
        // 사람마다 시작하는 때가 달라야 겹쳤을 때 한 덩어리로 커지지 않는다.
        const phase = player * 2.1 + n * n * 0.7;
        let a = Math.sin(phase - step);
        let b = Math.sin(phase);
        for (let i = 0; i < data.length; i++) {
          data[i] += b * level;
          const next = turn * b - a;
          a = b;
          b = next;
        }
      }
    });
    const scale = gain / Math.sqrt(loudness);
    for (let i = 0; i < data.length; i++) data[i] *= scale;
    return buffer;
  }

  private drum(voice: Drum): AudioBuffer {
    const seconds = { boom: 1.3, brush: 0.26, shaker: 0.09, swell: 4.4, crash: 3.4, tock: 0.35 }[voice];
    const { buffer, data } = this.blank(seconds);
    let angle = 0;
    let low = 0;
    let lower = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      const noise = Math.random() * 2 - 1;
      // 잡음에서 낮은 쪽을 덜어 내면 높은 쪽만 남는다.
      const color = { boom: 0.06, brush: 0.35, shaker: 0.55, swell: 0.3, crash: 0.42, tock: 0.2 }[voice];
      low += (noise - low) * color;
      lower += (low - lower) * color * 0.4;
      const high = noise - low;
      switch (voice) {
        case 'boom':
          angle += (2 * Math.PI * (46 + 62 * Math.exp(-t * 17))) / RATE;
          data[i] = Math.sin(angle) * Math.exp(-t * 4.6) * 0.95 + low * Math.exp(-t * 30) * 1.1;
          break;
        case 'brush':
          data[i] = (high * 0.32 + (low - lower) * 0.7) * Math.exp(-t * 19);
          break;
        case 'shaker':
          data[i] = high * Math.min(1, t * 90) * Math.exp(-t * 48);
          break;
        case 'swell':
          data[i] = (high * 0.5 + (low - lower) * 0.4) * (Math.min(1, t / 4) ** 3 * Math.min(1, Math.max(0, (4.4 - t) / 0.4)));
          break;
        case 'crash':
          data[i] = (high * 0.75 + (low - lower) * 0.3) * (0.55 * Math.exp(-t * 6) + 0.45 * Math.exp(-t * 1.5));
          break;
        case 'tock':
          data[i] = (Math.sin(2 * Math.PI * 610 * t) * 0.6 + Math.sin(2 * Math.PI * 1530 * t) * 0.24) * Math.exp(-t * 26) + low * Math.exp(-t * 120) * 0.5;
          break;
      }
    }
    const tail = Math.min(data.length, Math.floor(RATE * 0.05));
    for (let i = 0; i < tail; i++) data[data.length - 1 - i] *= i / tail;
    for (let i = 0; i < 24; i++) data[i] *= i / 24;
    return buffer;
  }
}

/** 악기를 좌우로 조금씩 벌려 놓는다. */
const places: Partial<Record<Cue['voice'], number>> = { strings: -0.22, horn: 0.3, harp: 0.34, bell: -0.3, shaker: 0.4, brush: 0.12 };

interface Ringing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  until: number;
}

/**
 * 곡을 정한 자리부터 연주한다. 자리(초)는 하늘의 시간이 정하므로, 늦게 들어온 사람도 같은 대목을 듣는다.
 * 0.7초 앞까지만 예약하고, 자리가 어긋나면 울리던 소리를 줄이고 새 자리에서 이어 간다.
 */
export class ScorePlayer {
  private index = 0;
  private origin: number | null = null;
  private ringing: Ringing[] = [];
  private readonly outputs = new Map<number, AudioNode>();

  constructor(
    private readonly context: AudioContext,
    private readonly orchestra: Orchestra,
    private readonly output: AudioNode,
    private readonly cues: readonly Cue[],
  ) {}

  get playing(): boolean {
    return this.origin !== null;
  }

  /** 1초에 몇 번씩 부른다. position이 null이면 멈춘다. */
  step(position: number | null): void {
    const { context, cues } = this;
    if (position === null) {
      this.stop();
      return;
    }
    const now = context.currentTime;
    if (this.origin === null || Math.abs(now - position - this.origin) > SLIP) this.seek(position);
    const origin = this.origin as number;
    let budget = RENDER_AT_ONCE;
    while (this.index < cues.length && cues[this.index].at < position + LOOKAHEAD) {
      const cue = cues[this.index++];
      const ends = cue.at + (sustained.includes(cue.voice) ? cue.length : 0.12);
      if (ends < position) continue;
      if (!this.orchestra.ready(cue)) {
        // 막 들어온 참이면 모든 소리를 한꺼번에 만들 수 없다. 남은 음은 다음 마디부터 들린다.
        if (budget <= 0) continue;
        budget--;
      }
      this.play(cue, origin, now);
    }
    // 곧 필요한 소리를 조금씩 미리 만들어 둔다.
    for (let i = this.index; i < cues.length && budget > 0 && cues[i].at < position + PREPARE_AHEAD; i++) {
      if (this.orchestra.ready(cues[i])) continue;
      this.orchestra.sample(cues[i]);
      budget--;
      if (budget < RENDER_AT_ONCE - 1) break;
    }
    if (this.ringing.length > 0 && this.ringing[0].until < now) this.ringing = this.ringing.filter(({ until }) => until > now);
  }

  /** 쇼가 시작하기 전에 앞부분의 소리를 하나씩 만들어 둔다. 모두 준비되었으면 true이다. */
  prepare(): boolean {
    for (const cue of this.cues) {
      if (cue.at > 60) break;
      if (this.orchestra.ready(cue)) continue;
      this.orchestra.sample(cue);
      return false;
    }
    return true;
  }

  private seek(position: number): void {
    this.hush();
    this.origin = this.context.currentTime - position;
    this.index = 0;
    // 길게 이어지는 소리는 이미 시작했어도 남은 만큼 들려줘야 하므로 조금 앞에서부터 훑는다.
    while (this.index < this.cues.length && this.cues[this.index].at < position - 9) this.index++;
  }

  stop(): void {
    if (this.origin === null) return;
    this.hush();
    this.origin = null;
  }

  /** 울리고 있는 소리를 끊기는 느낌 없이 줄인다. */
  private hush(): void {
    const now = this.context.currentTime;
    for (const { source, gain } of this.ringing) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.12);
      source.stop(now + 0.8);
    }
    this.ringing = [];
  }

  private side(voice: Cue['voice']): AudioNode {
    const pan = places[voice] ?? 0;
    let node = this.outputs.get(pan);
    if (!node) {
      if (pan === 0 || typeof this.context.createStereoPanner !== 'function') node = this.output;
      else {
        const panner = this.context.createStereoPanner();
        panner.pan.value = pan;
        panner.connect(this.output);
        node = panner;
      }
      this.outputs.set(pan, node);
    }
    return node;
  }

  private play(cue: Cue, origin: number, now: number): void {
    const { context } = this;
    const { buffer, rate } = this.orchestra.sample(cue);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    source.connect(gain).connect(this.side(cue.voice));
    const start = Math.max(now, origin + cue.at);
    let until: number;
    if (cue.length > 0 && sustained.includes(cue.voice)) {
      const end = Math.max(start + 0.1, origin + cue.at + cue.length);
      const swell = Math.min(cue.attack, (end - start) * 0.5);
      const release = 0.35 + cue.attack * 0.6;
      source.loop = true;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(cue.level, start + swell);
      gain.gain.setValueAtTime(cue.level, end);
      gain.gain.linearRampToValueAtTime(0, end + release);
      until = end + release;
      // 여러 음이 같은 자리에서 시작하면 물결이 겹치므로 시작하는 곳을 흩어 놓는다.
      source.start(start, ((cue.pitch * 0.37) % 1) * LOOP);
      source.stop(until + 0.02);
    } else {
      gain.gain.setValueAtTime(cue.level, start);
      until = start + buffer.duration / rate;
      if (cue.length > 0) {
        // 짧게 끊는 낮은 음. 끝을 눌러서 다음 음과 뒤섞이지 않게 한다.
        until = Math.min(until, start + cue.length + 0.2);
        gain.gain.setValueAtTime(cue.level, start + cue.length);
        gain.gain.linearRampToValueAtTime(0, until);
      }
      source.start(start);
      source.stop(until + 0.02);
    }
    this.ringing.push({ source, gain, until });
    source.onended = () => gain.disconnect();
  }
}
