/**
 * public/models/bridge.glb를 만든다. 사용법: node assets-src/3d-builds/bridge/generator/build.mjs
 * 3D Builds 부품(built.json.gz, kit.json)에, 멀리서 볼 때 쓰는 가벼운 모습(tower-far, deck-far)을 같은 치수로 더한다.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { buildCad } from '../../../../scripts/assets/cad.mjs';
import { Part, PATTERN } from '../../../../scripts/assets/kit.mjs';

const STEEL = '#e3e8eb', DECK_STEEL = '#dfe4e8', CONCRETE = '#aeaca4', RUBBER = '#2b2d31';

/** 볼록한 평면 다각형을 부채꼴로 나눈다. 점은 바깥에서 볼 때 시계 반대 방향이다. */
class Sheet {
  constructor() { this.p = []; this.n = []; }
  poly(points, normal = null) {
    const [a, b, c] = points;
    const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    const flat = normal ?? n.map((w) => w / l);
    for (let i = 1; i < points.length - 1; i++) for (const q of [points[0], points[i], points[i + 1]]) { this.p.push(...q); this.n.push(...flat); }
    return this;
  }
  get geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3));
    return g;
  }
}
const steel = { color: DECK_STEEL, rough: 0.45, metal: 0.05, pattern: PATTERN.paint };

function deckFar() {
  const part = new Part('deck-far', [600, 10, 0]), h = 5.75, X = 600, Y = 10;
  const at = (x, y, z) => [X + x, Y + y, z];
  /** z 방향으로 뻗은 띠. (x0, y0)에서 (x1, y1)로 갈 때 오른쪽이 바깥이다. */
  const strip = (x0, y0, x1, y1) => new Sheet().poly([at(x0, y0, h), at(x0, y0, -h), at(x1, y1, -h), at(x1, y1, h)]).geometry;
  part.add(strip(3.5, -0.14, -3.5, -0.14), { color: '#4a4c51', rough: 0.9, pattern: PATTERN.none });
  for (const s of [1, -1]) {
    const band = (x0, y0, x1, y1) => (s > 0 ? strip(x0, y0, x1, y1) : strip(-x1, y1, -x0, y0));
    part.add(band(5.42, 0.05, 3.5, 0.05), { color: '#b9b8b2', rough: 0.88, pattern: PATTERN.none });
    part.add(band(5.71, -0.95, 5.42, 0.05), steel);
    part.add(band(5.71, -4.85, 5.71, -4.35), steel);
  }
  part.add(strip(-5.71, -0.95, 5.71, -0.95), { color: '#7b7a78', rough: 0.9, pattern: PATTERN.none });
  part.add(strip(-5.71, -4.85, 5.71, -4.85), { color: '#7b7a78', rough: 0.9, pattern: PATTERN.none });
  part.add(strip(5.71, -4.35, -5.71, -4.35), { color: '#8f9092', rough: 0.9 });
  // 사재는 바깥면과 안쪽 면만 있다
  const half = 0.17 / Math.sin(Math.atan2(3.925, 2.875));
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
    const down = i % 2 === 0, z0 = -h + (i * h) / 2, z1 = z0 + h / 2;
    const [ya, yb] = down ? [-0.9, -4.4] : [-4.4, -0.9];
    const outer = [at(s * 5.6, ya, z0 - half), at(s * 5.6, ya, z0 + half), at(s * 5.6, yb, z1 + half), at(s * 5.6, yb, z1 - half)];
    const inner = outer.map(([x, y, z]) => [x - s * 0.2, y, z]);
    const flip = (down ? 1 : -1) * s > 0;
    part.add(new Sheet().poly(flip ? outer.slice().reverse() : outer, [s, 0, 0]).poly(flip ? inner : inner.slice().reverse(), [-s, 0, 0]).geometry, steel);
  }
  return part;
}

/** 기둥의 단면 [높이, 가운데 x, x 반폭, z 반폭]. tower_leg.part의 값과 같다. */
const LEG = [[3.4, 8.62, 1.8, 3.3], [10, 8.22, 1.56, 2.62], [20, 7.74, 1.36, 2.1], [37, 7.04, 1.2, 1.78], [59.6, 6.3, 1.06, 1.52]];

function towerFar() {
  const part = new Part('tower-far', [700, 0, 0]), X = 700;
  const paint = { color: STEEL, rough: 0.42, metal: 0.05, pattern: PATTERN.paint };
  for (const s of [1, -1]) {
    const ring = ([y, c, hx, hz]) => { const k = hx * 0.24; return [[c + hx, hz - k], [c + hx, k - hz], [c + hx - k, -hz], [c - hx + k, -hz], [c - hx, k - hz], [c - hx, hz - k], [c - hx + k, hz], [c + hx - k, hz]].map(([x, z]) => [X + s * x, y, z]); };
    const rings = LEG.map(ring);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 8; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % 8], c = rings[i + 1][(k + 1) % 8], d = rings[i + 1][k];
      part.add(new Sheet().poly(s > 0 ? [a, b, c, d] : [b, a, d, c]).geometry, paint);
    }
    // 빛 홈
    for (let i = 0; i < 2; i++) {
      const [lo, hi] = i ? [LEG[3], [57.2, 6.38, 1.07, 1.545]] : [[24, 7.57, 1.32, 2], LEG[3]];
      const out = (y, c, hx, w) => [w, -w].map((z) => [X + s * (c + hx + 0.03), y, z]);
      const [a, b] = out(lo[0], lo[1], lo[2], 0.3), [d, c] = out(hi[0], hi[1], hi[2], 0.27);
      const light = { color: '#f4f8ff', rough: 0.3, metal: 1, emissive: 0.6 };
      part.add(new Sheet().poly(s > 0 ? [a, b, c, d] : [b, a, d, c]).geometry, light);
      for (const f of [1, -1]) {
        const face = (y, c2, hz) => [0.2, -0.2].map((w) => [X + s * c2 + w, y, f * (hz + 0.03)]);
        const [p, q] = face(lo[0], lo[1], lo[3]), [r, t] = face(hi[0], hi[1], hi[3]);
        part.add(new Sheet().poly(f > 0 ? [q, p, r, t] : [p, q, t, r]).geometry, light);
      }
    }
    // 새들
    const side = [[1.75, 59.5], [1.75, 60.3], [1.1, 61.3], [0, 61.8], [-1.1, 61.3], [-1.75, 60.3], [-1.75, 59.5]];
    const saddle = new Sheet();
    for (const f of [1, -1]) saddle.poly((f > 0 ? side.slice().reverse() : side).map(([z, y]) => [X + s * 6.3 + f * 0.75, y, z]), [f, 0, 0]);
    for (let k = 0; k < side.length - 1; k++) { const [[z0, y0], [z1, y1]] = [side[k], side[k + 1]], x = X + s * 6.3; saddle.poly([[x + 0.75, y0, z0], [x + 0.75, y1, z1], [x - 0.75, y1, z1], [x - 0.75, y0, z0]]); }
    part.add(saddle.geometry, { ...paint, color: '#d3dadf' });
  }
  /** 모서리를 크게 둥글린 가로보. [위쪽 높이, 가운데 아래쪽 높이, 헌치의 아래쪽 높이, 안쪽 반폭, 깊이의 절반] */
  for (const [top, mid, low, inner, deep] of [[14.5, 12.1, 9, 6.7, 1.5], [36.4, 33.3, 29.6, 6.2, 1.1], [58.7, 55.1, 51.2, 5.4, 0.95]]) {
    const r = (mid - low) * 0.95, c = 0.3 * r;
    const under = [[-inner - 0.4, low], [-inner, low], [-inner + c, low + r - c], [-inner + r, mid], [inner - r, mid], [inner - c, low + r - c], [inner, low], [inner + 0.4, low]];
    const face = new Sheet();
    for (const f of [1, -1]) for (let k = 0; k < under.length - 1; k++) {
      const [[x0, y0], [x1, y1]] = [under[k], under[k + 1]];
      if (k !== 0 && k !== under.length - 2) face.poly((f > 0 ? [[x0, y0], [x1, y1], [x1, top], [x0, top]] : [[x1, y1], [x0, y0], [x0, top], [x1, top]]).map(([x, y]) => [X + x, y, f * deep]), [0, 0, f]);
      if (f > 0 && k !== 0 && k !== under.length - 2) face.poly([[x0, y0, -deep], [x1, y1, -deep], [x1, y1, deep], [x0, y0, deep]].map(([x, y, z]) => [X + x, y, z]));
    }
    face.poly([[-inner, top, deep], [inner, top, deep], [inner, top, -deep], [-inner, top, -deep]].map(([x, y, z]) => [X + x, y, z]));
    part.add(face.geometry, paint);
  }
  // 교각. 물 위로 나온 부분만 있다
  const plan = (grow) => Array.from({ length: 10 }, (_, i) => { const right = i < 5, a = -Math.PI / 2 + ((i % 5) * Math.PI) / 4 + (right ? 0 : Math.PI), r = 6.2 + grow; return [X + (right ? 7.3 : -7.3) + Math.cos(a) * r, Math.sin(a) * r]; });
  const wall = (g0, y0, g1, y1, look) => {
    const a = plan(g0), b = plan(g1), sheet = new Sheet();
    for (let i = 0; i < 10; i++) { const j = (i + 1) % 10; sheet.poly([[a[j][0], y0, a[j][1]], [a[i][0], y0, a[i][1]], [b[i][0], y1, b[i][1]], [b[j][0], y1, b[j][1]]]); }
    part.add(sheet.geometry, look);
  };
  const concrete = { color: CONCRETE, rough: 0.9, pattern: PATTERN.none };
  wall(0, -1.5, 0, 0.2, concrete);
  wall(0.35, 0.2, 0.35, 1.6, { color: RUBBER, rough: 0.85, pattern: PATTERN.none });
  wall(-0.05, 1.6, -1.1, 3.1, concrete);
  part.add(new Sheet().poly(plan(-1.1).map(([x, z]) => [x, 3.1, z]).reverse()).geometry, concrete);
  return part;
}

/** 물속 깊은 곳은 보이지 않고, 물에 비친 모습을 그릴 때 방해만 된다. 수면 바로 아래까지만 남긴다. */
function trimUnderWater(part) {
  for (const list of part.groups.values()) for (const { position } of list) for (let i = 1; i < position.length; i += 3) position[i] = Math.max(position[i], -1.6);
}

await buildCad('bridge', 'kit.json', (parts) => {
  parts.filter(({ name }) => name === 'tower' || name === 'anchor').forEach(trimUnderWater);
  parts.push(deckFar(), towerFar());
});
