/**
 * 드론쇼에 맞춰 흐르는 곡 '새해의 다리'. 이 앱을 위해 새로 쓴 곡이다.
 * 한 박이 0.5초, 한 마디가 2초라서 마디의 처음이 언제나 정수 초에 온다. 그래서 150초(새해 0시)에 마디의 첫 박이 정확히 떨어진다.
 */
import { MIDNIGHT_SECONDS, SHOW_SECONDS } from '../world/timeline';

/** 길게 이어지는 소리 셋, 튕기거나 치는 소리 셋, 타악기 */
export type Sustained = 'strings' | 'horn' | 'choir';
export type Struck = 'piano' | 'harp' | 'bell';
export type Drum = 'boom' | 'brush' | 'shaker' | 'swell' | 'crash' | 'tock';

export interface Cue {
  /** 쇼가 시작하고 지난 시간(초) */
  at: number;
  voice: Sustained | Struck | Drum;
  /** 음의 높이(MIDI 번호). 타악기는 0이다. */
  pitch: number;
  /** 소리의 길이(초). 튕기거나 치는 소리에 0을 쓰면 저절로 사그라들 때까지 울린다. */
  length: number;
  level: number;
  /** 소리가 커지는 데 걸리는 시간(초) */
  attack: number;
}

export const sustained: readonly string[] = ['strings', 'horn', 'choir'] satisfies Sustained[];
export const struck: readonly string[] = ['piano', 'harp', 'bell'] satisfies Struck[];

export const BEAT = 0.5;
const BAR = 4 * BEAT;

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'F#4'를 MIDI 번호로 바꾼다. A4가 69이다. */
export function midi(name: string): number {
  return 12 * (Number(name.at(-1)) + 1) + STEPS[name[0]] + (name.includes('#') ? 1 : 0);
}

/** 화음: [낮은 음, 위에 쌓는 음들]. 음은 옥타브를 뺀 0..11이다. */
const chords: Record<string, [number, number[]]> = {
  D: [2, [2, 6, 9]],
  Dadd9: [2, [2, 4, 6, 9]],
  'D/F#': [6, [2, 6, 9]],
  Em7: [4, [4, 7, 11, 2]],
  'F#m': [6, [6, 9, 1]],
  G: [7, [7, 11, 2]],
  Gadd9: [7, [7, 9, 11, 2]],
  Gm: [7, [7, 10, 2]],
  Asus: [9, [9, 2, 4]],
  A: [9, [9, 1, 4]],
  'A/C#': [1, [9, 1, 4]],
  A7sus: [9, [9, 2, 4, 7]],
  A7: [9, [9, 1, 4, 7]],
  Bm: [11, [11, 2, 6]],
  Bm7: [11, [11, 2, 6, 9]],
  'Bm/A': [9, [11, 2, 6]],
  Bsus: [11, [11, 4, 6]],
};

/** 첫 번째 주제. 여덟 마디씩 두 번으로 묻고 답한다. */
const theme = `
  A4:1 D5:1 E5:1 F#5:1 | E5:3 C#5:1 | D5:1 B4:1 D5:1 F#5:1 | G5:1 F#5:1 D5:2
  F#5:1 A5:1 F#5:1 D5:1 | E5:3 -:1 | D5:1 E5:1 D5:1 B4:1 | C#5:2 A4:2
  A4:1 D5:1 E5:1 F#5:1 | A5:3 F#5:1 | B5:1 A5:1 F#5:1 D5:1 | G5:2 F#5:1 E5:1
  E5:1 F#5:1 G5:1 B5:1 | A5:3 G5:1 | F#5:1.5 E5:.5 D5:2 | D5:3 -:1`;
const themeChords = 'D A/C# Bm G D A G Asus D F#m Bm G Em7 A7 D D';

/** 다리 위를 지나는 듯한 두 번째 주제 */
const bridge = `
  F#5:3 E5:1 | D5:2 B4:2 | A4:1 D5:1 F#5:2 | E5:4
  F#5:2 A5:2 | B5:3 A5:1 | G5:1 F#5:1 E5:1 D5:1 | E5:2 C#5:2
  F#5:3 E5:1 | D5:2 B4:2 | A4:1 D5:1 F#5:2 | E5:3 F#5:1
  G5:2 F#5:2 | E5:2 D5:2 | G5:2 B5:2 | A5:4`;
const bridgeChords = 'Bm G D A Bm G Em7 A Bm G D/F# A Gadd9 Bm Em7 A7sus';

/** 0시가 지난 뒤의 기쁜 주제 */
const joy = `
  D5:.5 D5:.5 F#5:1 A5:1.5 F#5:.5 | E5:.5 F#5:.5 E5:1 C#5:2 | D5:.5 D5:.5 F#5:1 B5:1.5 A5:.5 | A5:1 G5:.5 F#5:.5 G5:2
  F#5:.5 G5:.5 A5:1 D6:1.5 A5:.5 | B5:.5 A5:.5 E5:1 A5:2 | B5:1 A5:.5 G5:.5 F#5:1 E5:1 | E5:2 A4:2
  D5:.5 D5:.5 F#5:1 A5:1.5 F#5:.5 | E5:.5 F#5:.5 E5:1 C#5:2 | D5:.5 D5:.5 F#5:1 B5:1.5 A5:.5 | A5:1 G5:.5 F#5:.5 G5:2
  F#5:.5 G5:.5 A5:1 D6:1.5 A5:.5 | B5:.5 A5:.5 G5:1 F#5:2 | G5:1 F#5:.5 E5:.5 D5:1 B5:1 | B5:4`;
const joyChords = 'D A Bm G D A G A D A Bm G D/F# G Em7 Bsus';

export interface Section {
  name: string;
  from: number;
  to: number;
}

/** 곡의 짜임. 드론 그림이 바뀌는 때와 맞춰 볼 때 쓴다. */
export const sections: readonly Section[] = [
  { name: '열림', from: 0, to: 24 },
  { name: '첫 번째 주제', from: 24, to: 56 },
  { name: '두 번째 주제', from: 56, to: 88 },
  { name: '합주', from: 88, to: 120 },
  { name: '고요', from: 120, to: 140 },
  { name: '카운트다운', from: 140, to: MIDNIGHT_SECONDS },
  { name: '새해', from: MIDNIGHT_SECONDS, to: 214 },
  { name: '맺음', from: 214, to: SHOW_SECONDS },
];

class Writer {
  readonly cues: Cue[] = [];

  add(at: number, voice: Cue['voice'], pitch: number, length: number, level: number, attack = 0.12): void {
    this.cues.push({ at, voice, pitch, length, level, attack });
  }

  drum(at: number, voice: Drum, level: number): void {
    this.add(at, voice, 0, 0, level, 0);
  }

  /** 멜로디 한 줄. stretch는 길이의 배율, raise는 옮기는 반음의 수이다. */
  line(at: number, text: string, voice: Sustained | Struck, level: number, { raise = 0, stretch = 1, from = 0, to = Infinity } = {}): void {
    let beat = 0;
    for (const token of text.trim().split(/[\s|]+/)) {
      const [name, size] = token.split(':');
      const length = Number(size);
      if (name !== '-' && beat >= from * 4 && beat < to * 4) {
        const start = at + (beat - from * 4) * BEAT * stretch;
        // 마디의 첫 음을 조금 세게 눌러서 노래하듯 들리게 한다.
        const accent = beat % 4 === 0 ? 1.08 : 1;
        const rings = struck.includes(voice);
        this.add(start, voice, midi(name) + raise, rings ? 0 : length * BEAT * stretch * 0.98, level * accent, voice === 'horn' ? 0.09 : 0.07);
      }
      beat += length;
    }
  }

  /** 현악기와 합창의 화음, 베이스. 앞 화음에서 가장 가까운 자리로 옮겨 가며 이어진다. */
  harmony(at: number, names: string, options: { level: number; bars?: number; raise?: number; choir?: number; bass?: number; pulse?: boolean; low?: number }): void {
    const { level, bars = 1, raise = 0, choir = 0, bass = level, pulse = false, low = 55 } = options;
    names.split(/\s+/).forEach((name, i) => {
      const start = at + i * bars * BAR;
      const length = bars * BAR;
      const [root, tones] = chords[name];
      for (const pitch of stack(tones, low)) {
        this.add(start, 'strings', pitch + raise, length, level, 0.42);
        if (choir) this.add(start, 'choir', pitch + raise, length, choir, 0.6);
      }
      const floor = 36 + (root % 12) + raise;
      const deep = floor > 47 ? floor - 12 : floor;
      if (!pulse) this.add(start, 'strings', deep, length, bass * 1.25, 0.3);
      else for (let beat = 0; beat < bars * 4; beat += 0.5) this.add(start + beat * BEAT, 'piano', deep + (beat % 2 === 1.5 ? 12 : 0), beat % 2 === 0 ? 0.8 : 0.4, bass * (beat % 2 === 0 ? 1 : 0.62), 0);
    });
  }

  /** 하프가 화음을 오르내린다. each는 음 하나의 박이다. */
  ripple(at: number, names: string, level: number, { bars = 1, raise = 0, each = 0.5, span = 8 } = {}): void {
    names.split(/\s+/).forEach((name, i) => {
      const [, tones] = chords[name];
      const ladder: number[] = [];
      for (let octave = 4; octave <= 6; octave++) for (const tone of [...tones].sort((a, b) => a - b)) ladder.push(12 * octave + 12 + tone);
      const count = Math.round((bars * 4) / each);
      for (let k = 0; k < count; k++) {
        const place = k % (span * 2 - 2);
        const step = place < span ? place : span * 2 - 2 - place;
        this.add(at + i * bars * BAR + k * each * BEAT, 'harp', ladder[Math.min(step, ladder.length - 1)] - 12 + raise, 0, level * (k % 4 === 0 ? 1 : 0.72), 0);
      }
    });
  }

  /** 북과 셰이커. power가 클수록 악기가 늘어난다. */
  beat(at: number, bars: number, power: number): void {
    for (let bar = 0; bar < bars; bar++) {
      const start = at + bar * BAR;
      this.drum(start, 'boom', 0.5 * power);
      if (power > 0.55) this.drum(start + 2 * BEAT, 'boom', 0.34 * power);
      if (power > 0.9) this.drum(start + 3.5 * BEAT, 'boom', 0.2 * power);
      if (power > 0.7) for (const beat of [1, 3]) this.drum(start + beat * BEAT, 'brush', 0.34 * power);
      for (let k = 0; k < 8; k++) this.drum(start + k * 0.5 * BEAT, 'shaker', (k % 2 ? 0.17 : 0.09) * power);
    }
  }
}

/** 화음의 음들을 low 바로 위에서부터 촘촘하게 쌓는다. */
function stack(tones: readonly number[], low: number): number[] {
  return tones.map((tone) => low + ((((tone - low) % 12) + 12) % 12)).sort((a, b) => a - b);
}

/** 시작 시각의 순서로 늘어놓은 곡 전체 */
export function writeScore(): Cue[] {
  const w = new Writer();
  const flash = MIDNIGHT_SECONDS;

  // 열림: 물 위에 불빛이 하나씩 켜지듯이
  const opening = 'Dadd9 Bm7 Gadd9 Dadd9 Gadd9 Asus';
  w.harmony(0, opening, { level: 0.12, bars: 2, bass: 0.08 });
  w.ripple(4, 'Bm7 Gadd9 Dadd9 Gadd9 Asus', 0.2, { bars: 2, each: 1, span: 7 });
  w.line(8, 'A5:1 D6:1 E6:2 | -:4 | F#6:1 E6:1 D6:2 | -:4 | B5:1 D6:1 E6:2 | F#6:2 E6:2', 'bell', 0.19);
  w.drum(20, 'swell', 0.1);

  // 첫 번째 주제: 피아노가 부르고, 뒤의 절반은 호른이 함께 부른다.
  w.harmony(24, themeChords, { level: 0.075 });
  w.ripple(24, themeChords, 0.1, { each: 0.5 });
  w.line(24, theme, 'piano', 0.3);
  w.line(40, theme, 'horn', 0.075, { from: 8 });
  w.drum(24, 'boom', 0.24);
  w.drum(40, 'boom', 0.28);

  // 두 번째 주제: 현악기가 노래하고 낮은 음이 걷기 시작한다.
  w.harmony(56, bridgeChords, { level: 0.07, bass: 0.13, pulse: true });
  w.line(56, bridge, 'strings', 0.24);
  w.line(56, bridge, 'piano', 0.18);
  w.ripple(56, bridgeChords, 0.085, { each: 0.5 });
  w.beat(56, 8, 0.4);
  w.beat(72, 8, 0.6);
  w.drum(84, 'swell', 0.24);

  // 합주: 모두 함께 첫 번째 주제를 부른다.
  w.drum(88, 'crash', 0.2);
  w.harmony(88, themeChords, { level: 0.07, choir: 0.05, bass: 0.15, pulse: true });
  w.line(88, theme, 'strings', 0.3);
  w.line(88, theme, 'horn', 0.17, { raise: -12 });
  w.line(88, theme, 'bell', 0.1, { raise: 12 });
  w.ripple(88, themeChords, 0.09, { each: 0.5 });
  w.beat(88, 16, 0.85);

  // 고요: 숨을 죽이고 0시를 기다린다.
  w.harmony(120, 'Bm Bm/A Gadd9 Gm Asus', { level: 0.07, bars: 2, bass: 0.05, choir: 0.03 });
  w.line(122, '-:4 | F#5:2 E5:2 | -:4 | D5:2 B4:2 | -:4 | D5:2 A#4:2 | -:4 | E5:2 D5:2', 'bell', 0.12);
  for (let bar = 0; bar < 10; bar++) {
    const level = 0.16 + bar * 0.018;
    w.drum(120 + bar * BAR, 'boom', level);
    w.drum(120 + bar * BAR + 0.32, 'boom', level * 0.6);
  }

  // 카운트다운: 1초에 한 번씩, 남은 수가 줄어들수록 높아진다.
  const climb = ['A4', 'A4', 'B4', 'B4', 'C#5', 'C#5', 'D5', 'E5', 'F#5', 'G5'];
  climb.forEach((name, i) => {
    const at = flash - 10 + i;
    w.drum(at, 'tock', 0.3 + i * 0.03);
    w.drum(at, 'boom', 0.2 + i * 0.03);
    w.add(at, 'bell', midi(name), 0, 0.13 + i * 0.008, 0);
  });
  for (let i = 0; i < 5; i++) {
    for (const pitch of stack(chords[i < 3 ? 'A7sus' : 'A7'][1], 57 + (i > 3 ? 12 : 0))) w.add(flash - 10 + i * BAR, 'strings', pitch, BAR, 0.05 + i * 0.012, 0.2);
    w.add(flash - 10 + i * BAR, 'strings', 33, BAR, 0.09 + i * 0.014, 0.1);
  }
  for (let k = 0; k < 16; k++) w.drum(flash - 2 + k * 0.125, 'brush', 0.06 + (k / 16) * 0.2);
  w.drum(flash - 4, 'swell', 0.42);

  // 새해: 기쁜 주제
  w.drum(flash, 'crash', 0.42);
  for (const name of ['D4', 'A4', 'D5', 'F#5', 'A5']) w.add(flash, 'bell', midi(name), 0, 0.06, 0);
  w.harmony(flash, joyChords, { level: 0.07, choir: 0.05, bass: 0.16, pulse: true });
  w.line(flash, joy, 'strings', 0.29);
  w.line(flash, joy, 'piano', 0.24);
  w.line(flash, joy, 'bell', 0.12, { raise: 12 });
  w.line(flash + 16, joy, 'horn', 0.17, { raise: -12, from: 8 });
  w.ripple(flash, joyChords, 0.085, { each: 0.5 });
  w.beat(flash, 16, 1);
  w.drum(flash + 16, 'crash', 0.22);
  w.drum(178, 'swell', 0.3);

  // 한 음 높은 마장조로 올라가서 첫 번째 주제를 다시 부른다.
  w.drum(182, 'crash', 0.34);
  w.harmony(182, themeChords, { level: 0.07, choir: 0.055, bass: 0.15, pulse: true, raise: 2 });
  w.line(182, theme, 'strings', 0.3, { raise: 2 });
  w.line(182, theme, 'horn', 0.19, { raise: -10 });
  w.line(182, theme, 'bell', 0.11, { raise: 14 });
  w.ripple(182, themeChords, 0.09, { each: 0.5, raise: 2 });
  w.beat(182, 14, 0.95);
  w.beat(210, 2, 0.5);

  // 맺음: 오르골이 첫 네 마디를 천천히 되풀이한다.
  w.harmony(214, 'D A/C# Bm G', { level: 0.095, bars: 2, raise: 2, bass: 0.07 });
  w.line(214, theme, 'bell', 0.22, { raise: 14, stretch: 2, to: 4 });
  w.ripple(214, 'D A/C# Bm G', 0.075, { bars: 2, each: 1, raise: 2, span: 7 });
  for (const pitch of [...stack(chords.Dadd9[1], 55), 38]) w.add(230, 'strings', pitch + 2, SHOW_SECONDS - 230 - 1.6, 0.095, 0.8);
  [50, 57, 62, 66, 69, 74, 78, 81, 86].forEach((pitch, i) => w.add(230 + i * 0.14, 'harp', pitch + 2, 0, 0.13, 0));
  w.add(231.6, 'bell', 90 + 2, 0, 0.1, 0);

  return w.cues.sort((a, b) => a.at - b.at);
}
