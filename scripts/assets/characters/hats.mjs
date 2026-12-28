/** 모자와 머리에 쓰는 것. 머리 뼈를 원점으로 한다. */
import { CatmullRomCurve3 } from 'three';

import { ellipsoid, grid, mix, rad, seeded, smoothstep, sweep, V } from './sculpt.mjs';

/** 할아버지의 납작한 빵모자. 앞이 낮고, 짧은 챙을 지붕이 덮는다. */
export function flatCap() {
  const cloth = { dye: 'hat', patch: 'twill', bone: 'head' };
  const back = -0.02;
  const roof = grid(cloth, 32, 11, (u, v) => {
    const a = u * Math.PI * 2, front = Math.cos(a), ahead = Math.max(0, front);
    // v: 0 꼭대기, 0.7 가장 넓은 곳, 1 이마에 닿는 띠
    const seam = Math.pow(Math.abs(Math.cos(a * 4)), 14) * smoothstep(v, 0.02, 0.25) * (1 - smoothstep(v, 0.6, 0.8));
    const out = v < 0.7 ? Math.sin((v / 0.7) * Math.PI * 0.5) : 1;
    const tuck = smoothstep(v, 0.7, 1);
    const wide = mix(0.262 * out, 0.234, tuck), long = mix((front > 0 ? 0.31 : 0.25) * out, front > 0 ? 0.236 : 0.222, tuck);
    // 뒤가 높고 앞으로 흘러내린다.
    const crown = 0.412 - 0.052 * front - 0.02 * ahead * ahead;
    const belly = mix(0.288, 0.262, ahead);
    const y = v < 0.7 ? mix(0.412, belly, Math.pow(v / 0.7, 2.1)) + (crown - 0.412) * Math.sin((v / 0.7) * Math.PI) * 0.8 : mix(belly, 0.224 + 0.006 * ahead, tuck);
    return V(Math.sin(a) * wide, y - 0.006 * seam, back + front * long);
  }, { wrap: true, repeat: [8, 2] });
  const brim = grid(cloth, 20, 8, (u, v) => {
    // 위아래 두 겹을 한 번에 두른다.
    const a = rad(mix(-66, 66, u)), edge = Math.pow(Math.max(0, Math.cos((u - 0.5) * Math.PI)), 0.6);
    const under = v > 0.5, k = under ? (1 - v) * 2 : v * 2;
    const r = 0.226 + 0.092 * edge * k;
    const thick = 0.011 * Math.sqrt(Math.max(0, 1 - k * k));
    return V(Math.sin(a) * r, 0.236 - 0.034 * k * edge - 0.03 * Math.sin(a) ** 2 * (0.4 + 0.6 * k) - (under ? thick : -thick * 0.3), back + 0.016 + Math.cos(a) * r);
  }, { repeat: [5, 2] });
  return [roof, brim, ellipsoid(cloth, V(0, 0.414, back), V(0.018, 0.009, 0.018), 10, 5)];
}

/** 한쪽으로 기울여 쓴 베레모 */
export function beret() {
  const cloth = { dye: 'hat', patch: 'felt', bone: 'head' };
  const lean = (p) => { const q = p.sub(V(0, 0.25, 0)); q.applyAxisAngle(V(0, 0, 1), -0.17); q.applyAxisAngle(V(1, 0, 0), -0.16); return q.add(V(0.004, 0.262, -0.012)); };
  const roof = grid(cloth, 32, 12, (u, v) => {
    const a = u * Math.PI * 2;
    const slump = 1 + 0.1 * Math.max(0, Math.sin(a - 0.5)) + 0.02 * Math.sin(a * 5 + 1);
    const t = v < 0.64 ? v / 0.64 : 1;
    let r, y;
    if (v < 0.64) { r = 0.302 * Math.pow(Math.sin((t * Math.PI) / 2), 0.95) * mix(1, slump, t); y = 0.15 * Math.pow(Math.cos((t * Math.PI) / 2), 0.62) + 0.02; }
    else { const k = (v - 0.64) / 0.36; r = mix(0.302 * slump, 0.226, smoothstep(k, 0, 0.92)); y = 0.02 - 0.052 * Math.sin((Math.min(1, k * 1.05) * Math.PI) / 2); }
    // 천이 접힌 자리
    const pleat = 0.006 * Math.cos(a * 7 + 0.8 * Math.sin(a * 2)) * smoothstep(v, 0.3, 0.62) * (1 - smoothstep(v, 0.75, 1));
    return lean(V(Math.sin(a) * r, 0.25 + y + pleat, Math.cos(a) * r * 0.96));
  }, { wrap: true, repeat: [4, 2] });
  const band = sweep({ dye: 'hat', patch: 'felt', bone: 'head', shade: 0.86 }, new CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return lean(V(Math.sin(a) * 0.228, 0.212, Math.cos(a) * 0.219)); }), true), 28, 5, () => [0.008, 0.016], () => V(0, 1, 0), { closed: true, repeat: [1, 8] });
  const stem = sweep(cloth, [lean(V(0, 0.41, 0)), lean(V(0.004, 0.432, 0)), lean(V(0.014, 0.446, -0.004))], 4, 6, () => [0.007, 0.007], () => V(1, 0, 0));
  return [roof, band, stem];
}

/** 귀까지 덮는 모자의 귀덮개와, 끝에 방울이 달린 끈 */
export function earFlaps() {
  const flap = grid({ dye: 'hat', patch: 'hat', bone: 'head' }, 8, 14, (u, v) => {
    const outer = v < 0.5, t = outer ? v * 2 : (1 - v) * 2;
    const width = 0.085 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 3.2))) * (1 - 0.12 * t);
    const z = -0.004 + (u * 2 - 1) * width, y = mix(0.232, 0.03, t);
    const bulge = Math.sqrt(Math.max(0, 1 - ((z + 0.006) / 0.24) ** 2));
    const x = (0.243 + 0.012 * Math.sin(t * Math.PI)) * bulge - 0.012 * t + (outer ? 0.012 : -0.004) * Math.pow(Math.max(0, 1 - (u * 2 - 1) ** 4), 0.5) * (1 - t * 0.35);
    return V(x, y, z);
  }, { repeat: [1, 2] });
  const cord = sweep({ dye: 'accent', patch: 'scarf', bone: 'head' }, [V(0.236, 0.036, -0.004), V(0.238, 0.0, 0.004), V(0.243, -0.05, 0.02), V(0.245, -0.098, 0.034)], 12, 6, (t) => { const r = 0.0085 + 0.0022 * Math.abs(Math.sin(t * Math.PI * 6)); return [r, r]; }, () => V(0, 0, 1), { repeat: [1, 1] });
  const ball = fluff(V(0.246, -0.118, 0.04), 0.03, { dye: 'trim', patch: 'wool', tuft: 'tuft', count: 14, seed: 5 });
  const left = [flap, cord, ...ball];
  return left.flatMap((piece) => [piece, piece.mirror()]);
}

/** 털 방울. 둥근 속에 끝이 투명한 털 조각을 꽂는다. */
export function fluff(center, r, { dye = 'trim', patch = 'fur', tuft = 'tuft', count = 26, bone = 'head', seed = 1, squash = 1, tall = 0.62 } = {}) {
  const random = seeded(seed * 977);
  const core = ellipsoid({ dye, patch, bone }, center, V(r * 0.86, r * 0.86 * squash, r * 0.86), 12, 8, [2, 1]);
  const cards = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, a = i * 2.39996 + random() * 0.5, s = Math.sqrt(1 - y * y);
    const n = V(Math.cos(a) * s, y, Math.sin(a) * s), side = V(0, 0, 0).crossVectors(n, Math.abs(n.y) < 0.8 ? V(0, 1, 0) : V(1, 0, 0)).normalize().applyAxisAngle(n, random() * 3);
    const root = center.clone().add(V(n.x, n.y * squash, n.z).multiplyScalar(r * 0.5));
    const lean = n.clone().addScaledVector(V(0, 0, 0).crossVectors(n, side), (random() - 0.5) * 0.7).normalize();
    cards.push(grid({ dye, patch: tuft, bone, cut: true, keepAt: 1 }, 1, 1, (u, v) => root.clone().addScaledVector(side, (u * 2 - 1) * r * 0.62).addScaledVector(lean, (1 - v) * r * tall), { uv: (u, v) => [0.03 + 0.94 * u, 0.02 + 0.96 * v] }));
    const n0 = n.clone();
    cards.at(-1).normals = Array.from({ length: 4 }, () => n0.clone());
  }
  return [core, ...cards];
}

/** 이모의 귀마개: 머리 위로 넘기는 띠와 털 귀덮개 */
export function earMuffs() {
  const band = sweep({ dye: 'scarf', patch: 'hat', bone: 'head' }, Array.from({ length: 13 }, (_, i) => { const a = rad(-97 + (194 * i) / 12); return V(Math.sin(a) * 0.258, 0.165 + Math.cos(a) * 0.246, 0.004); }), 24, 7, () => [0.024, 0.011], (p) => p.clone().sub(V(0, 0.165, 0.004)).normalize(), { repeat: [1, 5] });
  const pad = fluff(V(0.262, 0.128, 0.004), 0.084, { dye: 'hat', patch: 'fur', count: 34, seed: 3, squash: 1, tall: 0.6 }).map((piece) => piece.move((p) => p.setX(0.262 + (p.x - 0.262) * 0.6)));
  return [band, ...pad.flatMap((piece) => [piece, piece.mirror()])];
}
