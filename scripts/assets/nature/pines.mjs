/** 해송과 소나무. 뼈대(줄기, 가지)와 납작한 구름 모양의 잎 덩어리(pad)를 만든 뒤 가까운 모형, 중간 모형으로 옮긴다. */
import { add, cross, dot, length, Mesh, mixv, mul, sub, turn, unit } from './mesh.mjs';
import { rect } from './atlas.mjs';
import { clamp, fbm3, lerp, linear, mix3, noise3, random, smooth } from './noise.mjs';

const TAU = Math.PI * 2;
const UP = [0, 1, 0];
const polar = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];

/** 나무마다 다른 생김새. crown은 가지가 시작되는 높이의 비율, reach는 가장 긴 가지의 길이(m)이다. */
export const PINES = {
  'pine-a': { seed: 102, height: 9.4, lean: [0.9, 0.35], sway: 0.42, r: 0.165, crown: 0.56, reach: 2.95, limbs: 11 },
  'pine-b': { seed: 108, height: 10.4, lean: [-0.6, 0.9], sway: 0.55, r: 0.18, crown: 0.6, reach: 2.85, limbs: 11 },
  'pine-c': { seed: 103, height: 7.6, lean: [1.7, -0.5], sway: 0.6, r: 0.16, crown: 0.52, reach: 3.0, limbs: 10 },
  'pine-young': { seed: 5, height: 3.3, lean: [0.15, 0.1], sway: 0.1, r: 0.06, crown: 0.2, reach: 1.0, limbs: 11, young: true },
};

const BARK = { low: linear('#54463d'), plate: linear('#7a6656'), red: linear('#9a5b3c'), high: linear('#ae6c47'), limb: linear('#7d5340'), moss: linear('#5d5f48') };

/** 뼈대: 줄기와 가지의 중심선, 잎 덩어리의 자리 */
export function growPine(spec) {
  const rnd = random(spec.seed);
  const { height: H, lean, sway, crown } = spec;
  const p1 = rnd() * TAU, p2 = rnd() * TAU, f1 = lerp(0.9, 1.3, rnd()), f2 = lerp(1.0, 1.5, rnd());
  const top = spec.young ? 0.95 : 0.9;
  const trunkAt = (t) => {
    const k = Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 0.8;
    return [
      lean[0] * t ** 1.4 + sway * k * (Math.sin(TAU * f1 * t + p1) - Math.sin(p1) * (1 - t)) * 0.7,
      H * top * t,
      lean[1] * t ** 1.4 + sway * k * (Math.sin(TAU * f2 * t + p2) - Math.sin(p2) * (1 - t)) * 0.7,
    ];
  };
  const trunkRadius = (t) => spec.r * (1 + 0.42 * Math.exp(-t * H * 4.5)) * lerp(1, 0.3, t ** 1.1);
  const trunk = Array.from({ length: 14 }, (_, i) => { const t = (i / 13) ** 0.92; return { p: trunkAt(t), r: trunkRadius(t), t }; });

  const limbs = [], pads = [];
  const leanAz = Math.atan2(lean[1], lean[0]);
  const grow = (start, az, el, len, r, { segments = 5, droop = 0.32, lift = 0.55, wander = 0.34 }) => {
    const points = [{ p: start, r }];
    let p = start, dir = polar(az, el);
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      az += (rnd() - 0.5) * wander * 2;
      const e = el - droop * Math.sin(Math.PI * Math.min(1, t * 1.25)) + lift * t * t + (rnd() - 0.5) * wander * 0.7;
      dir = polar(az, e);
      p = add(p, dir, len / segments);
      points.push({ p, r: r * lerp(1, 0.3, t) });
    }
    return { points, az, dir };
  };
  const pad = (p, radius, az, tall = 0.4) => pads.push({ c: add(p, UP, radius * 0.12), r: [radius, radius * tall, radius * lerp(0.76, 0.95, rnd())], az });

  let az = rnd() * TAU;
  for (let i = 0; i < spec.limbs; i++) {
    const s = i / (spec.limbs - 1);
    const t = lerp(crown, 0.99, s ** 0.72);
    az += 2.4 + (rnd() - 0.5) * 0.7;
    const wind = 1 + 0.3 * Math.cos(az - leanAz);
    const shape = spec.young ? lerp(1, 0.28, s) : (0.62 + 0.38 * Math.sin(Math.PI * clamp(s * 0.9 + 0.18))) * lerp(1, 0.62, s ** 2);
    const len = spec.reach * shape * wind * lerp(0.82, 1.1, rnd());
    const el = spec.young ? lerp(0.12, 0.7, s) : lerp(-0.02, 0.62, s ** 1.3) + (rnd() - 0.5) * 0.16;
    const r = Math.min(trunkRadius(t) * 0.62, spec.r * lerp(0.42, 0.26, s));
    const main = grow(trunkAt(t), az, el, len, r, spec.young ? { segments: 3, droop: 0.05, lift: 0.4, wander: 0.14 } : {});
    limbs.push({ points: main.points, order: 1 });
    const size = spec.young ? lerp(0.44, 0.26, s) : clamp(0.2 * len + 0.3, 0.55, 0.88) * (spec.puff ?? 1);
    pad(main.points.at(-1).p, size, main.az, spec.young ? 0.6 : 0.4);
    if (spec.young) { if (len > 0.6) pad(main.points[1].p, size * 0.8, main.az, 0.55); continue; }
    const subs = spec.simple ? 1 : len > 2 ? 3 : len > 1.2 ? 2 : 1;
    let side = rnd() < 0.5 ? -1 : 1;
    for (let k = 0; k < subs; k++) {
      const at = [3, 2, 4][k];
      const from = main.points[at];
      side = -side;
      const branch = grow(from.p, main.az + side * lerp(0.65, 1.15, rnd()), 0.12 + rnd() * 0.25, len * lerp(0.34, 0.5, rnd()), from.r * 0.6, { segments: 3, droop: 0.12, lift: 0.4, wander: 0.3 });
      limbs.push({ points: branch.points, order: 2 });
      pad(branch.points.at(-1).p, size * lerp(0.72, 0.95, rnd()), branch.az);
    }
  }
  const tip = trunkAt(1);
  if (spec.young) { pad(add(tip, UP, 0.05), 0.24, 0, 1.1); pad(trunkAt(0.8), 0.3, 1, 0.8); }
  else for (let i = 0; i < (spec.simple ? 2 : 3); i++) {
    const a = (i / 3) * TAU + rnd();
    const b = grow(tip, a, 0.5, spec.reach * lerp(0.26, 0.4, rnd()), trunkRadius(1) * 0.7, { segments: 2, droop: 0.1, lift: 0.1, wander: 0.2 });
    limbs.push({ points: b.points, order: 2 });
    pad(b.points.at(-1).p, lerp(0.7, 0.9, rnd()) * (spec.puff ?? 1), a, 0.44);
  }
  // 줄기에 남은 마른 가지
  const snags = [];
  if (!spec.young) for (let i = 0; i < 4; i++) {
    const t = lerp(0.3, crown - 0.02, rnd());
    snags.push({ points: grow(trunkAt(t), rnd() * TAU, 0.1 + rnd() * 0.3, lerp(0.25, 0.7, rnd()), 0.03, { segments: 2, droop: 0, lift: 0.2, wander: 0.3 }).points, order: 3 });
  }
  const mass = pads.reduce((s, q) => s + q.r[0] ** 2, 0);
  const middle = mul(pads.reduce((s, q) => add(s, q.c, q.r[0] ** 2), [0, 0, 0]), 1 / mass);
  return { spec, trunk, limbs, snags, pads, middle };
}

/** p에서 dir로 갈 때 잎 덩어리를 지나는 두께 */
function depthThrough(pads, p, dir, grow = 1.05) {
  let sum = 0;
  for (const { c, r } of pads) {
    const rx = r[0] * grow, ry = r[1] * grow * 1.1;
    const o = [(p[0] - c[0]) / rx, (p[1] - c[1]) / ry, (p[2] - c[2]) / rx], d = [dir[0] / rx, dir[1] / ry, dir[2] / rx];
    const a = dot(d, d), b = dot(o, d), k = dot(o, o) - 1, q = b * b - a * k;
    if (q <= 0) continue;
    const s = Math.sqrt(q), t1 = (-b + s) / a, t0 = Math.max(0, (-b - s) / a);
    if (t1 > 0) sum += t1 - t0;
  }
  return sum;
}
const SKY = Array.from({ length: 48 }, (_, i) => {
  const y = 1 - ((i + 0.5) / 48) * 1.5, a = i * 2.399963, r = Math.sqrt(Math.max(0, 1 - y * y));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});
/** 잎 덩어리에 가려지는 정도. 1이면 하늘이 다 보인다. */
function crownLight(pads, p, n, density) {
  let sum = 0, total = 0;
  for (const d of SKY) {
    const w = (0.3 + Math.max(0, dot(d, n))) * (0.75 + 0.25 * d[1]);
    sum += w * Math.exp(-density * depthThrough(pads, p, d)); total += w;
  }
  return sum / total;
}

/** 휘어진 관 */
export function tube(mesh, points, sides, shade, { cap = true, rough = 0, start = 0 } = {}) {
  let side = null, prev = null;
  points.forEach(({ p, r }, i) => {
    const dir = unit(sub(points[Math.min(points.length - 1, i + 1)].p, points[Math.max(0, i - 1)].p));
    side = unit(side ? sub(side, mul(dir, dot(side, dir))) : cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : UP));
    const other = cross(dir, side);
    const ring = [];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU + start;
      const n = add(mul(side, Math.cos(a)), other, Math.sin(a));
      const bump = 1 + rough * noise3(n[0] * 1.3 + 9, p[1] * 0.9, n[2] * 1.3, 77);
      const q = add(p, n, r * bump);
      ring.push(mesh.vertex(q, n, shade(q, n, i / (points.length - 1)), 1));
    }
    if (prev) for (let k = 0; k < sides; k++) { const l = (k + 1) % sides; mesh.face(prev[k], prev[l], ring[k], prev[l], ring[l], ring[k]); }
    prev = ring;
    if (i === points.length - 1 && cap) {
      const c = mesh.vertex(add(p, dir, r), dir, shade(p, dir, 1), 1);
      for (let k = 0; k < sides; k++) mesh.face(prev[k], prev[(k + 1) % sides], c);
    }
  });
}

/**
 * 잎 카드 한 장. base에서 dir로 자라고 face 쪽을 바라본다. 양옆을 fold만큼 접고 끝을 curl만큼 늘어뜨린다.
 * columns가 2이면 가운데가 접힌 네 삼각형, 1이면 두 삼각형이다.
 */
function card(mesh, { base, dir, face, w, h, cell, flip, fold = 0, columns = 2, light }) {
  const x = unit(cross(dir, face)), n = unit(cross(x, dir));
  const { u0, v0, u1, v1 } = rect(cell);
  const ids = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i <= columns; i++) {
    const s = (i / columns) * 2 - 1;
    const p = add(add(add(base, x, (s * w) / 2), dir, j * h), n, -Math.abs(s) * fold * w * 0.5);
    const u = (i / columns) * (flip ? -1 : 1) + (flip ? 1 : 0);
    const [normal, color, ao] = light(p, j);
    ids.push(mesh.vertex(p, normal, color, ao, [lerp(u0, u1, u), lerp(v1, v0, j)]));
  }
  for (let i = 0; i < columns; i++) { const a = ids[i], b = ids[i + 1], c = ids[i + columns + 1], d = ids[i + columns + 2]; mesh.face(a, b, c, b, d, c); }
}

/** level: 'near' | 'mid' | 'tiny'. cards는 덩어리 하나에 쓰는 카드의 수이다. */
export function meshPine(tree, { level = 'near', cards = 12 } = {}) {
  const { spec, trunk, limbs, snags, pads, middle } = tree;
  const near = level === 'near', young = spec.young;
  const H = spec.height, density = young ? 1.5 : 0.62;
  const wood = new Mesh({ rough: 0.92, pattern: near ? 'wood' : 'none' }), leaf = new Mesh({ rough: 0.78, pattern: 'leaf' });

  const bark = (order) => (p, n) => {
    const t = p[1] / H;
    const patch = fbm3(p[0] * 4 + n[0] * 2, p[1] * 1.7, p[2] * 4 + n[2] * 2, 3, spec.seed);
    let c = mix3(BARK.low, BARK.plate, clamp(patch * 1.4 + 0.45));
    const red = mix3(BARK.red, BARK.high, clamp(patch + 0.5));
    c = mix3(c, red, smooth(0.16, 0.5, t + patch * 0.16) * (young ? 0.35 : 0.92));
    if (order > 0) c = mix3(red, BARK.limb, order === 1 ? 0.35 : 0.75);
    if (order === 3) c = mix3(BARK.low, BARK.plate, 0.4);
    if (order === 0) c = mix3(c, BARK.moss, clamp(noise3(p[0] * 3, p[1] * 2, p[2] * 3, 3) * 1.5 + n[2] * -0.4) * smooth(0.12, 0.0, t) * 0.6);
    return c.map((v) => v * (0.9 + patch * 0.35));
  };
  const some = (list, count) => (list.length <= count ? list : Array.from({ length: count }, (_, i) => list[Math.round((i * (list.length - 1)) / (count - 1))]));
  if (near) {
    tube(wood, young ? some(trunk, 6) : trunk, young ? 5 : 8, bark(0), { rough: 0.16 });
    for (const { points, order } of limbs) tube(wood, order === 1 ? some(points, young ? 3 : 5) : some(points, 3), order === 1 && !young ? 4 : 3, bark(order), { cap: false });
    for (const { points } of snags) tube(wood, some(points, 2), 3, bark(3), { cap: false });
  } else {
    tube(wood, some(trunk, level === 'mid' ? 6 : 3), level === 'mid' ? 5 : 3, bark(0), { cap: false });
    for (const { points, order } of limbs.slice(0, young ? 6 : 22)) if (order === 1) tube(wood, some(points, level === 'mid' ? 3 : 2), level === 'mid' ? 3 : 2, bark(1), { cap: false });
  }
  for (let i = 0; i < wood.count; i++) {
    const p = wood.point(i), n = wood.normal.slice(i * 3, i * 3 + 3);
    const ground = 0.62 + 0.38 * smooth(0, 0.6, p[1]);
    wood.ao[i] = clamp(crownLight(pads, p, n, density * 0.9) * ground, 0.12, 1);
  }

  const rnd = random(spec.seed * 31 + 5);
  const under = (c, r) => add(c, UP, -r[1] * 0.55);
  for (const { c, r, az } of pads) {
    const tone = [lerp(0.8, 1, rnd()), lerp(0.86, 1, rnd()), lerp(0.72, 0.92, rnd())];
    const light = (cardTone) => (p, j) => {
      const q = sub(p, under(c, r));
      const own = unit([q[0] / r[0] ** 1.4, q[1] / r[1] ** 1.4, q[2] / r[0] ** 1.4]);
      const n = unit(add(mixv(own, unit(sub(p, middle)), 0.3), UP, 0.12));
      const out = length([(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1] / 1.2, (p[2] - c[2]) / r[2]]);
      const inner = lerp(0.55, 1, smooth(0.2, 1.05, out)) * lerp(0.72, 1, smooth(-0.9, 0.5, (p[1] - c[1]) / r[1]));
      const ao = clamp((crownLight(pads, p, n, density) * 1.25) ** 0.9 * inner * (j ? 1 : 0.85), 0.16, 1);
      return [n, tone.map((v, k) => v * cardTone * lerp(0.82, 1, ao) * (k === 0 ? lerp(0.92, 1, ao) : 1)), ao];
    };
    const n = near ? Math.max(4, Math.round(cards * clamp((r[0] / (young ? 0.34 : 0.8)) ** 1.5, 0.7, 1.3))) : level === 'mid' && r[0] > (young ? 0.32 : 0.7) ? 4 : 3;
    const flat = near && n > 8 ? 2 : 1;
    const uprights = near ? Math.max(1, Math.round(n * 0.22)) : n - 1;
    const spin = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const cell = ['needle-a', 'needle-b', 'needle-c'][Math.floor(rnd() * 3)];
      const flip = rnd() < 0.5, cardTone = lerp(0.8, 1, rnd()), columns = near ? 2 : 1;
      if (i < flat) {
        // 아래에서 올려다볼 때 보이는 누운 카드
        const a = az + (rnd() - 0.5) * 1.2 + i * 1.57, w = r[0] * lerp(1.9, 2.2, rnd()), h = w * 0.72;
        const dir = unit([Math.cos(a), (rnd() - 0.5) * 0.24, Math.sin(a)]);
        card(leaf, { base: add(add(c, dir, -h / 2), UP, r[1] * (0.05 - i * 0.35)), dir, face: UP, w, h, cell: 'needle-top', flip, fold: 0.2, columns, light: light(cardTone * 0.92) });
      } else if (i < flat + uprights) {
        const wide = near ? lerp(1.5, 1.85, rnd()) : lerp(2.2, 2.4, rnd());
        const a = spin + (near ? i * 1.9 : (i / uprights) * Math.PI), w = r[0] * wide, h = near ? r[1] * lerp(1.9, 2.4, rnd()) : w * 0.58;
        const off = near ? [(rnd() - 0.5) * r[0] * 0.7, -r[1] * 0.75, (rnd() - 0.5) * r[0] * 0.7] : [0, -h * 0.52, 0];
        card(leaf, { base: add(c, off), dir: unit([(rnd() - 0.5) * 0.4, 1, (rnd() - 0.5) * 0.4]), face: [Math.cos(a), 0, Math.sin(a)], w, h, cell, flip, fold: 0.22, columns, light: light(cardTone) });
      } else {
        const a = spin + ((i - flat - uprights) / (n - flat - uprights)) * TAU + (rnd() - 0.5) * 0.5;
        const el = lerp(0.12, 0.85, rnd());
        const dir = polar(a, el), across = cross(dir, UP);
        const face = turn(unit(cross(unit(across), dir)), dir, (rnd() < 0.5 ? -1 : 1) * lerp(0.35, 1.15, rnd()));
        const h = r[0] * lerp(0.78, 1.0, rnd()), w = h * lerp(1.25, 1.5, rnd());
        const base = add(c, [Math.cos(a) * r[0] * 0.16, -r[1] * lerp(0.45, 0.8, rnd()), Math.sin(a) * r[0] * 0.16]);
        card(leaf, { base, dir, face, w, h, cell, flip, fold: lerp(0.15, 0.4, rnd()), columns, light: light(cardTone) });
      }
    }
  }
  return { kit: wood, leaf };
}

export function buildPines() {
  const models = [], trees = {};
  for (const [name, spec] of Object.entries(PINES)) {
    const tree = growPine(spec);
    trees[name] = tree;
    models.push({ name, ...meshPine(tree, { level: 'near', cards: spec.young ? 17 : 9.3 }) });
    models.push({ name: `${name}-mid`, ...meshPine(tree, { level: 'mid' }) });
  }
  return { models, trees };
}
