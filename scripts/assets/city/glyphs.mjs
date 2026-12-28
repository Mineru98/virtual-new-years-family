/** 간판 글자와 그림을 한 장의 거리장으로 모은다. 칸의 순서는 city.json의 glyphs에 적는다. */
import { distanceTo, iconNames, strokesOf } from './hangul.mjs';

export const COLUMNS = 12;
export const SIZE = 1024;
/** 칸의 둘레에 비워 두는 폭. 네온의 번짐이 이 안에서 사라진다. */
export const MARGIN = 0.17;
/** 거리장의 값 0..1이 나타내는 거리(글자 크기의 배수) */
export const RANGE = 0.2;

export function buildGlyphs(words) {
  const names = ['', ...'0123456789', ...iconNames, ...new Set(words.join('').replace(/\s/g, ''))].filter((n, i, all) => all.indexOf(n) === i);
  if (names.length > COLUMNS * COLUMNS) throw new Error(`글자가 너무 많습니다: ${names.length}`);
  const cell = SIZE / COLUMNS;
  const data = new Uint8Array(SIZE * SIZE);
  names.forEach((name, k) => {
    if (!name) return;
    const strokes = strokesOf(name);
    const cx = (k % COLUMNS) * cell, cy = Math.floor(k / COLUMNS) * cell;
    for (let y = Math.ceil(cy); y < cy + cell; y++) {
      for (let x = Math.ceil(cx); x < cx + cell; x++) {
        const u = ((x + 0.5 - cx) / cell) * (1 + 2 * MARGIN) - MARGIN, v = (1 - (y + 0.5 - cy) / cell) * (1 + 2 * MARGIN) - MARGIN;
        const edge = Math.min(u + MARGIN, 1 + MARGIN - u, v + MARGIN, 1 + MARGIN - v);
        // 칸의 가장자리에서는 0이 되게 해서 이웃한 글자와 이어지는 자리가 보이지 않는다.
        const d = Math.min(distanceTo(strokes, u, v), edge - RANGE * 0.75);
        data[y * SIZE + x] = Math.max(0, Math.min(255, Math.round((0.75 + d / RANGE) * 255)));
      }
    }
  });
  return { names, data };
}
