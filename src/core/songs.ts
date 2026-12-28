/** [음 이름, 길이(박)]. 쉼표는 음 이름 대신 '-'를 쓴다. */
export type Note = [string, number];

export type Instrument = 'piano' | 'guitar' | 'musicBox';

export interface Song {
  title: string;
  /** 한 박의 길이(초) */
  beat: number;
  /** 한 마디의 박 수 */
  meter: number;
  /** 첫 마디가 시작하기 전의 박 수 */
  pickup: number;
  lead: Instrument;
  backing: Instrument;
  melody: Note[];
  /** 마디마다 울리는 화음. 낮은 음부터 적는다. */
  chords: string[][];
  /** 한 마디 안에서 화음의 음을 치는 순서 [박, 음의 순서] */
  pattern: [number, number][];
}

const notes = (text: string): Note[] =>
  text
    .trim()
    .split(/[\s|]+/)
    .map((token) => {
      const [name, length] = token.split(':');
      return [name, Number(length)];
    });

const shapes: Record<string, string[]> = {
  C: ['C3', 'G3', 'C4', 'E4'],
  D: ['D3', 'A3', 'D4', 'F#4'],
  Dm: ['D3', 'A3', 'D4', 'F4'],
  Em: ['E3', 'B3', 'E4', 'G4'],
  F: ['F3', 'C4', 'F4', 'A4'],
  G: ['G2', 'D3', 'G3', 'B3'],
  Gm: ['G2', 'D3', 'G3', 'Bb3'],
  A: ['A2', 'E3', 'A3', 'C#4'],
  A7: ['A2', 'E3', 'G3', 'C#4'],
  Am: ['A2', 'E3', 'A3', 'C4'],
  Bm: ['B2', 'F#3', 'B3', 'D4'],
  Bb: ['Bb2', 'F3', 'Bb3', 'D4'],
  C7: ['C3', 'G3', 'Bb3', 'E4'],
  Cadd: ['C3', 'G3', 'D4', 'E4'],
};

const chords = (text: string): string[][] => text.trim().split(/\s+/).map((name) => shapes[name]);

/** 올드 랭 사인 (스코틀랜드 민요, 가사는 R. Burns, 1788) */
export const auldLangSyne: Song = {
  title: '올드 랭 사인',
  beat: 0.62,
  meter: 4,
  pickup: 1,
  lead: 'musicBox',
  backing: 'piano',
  melody: notes(`
    C4:1 | F4:1.5 F4:.5 F4:1 A4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 F4:.5 A4:1 C5:1 | D5:3
    D5:1 | C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 D4:.5 D4:1 C4:1 | F4:3
    D5:1 | C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 D5:1 | C5:1.5 A4:.5 A4:1 C5:1 | D5:3
    D5:1 | C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 D4:.5 D4:1 C4:1 | F4:4`),
  chords: chords('F C F Bb F C Bb F F C F Bb F C Bb F'),
  pattern: [[0, 0], [1, 1], [2, 2], [3, 3]],
};

/** 새벽 바다: 이 앱을 위해 새로 쓴 곡 */
export const dawnSea: Song = {
  title: '새벽 바다',
  beat: 0.74,
  meter: 3,
  pickup: 0,
  lead: 'piano',
  backing: 'piano',
  melody: notes(`
    F#4:2 A4:1 | B4:1.5 A4:.5 E4:1 | F#4:3 | -:1 D4:1 E4:1
    G4:2 B4:1 | A4:1 F#4:2 | E4:1.5 F#4:.5 D4:1 | E4:3
    F#4:2 A4:1 | D5:1.5 C#5:.5 A4:1 | B4:3 | -:1 B4:1 A4:1
    G4:1 F#4:1 E4:1 | F#4:1.5 E4:.5 D4:1 | E4:1 C#4:2 | D4:3`),
  chords: chords('D G D Bm G D A7 A D Bm G Em G D A7 D'),
  pattern: [[0, 0], [0.5, 1], [1, 2], [1.5, 3], [2, 2], [2.5, 1]],
};

/** 저녁 바다: 해가 진 해변에 불빛이 켜질 때 흐르는, 이 앱을 위해 새로 쓴 곡 */
export const eveningLights: Song = {
  title: '저녁 바다',
  beat: 0.72,
  meter: 4,
  pickup: 0,
  lead: 'piano',
  backing: 'guitar',
  melody: notes(`
    E4:1 G4:1 C5:1.5 B4:.5 | B4:1 G4:3 | A4:1 C5:1 A4:1 G4:1 | G4:1 D4:2 -:1
    E4:1 A4:1 C5:1.5 D5:.5 | B4:2 G4:2 | A4:1 G4:.5 F4:.5 C5:1 A4:1 | B4:3 -:1
    E5:1 D5:.5 C5:.5 G4:2 | B4:1 D5:1 B4:1 G4:1 | A4:1.5 C5:.5 A4:2 | F4:1 A4:1 D5:1.5 C5:.5
    C5:1 B4:.5 A4:.5 E4:2 | F4:1 A4:1 C5:1 A4:1 | G4:1 A4:.5 B4:.5 D5:1 B4:1 | C5:4`),
  chords: chords('C Em F G Am Em F G C Em F Dm Am F G C'),
  pattern: [[0, 0], [1, 1], [1.5, 2], [2, 3], [3, 2]],
};

/** 해안도로: 이 앱을 위해 새로 쓴 곡 */
export const coastRoad: Song = {
  title: '해안도로',
  beat: 0.5,
  meter: 4,
  pickup: 0,
  lead: 'guitar',
  backing: 'guitar',
  melody: notes(`
    B4:.5 D5:1 B4:.5 A4:1 G4:1 | A4:1.5 B4:.5 E4:2 | G4:.5 A4:.5 B4:1 D5:1.5 E5:.5 | D5:3 -:1
    E5:.5 D5:1 B4:.5 A4:1 B4:1 | G4:1.5 A4:.5 E4:2 | C5:1 B4:.5 A4:.5 G4:1 A4:1 | A4:3 -:1
    B4:.5 D5:1 G5:.5 F#5:1 D5:1 | E5:1.5 D5:.5 B4:2 | C5:.5 D5:.5 E5:1 D5:1 B4:1 | A4:3 -:1
    G4:1 A4:.5 B4:.5 D5:1 B4:1 | C5:1 B4:1 A4:1 G4:1 | E4:1 G4:1 A4:1 F#4:1 | G4:4`),
  chords: chords('G Em Cadd G C Em Am D G Em Cadd D Em C D G'),
  pattern: [[0, 0], [0.5, 2], [1, 3], [1.5, 1], [2, 2], [2.5, 3], [3, 1], [3.5, 2]],
};

/** 첫 햇살: 해가 떠오른 뒤에 흐르는, 이 앱을 위해 새로 쓴 곡 */
export const firstLight: Song = {
  title: '첫 햇살',
  beat: 0.68,
  meter: 4,
  pickup: 0,
  lead: 'piano',
  backing: 'piano',
  melody: notes(`
    A4:1 C5:1 F5:1.5 E5:.5 | D5:2 C5:2 | A4:1 Bb4:1 C5:1 A4:1 | G4:3 -:1
    F4:1 A4:1 D5:1.5 C5:.5 | Bb4:2 A4:2 | G4:1 A4:.5 Bb4:.5 D5:1 C5:1 | C5:3 -:1
    A4:1 C5:1 G5:1.5 F5:.5 | E5:1 D5:1 C5:2 | D5:1 C5:.5 Bb4:.5 A4:1 G4:1 | A4:3 -:1
    Bb4:1 D5:1 C5:1 A4:1 | G4:1.5 A4:.5 F4:2 | G4:1 E4:1 F4:1 G4:1 | F4:4`),
  chords: chords('F Bb F C Dm Bb Gm C7 F Am Bb F Gm Dm C7 F'),
  pattern: [[0, 0], [1, 1], [1.5, 2], [2, 3], [3, 2]],
};

/** 자동차 라디오. 0번은 끈 상태이다. */
export const stations: readonly { name: string; songs: Song[] }[] = [
  { name: '라디오 끔', songs: [] },
  { name: '어쿠스틱', songs: [coastRoad, { ...dawnSea, title: '새벽 바다 (기타)', lead: 'guitar', backing: 'guitar', beat: 0.62 }] },
  { name: '피아노', songs: [firstLight, eveningLights, dawnSea] },
  { name: '올드 랭 사인', songs: [auldLangSyne, { ...auldLangSyne, title: '올드 랭 사인 (기타)', lead: 'guitar', backing: 'guitar', beat: 0.54 }] },
];

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'F#4', 'Bb3' 같은 음 이름을 주파수로 바꾼다. */
export function frequency(name: string): number {
  const octave = Number(name.at(-1));
  const shift = name.includes('#') ? 1 : name.length === 3 ? -1 : 0;
  return 440 * 2 ** ((SEMITONES[name[0]] + shift - 9) / 12 + octave - 4);
}
