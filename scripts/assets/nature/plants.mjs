/** 작은 풀과 떨기나무. 뿌리가 원점이고 재질은 모두 leaf이다. 게임이 높이에 따라 흔든다. */
import { add, Mesh, mixv, unit } from './mesh.mjs';
import { rect } from './atlas.mjs';
import { clamp, lerp, random } from './noise.mjs';

const TAU = Math.PI * 2;

/** 뿌리에서 위로 휘어 오르는 카드. rows만큼 세로로 나눈다. */
function strip(mesh, { root, az, w, h, lean = 0, cell, rows = 2, flip = false, tone = 1, full, spread, lift = 0.55, dark = 0.4 }) {
  const side = [Math.cos(az), 0, Math.sin(az)], out = [-Math.sin(az), 0, Math.cos(az)];
  const { u0, v0, u1, v1 } = rect(cell);
  const ids = [];
  for (let j = 0; j <= rows; j++) for (const s of [0, 1]) {
    const t = j / rows;
    let p = add(root, side, (s - 0.5) * w);
    p = add(p, out, lean * h * t * t);
    p = add(p, [0, 1, 0], h * t * (1 - lean * lean * 0.35 * t));
    const radial = unit([p[0] / spread, clamp(p[1] / full) * 0.6 + 0.15, p[2] / spread]);
    const n = unit(mixv(radial, [0, 1, 0], lift));
    const ao = lerp(dark, 1, clamp((p[1] / full) * 1.25) ** 0.8);
    const u = flip ? 1 - s : s;
    ids.push(mesh.vertex(p, n, [tone, tone * 0.985, tone * 0.96], ao, [lerp(u0, u1, u), lerp(v1, v0, t)]));
  }
  for (let j = 0; j < rows; j++) { const a = ids[j * 2], b = ids[j * 2 + 1], c = ids[j * 2 + 2], d = ids[j * 2 + 3]; mesh.face(a, b, c, b, d, c); }
}

function plant(seed, full, spread, build, options = {}) {
  const mesh = new Mesh({ rough: 0.85, pattern: 'leaf' }), rnd = random(seed);
  build((o) => strip(mesh, { root: [0, 0, 0], full, spread, tone: lerp(0.86, 1, rnd()), flip: rnd() < 0.5, ...options, ...o }), rnd);
  return { leaf: mesh };
}

export function buildPlants() {
  return [
    { name: 'grass-dry', ...plant(3, 0.42, 0.3, (card, rnd) => {
      for (let i = 0; i < 3; i++) card({ az: (i / 3) * Math.PI + 0.2, w: 0.5, h: 0.44, cell: i % 2 ? 'grass-b' : 'grass-a', lean: (rnd() - 0.5) * 0.3 });
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; card({ root: [-Math.sin(a) * 0.08, 0, Math.cos(a) * 0.08], az: a, w: 0.46, h: 0.34, cell: 'grass-b', lean: 0.6, rows: 1 }); }
    }) },
    { name: 'silvergrass', ...plant(7, 1.5, 0.6, (card, rnd) => {
      for (let i = 0; i < 3; i++) card({ az: (i / 3) * Math.PI + 0.4, w: 0.86, h: lerp(1.42, 1.54, rnd()), cell: 'silvergrass', lean: 0.12, rows: 3 });
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.8; card({ root: [-Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12], az: a, w: 0.74, h: 0.62, cell: 'grass-a', lean: 0.5, rows: 2 }); }
    }) },
    { name: 'reed', ...plant(11, 1.7, 0.5, (card, rnd) => {
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.3; card({ root: [-Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1], az: a, w: 0.84, h: lerp(1.5, 1.72, rnd()), cell: 'reed', lean: 0.08, rows: 3 }); }
    }) },
    { name: 'shrub', ...plant(13, 0.85, 0.6, (card, rnd) => {
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; card({ root: [-Math.sin(a) * 0.1, 0.02, Math.cos(a) * 0.1], az: a + (rnd() - 0.5) * 0.4, w: 0.95, h: 0.74, cell: 'sprig', lean: 0.62 }); }
      for (let i = 0; i < 3; i++) card({ az: (i / 3) * Math.PI + 0.3, root: [(rnd() - 0.5) * 0.16, 0.06, (rnd() - 0.5) * 0.16], w: 0.86, h: 0.84, cell: 'sprig', lean: 0.1 });
      for (let i = 0; i < 2; i++) card({ az: i * 1.5 + 0.8, w: 0.9, h: 0.96, cell: 'twig-a', lean: 0.1, rows: 1 });
    }, { dark: 0.28, lift: 0.3 }) },
    { name: 'shrub-bare', ...plant(17, 1.3, 0.7, (card, rnd) => {
      for (let i = 0; i < 4; i++) card({ az: (i / 4) * Math.PI, w: 1.35, h: lerp(1.1, 1.35, rnd()), cell: i % 2 ? 'twig-a' : 'twig-b', lean: (rnd() - 0.5) * 0.3 });
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; card({ root: [-Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1], az: a, w: 1.1, h: 1, cell: 'twig-b', lean: 0.6 }); }
    }, { dark: 0.5 }) },
    { name: 'beachgrass', ...plant(19, 0.6, 0.4, (card, rnd) => {
      for (let i = 0; i < 3; i++) card({ az: (i / 3) * Math.PI + 0.1, w: 0.66, h: lerp(0.56, 0.64, rnd()), cell: 'shore', lean: (rnd() - 0.5) * 0.4 });
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; card({ root: [-Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12], az: a, w: 0.56, h: 0.42, cell: 'grass-b', lean: 0.7 }); }
    }) },
  ];
}
