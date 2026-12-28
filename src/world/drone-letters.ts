import { arc, type Point } from './drone-pen';

/** 글자는 드론이 줄지어 서기 좋은 한 줄 획으로 직접 그린다. 칸은 0..1이고 y는 위쪽이다. */
type Strokes = readonly (readonly Point[])[];

const ring = (cx: number, cy: number, rx: number, ry: number): Point[] => Array.from({ length: 29 }, (_, i) => [cx + Math.cos((i / 28) * Math.PI * 2 + Math.PI / 2) * rx, cy + Math.sin((i / 28) * Math.PI * 2 + Math.PI / 2) * ry] as const);

const consonants: Record<string, Strokes> = {
  ㄱ: [[[0.05, 0.92], [0.92, 0.92], [0.9, 0.55], [0.78, 0.05]]],
  ㄴ: [[[0.08, 0.95], [0.08, 0.08], [0.95, 0.08]]],
  ㄷ: [[[0.94, 0.92], [0.08, 0.92], [0.08, 0.08], [0.96, 0.08]]],
  ㅁ: [[[0.08, 0.92], [0.92, 0.92], [0.92, 0.08], [0.08, 0.08], [0.08, 0.92]]],
  ㅂ: [[[0.08, 0.98], [0.08, 0.05], [0.92, 0.05], [0.92, 0.98]], [[0.08, 0.54], [0.92, 0.54]]],
  ㅅ: [[[0.52, 0.96], [0.46, 0.6], [0.02, 0.05]], [[0.49, 0.66], [0.98, 0.05]]],
  ㅆ: [[[0.3, 0.94], [0.26, 0.6], [0, 0.06]], [[0.28, 0.62], [0.5, 0.06]], [[0.76, 0.94], [0.73, 0.6], [0.52, 0.06]], [[0.75, 0.62], [1, 0.06]]],
  ㅇ: [ring(0.5, 0.5, 0.46, 0.46)],
  ㅎ: [[[0.32, 0.99], [0.68, 0.99]], [[0.05, 0.74], [0.95, 0.74]], ring(0.5, 0.29, 0.34, 0.29)],
};
consonants['ㄶ'] = [
  [[0.02, 0.92], [0.02, 0.12], [0.42, 0.12]],
  [[0.64, 0.99], [0.86, 0.99]],
  [[0.52, 0.72], [0.99, 0.72]],
  ring(0.755, 0.29, 0.2, 0.29),
];

/** 홀소리. 세로로 선 것은 오른쪽 칸에, 누운 것은 아래쪽 칸에 넣는다. */
const upright: Record<string, Strokes> = {
  ㅏ: [[[0.35, 1], [0.35, 0]], [[0.35, 0.54], [1, 0.54]]],
  ㅐ: [[[0.12, 0.97], [0.12, 0.03]], [[0.88, 1], [0.88, 0]], [[0.12, 0.52], [0.88, 0.52]]],
  ㅓ: [[[0.8, 1], [0.8, 0]], [[0, 0.54], [0.8, 0.54]]],
  ㅔ: [[[0.5, 0.97], [0.5, 0.03]], [[1, 1], [1, 0]], [[0, 0.54], [0.5, 0.54]]],
  ㅣ: [[[0.5, 1], [0.5, 0]]],
};
const lying: Record<string, Strokes> = {
  ㅗ: [[[0.5, 1], [0.5, 0.18]], [[0, 0.18], [1, 0.18]]],
  ㅛ: [[[0.32, 1], [0.32, 0.18]], [[0.68, 1], [0.68, 0.18]], [[0, 0.18], [1, 0.18]]],
  ㅡ: [[[0, 0.5], [1, 0.5]]],
};

type Box = readonly [number, number, number, number];
const fit = (strokes: Strokes, [x, y, w, h]: Box): Point[][] => strokes.map((stroke) => stroke.map(([a, b]) => [x + a * w, y + b * h] as const));

/** 글자 하나. 첫소리, 홀소리, 받침을 적는다. */
function syllable(first: string, vowel: string, last = ''): Point[][] {
  const parts: Point[][] = [];
  const low = last ? 0.36 : 0;
  if (vowel === 'ㅝ') {
    // ㅜ와 ㅓ가 함께 있는 글자는 따로 자리를 잡는다.
    parts.push(...fit(consonants[first], [0.1, 0.64, 0.44, 0.34]));
    parts.push([[0, 0.54], [0.66, 0.54]], [[0.33, 0.54], [0.33, 0.38]], [[0.93, 1], [0.93, 0.36]], [[0.68, 0.44], [0.93, 0.44]]);
  } else if (upright[vowel]) {
    const thin = vowel === 'ㅣ';
    parts.push(...fit(consonants[first], [0, low + 0.07, thin ? 0.6 : 0.52, 0.86 - low]));
    parts.push(...fit(upright[vowel], thin ? [0.72, low, 0.28, 1 - low] : [0.62, low, 0.38, 1 - low]));
  } else {
    const tall = last ? 0.36 : 0.52;
    parts.push(...fit(consonants[first], [0.16, 1 - tall, 0.68, tall]));
    parts.push(...fit(lying[vowel], [0, low + 0.03, 1, 1 - tall - low - 0.07]));
  }
  if (last) parts.push(...fit(consonants[last], [last === 'ㄶ' ? 0.02 : 0.14, 0, last === 'ㄶ' ? 0.96 : 0.74, 0.3]));
  return parts;
}

const syllables: Record<string, Point[][]> = {
  새: syllable('ㅅ', 'ㅐ'),
  해: syllable('ㅎ', 'ㅐ'),
  복: syllable('ㅂ', 'ㅗ', 'ㄱ'),
  많: syllable('ㅁ', 'ㅏ', 'ㄶ'),
  이: syllable('ㅇ', 'ㅣ'),
  받: syllable('ㅂ', 'ㅏ', 'ㄷ'),
  으: syllable('ㅇ', 'ㅡ'),
  세: syllable('ㅅ', 'ㅔ'),
  요: syllable('ㅇ', 'ㅛ'),
  고: syllable('ㄱ', 'ㅗ'),
  마: syllable('ㅁ', 'ㅏ'),
  웠: syllable('ㅇ', 'ㅝ', 'ㅆ'),
  어: syllable('ㅇ', 'ㅓ'),
};

/** 숫자는 너비 0.62, 높이 1이다. */
const digits: Record<string, Strokes> = {
  0: [ring(0.31, 0.5, 0.29, 0.48)],
  1: [[[0.1, 0.76], [0.36, 0.98], [0.36, 0.02]]],
  2: [[...arc(0.31, 0.7, 0.28, Math.PI * 0.94, -0.12, 14), [0.5, 0.46], [0.03, 0.02], [0.6, 0.02]]],
  3: [[...arc(0.29, 0.74, 0.24, Math.PI * 0.86, -Math.PI * 0.5, 14)], [...arc(0.29, 0.26, 0.27, Math.PI * 0.5, -Math.PI * 0.86, 16, 0.92)]],
  4: [[[0.44, 0.02], [0.44, 0.98], [0.02, 0.3], [0.62, 0.3]]],
  5: [[[0.55, 0.97], [0.12, 0.97], [0.07, 0.55], ...arc(0.29, 0.32, 0.3, Math.PI * 0.72, -Math.PI * 0.82, 18)]],
  6: [[[0.47, 0.98], [0.24, 0.76], [0.07, 0.48], [0.02, 0.32]], ring(0.31, 0.3, 0.29, 0.28)],
  7: [[[0.03, 0.97], [0.59, 0.97], [0.24, 0.02]]],
  8: [ring(0.31, 0.74, 0.23, 0.23), ring(0.31, 0.27, 0.28, 0.26)],
  9: [ring(0.31, 0.69, 0.28, 0.28), [[0.59, 0.67], [0.54, 0.46], [0.36, 0.2], [0.16, 0.02]]],
};

/** 글을 획으로 바꾼다. (0, 0)이 가운데이고 size는 글자 하나의 높이이다. */
export function write(text: string, size: number, spacing = 0.16): Point[][] {
  const width = (letter: string) => (letter === ' ' ? 0.34 : digits[letter] ? 0.62 : 0.94);
  const total = [...text].reduce((sum, letter, i) => sum + width(letter) + (i > 0 ? spacing : 0), 0);
  const strokes: Point[][] = [];
  let x = -total / 2;
  for (const letter of text) {
    const shape = digits[letter] ?? syllables[letter] ?? [];
    const w = digits[letter] ? 1 : 0.94;
    for (const stroke of shape) strokes.push(stroke.map(([a, b]) => [(x + a * w) * size, (b - 0.5) * size] as const));
    x += width(letter) + spacing;
  }
  return strokes;
}
