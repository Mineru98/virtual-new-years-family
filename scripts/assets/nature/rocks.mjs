/** 동해안의 화강암 바위들: 갯바위, 큰 바위, 촛대바위, 섬, 돌탑에 쓰는 몽돌, 떠밀려 온 나무 */
import { add, Mesh, mul } from './mesh.mjs';
import { block, finish, polygonize } from './sculpt.mjs';
import { growPine, meshPine, tube } from './pines.mjs';
import { clamp, fbm3, lerp, linear, mix3, noise3, random, ridged3, smooth } from './noise.mjs';

const TONE = {
  grey: linear('#7f7a73'), pale: linear('#b0a797'), warm: linear('#a08262'), rust: linear('#87593b'), dark: linear('#45413e'),
  wet: linear('#2b2a29'), algae: linear('#3a3f28'), lichen: linear('#9a8c50'), mint: linear('#8c947f'), snow: linear('#e3e9f2'), salt: linear('#a5a096'),
};

/** 바위 색. tide는 물에 젖는 높이(m), snow는 눈이 앉는 정도이다. */
const stoneLook = (seed, { tide = 0, wetSoft = 0.4, snow = 0, lichen = 0.5, scale = 1, warm = 0.5, seaside = false }) => (p, n, open) => {
  const q = mul(p, 1 / scale);
  const a = fbm3(q[0] * 0.9, q[1] * 0.9, q[2] * 0.9, 4, seed), b = fbm3(q[0] * 2.4 + 5, q[1] * 2.4, q[2] * 2.4, 3, seed + 9);
  const streak = fbm3(q[0] * 1.7, q[1] * 0.28, q[2] * 1.7, 3, seed + 21);
  const layer = noise3(3, q[1] * 2.6 + a * 0.8, 7, seed + 4) * 1.4;
  let c = mix3(TONE.grey, TONE.pale, clamp(0.45 + a * 1.1 + layer * 0.35));
  c = mix3(c, TONE.warm, clamp(warm + b * 1.1 + layer * 0.4 - 0.25));
  c = mix3(c, TONE.rust, smooth(0.12, 0.5, streak) * 0.55 * warm * 2);
  c = mix3(c, TONE.dark, clamp(smooth(0.05, -0.4, streak) * 0.55 + (1 - open) * 0.6));
  const top = smooth(0.25, 0.85, n[1]);
  c = mix3(c, TONE.mint, top * 0.3);
  c = mix3(c, TONE.lichen, clamp(smooth(0.1, 0.42, fbm3(q[0] * 3.1, q[1] * 3.1, q[2] * 3.1, 3, seed + 33)) * lichen * (0.35 + top)));
  c = c.map((v) => v * (0.9 + b * 0.6 + a * 0.3));
  let rough = 0.9;
  const edge = p[1] - tide + a * wetSoft * 0.9 + b * wetSoft * 0.4;
  if (seaside) c = mix3(c, TONE.salt, smooth(tide * 0.9, 0.1, Math.abs(edge - wetSoft * 1.6)) * 0.35);
  const wet = smooth(wetSoft * 0.5, -wetSoft * 0.5, edge);
  c = mix3(c, mix3(TONE.wet, TONE.algae, clamp(0.35 + b * 1.6) * (seaside ? 1 : 0.4)), wet * (seaside ? 0.92 : 0.75));
  rough = lerp(rough, 0.55, wet);
  if (snow > 0) {
    const s = smooth(0.62, 0.86, n[1] + a * 0.25) * smooth(0, 0.35, snow - 0.5 + b + a * 0.6) * (1 - wet) * smooth(tide + wetSoft, tide + wetSoft * 3, p[1]);
    c = mix3(c, TONE.snow, s); rough = lerp(rough, 0.95, s);
  }
  return { color: c, rough };
};

/** 돌덩이들을 합치고 풍화된 표면을 입힌 거리장. blend는 맞닿은 돌 사이를 메우는 폭(m)이다. */
function weather(blocks, { seed, amp: strength, freq = 1, strata = 0.5, dip = [0.1, 0.06], cracks = 0.5, fade = () => 1, blend = 0 }) {
  return (p) => {
    let d = 1e9;
    for (const b of blocks) {
      const e = b.distance(p), h = blend ? Math.max(blend - Math.abs(d - e), 0) / blend : 0;
      d = Math.min(d, e) - h * h * blend * 0.25;
    }
    if (d > strength * 4) return d;
    const amp = strength * fade(p), f = freq, y = p[1] + p[0] * dip[0] + p[2] * dip[1];
    d += fbm3(p[0] * 0.55 * f, p[1] * 0.45 * f, p[2] * 0.55 * f, 3, seed) * amp * 1.5;
    // 가로로 켜켜이 쌓인 층: 층마다 들어가고 나온 정도가 다르다.
    const level = y * 1.15 * f + noise3(p[0] * 0.3 * f, y * 0.2 * f, p[2] * 0.3 * f, seed + 3) * 0.7;
    const cell = Math.floor(level), t = level - cell;
    const step = (i) => noise3(i * 0.73 + 0.31, p[0] * 0.16 * f, p[2] * 0.16 * f, seed + 8);
    d += lerp(step(cell), step(cell + 1), smooth(0.82, 1, t)) * amp * strata * 1.4;
    d += smooth(0.16, 0, Math.min(t, 1 - t)) * amp * strata * 0.55;
    // 세로로 갈라진 틈
    d += smooth(0.86, 1, ridged3(p[0] * 0.42 * f, p[1] * 0.11 * f, p[2] * 0.42 * f, 2, seed + 14)) * amp * cracks * 1.6;
    d += (ridged3(p[0] * 1.5 * f, p[1] * 1.5 * f, p[2] * 1.5 * f, 3, seed + 40) - 0.45) * -amp * 0.4;
    return d;
  };
}

/** (x, z)에서 위에서 내려다본 표면의 높이 */
function surfaceAt(field, x, z, top, bottom = -1) {
  for (let y = top; y > bottom; y -= 0.05) if (field([x, y, z]) < 0) return y;
  return bottom;
}

const TINY = { seed: 1, height: 4.6, lean: [-1.6, 0.4], sway: 0.5, r: 0.13, crown: 0.34, reach: 2.3, limbs: 5, simple: true, puff: 1.3 };
/** 바위틈의 작은 소나무. size는 키(m)이다. */
function tinyPine(seed, size, lean) {
  const tree = growPine({ ...TINY, seed, lean });
  const { kit, leaf } = meshPine(tree, { level: 'tiny' });
  return { kit, leaf, scale: size / 5.1 };
}

async function rock(name, seed, size, triangles, options = {}) {
  const rnd = random(seed), [w, h, l] = size;
  const pieces = options.pieces ?? 3, tilt = [(rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4];
  const blocks = [block(rnd, [0, h * 0.42, 0], [w * 0.42, h * 0.5, l * 0.42], { yaw: rnd() * 3, tilt, cuts: 8, round: w * 0.05, chip: 0.3 })];
  for (let i = 1; i < pieces; i++) {
    const a = rnd() * 6.283, s = lerp(0.42, 0.66, rnd());
    blocks.push(block(rnd, [Math.cos(a) * w * 0.3, h * s * 0.3, Math.sin(a) * l * 0.3], [w * 0.36 * s * 1.4, h * 0.5 * s, l * 0.36 * s * 1.4], { yaw: rnd() * 3, tilt, cuts: 6, round: w * 0.04, chip: 0.3 }));
  }
  const big = Math.max(w, h, l), field = weather(blocks, { seed, amp: big * 0.05, freq: 2.6 / big, strata: 0.62, dip: tilt.map((v) => -v), cracks: 0.22, blend: big * 0.03, ...options.weather });
  const surface = polygonize(field, [-w * 1.4, -h * 0.5, -l * 1.4], [w * 1.4, h * 1.5, l * 1.4], big / 44);
  const kit = await finish(surface, { triangles, crease: 26, look: stoneLook(seed, { scale: big * 0.6, tide: h * 0.12, wetSoft: h * 0.24, lichen: 0.45, warm: 0.36, ...options.look }), field, reach: [big * 0.03, big * 0.09, big * 0.22], ao: { distance: big * 0.8 } });
  // 땅에 묻힐 만큼만 남기고 바닥을 자른다.
  for (let i = 1; i < kit.position.length; i += 3) kit.position[i] = Math.max(kit.position[i], -h * 0.16);
  return { name, kit };
}

/** 촛대바위. 서쪽(해변)에서 보면 z축을 따라 세 바위가 나란히 선다. */
export async function candleRock() {
  const rnd = random(2027), blocks = [], dip = [0.1, -0.12];
  const lean = (y) => [0.03 * y + 0.12 * Math.sin(y * 0.42), 0.045 * y + 0.3 * Math.sin(y * 0.36 + 0.4)];
  const stack = (cx, cz, profile, { crook = () => [0, 0], yaw = 0 }) => {
    for (const [y0, y1, w, l, ox = 0, oz = 0, taper = 0.06] of profile) {
      const t = (y0 + y1) / 2, [bx, bz] = crook(t);
      blocks.push(block(rnd, [cx + ox + bx, t, cz + oz + bz], [w / 2, (y1 - y0) / 2 + 0.12, l / 2], { yaw: yaw + (rnd() - 0.5) * 0.4, tilt: dip, cuts: 6, round: 0.12, chip: 0.17, taper }));
    }
  };
  // [아래, 위, x 두께, z 두께, x 어긋남, z 어긋남, 위로 좁아지는 정도]
  stack(0, 0, [
    [-3, 2.0, 4.6, 5.0, 0, 0, 0.16], [1.4, 5.2, 3.0, 3.1, 0, 0, 0.07], [4.6, 7.6, 2.5, 2.35, 0.05, 0, 0.02], [7.2, 9.6, 2.45, 2.6, 0, 0.1, 0.0], [9.3, 12.4, 2.3, 2.4, 0.05, 0, 0.05], [12.0, 14.6, 1.85, 1.95, 0, 0.03, 0.1], [14.2, 16.6, 1.3, 1.35, 0, 0, 0.24], [15.6, 17.4, 0.72, 0.7, 0.02, 0.06, 0.22],
  ], { crook: lean, yaw: 0.35 });
  // 세로 절리를 따라 기둥에 붙어 있는 조각들
  const slabs = [[0.2, 5.6, -1.75, 0.2], [3.2, 7.9, -1.15, 2.6], [2.0, 6.6, 1.5, 0.9], [6.4, 10.3, 1.25, -0.2], [8.8, 12.9, -1.05, 0.5], [0.6, 4.2, 1.9, -0.6], [10.6, 13.9, 0.95, 0.4], [5.6, 8.8, -1.2, -0.6], [1.0, 3.4, -2.2, -0.9], [12.6, 15.2, -0.6, 0.3], [0.2, 2.9, -0.9, -2.6], [0.4, 3.7, 0.7, -2.3], [0.1, 2.2, 2.4, -1.2], [3.6, 6.2, 0.4, -1.5], [0.2, 2.6, 2.3, 1.2]];
  for (const [y0, y1, side, depth] of slabs) {
    const t = (y0 + y1) / 2, [bx, bz] = lean(t);
    blocks.push(block(rnd, [bx + depth * 0.5 - 0.2, t, bz + side], [0.75, (y1 - y0) / 2, 0.55], { yaw: 0.35 + (rnd() - 0.5) * 0.5, tilt: [dip[0], dip[1] - side * 0.35], cuts: 5, round: 0.1, chip: 0.26, taper: 0.12 }));
  }
  stack(0.9, -6.4, [
    [-3, 1.7, 5.2, 5.2, 0, 0, 0.16], [1.2, 4.3, 3.9, 3.7, 0, 0.2, 0.12], [3.8, 6.7, 2.9, 2.6, 0.1, 0, 0.14], [6.1, 8.2, 1.7, 1.5, 0, -0.1, 0.3], [0.8, 4.9, 1.7, 1.4, -0.7, 2.0, 0.14], [2.6, 5.6, 1.5, 1.2, 0, -1.7, 0.16],
  ], { crook: (y) => [0, -0.05 * y], yaw: 0.1 });
  stack(-0.8, 6.0, [
    [-3, 1.3, 4.8, 4.6, 0, 0, 0.18], [0.9, 3.2, 3.4, 3.2, 0, 0.1, 0.16], [2.7, 4.9, 2.1, 1.9, 0.1, 0.1, 0.3], [0.6, 3.0, 1.6, 1.3, 0.2, -1.8, 0.16],
  ], { crook: (y) => [0, 0.06 * y], yaw: 0.6 });
  // 함께 딛고 선 갯바위
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283 + (rnd() - 0.5) * 0.3, r = lerp(0.45, 1, rnd());
    const x = Math.cos(a) * 6.4 * r, z = Math.sin(a) * 10.4 * r - 0.4, h = lerp(1.9, 0.5, r) + (rnd() - 0.5) * 0.9;
    blocks.push(block(rnd, [x, h / 2 - 1.3, z], [lerp(1.0, 2.1, rnd()), h / 2 + 1.5, lerp(1.0, 2.2, rnd())], { yaw: rnd() * 3, tilt: dip, cuts: 5, round: 0.3, chip: 0.22 }));
  }
  // 양옆 바위에도 갈라진 조각을 붙인다.
  for (const [x, z, y1, w, l] of [[-1.7, -7.6, 2.7, 0.9, 0.8], [-1.4, -5.6, 3.5, 0.7, 0.9], [-1.0, -8.6, 3.3, 1.0, 0.6], [-0.9, -6.6, 4.9, 0.6, 0.8], [-3.0, 5.2, 2.0, 0.9, 0.9], [-2.6, 6.9, 2.5, 0.8, 0.8], [-1.6, 7.8, 1.9, 0.9, 0.9], [-2.0, 5.9, 3.2, 0.6, 0.6], [-3.1, -6.4, 1.8, 0.9, 1.0]]) {
    blocks.push(block(rnd, [x, y1 / 2 - 0.4, z], [w, y1 / 2 + 0.5, l], { yaw: rnd() * 0.8, tilt: dip, cuts: 5, round: 0.1, chip: 0.24, taper: 0.14 }));
  }
  const field = weather(blocks, { seed: 77, amp: 0.24, freq: 0.95, strata: 1.05, dip: [-0.1, 0.12], cracks: 1.5, fade: (p) => lerp(1, 0.5, smooth(10, 15.5, p[1])) });
  const surface = polygonize(field, [-10, -2.6, -13.5], [10, 18.4, 13], 0.15);
  const kit = await finish(surface, { triangles: 4650, crease: 24, floor: -1.9, look: stoneLook(91, { scale: 2.4, tide: 1.0, wetSoft: 0.55, snow: 0.42, lichen: 0.55, warm: 0.5, seaside: true }), field, reach: [0.15, 0.45, 1.3], ao: { distance: 5 } });
  const leaf = new Mesh({ rough: 0.8, pattern: 'leaf' });
  for (const [seed, size, x, z, top, wind] of [[3, 2.3, 0.4, -4.4, 9, [-1.2, 1.4]], [8, 1.7, 0.7, -8.2, 8, [-1.2, -1.3]], [12, 1.5, 0.3, 2.0, 11, [-0.6, 1.8]], [16, 1.5, -0.6, 7.2, 5, [-1.0, 1.4]]]) {
    const pine = tinyPine(seed, size, wind), y = surfaceAt(field, x, z, top) - 0.08;
    kit.append(pine.kit, { move: [x, y, z], scale: pine.scale });
    leaf.append(pine.leaf, { move: [x, y, z], scale: pine.scale });
  }
  return { name: 'candle-rock', kit, leaf };
}

/** 솔숲을 머리에 인 낮고 긴 섬. 긴 쪽이 z축이다. */
export async function islet() {
  const rnd = random(314), blocks = [], dip = [0.16, 0.05];
  const crest = (z) => { const t = (z + 3) / 30; return 7.2 * Math.max(0, 1 - t * t) ** 0.7 + 1.6 * Math.exp(-(((z - 17) / 5) ** 2)) - 1.5 * Math.exp(-(((z - 10) / 3) ** 2)); };
  for (let i = 0; i < 74; i++) {
    const z = lerp(-29, 28, rnd()), side = (rnd() - 0.5) * 2, half = 10.5 * Math.sqrt(Math.max(0.05, 1 - (z / 31) ** 2));
    const h = Math.max(0.5, crest(z) * (1 - Math.abs(side) ** 1.7) + (rnd() - 0.5) * 1.6);
    blocks.push(block(rnd, [side * half * 0.86, h / 2 - 1.4, z], [lerp(1.8, 3.6, rnd()), h / 2 + 1.5, lerp(2.0, 4.6, rnd())], { yaw: (rnd() - 0.5) * 0.7, tilt: dip, cuts: 5, round: 0.5, chip: 0.24 }));
  }
  const rocky = weather(blocks, { seed: 55, amp: 0.5, freq: 0.34, strata: 0.8, dip: [-0.16, -0.05], cracks: 0.7 });
  const field = (p) => Math.min(rocky(p), Math.hypot(p[0] / 7.5, (p[1] + 2.5) / (Math.max(0.4, crest(p[2])) + 1.6), p[2] / 28) * 4 - 4 + fbm3(p[0] * 0.2, p[1] * 0.2, p[2] * 0.2, 3, 4) * 0.8);
  const surface = polygonize(field, [-16, -2.2, -34], [16, 11, 34], 0.44);
  const base = stoneLook(131, { scale: 4, tide: 0.8, wetSoft: 0.6, snow: 0.45, lichen: 0.5, seaside: true });
  const soil = linear('#5d5138'), scrub = linear('#4a4d2e'), straw = linear('#94804f');
  const look = (p, n, open) => {
    const { color, rough } = base(p, n, open);
    const g = smooth(0.55, 0.85, n[1]) * smooth(2.2, 4.2, p[1] + fbm3(p[0] * 0.25, 0, p[2] * 0.25, 2, 8) * 2);
    const plant = mix3(mix3(soil, scrub, clamp(0.5 + noise3(p[0] * 0.5, 1, p[2] * 0.5, 9))), straw, clamp(noise3(p[0] * 0.8, 5, p[2] * 0.8, 19) + 0.2));
    return { color: mix3(color, plant, g * 0.9), rough };
  };
  const kit = await finish(surface, { triangles: 2050, crease: 26, floor: -1.7, look, field, reach: [0.3, 0.9, 2.4], ao: { distance: 8 } });
  const leaf = new Mesh({ rough: 0.8, pattern: 'leaf' });
  const spots = [[-0.5, -17, 4.6], [1.2, -14, 6.2], [-1.6, -12, 5.2], [0.4, -9.4, 7.2], [2.2, -7.2, 5.8], [-1.4, -6, 6.6], [0.6, -3.2, 7.6], [-2.4, -1.2, 5.2], [1.6, 0.4, 6.9], [-0.4, 3, 6.0], [1.4, 5.6, 4.8], [0.2, 16.4, 4.4], [-0.9, 19, 3.6]];
  spots.forEach(([x, z, size], i) => {
    const pine = tinyPine([3, 8, 12, 16, 21][i % 5], size, [[-1.6, 0.4], [-1.2, -1], [-0.8, 1.2], [-1.8, -0.4]][i % 4]), y = surfaceAt(field, x, z, 11) - 0.2;
    kit.append(pine.kit, { move: [x, y, z], ry: i * 0.5 - 1, scale: pine.scale });
    leaf.append(pine.leaf, { move: [x, y, z], ry: i * 0.5 - 1, scale: pine.scale, tint: [lerp(0.8, 1, rnd()), lerp(0.86, 1, rnd()), 0.95] });
  });
  return { name: 'islet', kit, leaf };
}

/** 돌탑에 쓰는 둥글납작한 돌. 바닥이 y = 0이다. */
async function pebble(name, seed, [w, h, l], colors, band = null) {
  const rnd = random(seed), offset = rnd() * 9;
  const field = (p) => {
    const x = Math.abs(p[0]) / (w / 2), y = Math.abs(p[1] - h / 2) / (h / 2), z = Math.abs(p[2]) / (l / 2);
    const r = (Math.hypot(x, z) ** 2.5 + y ** 2.5) ** (1 / 2.5);
    return (r - 1) * h * 0.5 + noise3(p[0] / w * 1.7 + offset, p[1] / h * 0.8, p[2] / l * 1.7, seed) * h * 0.13;
  };
  const surface = polygonize(field, [-w * 0.65, -h * 0.2, -l * 0.65], [w * 0.65, h * 1.2, l * 0.65], w / 26);
  const [a, b] = colors.map(linear);
  const look = (p) => {
    let c = mix3(a, b, clamp(0.5 + fbm3(p[0] * 14, p[1] * 14, p[2] * 14, 3, seed) * 1.4));
    if (band) c = mix3(c, linear(band), smooth(0.24, 0.1, Math.abs(p[0] / w + p[1] / h * 0.4 - 0.25 + noise3(p[2] * 9, 0, 0, seed) * 0.12)));
    return { color: c, rough: 0.62 };
  };
  const kit = await finish(surface, { triangles: 130, crease: 80, look, ao: { distance: w * 0.4, strength: 0.6 } });
  const low = Math.min(...kit.position.filter((_, i) => i % 3 === 1));
  for (let i = 1; i < kit.position.length; i += 3) kit.position[i] -= low;
  return { name, kit };
}

function driftwood() {
  const kit = new Mesh({ rough: 0.88, pattern: 'wood' });
  const pale = linear('#b3a792'), grey = linear('#857a6b'), dark = linear('#554a3e');
  const shade = (p, n) => mix3(mix3(grey, pale, clamp(0.55 + fbm3(p[0] * 3, p[1] * 9, p[2] * 9, 3, 6) * 1.5 + n[1] * 0.25)), dark, smooth(0.05, -0.02, p[1]) * 0.6);
  const log = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return { p: [lerp(-0.95, 0.95, t), 0.105 + Math.sin(t * 3.4) * 0.05 + t * t * 0.09, Math.sin(t * 2.6 + 0.3) * 0.16], r: lerp(0.125, 0.05, t ** 1.2) * (1 + 0.12 * Math.sin(i * 2.4)) }; });
  tube(kit, [{ p: add(log[0].p, [-0.05, 0, -0.012]), r: 0.002 }, { p: add(log[0].p, [-0.03, 0, -0.01]), r: 0.07 }, ...log], 8, shade, { rough: 0.3 });
  tube(kit, [{ p: log[3].p, r: 0.05 }, { p: add(log[3].p, [0.1, 0.17, 0.12]), r: 0.036 }, { p: add(log[3].p, [0.24, 0.3, 0.17]), r: 0.014 }], 5, shade, { rough: 0.3 });
  tube(kit, [{ p: log[6].p, r: 0.036 }, { p: add(log[6].p, [0.13, 0.05, -0.16]), r: 0.022 }, { p: add(log[6].p, [0.2, 0.12, -0.32]), r: 0.009 }], 4, shade, { rough: 0.3 });
  // 물결에 닳은 뿌리 쪽
  for (const [y, z] of [[0.1, 0.13], [0.16, -0.08], [-0.03, -0.14]]) tube(kit, [{ p: log[0].p, r: 0.055 }, { p: add(log[0].p, [-0.12, y * 0.7, z]), r: 0.03 }, { p: add(log[0].p, [-0.2, y * 1.3, z * 1.7]), r: 0.008 }], 4, shade, { rough: 0.3 });
  for (let i = 1; i < kit.position.length; i += 3) kit.position[i] = Math.max(0.0, kit.position[i]);
  return { name: 'driftwood', kit: kit.occlude({ distance: 0.7, floor: 0 }) };
}

export async function buildRocks(small = false) {
  return [
    await rock('rock-a', 12, [1.9, 1.2, 1.5], 340),
    await rock('rock-b', 27, [1.4, 1.5, 1.2], 300, { pieces: 2 }),
    await rock('rock-c', 38, [1.1, 0.55, 0.9], 220, { pieces: 3 }),
    await rock('rock-d', 45, [0.62, 0.42, 0.52], 160, { pieces: 1 }),
    await rock('boulder', 64, [4.2, 3.4, 3.6], 900, { pieces: 5, look: { snow: 0.3, lichen: 0.55 }, weather: { cracks: 0.1 } }),
    ...(small ? [] : [await candleRock(), await islet()]),
    await pebble('stone-1', 1, [0.4, 0.13, 0.32], ['#77736d', '#8f8a82']),
    await pebble('stone-2', 2, [0.33, 0.115, 0.27], ['#55565a', '#6a6a6c'], '#b9b4aa'),
    await pebble('stone-3', 3, [0.28, 0.1, 0.23], ['#a19685', '#bcb09c']),
    await pebble('stone-4', 4, [0.23, 0.085, 0.19], ['#86695a', '#9d8272']),
    await pebble('stone-5', 5, [0.18, 0.075, 0.15], ['#4b4c4d', '#626059']),
    driftwood(),
  ];
}
