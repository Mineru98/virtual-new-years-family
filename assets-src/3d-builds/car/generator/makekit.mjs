/** 오픈카의 kit.json과 kit-low.json을 만든다. 사용법: node makekit.mjs */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const D = fileURLToPath(new URL('..', import.meta.url));
const chrome = { rough: 0.12, metal: 1 };
const wheel = (k, x, z) => [`wheel-${k}`, { pivot: [x, 0.3, z], parent: 'body' }];
const parts = { body: {}, trim: { parent: 'body' }, headlamps: { parent: 'body' }, taillamps: { parent: 'body' }, dials: { parent: 'body' }, steering: { pivot: [0.4, 0.6856, 0.0287], parent: 'body' }, ...Object.fromEntries([wheel('fl', 0.722, 1.125), wheel('fr', -0.722, 1.125), wheel('rl', 0.722, -1.125), wheel('rr', -0.722, -1.125)]) };
const bodies = (q) => { // q: 허용 오차의 배율
  const t = (v) => +(v * q).toFixed(5);
  const wheels = ['fl', 'fr', 'rl', 'rr'].flatMap((k) => [
    { match: `wheel_${k}.tyre`, part: `wheel-${k}`, rough: 0.88, pattern: 'rubber', tol: t(0.0018) },
    { match: `wheel_${k}.wheel_rim`, part: `wheel-${k}`, rough: 0.3, pattern: 'paint', tol: t(0.0024) },
    { match: `wheel_${k}.drum`, part: `wheel-${k}`, rough: 0.8, metal: 0.4, tol: t(0.01) },
    { match: `wheel_${k}.hubcap`, part: `wheel-${k}`, ...chrome, tol: t(0.002) }]);
  const dark = { rough: 0.95, pattern: 'none', tol: t(0.003), maxEdge: 0 };
  return [
    { match: 'shell', part: 'body', rough: 0.22, pattern: 'paint', tol: t(0.0011), faces: { 'arch_*': dark, 'mouth': dark, 'lamp_seats': dark, '*_gap*': { ...dark, maxEdge: 0 }, 'cockpit': { rough: 0.6, pattern: 'none', maxEdge: 0.35 }, 'shelf': { rough: 0.6, pattern: 'none', maxEdge: 0.35 }, 'footwell': { rough: 0.9, pattern: 'none', maxEdge: 0.35 } } },
    { match: 'lips', part: 'trim', rough: 0.24, pattern: 'paint', tol: t(0.003) },
    { match: 'sill', part: 'body', rough: 0.28, pattern: 'paint', tol: t(0.0016) },
    { match: 'glass', part: 'body', material: 'glass', rough: 0.05, tol: t(0.003) },
    { match: 'lamp_glass', part: 'body', material: 'glass', rough: 0.05, tol: t(0.0024) },
    { match: 'headlamps', part: 'headlamps', rough: 0.16, metal: 0.9, emissive: 1, tol: t(0.0022) },
    { match: 'taillamps', part: 'taillamps', rough: 0.15, emissive: 1, tol: t(0.0018) },
    { match: 'signals', part: 'trim', rough: 0.15, tol: t(0.0014) },
    { match: 'rear_signals', part: 'trim', rough: 0.15, tol: t(0.002) },
    { match: 'dials', part: 'dials', rough: 0.4, emissive: 1, tol: t(0.0012) },
    { match: 'steering_rim', part: 'steering', rough: 0.3, pattern: 'wood', tol: t(0.0015) },
    { match: 'steering_spokes', part: 'steering', rough: 0.25, metal: 1, tol: t(0.0016) },
    { match: 'steering_horn', part: 'steering', rough: 0.25, tol: t(0.0013) },
    { match: 'dash', part: 'body', rough: 0.3, pattern: 'wood', tol: t(0.0012) },
    { match: 'knobs', part: 'body', rough: 0.3, pattern: 'wood', tol: t(0.0012) },
    { match: 'needles', part: 'body', rough: 0.6, tol: t(0.0012) },
    { match: 'plates', part: 'trim', rough: 0.45, tol: t(0.002) },
    { match: 'plate_letters', part: 'trim', rough: 0.5, tol: t(0.0024) },
    { match: 'tunnel', part: 'body', rough: 0.95, pattern: 'fabric', tol: t(0.003) },
    { match: 'leather', part: 'body', rough: 0.55, tol: t(0.0035) },
    { match: 'hood_cover', part: 'body', rough: 0.6, tol: t(0.0034) },
    { match: 'seats', part: 'body', rough: 0.52, tol: t(0.0024) },
    { match: 'seat_backs', part: 'body', rough: 0.6, tol: t(0.003) },
    { match: 'piping', part: 'body', rough: 0.55, tol: t(0.0022) },
    { match: 'basket', part: 'body', rough: 0.85, pattern: 'rope', tol: t(0.002) },
    { match: 'basket_straps', part: 'body', rough: 0.6, tol: t(0.002) },
    { match: 'blanket*', part: 'body', rough: 0.98, pattern: 'fabric', tol: t(0.003) },
    { match: 'underbody', part: 'trim', rough: 0.7, metal: 0.5, tol: t(0.009) },
    ...wheels,
    { match: 'face', part: 'trim', ...chrome, tol: t(0.0024), faces: { 'lamp_ring_*': { rough: 0.121, tol: t(0.001) }, 'emblem_ring': { rough: 0.122, tol: t(0.001) } } },
    { match: 'screen_frame', part: 'trim', ...chrome, tol: t(0.0033) },
    { match: 'bumper_*', part: 'trim', ...chrome, tol: t(0.002) },
    { match: 'tail_rings', part: 'trim', ...chrome, tol: t(0.0021) },
    { match: 'levers', part: 'body', ...chrome, tol: t(0.003) },
    { match: 'dial_rings', part: 'body', ...chrome, tol: t(0.0019) },
    { match: 'plate_frames', part: 'trim', ...chrome, tol: t(0.0022) },
    { match: 'emblem*', part: 'trim', rough: 0.25, tol: t(0.0012) },
    { match: '*', part: 'trim', ...chrome, tol: t(0.0032) }];
};
const kit = (q, out, extra = {}) => ({ parts, bodies: bodies(q), ratio: 0.4, error: 0.0009, ao: { distance: 0.8, samples: 128, strength: 0.9, separate: true, floor: null }, ...(out ? { out } : {}), ...extra });
writeFileSync(`${D}/kit.json`, JSON.stringify(kit(Number(process.argv[2] ?? 1)), null, 1) + '\n');
// 멀리서 보는 모델: 작은 부품은 빼고 형태와 색만 남긴다
const gone = ['needles', 'dial_rings', 'levers', 'knobs', 'plate_letters', 'emblem', 'emblem_sun', 'piping', 'basket_straps', 'blanket_stripes', 'plate_frames', 'underbody', 'lips', 'lamp_glass', 'tunnel', 'steering_horn', 'steering_spokes', 'seat_backs', 'signals', 'rear_signals', 'tail_rings', 'trim', 'blanket', 'basket', 'wheel_*.wheel_rim'];
const tolLow = { shell: 0.008, tyre: 0.03, wheel_rim: 0.03, hubcap: 0.02, seats: 0.03, hood_cover: 0.02, leather: 0.025, glass: 0.02, steering_rim: 0.014, headlamps: 0.01, taillamps: 0.008, dials: 0.012, 'bumper_*': 0.012, screen_frame: 0.014, face: 0.012 };
const low = [...gone.map((match) => ({ match, skip: true })), ...bodies(1).filter((r) => !gone.some((g) => g === r.match || (g === 'wheel_*.wheel_rim' && r.match.endsWith('.wheel_rim')))).map((r) => {
  const { faces, ...rest } = r, look = { ...rest, tol: tolLow[r.match.replace(/^wheel_..\./, '')] ?? 0.012 };
  // 문틈은 몸통과 같은 재질로 두어 함께 줄어들게 한다
  if (r.match === 'shell') look.faces = { '*_gap*': { color: '#efe3cc' }, ...Object.fromEntries(Object.entries(faces).filter(([k]) => k !== '*_gap*').map(([k, v]) => [k, { ...v, tol: 0.012, maxEdge: 0 }])) };
  if (r.match.endsWith('.drum')) Object.assign(look, { color: '#fff3da', rough: 0.35, metal: 0 }); // 먼 거리에서는 드럼이 휠을 대신한다
  return look; })];
writeFileSync(`${D}/kit-low.json`, JSON.stringify({ parts, bodies: low, ratio: 0.62, error: 0.012, ao: { distance: 0.8, samples: 96, strength: 0.5, separate: true, floor: null }, out: 'car-low.glb' }, null, 1) + '\n');
