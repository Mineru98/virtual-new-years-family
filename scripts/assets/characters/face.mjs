/** 얼굴에 얹는 것들: 이마, 귀, 눈썹, 주름, 안경, 수염. 모두 머리 뼈를 원점으로 한다. */
import { CatmullRomCurve3 } from 'three';
import { lock, outward, skull } from './hair.mjs';
import { ellipsoid, grid, mix, Piece, rad, smoothstep, sweep, V } from './sculpt.mjs';

/** 얼굴의 (x, y)에서 lift만큼 앞에 있는 점과 그 자리의 바깥 방향 */
export function faceOf(body) {
  const surface = body.surface(['head']);
  const probe = (x, y) => {
    const hit = surface.hit(V(x, y + body.head.y, 0.6), V(0, 0, -1));
    return hit ? hit.sub(body.head) : V(x, y, 0.19);
  };
  const normal = (x, y) => {
    const e = 0.006, dx = probe(x + e, y).sub(probe(x - e, y)), dy = probe(x, y + e).sub(probe(x, y - e));
    return V(0, 0, 0).crossVectors(dx, dy).normalize();
  };
  return { surface, normal, at: (x, y, lift = 0) => probe(x, y).addScaledVector(normal(x, y), lift) };
}

/** 원래 모델은 모자 아래에서 머리가 끊겨 있다. 모자를 벗은 사람에게 이마를 이어 준다. */
export function forehead(body, top = 44) {
  const surface = body.surface(['head']);
  return grid({ dye: 'skin', patch: 'skin', keep: true, skin: true, bone: 'head' }, 28, 6, (u, v) => {
    const theta = -112 + 224 * u, a = rad(theta), y = 0.21;
    const hit = surface.hit(V(0, y + body.head.y, body.head.z), V(Math.sin(a), 0, Math.cos(a)), true);
    const from = hit ? hit.sub(body.head) : skull(theta, 78);
    const to = skull(theta, mix(78, top, v), 0);
    // 이마의 곡면이 원래 얼굴에서 매끄럽게 이어지게 한다.
    const edge = skull(theta, 78, 0);
    return to.add(from.sub(edge).multiplyScalar(1 - smoothstep(v, 0, 0.8))).addScaledVector(outward(edge), 0.0011 * (1 - v));
  }, { repeat: [1, 1] });
}

/** 여자 모델에는 귀가 없어서 남자 모델의 귀를 옮겨 온다. */
export function ears(body, scale = 1) {
  const source = body.other.a, piece = new Piece({ dye: 'skin', patch: 'skin', keep: true, skin: true, bone: 'head' });
  const from = V(...source.boneAt.head), seen = new Map();
  piece.normals = [];
  const { parts } = body.plans.a;
  const { lods } = parts.find((part) => part.name === 'ears');
  for (let i = lods[0][0]; i < lods[0][0] + lods[0][1]; i += 3) piece.tris.push([0, 1, 2].map((k) => {
    const v = source.list[i + k];
    if (!seen.has(v)) {
      const p = V(source.position[v * 3], source.position[v * 3 + 1], source.position[v * 3 + 2]).sub(from);
      const root = V(Math.sign(p.x) * 0.2, 0.17, -0.01);
      seen.set(v, piece.add(p.sub(root).multiplyScalar(scale).add(root), 0.3 + 0.4 * Math.abs(p.y - 0.17) * 10, 0.5));
      piece.normals.push(V(source.normal[v * 3], source.normal[v * 3 + 1], source.normal[v * 3 + 2]));
    }
    return seen.get(v);
  }));
  return piece;
}

/** 눈썹. inner와 outer는 [x, y], arch는 가운데가 올라간 높이(m)이다. */
export function brows(body, { inner = [0.052, 0.196], outer = [0.118, 0.192], arch = 0.01, width = 0.0058, thick = 0.004, dye = 'hair', bushy = 0 } = {}) {
  const face = faceOf(body);
  const one = (from, to, lift, w, seed) => {
    const points = [0, 0.3, 0.65, 1].map((t) => face.at(mix(from[0], to[0], t), mix(from[1], to[1], t) + arch * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.1)), lift));
    return sweep({ dye, patch: 'hair', bone: 'head', soft: 0.12 }, points, 6, 6, (t) => {
      const body_ = Math.pow(Math.sin(Math.PI * mix(0.16, 0.985, t)), 0.55);
      return [w * body_, thick * body_];
    }, (p) => face.normal(p.x, p.y), { flat: 0.2, uv: (u, v) => [0.1 + seed * 0.13 + 0.2 * Math.abs(u * 2 - 1), v] });
  };
  const left = [one(inner, outer, 0.0012, width, 0)];
  for (let i = 0; i < bushy; i++) {
    const k = (i + 0.5) / bushy, x = mix(inner[0], outer[0], k * 0.75 + 0.1), y = mix(inner[1], outer[1], k) + arch * 0.7;
    left.push(lock([face.at(x, y - 0.006, 0.003), face.at(x + 0.012, y + 0.001, 0.008), face.at(x + 0.027, y + 0.001 + (i % 2) * 0.004, 0.005)], { width: 0.0062, thick: 0.004, steps: 4, sides: 5, seed: 40 + i, options: { dye, keepAt: 1, soft: 0.3 } }));
  }
  return left.flatMap((piece) => [piece, piece.mirror()]);
}

/** 얼굴에 새긴 가는 선. 웃을 때 생기는 주름이나 볼의 선에 쓴다. */
export function crease(body, points, { width = 0.0016, shade = 0.8, mirror = true } = {}) {
  const face = faceOf(body);
  const piece = sweep({ dye: 'skin', patch: 'skin', keep: true, skin: true, bone: 'head', shade, keepAt: 0, soft: 0.1 }, points.map(([x, y]) => face.at(x, y, 0.0004)), 6, 4, (t) => { const s = Math.pow(Math.sin(Math.PI * mix(0.04, 0.96, t)), 0.6); return [width * s, 0.0007 * s]; }, (p) => face.normal(p.x, p.y), { caps: false });
  return mirror ? [piece, piece.mirror()] : [piece];
}

/** 동그란 안경 */
export function glasses(body, { radius = 0.047, y = 0.134, x = 0.084, dye = 'frame', tube = 0.0036, square = 0 } = {}) {
  const face = faceOf(body);
  const look = { dye, gloss: 0.7, bone: 'head', soft: 0.25 };
  const turn = 0.2;
  const z = Math.max(face.at(x, y, 0).z + 0.022, face.at(x - radius * 0.7, y, 0).z + 0.008);
  const rim = (a) => {
    // 둥근 네모로 만들 수 있다.
    const c = Math.cos(a), s = Math.sin(a), k = square ? Math.pow(Math.pow(Math.abs(c), 2 + square) + Math.pow(Math.abs(s), 2 + square), -1 / (2 + square)) : 1;
    const dx = c * k * radius, dy = s * k * radius * (square ? 0.86 : 1);
    return V(x + dx * Math.cos(turn), y + dy, z - dx * Math.sin(turn));
  };
  const ring = sweep(look, new CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => rim((i / 16) * Math.PI * 2)), true), 22, 5, () => [tube, tube], () => V(0, 0, 1), { closed: true });
  const hinge = rim(0.25), temple = V(0.226, y + 0.03, 0.02);
  const side = sweep(look, [hinge, hinge.clone().lerp(temple, 0.12).add(V(0.012, 0.004, 0)), hinge.clone().lerp(temple, 0.6).add(V(0.016, 0.003, 0)), temple, V(0.224, y + 0.012, -0.03)], 8, 4, () => [tube * 0.9, tube * 0.9], () => V(0, 1, 0));
  const bridge = sweep(look, [rim(Math.PI - 0.3), V(0, y + 0.02, z + 0.012), rim(Math.PI - 0.3).setX(-rim(Math.PI - 0.3).x)], 6, 5, () => [tube, tube], () => V(0, 1, 0));
  return [ring, ring.mirror(), side, side.mirror(), bridge];
}

/** 코 아래에서 양옆으로 갈라지는 콧수염 */
export function moustache(body, { y = 0.088, reach = 0.074, droop = 0.03, thick = 0.013, width = 0.017 } = {}) {
  const face = faceOf(body);
  const left = [0, 1, 2].map((i) => lock([
    face.at(0.003, y + 0.004 - i * 0.004, 0.003), face.at(reach * 0.35, y + 0.004 - i * 0.007, 0.012 - i * 0.002), face.at(reach * 0.72, y - droop * 0.55 - i * 0.005, 0.01), face.at(reach * (1 - i * 0.1), y - droop * (0.72 + i * 0.12) + (i === 0 ? 0.006 : 0), 0.005),
  ], { width: width * (1 - i * 0.18), thick: thick * (1 - i * 0.15), root: 0.75, tip: 2.6, steps: 7, sides: 6, seed: 60 + i, options: { soft: 0.5 } }));
  return left.flatMap((piece) => [piece, piece.mirror()]);
}

export const bead = (options, at, r) => ellipsoid({ bone: 'head', gloss: 0.7, ...options }, at, V(r, r, r), 10, 7);
