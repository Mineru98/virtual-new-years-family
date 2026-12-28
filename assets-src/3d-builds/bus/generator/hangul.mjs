/**
 * 한글과 숫자를 획으로 그린다. 글꼴 파일을 쓰지 않고 자모의 꺾은선을 칸에 맞춰 직접 놓는다.
 * glyph('새', x, y, h, w) → Partdown 그림 식의 목록. x, y는 글자 칸의 왼쪽 아래, h는 글자 높이(mm), w는 획의 너비(mm)이다.
 */
const mm = (v) => (Math.abs(v) < 0.005 ? '0' : `${+v.toFixed(2)} mm`);
const pts = (l) => `[${l.map((p) => `[${p.map(mm).join(', ')}]`).join(', ')}]`;
// 자음: 0..1 칸 안의 꺾은선들. 'O'는 둥근 고리 [가운데 x, y, 반지름 x, y]
const C = {
  ㄱ: [[[0.04, 1], [0.96, 1], [0.92, 0.55], [0.72, 0]]], ㄴ: [[[0.06, 1], [0.06, 0], [1, 0]]], ㄷ: [[[0.98, 1], [0.05, 1], [0.05, 0], [1, 0]]],
  ㄹ: [[[0.04, 1], [0.95, 1], [0.95, 0.52], [0.06, 0.52], [0.06, 0], [1, 0]]], ㅁ: [[[0.06, 1], [0.94, 1], [0.94, 0], [0.06, 0], [0.06, 1.0]]],
  ㅂ: [[[0.07, 1], [0.07, 0], [0.93, 0], [0.93, 1]], [[0.07, 0.52], [0.93, 0.52]]], ㅅ: [[[0.5, 1], [0.5, 0.72], [0.02, 0]], [[0.5, 0.66], [0.98, 0]]],
  ㅇ: ['O', [0.5, 0.5, 0.5, 0.5]], ㅈ: [[[0.05, 1], [0.95, 1]], [[0.5, 1], [0.5, 0.72], [0.02, 0]], [[0.5, 0.66], [0.98, 0]]],
  ㅊ: [[[0.32, 1], [0.68, 1]], [[0.05, 0.76], [0.95, 0.76]], [[0.5, 0.76], [0.5, 0.56], [0.02, 0]], [[0.5, 0.52], [0.98, 0]]],
  ㅎ: ['O', [0.5, 0.27, 0.36, 0.27], [[0.3, 1], [0.7, 1]], [[0.02, 0.76], [0.98, 0.76]]],
  ㄲ: [[[0, 1], [0.42, 1], [0.38, 0.5], [0.28, 0]], [[0.54, 1], [0.97, 1], [0.93, 0.5], [0.82, 0]]],
};
C['ㄱ받침'] = [[[0.04, 1], [0.95, 1], [0.95, 0]]];
C['ㄶ'] = [[[0.02, 0.95], [0.02, 0.05], [0.42, 0.05]], 'O', [0.76, 0.27, 0.21, 0.25], [[0.62, 1], [0.9, 1]], [[0.5, 0.74], [1.02, 0.74]]];
const LEAD = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], VOWEL = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], TAIL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const DIGIT = {
  0: ['O', [0.5, 0.5, 0.46, 0.5]], 1: [[[0.12, 0.8], [0.52, 1], [0.52, 0]]], 7: [[[0.02, 1], [0.96, 1], [0.36, 0]]],
  2: [[[0.05, 0.74], [0.2, 0.95], [0.5, 1.01], [0.82, 0.93], [0.93, 0.7], [0.8, 0.46], [0.06, 0], [0.98, 0]]],
};
// 칸을 [x0, y0, x1, y1]로 나눈다. 세로 모음은 오른쪽, 가로 모음은 아래, 받침은 그 아래에 놓인다.
function layout(char) {
  const code = char.charCodeAt(0) - 0xac00, lead = LEAD[Math.floor(code / 588)], vowel = VOWEL[Math.floor((code % 588) / 28)], tail = TAIL[code % 28], low = tail ? 0.4 : 0, out = [];
  const flat = 'ㅗㅛㅜㅠㅡ'.includes(vowel), put = (shape, x0, y0, x1, y1) => out.push([shape, [x0, y0, x1, y1]]);
  if (flat) {
    const under = 'ㅗㅛ'.includes(vowel), bar = low + (tail ? 0.08 : under ? 0.05 : vowel === 'ㅡ' ? 0.14 : 0.34), k = (1 - bar);
    put(C[lead], 0.14, bar + k * (vowel === 'ㅡ' ? 0.24 : under ? 0.42 : 0.18), 0.86, 1);
    const l = [[[0, bar], [1, bar]]], up = under ? [bar, bar + k * 0.26] : [low - 0.02, bar];
    if ('ㅗㅜ'.includes(vowel)) l.push([[0.5, up[0]], [0.5, up[1]]]);
    if ('ㅛㅠ'.includes(vowel)) l.push([[0.33, up[0]], [0.33, up[1]]], [[0.67, up[0]], [0.67, up[1]]]);
    put(l, 0, 0, 1, 1);
  } else {
    const two = 'ㅐㅔ'.includes(vowel), b = low ? low + 0.09 : 0, w = two ? 0.52 : 0.6, mid = b + (1 - b) * 0.52;
    put(C[lead], 0.02, b + (low ? 0.02 : 0.08), w, low ? 0.97 : 0.93);
    const v = (x) => [[x, 1.02], [x, b - (low ? 0.02 : 0.03)]];
    put({ ㅏ: [v(0.8), [[0.8, mid], [1.03, mid]]], ㅑ: [v(0.8), [[0.8, mid + 0.12], [1.03, mid + 0.12]], [[0.8, mid - 0.12], [1.03, mid - 0.12]]], ㅓ: [v(0.92), [[0.68, mid], [0.92, mid]]], ㅣ: [v(0.9)], ㅐ: [v(0.71), v(0.98), [[0.71, mid], [0.98, mid]]], ㅔ: [v(0.76), v(0.99), [[0.58, mid], [0.76, mid]]] }[vowel], 0, 0, 1, 1);
  }
  if (tail) put(C[`${tail}받침`] ?? C[tail], 0.14, 0, 0.9, low - (flat ? 0.06 : 0.03));
  return out;
}
export function glyph(char, x, y, h, w, { sides = 14 } = {}) {
  const wide = h * (/[0-9]/.test(char) ? 0.6 : 0.96), k = w / 2, out = [];
  const list = /[0-9]/.test(char) ? [[DIGIT[char], [0, 0, 1, 1]]] : layout(char);
  for (const [strokes, [x0, y0, x1, y1]] of list) {
    // 획의 너비 절반만큼 안쪽에 놓아 글자의 바깥 크기가 칸과 같게 한다
    const at = ([u, v]) => [x + k + (x0 + (x1 - x0) * u) * (wide - w), y + k + (y0 + (y1 - y0) * v) * (h - w)];
    for (let i = 0; i < strokes.length; i++) {
      if (strokes[i] !== 'O') { out.push(`stroke(${pts(strokes[i].map(at))}, width: ${mm(w)})`); continue; }
      const [cx, cy, rx, ry] = strokes[++i], c = at([cx, cy]), a = rx * (x1 - x0) * (wide - w), b = ry * (y1 - y0) * (h - w);
      const ring = (g) => `polygon(${pts(Array.from({ length: sides }, (_, q) => { const t = ((q + 0.5) / sides) * 2 * Math.PI; return [c[0] + (a + g) * Math.cos(t), c[1] + (b + g) * Math.sin(t)]; }))})`;
      out.push(`(${ring(k)} - ${ring(-k)})`);
    }
  }
  return { shapes: out, width: wide };
}
/** 가운데 정렬한 한 줄. 반환: { shapes, width } */
export function line(text, y, h, w, { gap = 0.1, space = 0.42, sides } = {}) {
  let x = 0; const all = [];
  const run = (start) => { x = start; all.length = 0; for (const char of text) { if (char === ' ') { x += h * space; continue; } const g = glyph(char, x, y, h, w, { sides }); all.push(...g.shapes); x += g.width + h * gap; } return x - h * gap - start; };
  const width = run(0);
  run(-width / 2);
  return { shapes: [...all], width };
}
