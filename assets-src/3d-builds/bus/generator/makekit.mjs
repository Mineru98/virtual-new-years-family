/** 버스의 kit.json과 kit-low.json을 만든다. 사용법: node makekit.mjs [오차 배율] */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const D = fileURLToPath(new URL('..', import.meta.url));
const chrome = { rough: 0.14, metal: 1 };
const HUB = { x: 0.9, y: 0.38, z: 1.75 };
const wheel = (k, x, z) => [`wheel-${k}`, { pivot: [x, HUB.y, z], parent: 'body' }];
const parts = {
  body: {}, ...Object.fromEntries(['trim', 'glass', 'headlamps', 'taillamps', 'dials', 'bulbs'].map((n) => [n, { parent: 'body' }])),
  steering: { pivot: [0.5, 1.1, 1.86], parent: 'body' },
  ...Object.fromEntries([wheel('fl', HUB.x, HUB.z), wheel('fr', -HUB.x, HUB.z), wheel('rl', HUB.x, -HUB.z), wheel('rr', -HUB.x, -HUB.z)]),
};
const bodies = (q) => {
  const t = (v) => +(v * q).toFixed(5), dark = { rough: 0.95, pattern: 'none', tol: t(0.004), maxEdge: 0 };
  const wood = (rough, tol) => ({ rough, pattern: 'wood', tol: t(tol) });
  const wheels = ['fl', 'fr', 'rl', 'rr'].flatMap((k) => [
    { match: `wheel_${k}.tyre`, part: `wheel-${k}`, rough: 0.85, pattern: 'rubber', tol: t(0.0026) },
    { match: `wheel_${k}.wheel_rim`, part: `wheel-${k}`, rough: 0.3, pattern: 'paint', tol: t(0.0026) },
    { match: `wheel_${k}.drum`, part: `wheel-${k}`, rough: 0.8, metal: 0.4, tol: t(0.014) },
    { match: `wheel_${k}.hubcap`, part: `wheel-${k}`, ...chrome, tol: t(0.0022) }]);
  return [
    { match: 'shell', part: 'body', rough: 0.24, pattern: 'paint', tol: t(0.0022), faces: { 'arch_*': dark, mouth: dark, lamp_seats: dark, lid_gap: dark, 'fender_*': { rough: 0.22 }, cavity: { rough: 0.5, maxEdge: 0.4 }, 'housing_*': { rough: 0.5 } } },
    { match: 'sills', part: 'body', rough: 0.4, pattern: 'paint', tol: t(0.004) },
    { match: 'louvers', part: 'body', rough: 0.3, pattern: 'paint', tol: t(0.003) },
    { match: 'step_boards', part: 'body', ...wood(0.6, 0.002) }, { match: 'floor', part: 'body', ...wood(0.6, 0.002) },
    { match: 'gunwale', part: 'body', ...wood(0.28, 0.0034) }, { match: 'dash', part: 'body', ...wood(0.3, 0.002) }, { match: 'knobs', part: 'body', ...wood(0.3, 0.0018) },
    { match: 'seat_backs', part: 'body', ...wood(0.36, 0.002), maxEdge: 0.45 }, { match: 'bows', part: 'body', ...wood(0.42, 0.004) },
    { match: 'seat_bases', part: 'body', rough: 0.45, pattern: 'paint', tol: t(0.002) },
    { match: 'seats', part: 'body', rough: 0.52, tol: t(0.004) }, { match: 'piping', part: 'body', rough: 0.55, tol: t(0.0034) },
    { match: 'dash_pad', part: 'body', rough: 0.6, tol: t(0.003) }, { match: 'needles', part: 'body', rough: 0.6, tol: t(0.0014) },
    { match: 'glass', part: 'glass', material: 'glass', rough: 0.05, tol: t(0.003) }, { match: 'lamp_glass', part: 'glass', material: 'glass', rough: 0.05, tol: t(0.0022) },
    { match: 'headlamps', part: 'headlamps', rough: 0.16, metal: 0.9, emissive: 1, tol: t(0.0036) },
    { match: 'taillamps', part: 'taillamps', rough: 0.15, emissive: 1, tol: t(0.0028) },
    { match: 'signals', part: 'trim', rough: 0.15, tol: t(0.0026) }, { match: 'rear_signals', part: 'trim', rough: 0.15, tol: t(0.0026) },
    { match: 'dials', part: 'dials', rough: 0.4, emissive: 1, tol: t(0.0018) },
    { match: 'bulbs', part: 'bulbs', rough: 0.3, emissive: 1, tol: t(0.0075) }, { match: 'bulb_caps', part: 'body', rough: 0.6, tol: t(0.008) }, { match: 'bulb_wire', part: 'body', rough: 0.7, tol: t(0.005) },
    { match: 'jori', part: 'body', rough: 0.75, pattern: 'fabric', tol: t(0.003) }, { match: 'knot', part: 'body', rough: 0.7, pattern: 'fabric', tol: t(0.002) },
    { match: 'sign', part: 'body', rough: 0.3, pattern: 'paint', tol: t(0.002) }, { match: 'sign_frame', part: 'body', ...wood(0.4, 0.002) }, { match: 'sign_letters', part: 'body', rough: 0.4, emissive: 0.4, tol: t(0.0012) },
    { match: 'rack_slats', part: 'body', ...wood(0.45, 0.002) }, { match: 'basket', part: 'body', rough: 0.85, pattern: 'rope', tol: t(0.003) }, { match: 'basket_cloth', part: 'body', rough: 0.95, pattern: 'fabric', tol: t(0.003) }, { match: 'basket_straps', part: 'body', rough: 0.6, tol: t(0.003) },
    { match: 'blanket_stripes', part: 'body', rough: 0.98, pattern: 'fabric', tol: t(0.0024) }, { match: 'blanket', part: 'body', rough: 0.98, pattern: 'fabric', tol: t(0.0036) },
    { match: 'plates', part: 'body', rough: 0.45, tol: t(0.002) }, { match: 'plate_letters', part: 'body', rough: 0.5, tol: t(0.0017) },
    { match: 'emblem*', part: 'body', rough: 0.25, tol: t(0.0016) },
    { match: 'underbody', part: 'body', rough: 0.7, metal: 0.5, tol: t(0.01) },
    { match: 'steering_rim', part: 'steering', ...wood(0.3, 0.002) }, { match: 'steering_spokes', part: 'steering', ...chrome, tol: t(0.0022) }, { match: 'steering_horn', part: 'steering', rough: 0.25, tol: t(0.002) },
    ...wheels,
    { match: 'grips', part: 'trim', ...chrome, tol: t(0.005) }, { match: 'rack', part: 'trim', ...chrome, tol: t(0.0055) }, { match: 'sockets', part: 'trim', ...chrome, tol: t(0.0055) },
    { match: 'belt', part: 'trim', ...chrome, tol: t(0.005) }, { match: 'screen_frame', part: 'trim', ...chrome, tol: t(0.0045) }, { match: 'dial_rings', part: 'trim', ...chrome, tol: t(0.0026) },
    { match: '*', part: 'trim', ...chrome, tol: t(0.0038) },
  ];
};
const ao = { distance: 0.9, samples: 128, strength: 0.9, separate: true, floor: null };
const write = (file, kit) => writeFileSync(`${D}/${file}`, JSON.stringify(kit, null, 1) + '\n');
write('kit.json', { parts, bodies: bodies(Number(process.argv[2] ?? 1)), wholeTol: true, ratio: 0.5, error: 0.00115, cull: true, ao });

// 멀리서 보는 모델: 작은 부품은 빼고 형태와 색, 불빛만 남긴다. 부품의 이름과 피벗은 같다.
const gone = ['louvers', 'step_boards', 'step_trim', 'knobs', 'piping', 'needles', 'dial_rings', 'lamp_glass', 'signals', 'rear_signals', 'bulb_caps', 'bulb_wire', 'knot', 'sign_letters', 'sign_frame', 'basket_cloth', 'basket_straps', 'blanket_stripes', 'plate_letters', 'plate_frames', 'emblem_sun', 'underbody', 'steering_horn', 'steering_spokes', 'grips', 'levers', 'inner_mirror', 'tail_rings', 'rack_slats', 'wheel_*.drum', 'jori', 'seat_bases'];
const tolLow = { shell: 0.012, gunwale: 0.016, seats: 0.036, seat_backs: 0.02, bows: 0.016, bulbs: 0.012, dash: 0.02, dash_pad: 0.02, floor: 0.02, sills: 0.02, glass: 0.02, headlamps: 0.02, taillamps: 0.016, dials: 0.016, sign: 0.02, basket: 0.02, blanket: 0.02, plates: 0.02, emblem: 0.016, steering_rim: 0.018, tyre: 0.02, wheel_rim: 0.02, hubcap: 0.02, face: 0.014, bumpers: 0.018, screen_frame: 0.016, belt: 0.014, sockets: 0.02, rack: 0.02 };
const low = [...gone.map((match) => ({ match, skip: true })), ...bodies(1).filter((r) => !gone.includes(r.match) && !(r.match.endsWith('.drum'))).map((r) => {
  const { faces, maxEdge, ...rest } = r, look = { ...rest, tol: tolLow[r.match.replace(/^wheel_..\./, '')] ?? 0.016 };
  if (r.match === 'shell') look.faces = { ...Object.fromEntries(Object.entries(faces).map(([k, v]) => [k, { ...v, tol: undefined, maxEdge: 0 }])), lid_gap: { color: '#4f9792' } };
  return look; })];
write('kit-low.json', { parts, bodies: low, wholeTol: true, ratio: 0.58, error: 0.0045, cull: true, ao: { ...ao, samples: 96, strength: 0.6 }, out: 'bus-low.glb' });
