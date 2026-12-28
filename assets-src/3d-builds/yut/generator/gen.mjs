/** "가족 놀이 소품"의 Partdown 파일을 만든다: 윷가락, 윷판, 멍석과 방석, 말, 봉투, 사진 액자. 사용법: node gen.mjs 프로젝트폴더 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PartFile, save, seq, both, oval, mm, pt, pts, dir, add, sub, unit, cross, lerp, spow, resample } from '../../bus/generator/lib.mjs';
import { glyph, line } from '../../bus/generator/hangul.mjs';
const { sin, cos, PI, abs, max, min, sqrt, hypot } = Math;
const out = process.argv[2], home = fileURLToPath(new URL('../..', import.meta.url));
const files = [], assemblies = {};
/** 모델 하나: 부품을 만들고, 부품을 놓을 자리를 적는다 */
const model = (id, title) => {
  const uses = [];
  assemblies[id] = { title, uses };
  return (name, partTitle, material, color, places = [[0, 0, 0]]) => {
    const p = new PartFile(`${id}_${name}`, partTitle, material, color); files.push(p);
    places.forEach((at, i) => uses.push({ name: places.length > 1 ? `${name}_${i + 1}` : name, file: `${id}_${name}`, at }));
    return p;
  };
};
const again = (id, name, file, at) => assemblies[id].uses.push({ name, file: `${id}_${file}`, at });
/** 여러 획을 한 번에 도드라지게 밀어낸다 */
const letters = (p, id, shapes, o, z, x, t) => p.raw(`  frame ${id}_seat = place(origin: ${pt(o)}, z: ${dir(z)}, x: ${dir(x)})`, `  sketch ${id}_plan on ${id}_seat {\n${shapes.map((g, i) => `    s${i} = ${g}`).join('\n')}\n  }`, `  ${id} = extrude(${id}_plan, ${mm(t)})`);
const UP = [0, 0, 1], X = [1, 0, 0], FRONT = [0, -1, 0];

// ── 윷가락 ───────────────────────────────────────────────
{ const part = model('yut', '윷가락'), H = 9, at = [0, 1, 2, 3].map((i) => [(i - 1.5) * 60, 0, H]);
  const wide = (y) => { const t = abs(y) / 150; return 18 * (1 - 0.13 * t ** 3) * (t > 0.965 ? 1 - ((t - 0.965) / 0.035) ** 2 * 0.12 : 1); }, deep = (y) => { const t = abs(y) / 150; return 18 * (1 - 0.1 * t ** 3) * (t > 0.965 ? 1 - ((t - 0.965) / 0.035) ** 2 * 0.16 : 1); };
  const belly = (x, y) => H - deep(y) * sqrt(max(0, 1 - (x / wide(y)) ** 2));
  const stick = part('stick', '박달나무 윷가락', 'Birch', '#e6c896', at);
  const Y = [-150, -148.5, -145, -110, -60, 0, 60, 110, 145, 148.5, 150];
  const flat = Y.map((y) => seq(3, (t) => [lerp(-1, 1, t) * wide(y), y, H - (abs(y) > 149 ? 1 : 0)])), round = Y.map((y, i) => seq(11, (t) => { const a = t * PI; return t === 0 ? flat[i][2] : t === 1 ? flat[i][0] : [wide(y) * cos(a), y, flat[i][0][2] - deep(y) * sin(a)]; }));
  stick.note('평평한 배와 둥근 등').sew('half', [flat, round]).raw('  color half.side(patch[1]) "#86552f"');
  // 등에는 세 번 그은 가위표를 불로 지져 넣었다
  const back = part('burn_back', '등의 가위표', 'Birch', '#3a2115', at);
  for (const [i, y0] of [-86, 0, 86].entries()) for (const s of [1, -1]) back.rail(`cross_${i}_${s > 0 ? 'a' : 'b'}`, seq(5, (t) => { const u = lerp(-1, 1, t), x = 11.5 * u, y = y0 + s * 15 * u; return [x, y, belly(x, y) + (s > 0 ? 0.4 : 0.75)]; }), oval(4, s > 0 ? 2 : 1.8, 1.1, 0.7), UP);
  // 배에는 양끝의 띠와 가운데의 꽃무늬. 첫 번째 윷은 붉은 "백도"
  const lozenge = (y, a, b) => `polygon(${pts([[a, y], [0, y + b], [-a, y], [0, y - b]])})`;
  const bands = [-1, 1].flatMap((s) => [`rect(29 mm, 3 mm, center: [0, ${mm(s * 126)}])`, `rect(30 mm, 3 mm, center: [0, ${mm(s * 118)}])`]);
  const seat = [0, 0, H - 0.25];
  const front = part('burn_front', '배의 무늬', 'Birch', '#4a2a18', at.slice(1));
  letters(front, 'pattern', [...bands, ...[-72, -36, 0, 36, 72].map((y, i) => (i === 2 ? `(${lozenge(y, 11, 16)} - ${lozenge(y, 6, 9)})` : lozenge(y, i % 4 ? 5.5 : 8, i % 4 ? 8 : 11)))], seat, UP, X, 0.9);
  const mark = part('mark', '백도 표시', 'Birch', '#b5302a', [at[0]]);
  letters(mark, 'pattern', [...bands, ...glyph('백', -13, 4, 27, 2.7).shapes, ...glyph('도', -13, -31, 27, 2.7).shapes, lozenge(74, 8, 11), lozenge(-74, 8, 11)], seat, UP, X, 0.9);
}

// ── 윷판 ─────────────────────────────────────────────────
const EDGE = 600, MID = EDGE / 3;
/** 게임 좌표(mm): x 오른쪽, z 앞에 앉은 사람 쪽 */
const stations = (() => { const l = [], d = (2 * EDGE) / 5;
  for (let i = 1; i <= 5; i++) { l[i] = [EDGE, EDGE - d * i]; l[5 + i] = [EDGE - d * i, -EDGE]; l[10 + i] = [-EDGE, -EDGE + d * i]; l[15 + i] = [-EDGE + d * i, EDGE]; }
  Object.assign(l, { 21: [2 * MID, -2 * MID], 22: [MID, -MID], 23: [0, 0], 24: [-MID, MID], 25: [-2 * MID, 2 * MID], 26: [-2 * MID, -2 * MID], 27: [-MID, -MID], 28: [MID, MID], 29: [2 * MID, 2 * MID] });
  return l.map(([x, z]) => [x, z]); })();
const BIG = [5, 10, 15, 20, 23];
{ const part = model('yut_board', '윷판'), at = (i) => [stations[i][0], -stations[i][1]], small = stations.map((_, i) => i).filter((i) => i > 0 && !BIG.includes(i));
  const base = part('base', '나무 판', 'Birch', '#a8733f');
  base.raw(`  param size = 1500 mm in 1200..1600 mm "판의 너비"`, `  sketch base_plan on xy { area = rect(size, size, corner: 70 mm) }`, `  base = extrude(base_plan, 21 mm)`, `  soft_rim = fillet(edges(base.top, base.sides), 7 mm)`, `  sketch tray_plan on base.top { area = rect(1424 mm, 1424 mm, corner: 46 mm) }`, `  tray = cut(tray_plan, depth: 3 mm)`);
  // 네 방향을 네 가지 옅은 천으로 덮었다. 앞에 앉은 쪽이 크림색이다.
  const T = 711.5, r = 46;
  for (const [i, [name, color]] of [['south', '#f0e2c0'], ['east', '#ebc9b4'], ['north', '#bfd6cc'], ['west', '#e6cf92']].entries()) part(`cloth_${name}`, '천 바탕', 'Cotton', color).raw(`  sketch cloth_plan on xy(18 mm) { area = polygon(${pts([[0, 0], [-T, -T], [T, -T]].map(([x, y]) => { const a = (i * PI) / 2; return [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)]; }))}) & rect(${mm(T * 2)}, ${mm(T * 2)}, corner: ${mm(r)}) }`, `  cloth = extrude(cloth_plan, 4.5 mm)`);
  const route = part('route', '길', 'Cotton', '#33486b');
  route.raw(`  sketch route_plan on xy(20 mm) {\n    ring = rect(${mm(EDGE * 2 + 13)}, ${mm(EDGE * 2 + 13)}) - rect(${mm(EDGE * 2 - 13)}, ${mm(EDGE * 2 - 13)})\n    a = stroke(${pts([[-EDGE, -EDGE], [EDGE, EDGE]])}, width: 13 mm)\n    b = stroke(${pts([[-EDGE, EDGE], [EDGE, -EDGE]])}, width: 13 mm)\n  }`, `  route = extrude(route_plan, 3.8 mm)`);
  const gon = (n, i, q) => { const [x, y] = at(i); return `polygon(${pts(Array.from({ length: n }, (_, k) => { const a = ((k + 0.5) / n) * 2 * PI; return [x + q * cos(a), y + q * sin(a)]; }))})`; };
  const discs = (p, id, list, n, q, hole = 0) => p.raw(`  sketch ${id}_plan on xy(21 mm) {\n${list.map((i) => `    d${i} = ${hole ? `(${gon(n, i, q)} - ${gon(n, i, hole)})` : gon(n, i, q)}`).join('\n')}\n  }`, `  ${id} = extrude(${id}_plan, 6 mm)`);
  discs(part('ring_small', '작은 자리', 'Cotton', '#33486b'), 'rings', small, 11, 59, 45);
  discs(part('dot_small', '작은 자리의 가운데', 'Cotton', '#fbf4e2'), 'dots', small, 11, 45);
  discs(part('ring_big', '큰 자리', 'Cotton', '#b5352f'), 'rings', BIG, 18, 98, 81);
  discs(part('dot_big', '큰 자리의 가운데', 'Cotton', '#fbf4e2'), 'dots', BIG.filter((i) => i !== 20), 18, 81);
  discs(part('dot_start', '출발 자리의 가운데', 'Cotton', '#e8b64c'), 'dots', [20], 18, 81);
  const ink = part('ink', '글자와 화살표', 'Cotton', '#33291f'), [sx, sy] = at(20);
  const arrow = (i, a, k = 1) => { const [x, y] = Array.isArray(i) ? i : at(i); return `polygon(${pts([[-36, -9], [6, -9], [6, -26], [42, 0], [6, 26], [6, 9], [-36, 9]].map(([u, v]) => [x + k * (u * cos(a) - v * sin(a)), y + k * (u * sin(a) + v * cos(a))]))})`; };
  letters(ink, 'start_words', line('출발', -30, 60, 9, { gap: 0.06 }).shapes, [sx, sy, 26], UP, X, 2.2);
  ink.raw(`  sketch arrows_plan on xy(26 mm) {\n    a = ${arrow(5, (-3 * PI) / 4)}\n    b = ${arrow(10, -PI / 4)}\n  }`, `  arrows = extrude(arrows_plan, 2.2 mm)`);
  // 네 바탕의 가운데에 수놓은 동백꽃. 놀이를 가리지 않도록 옅게 둔다.
  const bloom = (x, y, k) => Array.from({ length: 5 }, (_, i) => { const a = PI / 2 + (i * 2 * PI) / 5, c = (q, d) => [x + k * q * cos(a + d), y + k * q * sin(a + d)]; return `polygon(${pts([c(15, 0), c(48, -0.47), c(63, 0), c(48, 0.47)])})`; });
  part('blooms', '수놓은 꽃', 'Cotton', '#f7efdc').raw(...[[0, -400], [400, 0], [0, 400], [-400, 0]].map(([x, y], i) => `  sketch bloom_${i}_plan on xy(22 mm) {\n${bloom(x, y, 1.15).map((g, k) => `    p${k} = ${g}`).join('\n')}\n  }\n  bloom_${i} = extrude(bloom_${i}_plan, 1.3 mm)`));
  // 출발에서 첫 자리로, 마지막 자리에서 출발로 가는 방향
  part('way', '가는 방향', 'Cotton', '#b5352f').raw(`  sketch way_plan on xy(22 mm) {\n    a = ${arrow([678, -480], PI / 2, 0.8)}\n    b = ${arrow([480, 678], PI, 0.8)}\n    c = ${arrow([-678, 480], -PI / 2, 0.8)}\n    d = ${arrow([-480, -678], 0, 0.8)}\n  }`, `  way = extrude(way_plan, 1.8 mm)`);
  // 가운데는 떠오르는 해
  const sun = part('sun', '가운데의 해', 'Cotton', '#d4622a');
  letters(sun, 'sunrise', [`circle(r: 27 mm)`, ...Array.from({ length: 8 }, (_, i) => `turn(polygon(${pts([[36, -7], [62, 0], [36, 7]])}), ${i * 45} deg)`)], [0, 0, 26], UP, X, 2);
  part('home', '찌모의 물결', 'Cotton', '#3f8079').raw(`  sketch wave_plan on xy(26 mm) {\n${[-26, 0, 26].map((dy, i) => `    w${i} = stroke(${pts(seq(7, (t) => [at(15)[0] + lerp(-46, 46, t), at(15)[1] + dy + 7 * sin(t * 4 * PI)]))}, width: 9 mm)`).join('\n')}\n  }`, `  waves = extrude(wave_plan, 2 mm)`);
  mkdirSync(`${home}/yut-board`, { recursive: true });
  writeFileSync(`${home}/yut-board/stations.json`, JSON.stringify({ unit: 'm', about: '판의 가운데 기준. x 오른쪽, z 앞에 앉은 사람 쪽, y 말이 놓이는 높이. 번호 1..29', y: 0.027, size: 1.5, radius: { small: 0.058, big: 0.098 }, big: BIG, stations: Object.fromEntries(stations.flatMap(([x, z], i) => (i ? [[i, [+(x / 1000).toFixed(3), +(z / 1000).toFixed(3)]]] : []))) }, null, 1) + '\n');
}

// ── 멍석과 방석 ───────────────────────────────────────────
/** 방석의 자리(게임 좌표 m). 앞의 넷이 청 편, 뒤의 넷이 홍 편 */
const CUSHIONS = [[0, 1.3], [-1.1, 1.3], [1.1, 1.3], [1.52, 0], [0, -1.3], [1.1, -1.3], [-1.1, -1.3], [-1.52, 0]];
{ const part = model('yut_mat', '멍석과 방석'), WX = 1800, WY = 1600, N = 32, w = (2 * WY - 76) / N, tones = ['#c9a25c', '#bf9851', '#cfaa68'];
  part('base', '멍석의 바닥', 'Straw', '#b58b48').box('base', [-WX + 20, -WY + 20, 0], [WX - 20, WY - 20, 22], 40);
  const ribs = tones.map((c, i) => part(`rib_${i}`, '짚으로 엮은 골', 'Straw', c));
  ribs.forEach((rib, k) => { const own = seq(N, (_, i) => i).filter((i) => (i * 7 + (i % 5)) % 3 === k); rib.raw(`  sketch rib_plan on yz {\n${own.map((i) => { const y = -WY + 38 + (i + 0.5) * w, f = (u, z) => pt([y + u * w, z]); return `    r${i} = path(${f(-0.5, 20)}, line(${f(0.5, 20)}), line(${f(0.5, 24)}), spline([${f(0.28, 28.6)}, ${f(0, 30)}, ${f(-0.28, 28.6)}, ${f(-0.5, 24)}]))`; }).join('\n')}\n  }`, `  rib = extrude(rib_plan, ${mm(2 * (WX - 34))}, both: true)`); });
  const cords = part('cords', '세로로 엮은 새끼줄', 'Straw', '#9b7238');
  for (let i = 0; i < 9; i++) { const x = -1600 + i * 400; cords.rail(`cord_${i}`, [-WY + 40, 0, WY - 40].map((y) => [x, y, 28.4]), oval(5, 8, 3.2), X); }
  const edge = part('edge', '가장자리', 'Straw', '#a67c40'), e = 24;
  for (const [n, a, b] of [['front', [-WX + e, -WY + e], [WX - e, -WY + e]], ['back', [-WX + e, WY - e], [WX - e, WY - e]], ['left', [-WX + e, -WY + e], [-WX + e, WY - e]], ['right', [WX - e, -WY + e], [WX - e, WY - e]]]) edge.rail(`edge_${n}`, [0, 0.33, 0.67, 1].map((t) => [...lerp(a, b, t), 17]), oval(6, 24, 17, 0.85), n === 'front' || n === 'back' ? [0, 1, 0] : X);
  const thread = part('stitches', '가장자리 바느질', 'Cotton', '#6d4520');
  for (const [n, len, f] of [['x', WX, (u, s) => [u, s * (WY - e)]], ['y', WY, (u, s) => [s * (WX - e), u]]]) for (const s of [1, -1]) { const m = Math.round((len * 2) / 320); thread.raw(`  sketch st_${n}_${s > 0 ? 'a' : 'b'}_plan on xy(31 mm) {\n${seq(m, (t, i) => { const [x, y] = f(lerp(-len + 110, len - 110, t), s), d = 21; return `    s${i} = polygon(${pts(n === 'x' ? [[x - 9, y - d], [x + 2, y - d], [x + 9, y + d], [x - 2, y + d]] : [[x - d, y - 9], [x + d, y - 2], [x + d, y + 9], [x - d, y + 2]])})`; }).join('\n')}\n  }`, `  st_${n}_${s > 0 ? 'a' : 'b'} = extrude(st_${n}_${s > 0 ? 'a' : 'b'}_plan, 3.6 mm)`); }
  const looks = { blue: ['#2c4869', '#5b8199'], red: ['#96353a', '#bd6f5c'] };
  const seatAt = CUSHIONS.map(([x, z]) => [x * 1000, -z * 1000, 28]);
  for (const [team, first] of [['blue', 0], ['red', 4]]) for (const k of [0, 1]) {
    const places = seatAt.slice(first, first + 4).filter((_, i) => (i === 0 || i === 3) === (k === 0));
    const p = part(`cushion_${team}_${k}`, team === 'blue' ? '푸른 방석' : '붉은 방석', 'Cotton', looks[team][k], places);
    p.rev('pad', [0, 0, 0], UP, 'path([0, 0], line([215 mm, 0]), spline([[246 mm, 16 mm], [250 mm, 38 mm], [236 mm, 62 mm], [170 mm, 80 mm], [90 mm, 84 mm], [0, 78 mm]]))');
    part(`trim_${team}_${k}`, '방석의 테와 단추', 'Cotton', k ? '#f1e3c4' : '#e6c98a', places).rail('piping', seq(24, (t) => { const a = ((t * 23) / 24) * 2 * PI; return [250 * cos(a), 250 * sin(a), 38]; }), oval(5, 6, 6), UP, () => 1, { closed: true }).rev('button', [0, 0, 74], UP, 'path([0, 0], line([22 mm, 0]), spline([[18 mm, 9 mm], [0, 13 mm]]))');
  }
  mkdirSync(`${home}/yut-mat`, { recursive: true });
  writeFileSync(`${home}/yut-mat/seats.json`, JSON.stringify({ unit: 'm', about: '멍석의 가운데 기준 방석의 가운데 [x, z]. 0..3 푸른 방석(앞쪽), 4..7 붉은 방석', mat: { size: [3.6, 3.2], top: 0.03 }, cushion: { diameter: 0.5, top: 0.112 }, seats: CUSHIONS }, null, 1) + '\n');
}

// ── 말: 붉은 양의 해의 아기 양 두 마리 ─────────────────────
{ const part = model('yut_piece', '양 모양 말'), at = [[-80, 0, 0], [80, 0, 0]];
  const body = [0, 5, 60], R = [31, 40, 27];
  const on = (th, ph, k = 1) => [body[0] + R[0] * k * sin(ph) * sin(th), body[1] - R[1] * k * cos(th), body[2] + R[2] * k * sin(th) * cos(ph)]; // th: 앞에서 뒤로, ph: 등에서 옆으로
  const puffs = [];
  for (const [th, list] of [[0.35, [0, 2.1, 4.2]], [0.8, [0, 0.9, 1.8, 2.7, -0.9, -1.8]], [2.45, [0, 0.95, 1.9, 2.8, -0.95, -1.9]], [2.95, [0.6, 2.6, 4.6]], [1.35, [2, -2, 3.14]], [1.95, [2, -2, 3.14]]]) for (const ph of list) puffs.push(on(th, ph, 0.93));
  const wool = part('wool', '양털', 'Birch', '#f4ead6', at);
  wool.raw(`  wool = sculpt([\n    ball(${pt(body)}, d: [58 mm, 76 mm, 50 mm]),\n${puffs.map((p) => `    ball(${pt(p)}, d: 21 mm)`).join(',\n')},\n    ball([0, 45 mm, 66 mm], d: 15 mm),\n    ball([0, -32 mm, 103 mm], d: [23 mm, 20 mm, 17 mm]),\n    ball([9 mm, -30 mm, 98 mm], d: 15 mm),\n    ball([-9 mm, -30 mm, 98 mm], d: 15 mm),\n    ball([0, -27 mm, 84 mm], d: [30 mm, 26 mm, 32 mm])\n  ], blend: 3.5 mm, detail: 1.2 mm)`);
  part('face', '얼굴과 귀', 'Birch', '#e2bd92', at).raw(`  face = sculpt([\n    ball([0, -43 mm, 89 mm], d: [27 mm, 27 mm, 29 mm]),\n    ball([0, -54 mm, 83 mm], d: [18 mm, 17 mm, 15 mm]),\n    limb([[13 mm, -36 mm, 91 mm], [22 mm, -38 mm, 87 mm], [28 mm, -40 mm, 81 mm]], d: [[8 mm, 5 mm, 9 mm], [11 mm, 5 mm, 10 mm], 5 mm], pair: true)\n  ], blend: 4 mm, detail: 1 mm)`);
  const horns = part('horns', '말린 뿔', 'Birch', '#c08d4b', at);
  both((s, side) => horns.rail(`horn_${side}`, seq(12, (t) => { const a = 0.9 - t * 5.2, q = 12.5 - 5.5 * t; return [s * (15 + 9 * t), -31 - q * cos(a) * 0.9, 97 + q * sin(a) * 0.9]; }), oval(6, 5.2, 5.2), X, (t) => 1 - 0.72 * t));
  const eyes = part('eyes', '눈과 코', 'Birch', '#2f211a', at);
  both((s, side) => eyes.rev(`eye_${side}`, [s * 9.2, -52.6, 92], unit([s * 0.55, -1, 0.12]), 'path([0, 0], line([2.6 mm, 0]), spline([[2 mm, 1.4 mm], [0, 2 mm]]))'));
  eyes.rev('nose', [0, -61.4, 84.5], [0, -1, 0.25], 'path([0, 0], line([3.2 mm, 0]), spline([[2.4 mm, 1.4 mm], [0, 2 mm]]))');
  const legs = part('legs', '다리', 'Birch', '#e2bd92', at), hooves = part('hooves', '발굽', 'Birch', '#5a3b26', at);
  for (const [i, [x, y]] of [[15, -18], [-15, -18], [15, 27], [-15, 27]].entries()) { legs.rev(`leg_${i}`, [x, y, 18], UP, [[0, 0], [6.4, 0], [6, 12], [8, 26], [0, 26]]); hooves.rev(`hoof_${i}`, [x, y, 11], UP, [[0, 0], [7.4, 0], [6.8, 8], [0, 8]]); }
  for (const [i, [team, color, title]] of [['blue', '#2f5a93', '푸른'], ['red', '#b8373b', '붉은']].entries()) {
    const coat = part(`coat_${team}`, `${title} 등덮개`, 'Birch', color, [at[i]]);
    const TH = seq(7, (t) => lerp(1.08, 2.18, t)), PH = seq(11, (t) => lerp(-1.62, 1.62, t));
    coat.raw(`  coat = skin([\n${PH.map((ph) => `    ${pts(TH.map((th) => on(th, ph, 1.075)))}`).join(',\n')}\n  ], thick: 2.4 mm, side: both)`);
    coat.rev('base', [0, 2, 0], UP, [[0, 0], [43, 0], [43, 8], [39.5, 12], [0, 12]]);
    coat.rev('collar_bell', [0, -38, 70], [0, -1, -0.1], 'path([0, 0], line([5 mm, 0]), spline([[5.6 mm, 4 mm], [3.6 mm, 8 mm], [0, 9.5 mm]]))');
    const gold = part(`gold_${team}`, '금빛 테', 'Birch', '#dcae4e', [at[i]]);
    const loop = [...PH.map((ph) => on(TH[0], ph, 1.1)), ...TH.slice(1, -1).map((th) => on(th, PH.at(-1), 1.1)), ...[...PH].reverse().map((ph) => on(TH.at(-1), ph, 1.1)), ...TH.slice(1, -1).reverse().map((th) => on(th, PH[0], 1.1))];
    gold.rail('rim', loop, oval(4, 1.8, 1.8), (_, k) => unit(sub(loop[k], body)), () => 1, { closed: true });
  } }

// ── 새해 봉투 ─────────────────────────────────────────────
{ const part = model('envelope', '새해 봉투'), A = 48, B = 100;
  const puff = (x, z, d) => { const q = max(0, 1 - abs(x / A) ** 4) * max(0, 1 - abs(z / B) ** 6); return d * (0.7 + 2.9 * q ** 0.6); };
  const paper = part('paper', '한지 봉투', 'Hanji', '#f5ebd6'), U = [-1, -0.92, -0.6, 0, 0.6, 0.92, 1].map((u) => u * A), V = [-1, -0.95, -0.6, 0, 0.6, 0.95, 1].map((v) => v * B);
  const sheet = (s) => V.map((z) => U.map((x) => { const e = abs(x) === A || abs(z) === B; return [x, e ? 0 : -s * puff(x, z, 1), z]; }));
  paper.sew('sleeve', [sheet(1), sheet(-1).map((r) => [...r].reverse())]);
  const flap = part('flap', '덮개', 'Hanji', '#ead9b8');
  flap.raw(`  sketch flap_plan on xz(3.2 mm) { area = path([-47 mm, 99 mm], line([-47 mm, 66 mm]), spline([[-34 mm, 52 mm], [-14 mm, 42 mm], [0, 39 mm], [14 mm, 42 mm], [34 mm, 52 mm], [47 mm, 66 mm]]), line([47 mm, 99 mm])) }`, `  flap = extrude(flap_plan, 1.2 mm)`);
  const cord = part('cord', '붉은 매듭', 'Silk', '#b8322c'), K = [0, -6.6, 42];
  cord.raw(`  sketch band_plan on xz(2.6 mm) { band = rect(9 mm, 199 mm) }`, `  band = extrude(band_plan, 2.6 mm)`);
  // 생쪽매듭: 가운데 매듭과 세 귀, 아래의 술
  for (const [i, [a, len, w]] of [[PI / 2, 21, 7.5], [PI * 0.06, 22, 8], [PI * 0.94, 22, 8]].entries()) cord.rail(`loop_${i}`, seq(11, (t) => { const b = ((t * 10) / 11) * 2 * PI, u = 4 + (len * (1 - cos(b))) / 2, v = w * sin(b); return [K[0] + u * cos(a) - v * sin(a), K[1] - 1, K[2] + u * sin(a) + v * cos(a)]; }), oval(5, 2.3, 2.3), FRONT, () => 1, { closed: true });
  cord.rev('bead', [0, -4, 42], FRONT, 'path([0, 0], line([8 mm, 0]), spline([[8.6 mm, 3 mm], [5 mm, 6 mm], [0, 7 mm]]))');
  both((s, side) => { cord.rail(`string_${side}`, [[s * 2, -7, 38], [s * 5, -7.4, 24], [s * 6.5, -7, 10]], oval(4, 1.7, 1.7), X); cord.rev(`tassel_${side}`, [s * 7, -6.6, -32], [-s * 0.01, 0, 1], [[0, 0], [6, 0], [4.6, 30], [3.6, 36], [4.4, 40], [1.6, 45], [0, 45]]); });
  const gold = part('gold', '금빛 글자와 구슬', 'enamel', '#c9953a');
  gold.rev('jewel', [0, -10.4, 42], FRONT, 'path([0, 0], line([4 mm, 0]), spline([[3 mm, 1.6 mm], [0, 2.2 mm]]))');
  both((s, side) => gold.rev(`cap_${side}`, [s * 6.8, -6.6, 3], UP, [[0, 0], [4.8, 0], [4.8, 5], [0, 5]]));
  const words = part('words', '봉투의 글자', 'enamel', '#7d2a22'), g = [...'새해복'].flatMap((c, i) => glyph(c, 18, -20 - i * 24, 19, 2.6, { sides: 10 }).shapes);
  letters(words, 'words', g, [0, -2.8, 0], FRONT, X, 1.6); }

// ── 사진 액자 ─────────────────────────────────────────────
{ const part = model('photo_frame', '가족사진 액자'), PX = 1212, bow = (x, a, b, h) => lerp(a, b, 1) * 0 + b + (a - b) * (1 - (x / h) ** 2);
  const wood = part('posts', '나무 기둥', 'Walnut', '#83522b');
  both((s, side) => {
    wood.raw(`  frame post_${side}_seat = place(origin: ${pt([s * PX, 45, 60])}, z: [0, -1, 0], x: [1, 0, 0])`, `  sketch post_${side}_plan on post_${side}_seat { area = rect(150 mm, 1700 mm, center: [0, 850 mm]) }`, `  post_${side} = extrude(post_${side}_plan, 90 mm)`, `  post_${side}_edge = chamfer(edges(post_${side}.end), 9 mm)`);
    wood.box(`foot_${side}`, [s * PX - 95, -210, 0], [s * PX + 95, 330, 92], 26).raw(`  foot_${side}_edge = chamfer(edges(foot_${side}.top), 14 mm)`);
    wood.rail(`brace_${side}`, [[s * PX, 285, 80], [s * PX, 40, 640]], [[-26, -20], [26, -20], [26, -20], [26, 20], [26, 20], [-26, 20], [-26, 20], [-26, -20]], X);
  });
  const arch = (a, b, h, n = 13) => seq(n, (t) => { const x = lerp(-h, h, t); return [x, bow(x, a, b, h)]; });
  const slab = (p, id, low, high, y0, t, h) => p.raw(`  sketch ${id}_plan on xz(${mm(-y0)}) { area = path(${pt(low[0])}, spline(${pts(low.slice(1))}), line(${pt(high.at(-1))}), spline(${pts([...high].reverse().slice(1))})) }`, `  ${id} = extrude(${id}_plan, ${mm(t)})`);
  const head = part('head', '현판', 'Walnut', '#83522b');
  slab(head, 'head', arch(1742, 1700, 1300), arch(2096, 1968, 1300), 40, 88, 1300);
  head.raw(`  head_edge = chamfer(edges(head.end), 9 mm)`);
  const panel = part('panel', '현판의 바탕', 'Walnut', '#254f55');
  slab(panel, 'panel', arch(1782, 1750, 1095), arch(2052, 1962, 1095), -46, 5);
  // 휜 현판을 따라 한 글자씩 놓은 인사말
  const words = part('words', '새해 인사', 'enamel', '#f7ebcd'), H = 128, K = 17, text = '2027 새해 복 많이 받으세요', shapes = []; let x = 0;
  const run = (put) => { x = 0; for (const c of text) { if (c === ' ') { x += H * 0.42; continue; } const g = glyph(c, 0, 0, H, K, { sides: 12 }); if (put) put(c, x, g.width); x += g.width + H * 0.13; } return x - H * 0.13; };
  const total = run(); run((c, at0, wide) => { const cx = at0 - total / 2 + wide / 2; shapes.push(...glyph(c, cx - wide / 2, bow(cx, 1917, 1856, 1095) - H / 2, H, K, { sides: 10 }).shapes); });
  letters(words, 'words', shapes, [0, -50, 0], FRONT, X, 11);
  // 금빛 안쪽 테
  const gold = part('gold', '금빛 테', 'enamel', '#c8963f'), IN = 1137;
  gold.rail('bead', [[-IN, -40, 330], [-IN, -40, 1000], [-IN, -40, 1640], ...seq(9, (t) => { const u = lerp(-IN + 40, IN - 40, t); return [u, -46, bow(u, 1734, 1694, 1300)]; }), [IN, -40, 1640], [IN, -40, 1000], [IN, -40, 330]], oval(5, 7, 7), FRONT);
  gold.rail('sill_bead', [[-IN, -52, 337], [0, -52, 337], [IN, -52, 337]], oval(5, 7, 7), FRONT);
  const sill = part('sill', '아래 가로대', 'Walnut', '#83522b'); sill.box('sill', [-1150, -36, 92], [1150, 40, 335]);
  // 아래에는 세 겹으로 새긴 물결
  for (const [i, [name, color, z, a, n, ph, y]] of [['far', '#2f6a70', 292, 11, 6, 0.4, -36], ['mid', '#4f9792', 236, 14, 5, 2.2, -46], ['near', '#8fc1b6', 176, 16, 4, 4.4, -56]].entries()) {
    const top = seq(n * 6 + 1, (t) => { const u = t * n * 2 * PI + ph; return [lerp(1140, -1140, t), z + a * sin(u) + a * 0.35 * sin(2 * u + 0.8)]; });
    part(`wave_${name}`, '새긴 물결', 'Walnut', color).raw(`  sketch wave_plan on xz(${mm(-y)}) { area = path([-1140 mm, 100 mm], line([1140 mm, 100 mm]), line(${pt(top[0])}), spline(${pts(top.slice(1))})) }`, `  wave = extrude(wave_plan, 11 mm)`);
  }
  // 동백꽃 다발
  const petals = part('petals', '동백꽃', 'Silk', '#bf3138'), stamen = part('stamens', '동백 꽃술', 'Silk', '#e9b64a'), leaf = part('leaves', '동백 잎', 'Silk', '#3d6845');
  const flowers = [[-1238, 1800, 104], [-1090, 1690, 84], [-1246, 1610, 74], [1238, 1800, 104], [1090, 1690, 84], [1246, 1610, 74], [-1230, 300, 92], [1230, 300, 92]];
  flowers.forEach(([fx, fz, r], i) => {
    const s = Math.sign(fx), n = unit([s * 0.16 * (i % 2 ? -1 : 1), -1, 0.16]), e1 = unit(cross(n, UP)), e2 = cross(e1, n), o = [fx, fz > 1000 ? -58 : -72, fz], turn = i * 1.3;
    const at = (a, q, h) => add(add(add(o, e1, q * cos(a)), e2, q * sin(a)), n, h);
    const whorl = (id, R, h0, h1, ph) => petals.sew(id, [[[0.16, h0 - 6], [0.62, h0 + (h1 - h0) * 0.25], [1, h1], [0.93, h1 + 5], [0.5, h0 + (h1 - h0) * 0.3 + 7], [0.14, h0 + 5]].map(([q, h]) => { const l = seq(21, (t) => { const a = t * 2 * PI; return at(a + ph, R * q * (1 - 0.17 * abs(cos(2.5 * a)) ** 3 * (q > 0.5 ? 1 : 0.2)), h + (q > 0.8 ? 5 * abs(sin(2.5 * a)) : 0)); }); l[20] = l[0]; return l; })]);
    whorl(`open_${i}`, r, 0, r * 0.2, turn); whorl(`cup_${i}`, r * 0.62, r * 0.12, r * 0.5, turn + 0.63);
    stamen.rev(`stamen_${i}`, add(o, n, r * 0.1), n, [[0, 0], [r * 0.17, 0], [r * 0.22, r * 0.4], [r * 0.12, r * 0.45], [0, r * 0.4]]);
    for (const [k, a] of (r > 90 ? [0.4, 2.5, 4.4] : [1.5, 4.0]).entries()) { const q = turn + a, L = r * 1.75, W = r * 0.42, t0 = r * 0.55, mid = at(q, t0 + (L - t0) * 0.45, -4), side = add(e1, [0, 0, 0], 0), v = add(e1.map((c) => -c * sin(q)), e2, cos(q));
      leaf.sew(`leaf_${i}_${k}`, [[[0, 0.1, -8], [0.22, 0.72, 0], [0.48, 1, 5], [0.76, 0.66, 2], [1, 0.07, -8]].map(([t, wd, h]) => { const c = add(at(q, lerp(t0, L, t), 0), n, h - 4), l = [add(c, v, W * wd), add(c, n, 11 * wd + 1), add(c, v, -W * wd), add(c, n, -5 * wd - 2)]; return [...l, l[0]]; })]); }
  });
}

// ── 조립 ────────────────────────────────────────────────
const asm = {};
for (const [id, { title, uses }] of Object.entries(assemblies)) asm[`${id}.asm`] = `partdown 3\nassembly "${title}" {\n${uses.map((u) => `  use ${u.name} = part("${u.file}.part")`).join('\n')}\n\n${uses.map((u) => `  frame at_${u.name} = place(origin: ${pt(u.at)}, z: [0, 0, 1], x: [1, 0, 0])\n  joint fix_${u.name} = fixed(at_${u.name}, ${u.name}.origin, same_way: true)`).join('\n')}\n}\n`;
// 한자리에 늘어놓은 모습: 멍석 위의 윷판과 말, 윷가락, 그 뒤의 액자
const lay = (deg) => { const a = (deg * PI) / 180; return `z: [0, 0, 1], x: [${cos(a).toFixed(5)}, ${sin(a).toFixed(5)}, 0]`; };
const scene = { yut_mat: [[0, 0, 0], lay(0)], yut_board: [[-190, 0, 30], lay(0)], yut_piece: [[-190 + 330, -600, 57], lay(0)], yut: [[930, 40, 32], lay(24)], envelope: [[900, 560, 36], `z: [0.2, -0.978, 0.05], x: [0.978, 0.2, 0]`], photo_frame: [[0, 2150, 0], lay(0)] };
asm['main.asm'] = `partdown 3\nassembly "가족 놀이 소품" {\n${Object.keys(scene).map((k) => `  use ${k} = assembly("${k}.asm")`).join('\n')}\n\n${Object.entries(scene).map(([k, [o, d]]) => `  frame spot_${k} = place(origin: ${pt(o)}, ${d})\n  joint stand_${k} = fixed(spot_${k}, ${k}.world, same_way: true)`).join('\n')}\n}\n`;
save(out, files, asm, { title: '가족 놀이 소품' });
console.log('파일', files.length);
