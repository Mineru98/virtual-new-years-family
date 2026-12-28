/**
 * 간판 글자를 획으로 그려 거리장(SDF)으로 만든다. 글꼴 파일을 쓰지 않는다.
 * 글자 하나는 1 x 1 칸(왼쪽 아래가 0, 0)이고, 거리장은 획의 안쪽이 양수이다. 크게 늘려도 가장자리가 또렷하고, 바깥쪽 값으로 네온의 번짐을 만든다.
 */
const INITIAL = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const VOWEL = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const FINAL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];

/** 자음의 획. 0..1 칸 안의 점을 잇는다. ring은 [가운데 x, y, 반지름 x, y] */
const CONSONANT = {
  ㄱ: { lines: [[[0, 1], [1, 1], [1, 0]]] },
  ㄴ: { lines: [[[0, 1], [0, 0], [1, 0]]] },
  ㄷ: { lines: [[[1, 1], [0, 1], [0, 0], [1, 0]]] },
  ㄹ: { lines: [[[0, 1], [1, 1], [1, 0.5], [0, 0.5], [0, 0], [1, 0]]] },
  ㅁ: { lines: [[[0, 1], [0, 0], [1, 0], [1, 1], [0, 1]]] },
  ㅂ: { lines: [[[0, 1], [0, 0], [1, 0], [1, 1]], [[0, 0.52], [1, 0.52]]] },
  ㅅ: { lines: [[[0.52, 1], [0.46, 0.6], [0, 0]], [[0.5, 0.64], [1, 0]]] },
  ㅇ: { ring: [0.5, 0.5, 0.5, 0.5] },
  ㅈ: { lines: [[[0, 1], [1, 1]], [[0.52, 1], [0.46, 0.6], [0, 0]], [[0.5, 0.62], [1, 0]]] },
  ㅊ: { lines: [[[0.3, 1.02], [0.7, 1.02]], [[0, 0.75], [1, 0.75]], [[0.52, 0.75], [0.46, 0.48], [0, 0]], [[0.5, 0.5], [1, 0]]] },
  ㅋ: { lines: [[[0, 1], [1, 1], [1, 0]], [[0, 0.52], [1, 0.52]]] },
  ㅌ: { lines: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.5], [1, 0.5]]] },
  ㅍ: { lines: [[[0, 1], [1, 1]], [[0, 0], [1, 0]], [[0.23, 1], [0.23, 0]], [[0.77, 1], [0.77, 0]]] },
  ㅎ: { lines: [[[0.28, 1.02], [0.72, 1.02]], [[0, 0.74], [1, 0.74]]], ring: [0.5, 0.25, 0.43, 0.27] },
};
for (const [twin, one] of Object.entries({ ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' })) CONSONANT[twin] = { lines: [0, 0.57].flatMap((x0) => CONSONANT[one].lines.map((l) => l.map(([x, y]) => [x0 + x * 0.43, y]))) };
const SLANTED = {
  ㄱ: { lines: [[[0, 1], [1, 1], [0.92, 0.55], [0.18, 0]]] },
  ㅋ: { lines: [[[0, 1], [1, 1], [0.92, 0.52], [0.18, 0]], [[0, 0.56], [0.94, 0.56]]] },
};
const VERTICAL = { ㅏ: [[0.76], 1], ㅐ: [[0.68, 0.93], 0], ㅑ: [[0.76], 2], ㅓ: [[0.86], -1], ㅔ: [[0.7, 0.93], -1], ㅕ: [[0.86], -2], ㅖ: [[0.7, 0.93], -2], ㅣ: [[0.86], 0] };
const COMPOUND = { ㅘ: ['ㅗ', 'ㅏ'], ㅙ: ['ㅗ', 'ㅐ'], ㅚ: ['ㅗ', 'ㅣ'], ㅝ: ['ㅜ', 'ㅓ'], ㅞ: ['ㅜ', 'ㅔ'], ㅟ: ['ㅜ', 'ㅣ'], ㅢ: ['ㅡ', 'ㅣ'] };
/** 가로획은 세로획보다 가늘어야 고르게 보인다. */
const FLAT = 0.84;

const place = (shape, [x0, y0, x1, y1], weight) => {
  const h = weight / 2, thin = h * FLAT, X = (x) => x0 + h + x * (x1 - x0 - weight), Y = (y) => y0 + thin + y * (y1 - y0 - 2 * thin);
  const rings = [];
  if (shape.ring) {
    const [cx, cy, rx, ry] = shape.ring;
    rings.push([X(cx), Y(cy), rx * (x1 - x0 - weight), ry * (y1 - y0 - 2 * thin)]);
  }
  return { lines: (shape.lines ?? []).map((l) => l.map(([x, y]) => [X(x), Y(y)])), rings };
};

function syllable(char, bold) {
  const code = char.charCodeAt(0) - 0xac00;
  const c = INITIAL[Math.floor(code / 588)], v = VOWEL[Math.floor((code % 588) / 28)], f = FINAL[code % 28];
  const weight = bold * (f === 'ㄹ' || (f && COMPOUND[v]) ? 0.8 : c === 'ㅍ' || (f && !VERTICAL[v]) ? 0.9 : 1);
  const lines = [], rings = [];
  const add = (s) => {
    lines.push(...s.lines);
    rings.push(...s.rings);
  };
  const floor = f ? 0.4 : 0;
  const vertical = (name, bottom, reach) => {
    const [stems, branch] = VERTICAL[name];
    for (const x of stems) lines.push([[x, bottom + weight / 2], [x, 1 - weight / 2]]);
    const mid = f ? bottom + (1 - bottom) * 0.5 : 0.5;
    const ys = Math.abs(branch) === 2 ? [mid - 0.1, mid + 0.12] : [mid];
    if (branch > 0) for (const y of ys) lines.push([[stems[0], y], [1 - weight / 2, y]]);
    if (branch < 0) for (const y of ys) lines.push([[reach, y], [stems[0], y]]);
    if (name === 'ㅐ') lines.push([[stems[0], mid], [stems[1], mid]]);
  };
  if (VERTICAL[v]) {
    const [stems, branch] = VERTICAL[v];
    const right = stems[0] - weight / 2 - (branch < 0 ? 0.14 : 0.07);
    add(place(SLANTED[c] ?? CONSONANT[c], f ? [0.02, floor + 0.07, right, 1] : [0.02, 0.13, right, 0.92], weight));
    vertical(v, floor, right + 0.045);
  } else {
    const [h, side] = COMPOUND[v] ?? [v, null];
    const x1 = side ? VERTICAL[side][0][0] - weight / 2 - (VERTICAL[side][1] < 0 ? 0.12 : 0.06) : 1, cx = x1 / 2;
    const pad = side ? 0.04 : 0.13;
    const up = h === 'ㅗ' || h === 'ㅛ', down = h === 'ㅜ' || h === 'ㅠ';
    const line = f ? (up ? 0.42 : down ? 0.53 : 0.46) : up ? 0.1 : down ? 0.38 : 0.16;
    const top = f ? (up ? 0.56 : line + weight / 2 + 0.05) : up ? 0.37 : line + weight / 2 + 0.07;
    add(place(CONSONANT[c], [pad, top, x1 - pad, 1], weight));
    lines.push([[weight / 2, line], [x1 - weight / 2, line]]);
    const xs = h === 'ㅛ' || h === 'ㅠ' ? [cx - 0.17, cx + 0.17] : h === 'ㅡ' ? [] : [cx];
    for (const x of xs) lines.push(up ? [[x, line], [x, top + 0.005]] : [[x, line], [x, f ? 0.35 : weight / 2]]);
    if (side) vertical(side, f ? 0.36 : 0, x1);
  }
  if (f) add(place(CONSONANT[f], [0.16, 0, 0.92, VERTICAL[v] ? 0.36 : 0.31], weight));
  return { lines, rings, weight };
}

const arc = (cx, cy, rx, ry, from, to, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
  return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
});
const DIGIT = {
  0: { rings: [[0.5, 0.5, 0.25, 0.42]] },
  1: { lines: [[[0.32, 0.76], [0.54, 0.92], [0.54, 0.08]]] },
  2: { lines: [[...arc(0.5, 0.67, 0.25, 0.25, 165, -28), [0.24, 0.08], [0.78, 0.08]]] },
  3: { lines: [arc(0.48, 0.71, 0.23, 0.21, 150, -85), arc(0.48, 0.29, 0.26, 0.21, 85, -150)] },
  4: { lines: [[[0.62, 0.08], [0.62, 0.92], [0.2, 0.3], [0.82, 0.3]]] },
  5: { lines: [[[0.74, 0.92], [0.3, 0.92], [0.27, 0.55]], arc(0.48, 0.34, 0.27, 0.26, 130, -150)] },
  6: { lines: [[[0.66, 0.92], [0.36, 0.62], [0.25, 0.36]]], rings: [[0.5, 0.32, 0.25, 0.24]] },
  7: { lines: [[[0.22, 0.92], [0.78, 0.92], [0.42, 0.08]]] },
  8: { rings: [[0.5, 0.7, 0.21, 0.21], [0.5, 0.29, 0.26, 0.21]] },
  9: { lines: [[[0.34, 0.08], [0.64, 0.38], [0.75, 0.64]]], rings: [[0.5, 0.68, 0.25, 0.24]] },
};

/** 간판에 함께 쓰는 그림. 선으로만 그린 우리의 도안이다. */
const ICON = {
  cup: { lines: [[[0.16, 0.66], [0.2, 0.24], [0.34, 0.14], [0.56, 0.14], [0.68, 0.24], [0.72, 0.66], [0.16, 0.66]], arc(0.72, 0.45, 0.17, 0.14, 90, -80), [[0.34, 0.78], [0.3, 0.86], [0.36, 0.95]], [[0.54, 0.78], [0.5, 0.86], [0.56, 0.95]]] },
  fish: { lines: [[...arc(0.42, 0.42, 0.36, 0.34, 35, 145), ...arc(0.42, 0.58, 0.36, 0.34, 215, 325), [0.94, 0.78], [0.86, 0.5], [0.94, 0.22], [0.72, 0.42]], [[0.26, 0.56], [0.26, 0.57]]] },
  bread: { lines: [[[0.12, 0.2], [0.12, 0.5], ...arc(0.5, 0.52, 0.4, 0.3, 175, 5), [0.88, 0.2], [0.12, 0.2]], [[0.36, 0.44], [0.42, 0.64]], [[0.58, 0.44], [0.64, 0.64]]] },
  camera: { lines: [[[0.1, 0.18], [0.1, 0.72], [0.32, 0.72], [0.38, 0.86], [0.62, 0.86], [0.68, 0.72], [0.9, 0.72], [0.9, 0.18], [0.1, 0.18]]], rings: [[0.5, 0.45, 0.16, 0.16]] },
  note: { lines: [[[0.34, 0.2], [0.34, 0.88], [0.8, 0.96], [0.8, 0.3]], [[0.34, 0.7], [0.8, 0.78]]], rings: [[0.25, 0.18, 0.08, 0.06], [0.71, 0.28, 0.08, 0.06]] },
  cross: { lines: [[[0.5, 0.12], [0.5, 0.88]], [[0.12, 0.5], [0.88, 0.5]]], weight: 0.3 },
  shell: { lines: [[[0.36, 0.14], ...arc(0.5, 0.48, 0.4, 0.4, 200, -20, 16), [0.64, 0.14], [0.36, 0.14]], [[0.5, 0.16], [0.5, 0.84]], [[0.45, 0.16], [0.26, 0.76]], [[0.55, 0.16], [0.74, 0.76]]] },
  sun: { rings: [[0.5, 0.5, 0.19, 0.19]], lines: Array.from({ length: 8 }, (_, i) => [0.34, 0.45].map((r) => [0.5 + Math.cos((i * Math.PI) / 4) * r, 0.5 + Math.sin((i * Math.PI) / 4) * r])) },
  bowl: { lines: [[[0.1, 0.52], [0.9, 0.52], ...arc(0.5, 0.52, 0.38, 0.36, -10, -170), [0.1, 0.52]], [[0.36, 0.64], [0.32, 0.74], [0.38, 0.86]], [[0.6, 0.64], [0.56, 0.74], [0.62, 0.86]]] },
  bed: { lines: [[[0.1, 0.8], [0.1, 0.18]], [[0.1, 0.34], [0.9, 0.34], [0.9, 0.18]], [[0.36, 0.36], [0.36, 0.56], [0.74, 0.56], [0.9, 0.44], [0.9, 0.34]]], rings: [[0.23, 0.5, 0.06, 0.06]] },
  flower: { rings: [[0.5, 0.56, 0.1, 0.1], ...Array.from({ length: 5 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI * 2) / 5; return [0.5 + Math.cos(a) * 0.22, 0.56 + Math.sin(a) * 0.22, 0.12, 0.12]; })], lines: [[[0.5, 0.24], [0.5, 0.06]]] },
  book: { lines: [[[0.5, 0.78], [0.12, 0.86], [0.12, 0.24], [0.5, 0.16], [0.88, 0.24], [0.88, 0.86], [0.5, 0.78], [0.5, 0.16]]] },
  arrow: { lines: [[[0.14, 0.5], [0.86, 0.5]], [[0.58, 0.78], [0.86, 0.5], [0.58, 0.22]]] },
  bus: { lines: [[[0.1, 0.24], [0.1, 0.84], [0.9, 0.84], [0.9, 0.24], [0.1, 0.24]], [[0.1, 0.5], [0.9, 0.5]]], rings: [[0.28, 0.2, 0.07, 0.07], [0.72, 0.2, 0.07, 0.07]] },
  wave: { lines: [0.32, 0.62].map((y) => Array.from({ length: 21 }, (_, i) => [0.08 + i * 0.042, y + Math.sin(i * 0.63) * 0.09])) },
  anchor: { lines: [[[0.5, 0.74], [0.5, 0.1]], [[0.3, 0.6], [0.7, 0.6]], arc(0.5, 0.42, 0.36, 0.32, 200, 340)], rings: [[0.5, 0.84, 0.09, 0.09]] },
};
export const iconNames = Object.keys(ICON);

export function strokesOf(name, bold = 0.12) {
  if (ICON[name]) return { lines: [], rings: [], weight: bold * 0.8, ...ICON[name] };
  if (DIGIT[name]) return { lines: [], rings: [], weight: bold * 1.15, ...DIGIT[name] };
  return syllable(name, bold);
}

/** 점 (x, y)에서 획 안쪽까지의 거리. 안쪽이 양수이다. */
export function distanceTo({ lines, rings, weight }, x, y) {
  let best = Infinity;
  const py = y / FLAT;
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const ax = line[i][0], ay = line[i][1] / FLAT, dx = line[i + 1][0] - ax, dy = line[i + 1][1] / FLAT - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (py - ay) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - py));
    }
  }
  for (const [cx, cy, rx, ry] of rings) {
    // 타원까지의 거리를 기울기로 나누어 어림한다.
    const ex = (x - cx) / rx, ey = (y - cy) / ry, r = Math.hypot(ex, ey);
    const g = Math.hypot(ex / rx, ey / ry) / Math.max(r, 1e-4);
    best = Math.min(best, Math.abs(r - 1) / Math.max(g, 1e-4));
  }
  return weight / 2 - best;
}
