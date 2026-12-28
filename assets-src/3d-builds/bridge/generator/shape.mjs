/** 다리의 곡선. 3D Builds 조립 파일과 게임(src/world/bridge.ts)이 같은 식을 쓴다. 단위는 m, along은 다리 가운데에서 잰 거리이다. */
export const JOINT = 11.5;
export const CABLE_X = 6.3;
/** 케이블의 접선이 주탑 위에서 만나는 높이, 앵커리지로 들어가는 높이, 새들의 둥글기 */
export const PEAK = 61.35, SPLAY = 19.75, ROUND = 1.2;

/** 도로의 높이. 지도의 점 [-290,19] [-207,20] [-115,21] [0,21.6]을 캣멀롬 곡선으로 잇는다. */
const nodes = [[-290, 19], [-207, 20], [-115, 21], [0, 21.6], [115, 21], [207, 20], [290, 19]];
export function deckAt(along) {
  const s = Math.max(-207, Math.min(207, along));
  let i = 1;
  while (i < nodes.length - 3 && nodes[i + 1][0] <= s) i++;
  const cr = (t, k) => { const [a, b, c, d] = [0, 1, 2, 3].map((j) => nodes[i - 1 + j][k]); return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); };
  let lo = 0, hi = 1;
  for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (cr(m, 0) < s) lo = m; else hi = m; }
  return cr(lo, 1);
}

/** 주케이블의 높이. 가운데는 포물선, 바깥은 앵커리지까지 조금 처진 곡선이고 주탑 위에서는 새들을 따라 둥글게 넘어간다. */
export function cableAt(along, { tower = 115, anchor = 207, low = 24 } = {}) {
  const a = Math.abs(along), main = PEAK - low;
  const side = anchor - tower, sag = main * (side / (2 * tower)) ** 2;
  if (a <= tower) { const d = Math.hypot(tower - a, ROUND); return low + main * ((tower - d) / tower) ** 2; }
  const slope = (PEAK - SPLAY) / side + (4 * sag) / side;
  const round = (ROUND * 2 * main) / tower / slope;
  const s = Math.hypot(a - tower, round) / side;
  return PEAK - (PEAK - SPLAY) * s - 4 * sag * s * (1 - s);
}
