/** 캐릭터의 머리 모양과 소품을 빚는 도구. 좌표는 서 있는 자세의 미터 단위이다. */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, MathUtils, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export const V = (x, y, z) => new Vector3(x, y, z);
export const { clamp, lerp, smoothstep, degToRad: rad } = MathUtils;
export const mix = (a, b, t) => a + (b - a) * t;

/** 되풀이해도 같은 모양이 나오는 난수 */
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (a, b) => a + (b - a) * next();
  return next;
}

/** 텍스처의 네모 칸 [x0, y0, x1, y1](px)과 평균 밝기의 제곱근(0..255). textures.mjs로 풀어서 재었다. */
export const patches = {
  a: {
    sweater: [[345, 210, 585, 535], 62], scarf: [[616, 745, 804, 1018], 89], mitten: [[345, 550, 555, 725], 89], hat: [[812, 725, 1014, 1005], 113], hair: [[853, 246, 1007, 368], 38], card: [[0, 122, 233, 297], 37],
    suede: [[880, 430, 1010, 530], 92], wool: [[880, 560, 1008, 665], 239], twill: [[618, 520, 746, 700], 46], rib: [[596, 112, 926, 214], 62], leather: [[596, 290, 700, 420], 70], tuft: [[238, 304, 310, 380], 240], skin: [[480, 745, 560, 775], 202],
  },
  b: {
    felt: [[206, 752, 392, 1016], 89], fur: [[6, 335, 162, 436], 233], hat: [[280, 395, 478, 725], 211], hair: [[406, 772, 556, 1000], 50], card: [[562, 666, 795, 1022], 49], mitten: [[548, 484, 755, 656], 62],
    scarf: [[6, 745, 190, 1018], 62], cord: [[884, 832, 1004, 1018], 48], leather: [[553, 340, 640, 470], 92], wood: [[4, 288, 76, 324], 212], skin: [[60, 460, 200, 500], 201], tuft: [[170, 290, 240, 364], 89],
  },
};

const FLAG = { band: 16, cut: 32, skin: 64, solid: 128 };

/**
 * 한 가지 재질로 된 조각. 여러 개를 모아 한 사람의 물건이 된다.
 * keepAt은 이 조각을 그리는 마지막 단계(0 가까이..2 멀리), far는 가장 먼 단계에서만 그린다는 뜻이다.
 * soft는 줄일 때 허용하는 오차의 배율(작은 것일수록 작게), floor는 그늘이 이보다 어두워지지 않게 하는 값이다.
 */
export class Piece {
  points = [];
  uvs = [];
  tris = [];
  shades = null;
  constructor({ dye, patch = null, mean, gloss = 0, cut = false, skin = false, band = false, keep = false, bone = 'head', shade = 1, crease = 180, keepAt = 2, soft = 1, far = false, floor = 0 }) {
    Object.assign(this, { dye, patch, mean, gloss, cut, skin, band, keep, bone, shade, crease, keepAt, soft, far, floor });
  }
  get flags() {
    return (this.band ? FLAG.band : 0) + (this.cut ? FLAG.cut : 0) + (this.skin ? FLAG.skin : 0) + (this.patch ? 0 : FLAG.solid);
  }
  add(point, u = 0.5, v = 0.5) {
    this.points.push(point);
    this.uvs.push([u, v]);
    return this.points.length - 1;
  }
  quad(a, b, c, d) {
    this.tris.push([a, b, c], [a, c, d]);
  }
  move(fn) {
    this.points = this.points.map((p) => fn(p.clone()));
    return this;
  }
  flip() {
    this.tris = this.tris.map(([a, b, c]) => [a, c, b]);
    return this;
  }
  copy(fn = (p) => p, options = {}) {
    const other = Object.assign(new Piece({}), this, options);
    other.points = this.points.map((p) => fn(p.clone()));
    other.uvs = this.uvs.map((uv) => [...uv]);
    other.tris = this.tris.map((t) => [...t]);
    return other;
  }
  /** x를 뒤집은 짝. 뼈의 왼쪽과 오른쪽도 바꾼다. */
  mirror() {
    const swap = (name) => (typeof name === 'string' ? name.replace(/-l(-|$)/, '-@$1').replace(/-r(-|$)/, '-l$1').replace(/-@/, '-r') : name);
    const bone = typeof this.bone === 'function' ? ((of) => (p) => of(V(-p.x, p.y, p.z)).map(([name, w]) => [swap(name), w]))(this.bone) : swap(this.bone);
    return this.copy((p) => p.set(-p.x, p.y, p.z), { bone }).flip();
  }
}

const fold = (x) => { const m = ((x % 2) + 2) % 2; return m > 1 ? 2 - m : m; };

/** nu x nv 칸의 면. at(u, v)가 점을 돌려준다. 텍스처는 repeat만큼 거울처럼 접어 가며 되풀이한다. */
export function grid(options, nu, nv, at, { wrap = false, repeat = [1, 1], uv = null } = {}) {
  const piece = new Piece(options);
  const ids = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    const [s, t] = uv ? uv(u, v) : [u * repeat[0], v * repeat[1]];
    ids.push(piece.add(at(wrap && i === nu ? 0 : u, v), fold(s), fold(t)));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i;
    piece.quad(ids[a], ids[a + nu + 1], ids[a + nu + 2], ids[a + 1]);
  }
  return piece;
}

export function ellipsoid(options, center, radii, nu = 12, nv = 8, repeat = [2, 1]) {
  return grid(options, nu, nv, (u, v) => {
    const a = u * Math.PI * 2, b = v * Math.PI;
    return V(center.x + Math.sin(a) * Math.sin(b) * radii.x, center.y + Math.cos(b) * radii.y, center.z + Math.cos(a) * Math.sin(b) * radii.z);
  }, { wrap: true, repeat });
}

/** 곡선을 따라가는 대롱. section(t)는 [폭의 절반, 두께의 절반]을 돌려주고, up(point, t)은 두께가 향하는 쪽이다. */
export function sweep(options, path, steps, sides, section, up = () => V(0, 1, 0), { closed = false, repeat = [1, 1], flat = 1, caps = true, uv = null } = {}) {
  const curve = path.getPointAt ? path : new CatmullRomCurve3(path, closed, 'centripetal');
  const at = [], frame = [];
  for (let i = 0; i <= steps; i++) {
    const t = closed && i === steps ? 0 : i / steps;
    const p = curve.getPointAt(t);
    const along = curve.getTangentAt(t);
    const n = up(p, t, along).clone();
    n.addScaledVector(along, -n.dot(along)).normalize();
    at.push(p);
    frame.push([V(0, 0, 0).crossVectors(along, n), n]);
  }
  const piece = grid(options, sides, steps, (u, v) => {
    const i = Math.round(v * steps), a = -u * Math.PI * 2;
    const [w, h] = section(i / steps);
    const [side, n] = frame[i];
    const s = Math.sin(a);
    return at[i].clone().addScaledVector(side, Math.cos(a) * w).addScaledVector(n, s * h * (s < 0 ? flat : 1));
  }, { wrap: true, repeat, uv });
  if (caps && !closed) for (const [i, turn] of [[0, false], [steps, true]]) {
    const [w, h] = section(i / steps);
    if (Math.max(w, h) < 0.0012) continue;
    const middle = piece.add(at[i].clone(), 0.5, i ? 1 : 0);
    const row = i * (sides + 1);
    for (let k = 0; k < sides; k++) piece.tris.push(turn ? [middle, row + k + 1, row + k] : [middle, row + k, row + k + 1]);
  }
  return piece;
}

/** 어떤 모양의 겉면. 물건을 몸에 붙이거나, 뼈의 비중을 옮겨 올 때 쓴다. */
export class Surface {
  constructor(positions, index) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
    geometry.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
    this.geometry = geometry;
    this.bvh = new MeshBVH(geometry, { indirect: true });
  }
  /** from에서 direction으로 쏘아서 만나는 자리들. last이면 가장 바깥쪽 */
  hit(from, direction, last = false, far = 2) {
    const ray = new Ray(from, direction.clone().normalize());
    const hits = this.bvh.raycast(ray, DoubleSide, 0, far);
    if (!hits.length) return null;
    hits.sort((a, b) => a.distance - b.distance);
    return hits[last ? hits.length - 1 : 0].point.clone();
  }
  closest(point) {
    return this.bvh.closestPointToPoint(point);
  }
  blocked(from, direction, far) {
    const hit = this.bvh.raycastFirst(new Ray(from, direction), DoubleSide, 0, far);
    return hit !== null && hit !== undefined;
  }
}

/** 같은 자리의 꼭짓점을 모아서 부드러운 법선을 만든다. crease(도)보다 크게 꺾인 면끼리는 나눈다. */
export function normalsOf(piece) {
  const { points, tris, crease } = piece;
  const key = (p) => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
  const faces = tris.map(([a, b, c]) => {
    const n = V(0, 0, 0).crossVectors(points[b].clone().sub(points[a]), points[c].clone().sub(points[a]));
    return n;
  });
  const spots = new Map();
  tris.forEach((t, f) => t.forEach((v, k) => {
    const id = key(points[v]);
    if (!spots.has(id)) spots.set(id, []);
    const e1 = points[t[(k + 1) % 3]].clone().sub(points[v]), e2 = points[t[(k + 2) % 3]].clone().sub(points[v]);
    spots.get(id).push([f, e1.angleTo(e2) || 0]);
  }));
  const limit = Math.cos(rad(crease));
  if (crease >= 180) return points.map((p) => {
    const n = V(0, 0, 0);
    for (const [f, angle] of spots.get(key(p)) ?? []) if (faces[f].lengthSq() > 1e-18) n.addScaledVector(faces[f].clone().normalize(), angle);
    return n.lengthSq() > 1e-12 ? n.normalize() : V(0, 1, 0);
  });
  // 각진 물건은 면마다 꼭짓점을 따로 둔다.
  const nextPoints = [], nextUvs = [], normals = [], made = new Map();
  piece.tris = tris.map((t, f) => t.map((v) => {
    const own = faces[f].clone().normalize();
    const n = V(0, 0, 0);
    for (const [g, angle] of spots.get(key(points[v]))) { const other = faces[g].clone().normalize(); if (other.dot(own) >= limit) n.addScaledVector(other, angle); }
    n.normalize();
    const id = `${v}|${n.toArray().map((x) => x.toFixed(2))}`;
    if (!made.has(id)) { made.set(id, nextPoints.length); nextPoints.push(points[v]); nextUvs.push(piece.uvs[v]); normals.push(n); }
    return made.get(id);
  }));
  piece.points = nextPoints;
  piece.uvs = nextUvs;
  return normals;
}

/** 함수 keep(p) >= 0인 쪽만 남기고 삼각형을 정확히 잘라 낸다. mesh는 { points, extra(꼭짓점마다 섞을 값), tris }이다. */
export function clip(mesh, keep) {
  const value = mesh.points.map(keep);
  const points = [...mesh.points], extra = [...mesh.extra], tris = [], cuts = new Map();
  const cut = (a, b) => {
    const id = a < b ? `${a},${b}` : `${b},${a}`;
    if (!cuts.has(id)) {
      const t = value[a] / (value[a] - value[b]);
      cuts.set(id, points.length);
      points.push(points[a].clone().lerp(points[b], t));
      extra.push(extra[a].map((v, i) => mix(v, extra[b][i], t)));
    }
    return cuts.get(id);
  };
  for (const tri of mesh.tris) {
    const inside = tri.map((v) => value[v] >= 0);
    const n = inside.filter(Boolean).length;
    if (n === 3) tris.push(tri);
    else if (n > 0) {
      const k = n === 1 ? inside.indexOf(true) : inside.indexOf(false);
      const [a, b, c] = [tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]];
      const ab = cut(a, b), ac = cut(a, c);
      if (n === 1) tris.push([a, ab, ac]);
      else tris.push([ab, b, c], [ab, c, ac]);
    }
  }
  return { points, extra, tris };
}

/** 삼각형의 변마다 가운데 점을 넣어 네 배로 나눈다. */
export function subdivide(mesh) {
  const points = [...mesh.points], extra = [...mesh.extra], tris = [], middles = new Map();
  const middle = (a, b) => {
    const id = a < b ? `${a},${b}` : `${b},${a}`;
    if (!middles.has(id)) {
      middles.set(id, points.length);
      points.push(points[a].clone().add(points[b]).multiplyScalar(0.5));
      extra.push(extra[a].map((v, i) => (v + extra[b][i]) / 2));
    }
    return middles.get(id);
  };
  for (const [a, b, c] of mesh.tris) {
    const ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
    tris.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
  }
  return { points, extra, tris };
}

/** 같은 자리의 꼭짓점을 하나로 합친다. */
export function weld(mesh) {
  const seen = new Map(), points = [], extra = [];
  const to = mesh.points.map((p, i) => {
    const id = `${Math.round(p.x * 2e4)},${Math.round(p.y * 2e4)},${Math.round(p.z * 2e4)}`;
    if (!seen.has(id)) { seen.set(id, points.length); points.push(p.clone()); extra.push(mesh.extra[i]); }
    return seen.get(id);
  });
  return { points, extra, tris: mesh.tris.map((t) => t.map((v) => to[v])).filter(([a, b, c]) => a !== b && b !== c && c !== a) };
}
