/** 머리카락을 빚는다. 좌표는 머리 뼈를 원점으로 하고, theta는 앞(0도)에서 왼쪽(+x)으로 도는 각도, psi는 정수리(0도)에서 내려오는 각도이다. */
import { CatmullRomCurve3 } from 'three';
import { clamp, grid, mix, rad, seeded, smoothstep, sweep, V } from './sculpt.mjs';

/** 두 캐릭터의 머리를 감싸는 타원체 */
export const SKULL = { center: V(0, 0.17, -0.006), radii: V(0.226, 0.196, 0.214) };

export function skull(theta, psi, lift = 0) {
  const a = rad(theta), b = rad(psi);
  const d = V(Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b));
  const p = V(d.x * SKULL.radii.x, d.y * SKULL.radii.y, d.z * SKULL.radii.z);
  return p.add(SKULL.center).addScaledVector(outward(p.clone()), lift);
}
/** 머리 겉면에서 바깥쪽을 향하는 방향 */
export const outward = (p) => V((p.x - SKULL.center.x) / SKULL.radii.x ** 2, (p.y - SKULL.center.y) / SKULL.radii.y ** 2, (p.z - SKULL.center.z) / SKULL.radii.z ** 2).normalize();
export const heightOf = (psi) => SKULL.center.y + SKULL.radii.y * Math.cos(rad(psi));
export const psiOf = (y) => (Math.acos(clamp((y - SKULL.center.y) / SKULL.radii.y, -1, 1)) * 180) / Math.PI;

const hairOf = (options = {}) => ({ dye: 'hair', patch: 'hair', bone: 'head', keepAt: 1, ...options });

/** 멀리서 볼 때 가닥 대신 쓰는 한 덩어리 머리. edge(theta)는 아래쪽 끝의 psi, lift(theta, t)는 부피이다. */
export const mass = (edge, lift, options = {}) => cap(edge, lift, { nu: 20, nv: 9, options: { far: true, keepAt: 2, shade: 0.9, ...options } });

/**
 * 끝으로 갈수록 가늘어지는 머리 한 가닥(다발). way는 [theta, psi, 뜬 높이]나 Vector3를 이은 길이다.
 * width와 thick은 가장 굵은 곳의 절반 크기(m), root는 뿌리 쪽 굵기의 비율, tip은 끝이 뾰족한 정도이다.
 */
export function lock(way, { width = 0.034, thick = 0.014, root = 0.55, tip = 2.2, steps = 8, sides = 7, seed = 1, roll = 0, options = {} } = {}) {
  const random = seeded(seed * 7919 + 13);
  const raw = way[0].isVector3 ? new CatmullRomCurve3(way, false, 'centripetal') : null;
  const angles = raw ? null : new CatmullRomCurve3(way.map(([t, p, l]) => V(t, p, l * 1000)), false, 'centripetal');
  const points = [];
  for (let i = 0; i <= 24; i++) {
    if (raw) points.push(raw.getPoint(i / 24));
    else { const q = angles.getPoint(i / 24); points.push(skull(q.x, q.y, q.z / 1000)); }
  }
  const left = random.range(0.05, 0.6), span = clamp(width * 7, 0.16, 0.4);
  const turn = rad(roll);
  return sweep(hairOf(options), new CatmullRomCurve3(points, false, 'centripetal'), steps, sides, (t) => {
    const grow = mix(root, 1, smoothstep(t, 0, 0.35));
    const taper = Math.pow(Math.max(0, 1 - Math.pow(t, tip)), 0.75);
    return [Math.max(width * grow * taper, 0.0008), Math.max(thick * mix(0.7, 1, smoothstep(t, 0, 0.3)) * Math.pow(taper, 0.8), 0.0006)];
  }, (p, t, along) => {
    const n = outward(p);
    return turn ? n.applyAxisAngle(along, turn * t) : n;
  }, { flat: 0.35, uv: (u, v) => [left + span * Math.abs(u * 2 - 1), 0.04 + 0.92 * v] });
}

/** 두피를 덮는 얇은 바탕. edge(theta)는 가장자리의 psi, lift(theta, t)는 뜬 높이이다. */
export function cap(edge, lift, { nu = 32, nv = 8, options = {} } = {}) {
  return grid(hairOf({ floor: 0.55, ...options }), nu, nv, (u, v) => {
    const theta = u * 360;
    return skull(theta, Math.max(0.01, v) * edge(theta), lift(theta, v));
  }, { wrap: true, repeat: [8, 1] });
}

/** 끝이 가늘게 갈라지는 납작한 가닥. 텍스처의 투명한 끝을 그대로 쓴다. cards는 텍스처 안에서 몇 번째 가닥인지(0..3)이다. */
export function wisp(way, width, { card = 0, steps = 5, up = outward, options = {}, bow = 0.25 } = {}) {
  const curve = way[0].isVector3 ? new CatmullRomCurve3(way, false, 'centripetal') : new CatmullRomCurve3(way.map(([t, p, l]) => skull(t, p, l)), false, 'centripetal');
  const left = (card % 4) * 0.25 + 0.012, span = 0.226;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const p = curve.getPointAt(i / steps), along = curve.getTangentAt(i / steps), n = up(p).clone();
    n.addScaledVector(along, -n.dot(along)).normalize();
    return [p, V(0, 0, 0).crossVectors(n, along), n];
  });
  return grid(hairOf({ patch: 'card', cut: true, floor: 0.75, ...options }), 2, steps, (u, v) => {
    const [p, side, n] = frames[Math.round(v * steps)];
    const s = u * 2 - 1;
    return p.clone().addScaledVector(side, s * width).addScaledVector(n, -Math.abs(s) * width * bow);
  }, { uv: (u, v) => [left + span * u, 0.01 + 0.985 * v] });
}

/** 비슷한 가닥을 여러 개 늘어놓는다. */
export const spread = (count, make) => Array.from({ length: count }, (_, i) => make(count === 1 ? 0.5 : i / (count - 1), i));
