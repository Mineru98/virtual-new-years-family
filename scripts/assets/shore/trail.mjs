/** 이기대 산책로와 종각 언덕길의 작은 물건: 밧줄 울타리, 석등, 청사초롱 */
import { LED, M, P, brass, clamp, flat, granite, lerp, mat, timberDark, washed, worn } from './parts.mjs';

/** 길이 2 m의 밧줄 울타리. x 방향으로 이어 붙인다. */
function ropeFence(b) {
  b.part.ao = { floor: 0, distance: 0.8 };
  const rope = mat('#b9a47c', 0.95, P.rope);
  b.cyl(timberDark, -1, -0.3, 0, 0.055, 1.06, { r1: 0.05, seg: b.far ? 4 : 8 }); b.lathe(timberDark, -1, 0.76, 0, [[0.05, 0], [0.03, 0.03], [0, 0.035]], 8);
  for (const y of [0.62, 0.36]) b.tube(rope, Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [lerp(-1, 1, t), y - 0.42 * t * (1 - t), 0]; }), 0.018, { seg: b.far ? 3 : 5 });
}

/** 산책로 옆의 작은 석등 */
function stoneLantern(b) {
  const stone = mat(worn('#a39c90', { blotch: 0.2, scale: 2.4, dirt: 0.3, dirtHeight: 0.2 }), 0.9, P.granite), n = 6, f = b.far;
  b.lathe(stone, 0, 0, 0, [[0.27, -0.1], [0.27, 0.07], [0.2, 0.12], [0.13, 0.15]], n, { crease: 0.3 }); b.lathe(stone, 0, 0.15, 0, [[0.105, 0], [0.09, 0.18], [0.105, 0.36]], f ? 4 : 8);
  b.lathe(stone, 0, 0.51, 0, [[0.12, 0], [0.21, 0.05], [0.21, 0.09], [0.14, 0.1]], n, { crease: 0.3 });
  // 불을 켜는 칸: 네 기둥 사이로 따뜻한 빛이 새어 나온다.
  b.box({ ...LED, color: '#ffc27c' }, 0, 0.61, 0, 0.17, 0.2, 0.17, { skip: 'yY' }); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(stone, x * 0.095, 0.61, z * 0.095, 0.05, 0.2, 0.05, { skip: 'yY' });
  b.lathe(stone, 0, 0.8, 0, [[0.14, 0], [0.29, 0.025], [0.29, 0.06], [0.17, 0.14], [0.06, 0.2]], n, { crease: 0.3 }); b.lathe(stone, 0, 1.0, 0, [[0.045, 0], [0.065, 0.035], [0.04, 0.075], [0, 0.1]], f ? 4 : 8, { crease: 2 });
}

/** 청사초롱을 건 기둥. 붉은 비단에 푸른 단을 위아래로 두르고 술을 달았다. */
function silkLantern(b) {
  b.part.ao = { floor: 0, distance: 1 };
  b.lathe(granite, 0, 0, 0, [[0.16, -0.15], [0.16, 0.08], [0.12, 0.13], [0, 0.13]], b.far ? 5 : 10, { crease: 0.6 }); b.cyl(timberDark, 0, 0.12, 0, 0.042, 1.86, { r1: 0.034, seg: b.far ? 4 : 8 });
  b.tube(timberDark, [[0, 1.9, 0], [0, 2.06, 0.06], [0, 2.1, 0.2], [0, 2.07, 0.36]], 0.018, { seg: b.far ? 3 : 6, caps: 'e' });
  const z = 0.36, seg = b.far ? 6 : 14, silk = (hex, k) => washed(mat((x, y, q) => { const a = Math.atan2(x, q - z), fold = 0.86 + 0.14 * Math.cos(a * 8), c = hex; return c.map((v) => v * fold); }, 0.75, P.fabric), (x, y) => k * clamp(1.1 - Math.abs(y - 1.66) * 1.7));
  const red = silk([0.6, 0.045, 0.03], 0.5), blue = silk([0.028, 0.1, 0.36], 0.62), r = 0.132;
  b.tube(M.black, [[0, 2.07, z], [0, 1.94, z]], 0.006, { seg: 3 });
  b.lathe(blue, 0, 1.44, z, [[r * 0.93, 0], [r, 0.02], [r, 0.12]], seg); b.lathe(red, 0, 1.56, z, [[r, 0], [r * 1.03, 0.1], [r, 0.2]], seg); b.lathe(blue, 0, 1.76, z, [[r, 0], [r, 0.1], [r * 0.93, 0.12]], seg);
  for (const [y, k] of [[1.415, 1], [1.88, 1]]) b.lathe(timberDark, 0, y, z, [[r * 0.94 * k, 0], [r * 1.02 * k, 0.012], [r * 0.94 * k, 0.026], [0, 0.03]], seg, { crease: 0.6 });
  b.lathe(timberDark, 0, 1.415, z, [[0, 0], [r * 0.94, 0.001]], seg);
  if (b.far) return;
  for (const y of [1.56, 1.76]) b.lathe(brass, 0, y - 0.006, z, [[r + 0.001, 0], [r + 0.005, 0.006], [r + 0.001, 0.012]], seg);
  b.tube(mat('#a3202a', 0.9), [[0, 1.42, z], [0, 1.36, z], [0, 1.2, z]], (t) => lerp(0.008, 0.024, t), { seg: 6, caps: 'e' }); b.lathe(brass, 0, 1.36, z, [[0, 0], [0.018, 0.012], [0, 0.026]], 6);
}

/** 계단 옆면과 끝을 막는 화강석 벽. 앉는 단이 끝나는 곳에 세운다. n은 단의 수이다. */
export const wing = (n, { rise, run }) => (b) => {
  b.part.ao = { floor: null, distance: 1.4 };
  const t = 0.34, top = 0.2, p = [[-1.8, top], [0.2, top]];
  for (let k = 1; k <= n; k++) p.push([run * k + 0.2, top - rise * k]);
  p.push([run * n + 0.2, -rise * n - 1.2], [-1.8, -rise * n - 1.2]);
  const m = granite, f = [];
  for (const s of [1, -1]) { const q = p.map(([z, y]) => [s * t / 2, y, z]); f.push(...fan(q, s)); }
  for (let i = 0; i < p.length - 2; i++) { const [z0, y0] = p[i], [z1, y1] = p[i + 1]; f.push([[-t / 2, y0, z0], [-t / 2, y1, z1], [t / 2, y1, z1], [t / 2, y0, z0]]); }
  b.put(flat(f), m);
};
/** 계단 모양의 옆면을 세로 띠로 나눈다. */
const fan = (q, s) => { const low = q.at(-1)[1], out = []; for (let i = 0; i < q.length - 3; i++) { const a = q[i], c = q[i + 1], f = [[a[0], low, a[2]], [a[0], low, c[2]], c, a]; out.push(s > 0 ? [...f].reverse() : f); } return out; };

export const TRAILSIDE = { 'rope-fence': ropeFence, 'stone-lantern': stoneLantern, 'silk-lantern': silkLantern };
