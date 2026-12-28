/**
 * 간판에 쓰는 한글을 획으로 그려 입체 글자로 만든다. 글꼴 파일을 쓰지 않는다.
 * 글자 하나는 1 x 1 칸이고 획의 굵기는 weight이다.
 */
import { Vector2 } from 'three';
import { mesh } from './lib.mjs';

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
  ㅅ: { lines: [[[0.52, 1], [0.48, 0.62], [0, 0]], [[0.5, 0.66], [1, 0]]] },
  ㅇ: { ring: [0.5, 0.5, 0.5, 0.5] },
  ㅈ: { lines: [[[0, 1], [1, 1]], [[0.52, 1], [0.48, 0.62], [0, 0]], [[0.5, 0.64], [1, 0]]] },
  ㅊ: { lines: [[[0.3, 1.02], [0.7, 1.02]], [[0, 0.76], [1, 0.76]], [[0.52, 0.76], [0.48, 0.5], [0, 0]], [[0.5, 0.52], [1, 0]]] },
  ㅋ: { lines: [[[0, 1], [1, 1], [1, 0]], [[0, 0.52], [1, 0.52]]] },
  ㅌ: { lines: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.5], [1, 0.5]]] },
  ㅍ: { lines: [[[0, 1], [1, 1]], [[0, 0], [1, 0]], [[0.21, 1], [0.21, 0]], [[0.79, 1], [0.79, 0]]] },
  ㅎ: { lines: [[[0.28, 1.02], [0.72, 1.02]], [[0, 0.74], [1, 0.74]]], ring: [0.5, 0.25, 0.43, 0.27] },
};
for (const [twin, one] of Object.entries({ ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' })) CONSONANT[twin] = { lines: [0, 0.57].flatMap((x0) => CONSONANT[one].lines.map((l) => l.map(([x, y]) => [x0 + x * 0.43, y]))) };
/** 겹받침은 두 자음을 좌우로 나란히 놓는다. */
for (const [pair, parts] of Object.entries({ ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' })) {
  const ring = CONSONANT[parts[1]].ring;
  CONSONANT[pair] = {
    lines: [...parts].flatMap((one, i) => (CONSONANT[one].lines ?? []).map((l) => l.map(([x, y]) => [i * 0.57 + x * 0.43, y]))),
    ...(ring ? { ring: [0.57 + ring[0] * 0.43, ring[1], ring[2] * 0.43, ring[3]] } : {}),
  };
}
/** 세로 모음 옆에 오는 ㄱ, ㅋ은 왼쪽으로 휘어 내려온다. */
const SLANTED = {
  ㄱ: { lines: [[[0, 1], [1, 1], [0.92, 0.55], [0.18, 0]]] },
  ㅋ: { lines: [[[0, 1], [1, 1], [0.92, 0.52], [0.18, 0]], [[0, 0.56], [0.94, 0.56]]] },
};
const VERTICAL = { ㅏ: [[0.76], 1], ㅐ: [[0.68, 0.93], 0], ㅑ: [[0.76], 2], ㅓ: [[0.86], -1], ㅔ: [[0.7, 0.93], -1], ㅕ: [[0.86], -2], ㅖ: [[0.7, 0.93], -2], ㅣ: [[0.86], 0] };
const COMPOUND = { ㅘ: ['ㅗ', 'ㅏ'], ㅙ: ['ㅗ', 'ㅐ'], ㅚ: ['ㅗ', 'ㅣ'], ㅝ: ['ㅜ', 'ㅓ'], ㅞ: ['ㅜ', 'ㅔ'], ㅟ: ['ㅜ', 'ㅣ'], ㅢ: ['ㅡ', 'ㅣ'] };

const place = (shape, [x0, y0, x1, y1], weight) => {
  const h = weight / 2, thin = h * FLAT, X = (x) => x0 + h + x * (x1 - x0 - weight), Y = (y) => y0 + thin + y * (y1 - y0 - 2 * thin);
  const out = { lines: (shape.lines ?? []).map((l) => l.map(([x, y]) => [X(x), Y(y)])), rings: [] };
  if (shape.ring) { const [cx, cy, rx, ry] = shape.ring; out.rings.push([X(cx), Y(cy), rx * (x1 - x0 - weight), ry * (y1 - y0 - 2 * thin)]); }
  return out;
};

/** 가로획은 세로획보다 가늘어야 고르게 보인다. */
const FLAT = 0.8;

/** 한 글자를 획과 고리의 목록으로 바꾼다. */
function strokes(char, bold) {
  const code = char.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) throw new Error(`한글이 아닌 글자: ${char}`);
  const c = INITIAL[Math.floor(code / 588)], v = VOWEL[Math.floor((code % 588) / 28)], f = FINAL[code % 28];
  // 획이 많은 글자는 가늘게 그려 속이 막히지 않게 한다.
  const weight = bold * (f === 'ㄹ' || (f && COMPOUND[v]) ? 0.8 : c === 'ㅍ' || (f && !VERTICAL[v]) ? 0.9 : 1);
  const lines = [], rings = [], add = (s) => { lines.push(...s.lines); rings.push(...s.rings); };
  const floor = f ? 0.4 : 0;
  const vertical = (name, x0, bottom, reach) => {
    const [stems, branch] = VERTICAL[name];
    for (const x of stems) lines.push([[x, bottom], [x, 1]]);
    const mid = f ? bottom + (1 - bottom) * 0.5 : 0.5;
    const ys = Math.abs(branch) === 2 ? [mid - 0.1, mid + 0.12] : [mid];
    if (branch > 0) for (const y of ys) lines.push([[stems[0], y], [1, y]]);
    if (branch < 0) for (const y of ys) lines.push([[reach, y], [stems[0], y]]);
    if (name === 'ㅐ') lines.push([[stems[0], mid], [stems[1], mid]]);
  };
  if (VERTICAL[v]) {
    const [stems, branch] = VERTICAL[v];
    const right = stems[0] - weight / 2 - (branch < 0 ? 0.14 : 0.07);
    add(place(SLANTED[c] ?? CONSONANT[c], f ? [0.02, floor + 0.07, right, 1] : [0.02, 0.13, right, 0.92], weight));
    vertical(v, right, floor, right + 0.045);
  } else {
    const [h, side] = COMPOUND[v] ?? [v, null];
    const x1 = side ? VERTICAL[side][0][0] - weight / 2 - (VERTICAL[side][1] < 0 ? 0.12 : 0.06) : 1, cx = x1 / 2;
    const pad = side ? 0.04 : 0.13;
    const up = h === 'ㅗ' || h === 'ㅛ', down = h === 'ㅜ' || h === 'ㅠ';
    const line = f ? (up ? 0.42 : down ? 0.53 : 0.46) : up ? 0.1 : down ? 0.38 : 0.16;
    const top = f ? (up ? 0.56 : line + weight / 2 + 0.05) : up ? 0.37 : line + weight / 2 + 0.07;
    add(place(CONSONANT[c], [pad, top, x1 - pad, 1], weight));
    lines.push([[0, line], [x1, line]]);
    const xs = h === 'ㅛ' || h === 'ㅠ' ? [cx - 0.17, cx + 0.17] : h === 'ㅡ' ? [] : [cx];
    for (const x of xs) lines.push(up ? [[x, line], [x, top + 0.005]] : [[x, line], [x, f ? 0.35 : 0]]);
    if (side) vertical(side, x1, f ? 0.36 : 0, x1);
  }
  if (f) add(place(CONSONANT[f], [0.16, 0, 0.92, VERTICAL[v] ? 0.36 : 0.31], weight));
  return { lines, rings, weight };
}

/** 꺾은 선에 굵기를 주고 앞면과 옆면을 만든다. 모서리는 뾰족하게 잇는다. */
function ribbon(m, side, points, weight, depth) {
  const h = weight / 2, pts = points.map(([x, y]) => new Vector2(x, y / FLAT));
  const closed = pts.length > 2 && pts[0].distanceTo(pts.at(-1)) < 1e-6;
  if (closed) pts.pop();
  const n = pts.length, dir = (i) => pts[(i + 1) % n].clone().sub(pts[i % n]).normalize();
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = closed || i > 0 ? dir((i - 1 + n) % n) : dir(i), b = closed || i < n - 1 ? dir(i) : a;
    const na = new Vector2(-a.y, a.x), nb = new Vector2(-b.y, b.x), k = na.clone().add(nb).normalize();
    const reach = h / Math.max(0.35, k.dot(na));
    left.push(pts[i].clone().addScaledVector(k, reach));
    right.push(pts[i].clone().addScaledVector(k, -reach));
  }
  const p3 = (v, z) => [v.x, v.y * FLAT, z];
  const wall = (a, b) => { const d = b.clone().sub(a).normalize(); side.quad(p3(a, 0), p3(b, 0), p3(b, depth), p3(a, depth), [d.y, -d.x, 0]); };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    m.quad(p3(right[i], depth), p3(right[j], depth), p3(left[j], depth), p3(left[i], depth), [0, 0, 1]);
    wall(right[i], right[j]);
    wall(left[j], left[i]);
  }
  if (!closed) { wall(left[0], right[0]); wall(right[n - 1], left[n - 1]); }
}

function ring(m, side, [cx, cy, rx, ry], weight, depth, seg) {
  const h = weight / 2, pt = (r, a, z) => [cx + Math.cos(a) * (rx + r), cy + Math.sin(a) * (ry + r * FLAT), z];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    const na = [Math.cos(a), Math.sin(a), 0], nb = [Math.cos(b), Math.sin(b), 0], minus = (v) => v.map((x) => -x);
    m.quad(pt(h, a, depth), pt(h, b, depth), pt(-h, b, depth), pt(-h, a, depth), [0, 0, 1]);
    side.quad(pt(h, a, 0), pt(h, b, 0), pt(h, b, depth), pt(h, a, depth), na, nb, nb, na);
    side.quad(pt(-h, b, 0), pt(-h, a, 0), pt(-h, a, depth), pt(-h, b, depth), minus(nb), minus(na), minus(na), minus(nb));
  }
}

/** 글자의 폭. 단위는 글자 높이이다. */
export const textWidth = (text, gap = 0.16, space = 0.45) => [...text].reduce((w, c) => w + (c === ' ' ? space : 1 + gap), -gap);

/**
 * 입체 글자를 만든다. 가운데가 x = 0, 아래가 y = 0, 뒷면이 z = 0이다.
 * vertical이면 위에서 아래로 쓴다(첫 글자의 위가 y = 0).
 */
export function textGeometry(text, size, depth, { weight = 0.13, gap = 0.16, space = 0.45, seg = 14, vertical = false } = {}) {
  const front = mesh(), sides = mesh(), width = textWidth(text, gap, space);
  let x = vertical ? -0.5 : -width / 2, y = vertical ? -1 : 0;
  for (const char of text) {
    if (char === ' ') { if (vertical) y -= space; else x += space; continue; }
    const f = mesh(), s = mesh(), { lines, rings, weight: w } = strokes(char, weight);
    for (const l of lines) ribbon(f, s, l, w, depth / size);
    for (const r of rings) ring(f, s, r, w, depth / size, seg);
    for (const [from, to] of [[f, front], [s, sides]]) {
      for (let i = 0; i < from.p.length; i += 3) to.p.push((from.p[i] + x) * size, (from.p[i + 1] + y) * size, from.p[i + 2] * size);
      to.n.push(...from.n);
    }
    if (vertical) y -= 1 + gap; else x += 1 + gap;
  }
  return { front: front.build(), sides: sides.build(), width: (vertical ? 1 : width) * size };
}

/** 글자를 벽 앞에 붙인다. */
export function text(b, string, face, x, y, z, size, { depth = 0.03, side = face, ...options } = {}) {
  if (b.far && size < 0.24) return b;
  const g = textGeometry(string, size, depth, b.far ? { ...options, seg: 6 } : options);
  if (depth > 0.004 && !b.far) b.put(g.sides, { ...side, emissive: (side.emissive ?? 0) * 0.35 }, x, y, z);
  return b.put(g.front, face, x, y, z);
}
