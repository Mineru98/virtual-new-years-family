/** 사람마다 다른 머리 모양. 머리 뼈를 원점으로 한다. */
import { cap, lock, mass, skull, spread, wisp } from './hair.mjs';
import { bead, ears } from './face.mjs';
import { ellipsoid, grid, mix, seeded, sweep, V } from './sculpt.mjs';
import { CatmullRomCurve3 } from 'three';

/** 앞(0)에서 얼마나 돌아갔는지. 0..180 */
const turnOf = (theta) => Math.abs((((theta + 180) % 360) + 360) % 360 - 180);

/** 뒷머리와 옆머리만 있고 위는 모자가 덮는 사람에게, 뒤통수를 채워 준다. */
const backShell = (low, options) => cap((t) => (turnOf(t) < 78 ? 62 : mix(62, low, Math.min(1, (turnOf(t) - 78) / 22))), (t, v) => 0.014 - 0.008 * v, { nu: 36, nv: 9, options });

/** 아빠: 옆 가르마를 탄 단정한 짧은 머리 */
export function dadHair() {
  return [
    mass((t) => (turnOf(t) < 60 ? 66 + 10 * Math.sin(((t - 30) * Math.PI) / 120) ** 2 : 82), (t, v) => 0.034 - 0.02 * v * v),
    cap((t) => (turnOf(t) < 60 ? 58 : 58 + (turnOf(t) - 60) * 0.35), (t, v) => 0.018 - 0.012 * v),
    spread(6, (k, i) => lock([[30 - k * 8, 62 - k * 50, 0.012], [6 - k * 30, 50 - k * 34, 0.038 - k * 0.008], [-34 - k * 40, 58 - k * 6, 0.032], [-66 - k * 46, 80 + k * 4, 0.012]], { width: 0.043, thick: 0.022, seed: i, tip: 3 })),
    spread(4, (k, i) => lock([[27 - k * 5, 66 - k * 8, 0.008], [0 - k * 10, 61 - k * 6, 0.03], [-30 - k * 8, 68 - k * 3, 0.025], [-56 - k * 6, 80 - k * 2, 0.007]], { width: 0.03, thick: 0.017, seed: 10 + i })),
    spread(5, (k, i) => lock([[32 + k * 20, 60 - k * 42, 0.012], [46 + k * 40, 62 - k * 10, 0.026], [62 + k * 60, 82, 0.012]], { width: 0.037, thick: 0.016, seed: 20 + i })),
    spread(9, (k, i) => lock([[100 + k * 165, 18, 0.016], [104 + k * 156, 52, 0.028], [106 + k * 150, 86 + (i % 2) * 6, 0.01]], { width: 0.043, thick: 0.018, seed: 30 + i })),
  ];
}

/** 삼촌: 앞으로 내린 부스스한 머리. 정수리에 몇 가닥이 뻗쳐 있다. */
export function uncleHair() {
  const random = seeded(31);
  const pieces = [mass((t) => (turnOf(t) < 66 ? 82 + 5 * Math.sin(t * 0.21) : 98), (t, v) => 0.052 - 0.028 * v * v + 0.006 * Math.sin(t * 0.17 + v * 9)), cap((t) => (turnOf(t) < 60 ? 62 : 62 + (turnOf(t) - 60) * 0.3), (t, v) => 0.032 - 0.02 * v)];
  const rows = [[6, 9, 0, 44], [30, 13, 12, 40], [48, 17, 4, 0]];
  rows.forEach(([psi, count, shift, reach], row) => {
    for (let i = 0; i < count; i++) {
      const theta = shift + (i / count) * 360 + random.range(-6, 6), front = turnOf(theta) < 70;
      const bend = ((i + row) % 2 ? 1 : -1) * random.range(5, 13) + (front ? 7 : 0), high = 0.034 + random() * 0.012;
      const end = row === 2 ? (front ? 81 + random.range(-5, 7) : turnOf(theta) < 105 ? 88 : 100 + random.range(-4, 8)) : psi + reach + random.range(-3, 6);
      pieces.push(lock([[theta, psi, 0.014], [theta + bend, mix(psi, end, 0.36), high + 0.008], [theta + bend * 0.7, mix(psi, end, 0.72), high], [theta - bend * 0.8, end, row === 2 ? 0.014 : high * 0.8]], { width: random.range(0.036, 0.046), thick: 0.02, root: 0.55, tip: 2.6, steps: 9, sides: 7, seed: row * 40 + i }));
    }
  });
  // 뒷머리의 윗부분을 덮는 짧은 가닥
  pieces.push(spread(9, (k, i) => lock([[104 + k * 152, 52, 0.016], [108 + k * 146 + (i % 2 ? 5 : -5), 74, 0.03], [104 + k * 152, 100 + (i % 2) * 8, 0.01]], { width: 0.044, thick: 0.018, seed: 160 + i, tip: 2.6 })));
  [[20, 0.075], [150, 0.082], [265, 0.066]].forEach(([theta, up], i) => pieces.push(lock([[theta, 6, 0.024], [theta, 12, up * 0.7], [theta + 14, 24, up], [theta + 26, 36, up * 0.86]], { width: 0.02, thick: 0.013, seed: 130 + i, tip: 2, steps: 7, sides: 6 })));
  return pieces;
}

/** 할머니: 가운데 가르마를 타서 빗어 올리고, 비녀를 꽂아 쪽을 졌다. */
export function grandmaHair(body) {
  const knot = V(0, 0.392, -0.118);
  const edge = (t) => { const f = turnOf(t); return f < 58 ? 61 : f < 76 ? 61 + (f - 58) : Math.min(150, 79 + (f - 76) * 4.4); };
  const pieces = [mass((t) => Math.max(edge(t), turnOf(t) > 60 && turnOf(t) < 80 ? 84 : 0), (t, v) => 0.03 - 0.016 * v), cap(edge, (t, v) => 0.017 - 0.011 * v, { nu: 40, nv: 10 })];
  for (const side of [1, -1]) {
    // 이마에서 옆으로 흘러 귀 위를 지나 쪽으로 모인다.
    pieces.push(spread(5, (k, i) => lock([[side * (1 + k * 2), 62 - k * 38, 0.008], [side * (32 - k * 4), 59 - k * 31, 0.022 + 0.004 * (1 - k)], [side * (76 + k * 26), 70 - k * 36, 0.02], [side * (132 + k * 20), 54 - k * 20, 0.02], [side * 170, 36, 0.016]], { width: 0.034, thick: 0.013, root: 0.5, tip: 8, steps: 10, sides: 6, seed: i + (side > 0 ? 0 : 9) })));
    // 목덜미에서 빗어 올린 머리
    pieces.push(spread(5, (k, i) => lock([[side * (98 + k * 74), 96 + k * 44, 0.006], [side * (108 + k * 64), 78 + k * 26, 0.021], [side * (134 + k * 40), 56 + k * 8, 0.023], [side * 172, 36, 0.014]], { width: 0.036, thick: 0.012, root: 0.4, tip: 8, steps: 8, sides: 6, seed: 20 + i + (side > 0 ? 0 : 9) })));
  }
  pieces.push(ellipsoid({ dye: 'hair', patch: 'hair', bone: 'head', soft: 0.6 }, knot, V(0.074, 0.062, 0.07), 14, 8, [4, 1]));
  // 쪽을 감아 도는 가닥
  for (let i = 0; i < 6; i++) {
    const start = (i / 6) * Math.PI * 2;
    const way = Array.from({ length: 7 }, (_, j) => { const t = j / 6, a = start + t * 2.3, b = mix(1.75, 0.3, t); return knot.clone().add(V(Math.cos(a) * Math.sin(b) * 0.072, Math.cos(b) * 0.06, Math.sin(a) * Math.sin(b) * 0.068)); });
    pieces.push(sweep({ dye: 'hair', patch: 'hair', bone: 'head', keepAt: 1 }, way, 8, 7, (t) => { const s = Math.pow(Math.sin(Math.PI * mix(0.16, 0.96, t)), 0.6); return [0.03 * s, 0.016 * s]; }, (p) => p.clone().sub(knot).normalize(), { flat: 0.3, uv: (u, v) => [0.1 + 0.13 * i + 0.24 * Math.abs(u * 2 - 1), v] }));
  }
  const pin = { dye: 'metal', gloss: 0.72, bone: 'head', soft: 0.3 };
  pieces.push(sweep(pin, [V(-0.128, 0.386, -0.112), V(0, 0.398, -0.116), V(0.132, 0.41, -0.112)], 6, 7, (t) => { const r = mix(0.0052, 0.0072, t); return [r, r]; }, () => V(0, 1, 0)));
  pieces.push(ellipsoid({ dye: 'accent', gloss: 0.75, bone: 'head' }, V(0.146, 0.411, -0.112), V(0.017, 0.014, 0.014), 10, 7));
  pieces.push(ears(body, 0.94), bead({ dye: 'metal' }, V(0.236, 0.118, 0.006), 0.0085), bead({ dye: 'metal' }, V(-0.236, 0.118, 0.006), 0.0085));
  // 귀 앞으로 흘러내린 잔머리
  for (const side of [1, -1]) pieces.push(wisp([[side * 74, 74, 0.02], [side * 77, 90, 0.017], [side * 74, 108, 0.012]], 0.017, { card: side > 0 ? 1 : 2, steps: 4 }));
  return pieces;
}

/** 아래로 늘어진 가닥이 지나는 점. theta 방향으로 r만큼 떨어진 높이 y */
const hang = (theta, r, y, z = 0) => { const a = (theta * Math.PI) / 180; return V(Math.sin(a) * r, y, Math.cos(a) * r * 0.95 - 0.006 + z); };

/** 엄마: 턱 길이에서 안으로 말린 단발 */
export function momHair() {
  const pieces = [cap((t) => (turnOf(t) < 66 ? 60 : Math.min(148, 60 + (turnOf(t) - 66) * 3.2)), (t, v) => 0.016 - 0.004 * v, { nu: 40, nv: 10 })];
  const random = seeded(12);
  // 멀리서 보이는 단발 한 덩어리
  pieces.push(grid({ dye: 'hair', patch: 'hair', bone: 'head', far: true, shade: 0.86 }, 18, 6, (u, v) => { const theta = 58 + 244 * u; return v < 0.35 ? skull(theta, mix(36, 72, v / 0.35), 0.036) : hang(theta, mix(0.276, 0.262, v), mix(0.21, -0.035, (v - 0.35) / 0.65)); }, { repeat: [4, 1] }));
  pieces.push(cap((t) => (t > 180 ? 84 - (t - 270) * 0.16 : 70), (t, v) => 0.024 - 0.014 * v, { nu: 14, nv: 4, options: { far: true, keepAt: 2 } }));
  for (let layer = 0; layer < 2; layer++) {
    const count = layer ? 13 : 16;
    for (let i = 0; i < count; i++) {
      const k = (i + (layer ? 0.5 : 0) + random.range(-0.2, 0.2)) / (count - (layer ? 0 : 1)), theta = 63 + k * 234, side = Math.abs(k - 0.5) * 2;
      const low = mix(-0.05, -0.02, side) + random.range(-0.008, 0.01), out = layer * 0.012 + random.range(-0.004, 0.006), turn = (k - 0.5) * 10 + random.range(-4, 4);
      pieces.push(lock([skull(theta - turn * 0.6, 36, 0.016 + out), skull(theta, 66, 0.028 + out), hang(theta, 0.258 + out, 0.13), hang(theta + turn * 0.3, 0.274 + out, 0.055), hang(theta - turn * 0.4, 0.262 + out, low + 0.03), hang(theta - turn, 0.206 + out, low - 0.004)], { width: random.range(0.036, 0.056), thick: 0.016, root: 0.6, tip: 5, steps: 10, sides: 7, seed: i + layer * 20 }));
    }
  }
  // 옆으로 넘긴 앞머리
  pieces.push(spread(5, (k, i) => lock([[34 - k * 4, 58 - k * 6, 0.012], [4 - k * 8, 62 - k * 5, 0.026], [-30 - k * 7, 73 - k * 3, 0.026], [-57 - k * 4, 92 - k * 2, 0.012]], { width: 0.028, thick: 0.013, seed: 50 + i, tip: 3 })));
  pieces.push(spread(3, (k, i) => lock([[36 + k * 8, 58, 0.01], [50 + k * 6, 70, 0.024], [62 + k * 3, 92 + k * 6, 0.018], [66, 112, 0.014]], { width: 0.024, thick: 0.012, seed: 60 + i, tip: 3 })));
  return pieces;
}

/** 이모: 높이 묶은 긴 머리와 가벼운 앞머리 */
export function auntHair() {
  const knot = V(0, 0.322, -0.176);
  const edge = (t) => { const f = turnOf(t); return f < 60 ? 60 : f < 76 ? 60 + (f - 60) * 1.2 : Math.min(150, 79 + (f - 76) * 4.4); };
  const pieces = [mass((t) => (turnOf(t) < 40 ? 88 : edge(t)), (t, v) => 0.036 - 0.02 * v), cap(edge, (t, v) => 0.017 - 0.011 * v, { nu: 40, nv: 10 })];
  for (const side of [1, -1]) {
    pieces.push(spread(6, (k, i) => lock([[side * (4 + k * 60), 40 + k * 26, 0.012], [side * (50 + k * 44), 40 + k * 30, 0.025], [side * (118 + k * 20), 46 + k * 24, 0.026], [side * 172, 46, 0.02]], { width: 0.036, thick: 0.013, root: 0.5, tip: 8, steps: 8, sides: 6, seed: i + (side > 0 ? 0 : 9) })));
    pieces.push(spread(5, (k, i) => lock([[side * (98 + k * 74), 98 + k * 44, 0.006], [side * (110 + k * 62), 84 + k * 26, 0.02], [side * 173, 52, 0.02]], { width: 0.037, thick: 0.012, root: 0.4, tip: 8, steps: 7, sides: 6, seed: 20 + i + (side > 0 ? 0 : 9) })));
    // 얼굴 옆으로 내려온 머리
    pieces.push(lock([[side * 52, 58, 0.012], [side * 64, 76, 0.024], [side * 71, 104, 0.02], [side * 68, 132, 0.022]], { width: 0.024, thick: 0.011, seed: 40, tip: 2.4 }));
  }
  // 정수리에서 뒤로 빗어 넘긴 머리
  pieces.push(spread(5, (k, i) => lock([[-34 + k * 68, 56, 0.01], [-30 + k * 60, 26, 0.03], [180 - (-26 + k * 52), 26, 0.026], [180 - (-8 + k * 16), 42, 0.016]], { width: 0.043, thick: 0.017, root: 0.7, tip: 8, steps: 9, sides: 6, seed: 90 + i })));
  // 시스루 앞머리
  [[-34, 0, 0.034], [-17, 2, 0.036], [0, 1, 0.036], [17, 3, 0.036], [33, 0, 0.034]].forEach(([theta, card, width], i) => pieces.push(wisp([[theta * 0.7, 44, 0.02], [theta * 0.95, 64, 0.022], [theta * 1.12, 86 + (i % 2) * 5, 0.016]], width, { card, steps: 5, options: { shade: 0.96 } })));
  // 묶은 머리. 뒷머리 뼈를 따라 흔들린다.
  const tail = (p) => { const t = Math.min(1, Math.max(0, (0.3 - p.y) / 0.42)); return t < 0.35 ? [['head', 1 - t / 0.35], ['hair-back-1', t / 0.35]] : [['hair-back-1', 1 - (t - 0.35) / 0.65], ['hair-back-2', (t - 0.35) / 0.65]]; };
  pieces.push(lock([knot.clone(), V(0, 0.36, -0.243), V(0, 0.262, -0.312), V(0, 0.1, -0.322), V(0, -0.05, -0.304), V(0, -0.125, -0.322)], { width: 0.098, thick: 0.066, root: 0.6, tip: 4, steps: 8, sides: 6, options: { bone: tail, far: true, keepAt: 2 } }));
  pieces.push(spread(8, (k, i) => {
    const a = k * Math.PI * 2 * 0.875, x = Math.cos(a) * 0.05, d = Math.sin(a) * 0.036;
    return lock([knot.clone().add(V(x * 0.4, 0.004 + d * 0.3, 0.012)), V(x * 0.9, 0.36 + d * 0.4, -0.243 - d * 0.5), V(x * 1.35, 0.262, -0.312 - d), V(x * 1.45, 0.1, -0.322 - d), V(x * 1.2, -0.05 + d, -0.304 - d * 0.6), V(x * 0.7, -0.135 + Math.abs(x) * 0.8, -0.322)], { width: 0.041, thick: 0.03, root: 0.6, tip: 3.4, steps: 11, sides: 7, seed: 70 + i, options: { bone: tail } });
  }));
  pieces.push(sweep({ dye: 'accent', patch: 'mitten', bone: 'head' }, new CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2, r = 0.04 + 0.004 * (i % 2); return knot.clone().add(V(Math.cos(a) * r, Math.sin(a) * r * 0.8 + 0.012, -0.026 - Math.sin(a) * 0.026)); }), true), 28, 7, (t) => { const r = 0.018 + 0.004 * Math.sin(t * Math.PI * 14); return [r, r]; }, () => V(0, 0, 1), { closed: true, repeat: [1, 4] }));
  return pieces;
}

/** 딸: 낮게 묶은 양갈래와 동그란 머리끈. 머리 위는 모자가 덮는다. */
export function daughterHair() {
  const pieces = [backShell(148, { keepAt: 2 })];
  for (const side of [1, -1]) {
    const bones = (p) => { const t = Math.min(1, Math.max(0, (0.1 - p.y) / 0.24)); return t < 0.4 ? [['head', 1 - t / 0.4], [side > 0 ? 'hair-l-1' : 'hair-r-1', t / 0.4]] : [[side > 0 ? 'hair-l-1' : 'hair-r-1', 1 - (t - 0.4) / 0.6], [side > 0 ? 'hair-l-2' : 'hair-r-2', (t - 0.4) / 0.6]]; };
    const knot = V(side * 0.236, 0.072, -0.03);
    // 뒤에서 묶는 곳으로 모이는 머리
    pieces.push(spread(5, (k, i) => lock([[side * (172 - k * 84), 78 + k * 4, 0.008], [side * (150 - k * 50), 100 + k * 2, 0.018], [side * 103, 118, 0.02]], { width: 0.034, thick: 0.013, root: 0.6, tip: 8, steps: 7, sides: 6, seed: i + (side > 0 ? 0 : 7) })));
    pieces.push(lock([knot.clone(), knot.clone().add(V(side * 0.03, -0.03, 0.012)), knot.clone().add(V(side * 0.046, -0.1, 0.034)), knot.clone().add(V(side * 0.03, -0.17, 0.06))], { width: 0.062, thick: 0.05, root: 0.6, tip: 3, steps: 6, sides: 6, options: { bone: bones, far: true, keepAt: 2 } }));
    pieces.push(spread(6, (k, i) => {
      const a = k * Math.PI * 2 * 0.833, x = Math.cos(a), z = Math.sin(a);
      return lock([knot.clone().add(V(x * 0.012, 0.005, z * 0.012)), knot.clone().add(V(side * 0.03 + x * 0.03, -0.03, z * 0.03 + 0.012)), knot.clone().add(V(side * 0.046 + x * 0.036, -0.1, z * 0.034 + 0.034)), knot.clone().add(V(side * 0.03 + x * 0.016, -0.175 + (i % 2) * 0.012, z * 0.014 + 0.06))], { width: 0.031, thick: 0.024, root: 0.6, tip: 2.6, steps: 8, sides: 6, seed: 30 + i, options: { bone: bones } });
    }));
    pieces.push(ellipsoid({ dye: 'accent', gloss: 0.62, bone: 'head' }, knot.clone().add(V(side * 0.02, 0.004, 0.026)), V(0.024, 0.024, 0.024), 10, 8));
    pieces.push(ellipsoid({ dye: 'accent', gloss: 0.62, bone: 'head' }, knot.clone().add(V(side * 0.022, -0.004, -0.022)), V(0.021, 0.021, 0.021), 10, 8));
  }
  return pieces;
}
