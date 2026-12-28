/** 3D Builds의 main.asm(다리 전체)을 만든다. 사용법: node assembly.mjs project폴더 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CABLE_X, JOINT, cableAt, deckAt } from './shape.mjs';

const folder = process.argv[2];
const m = (v) => `${Number(v.toFixed(4))} m`;
const p = (x, y, z) => `[${m(x)}, ${m(y)}, ${m(z)}]`;
const out = [], frames = [];
const joints = Array.from({ length: 37 }, (_, i) => (i - 18) * JOINT);
let n = 0;
const put = (part, at, z = [0, 0, 1], x = [1, 0, 0]) => {
  const v = (d) => `[${d.map((c) => Number(c.toFixed(6))).join(', ')}]`;
  frames.push(`  frame f${++n} = place(origin: ${p(...at)}, z: ${v(z)}, x: ${v(x)})`, `  joint j${n} = fixed(f${n}, ${part}.base, same_way: true)`);
};
const right = [1, 0, 0], left = [-1, 0, 0], up = [0, 0, 1];

// 상판 36토막
const bodies = ['deck_concrete', 'deck_road', 'deck_marking', 'deck_edge', 'deck_chord', 'deck_web', 'deck_gusset', 'deck_beam', 'deck_lower', 'deck_post', 'deck_rail', 'deck_detail'];
for (const name of bodies) out.push(`  use ${name} = part("${name}.part", copies: 36)`);
joints.slice(1).forEach((b, i) => {
  const a = joints[i], ya = deckAt(a), yb = deckAt(b), l = Math.hypot(b - a, yb - ya);
  for (const name of bodies) put(`${name}[${i}]`, [0, (a + b) / 2, (ya + yb) / 2], [0, -(yb - ya) / l, (b - a) / l]);
});

// 주탑 둘
const tower = { tower_pier: 0, tower_leg: 1, tower_strut: 0, tower_saddle: 1, tower_light: 1, tower_fender: 0, tower_access: 0, tower_lantern: 0 };
for (const [name, pair] of Object.entries(tower)) {
  out.push(`  use ${name} = part("${name}.part", copies: 2)`);
  if (pair) out.push(`  use ${name}_l = part("${name}.part", mirror: yz, copies: 2)`);
  [-115, 115].forEach((y, i) => { put(`${name}[${i}]`, [0, y, 0]); if (pair) put(`${name}_l[${i}]`, [0, y, 0], up, left); });
}
out.push('  use tower_beacon = part("tower_beacon.part", copies: 4)');
[-115, 115].forEach((y, i) => [-1, 1].forEach((s, k) => put(`tower_beacon[${i * 2 + k}]`, [s * CABLE_X, y, 61.93])));

// 앵커리지 둘. 모델은 +y 쪽(주탑 쪽)이 앞이다
out.push('  use anchor_core = part("anchor_core.part", copies: 2)', '  use anchor_wall = part("anchor_wall.part", copies: 2)', '  use anchor_wall_l = part("anchor_wall.part", mirror: yz, copies: 2)', '  use anchor_collar = part("anchor_collar.part", copies: 4)');
[-207, 207].forEach((y, i) => {
  const turn = y < 0 ? 1 : -1;
  put(`anchor_core[${i}]`, [0, y, 0], up, [turn, 0, 0]);
  put(`anchor_wall[${i}]`, [0, y, 0], up, [turn, 0, 0]);
  put(`anchor_wall_l[${i}]`, [0, y, 0], up, [-turn, 0, 0]);
  const at = Math.sign(y) * 198.9, slope = (cableAt(at + 0.5) - cableAt(at - 0.5)) * turn, l = Math.hypot(1, slope);
  [-1, 1].forEach((s, k) => put(`anchor_collar[${i * 2 + k}]`, [s * CABLE_X, at, cableAt(at)], [0, (-slope * turn) / l, 1 / l], [turn, 0, 0]));
});

// 주케이블
const steps = [];
for (let d = 0; d <= 207; d += Math.abs(d - 115) < 4.9 ? 1 : Math.abs(d - 115) < 12 ? 3 : 7.5) steps.push(d);
if (steps.at(-1) < 206) steps.push(207);
const line = [...steps.slice(1).map((d) => -d).reverse(), ...steps];
await writeFile(path.join(folder, 'main_cable.part.txt'), `partdown 3
part "주케이블" {
  material "Steel wire rope" (density: 6500 kg/m3)
  color "#dfe5e9"
  made by "wire spinning" then coat

  param d = 0.56 m "굵기"

  // 앵커리지에서 두 주탑을 넘어 반대쪽 앵커리지까지
  cable = tube(along: spline([${line.map((y) => p(0, y, cableAt(y))).join(', ')}]), d: d)

  frame base = place(origin: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0])
}
`);
out.push('  use main_cable = part("main_cable.part", copies: 2)');
[-1, 1].forEach((s, k) => put(`main_cable[${k}]`, [s * CABLE_X, 0, 0]));

// 행어
const hung = joints.filter((y) => Math.abs(y) < 200 && Math.abs(Math.abs(y) - 115) > 1);
out.push(`  use hanger_foot = part("hanger_foot.part", copies: ${hung.length})`, `  use hanger_foot_l = part("hanger_foot.part", mirror: yz, copies: ${hung.length})`, `  use cable_band = part("cable_band.part", copies: ${hung.length * 2})`, `  use band_bolt = part("band_bolt.part", copies: ${hung.length * 2})`);
const lengths = new Map();
hung.forEach((y, i) => {
  const deck = deckAt(y), top = cableAt(y), slope = cableAt(y + 0.5) - cableAt(y - 0.5), l = Math.hypot(1, slope);
  put(`hanger_foot[${i}]`, [0, y, deck]);
  put(`hanger_foot_l[${i}]`, [0, y, deck], up, left);
  for (const name of ['cable_band', 'band_bolt']) [-1, 1].forEach((s, k) => put(`${name}[${i * 2 + k}]`, [s * CABLE_X, y, top], [0, -slope / l, 1 / l]));
  const key = Math.abs(y);
  if (!lengths.has(key)) lengths.set(key, { length: top - deck - 0.1, places: [] });
  for (const s of [-1, 1]) lengths.get(key).places.push([s * CABLE_X, y, deck + 0.1]);
});
[...lengths.values()].forEach(({ length, places }, i) => {
  out.push(`  use hanger_${i} = part("hanger.part", length: ${m(length)}, copies: ${places.length})`);
  places.forEach((at, k) => put(places.length > 1 ? `hanger_${i}[${k}]` : `hanger_${i}`, at));
});

// 가로등. 23 m마다 양쪽에 번갈아 선다
const lit = Array.from({ length: 18 }, (_, i) => -207 + JOINT * (2 * i + 0.5));
out.push(`  use lamp_post = part("lamp_post.part", copies: ${lit.length})`, `  use lamp_lens = part("lamp_lens.part", copies: ${lit.length})`);
lit.forEach((y, i) => { const x = i % 2 ? [1, 0, 0] : [-1, 0, 0]; put(`lamp_post[${i}]`, [0, y, deckAt(y)], up, x); put(`lamp_lens[${i}]`, [0, y, deckAt(y)], up, x); });

await writeFile(path.join(folder, 'main.asm.txt'), `partdown 3
// 실제 크기(1:1)의 현수교. 주탑 사이 230 m, 앵커리지 사이 414 m이고 바다 높이가 z = 0이다.
assembly "광안의 다리" {
${out.join('\n')}

${frames.join('\n')}
}
`);
console.log(`부품 줄 ${out.length}, 자리 ${n}, 행어 ${hung.length}쌍, 케이블이 주탑 위를 지나는 높이 ${cableAt(115).toFixed(2)} / ${cableAt(115.0001).toFixed(2)}`);
