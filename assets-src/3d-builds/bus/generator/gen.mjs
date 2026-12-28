/** 가족 해돋이 버스의 Partdown 파일을 만든다. 사용법: node gen.mjs 프로젝트폴더 */
import * as S from './shape.mjs';
import { PartFile, save, seq, both, oval, mm, pt, pts, dir, add, sub, unit, cross, lerp, spow, resample, rounded } from './lib.mjs';
import { line } from './hangul.mjs';
const { sin, cos, PI, abs, max, min, sqrt, hypot } = Math;
const { HUB, ARCH, ROWS } = S;
const out = process.argv[2];
const C = { sea: '#4f9792', cream: '#f0e4cb', chrome: '#d8dbde', leather: '#b07c50', backing: '#7d4a28', piping: '#efe2c6', wood: '#8c4f28', ash: '#c8965a', deck: '#a98055', dark: '#1d1a18', rubber: '#2b2a29', glass: '#dfeaec', red: '#b5352c' };
const files = [];
const part = (file, title, material, color) => { const p = new PartFile(file, title, material, color); files.push(p); return p; };
const W = 945; // 실내의 절반 너비

// ── 몸통 ────────────────────────────────────────────────
const shell = part('shell', '몸통', '1018 steel', C.sea);
const P = S.patches();
shell.raw(`  param arch_r = ${mm(ARCH.r)} in 395..415 mm "바퀴집 반지름"`);
shell.note('앞, 뒤, 옆, 위를 점의 격자로 만들고, 두 색이 만나는 허리선에서 나누었다');
for (const [k, rows] of Object.entries(P)) shell.raw(`  let ${k} = [\n${rows.map((r) => `    ${pts(r)}`).join(',\n')}\n  ]`);
shell.raw(`  body = sew([${Object.keys(P).join(', ')}])`);
shell.note('실내: 뒤로 갈수록 한 단씩 높아지는 바닥');
const steps = [[-2250, ROWS[0].floor], [-1195, ROWS[0].floor], [-1195, ROWS[1].floor], [-115, ROWS[1].floor], [-115, ROWS[2].floor], [965, ROWS[2].floor], [965, ROWS[3].floor], [2060, ROWS[3].floor], [2060, 1700], [-2250, 1100]];
shell.raw(`  sketch cavity_plan on yz { area = polygon(${pts(steps)}) }`, `  cavity = cut(cavity_plan, depth: ${mm(W * 2)}, both: true)`);
shell.note('옆선: 줄마다 파도처럼 오르내리며 타는 곳이 열린다');
shell.raw(`  sketch opening_plan on yz { area = polygon(${pts([[-2230, 2300], ...S.WAVE.map(([y, z]) => [y, z]), [2060, 2300]])}, corner: [0, ${S.WAVE.map((p) => mm(p[2])).join(', ')}, 0]) }`, `  opening = cut(opening_plan, depth: 2600 mm, both: true)`);
shell.note('앞바퀴집은 실내로 둥글게 들어온다');
both((s, side) => shell.raw(`  frame housing_${side}_seat = place(origin: ${pt([s * 628, -HUB.y, ARCH.z])}, z: [${s}, 0, 0], x: [0, ${s}, 0])`, `  sketch housing_${side}_plan on housing_${side}_seat { area = circle(r: ${mm(ARCH.r + 6)}) & rect(1000 mm, 600 mm, center: [0, 400 mm]) }`, `  housing_${side} = extrude(housing_${side}_plan, ${mm(970 - 628)})`));
const arches = (p, r) => both((s, side) => { for (const [w, y, deep] of [['front', -HUB.y, 560], ['rear', HUB.y, 430]]) p.raw(
  `  frame arch_${w}_${side}_seat = place(origin: ${pt([s * 1200, y, ARCH.z])}, z: [${s}, 0, 0], x: [0, ${s}, 0])`, `  sketch arch_${w}_${side}_plan on arch_${w}_${side}_seat { hole = circle(r: ${r}) }`, `  arch_${w}_${side} = cut(arch_${w}_${side}_plan, depth: ${mm(deep)})`); });
shell.note('둥근 펜더 네 개를 몸통에 붙인다');
both((s, side) => { for (const w of ['front', 'rear']) shell.sew(`fender_${w}_${side}`, [S.fenderY[w].map((y) => S.fenderLoop(w, s, y))]); });
shell.note('바퀴집'); arches(shell, 'arch_r');
// 웃는 입 모양의 그릴 자리
const mouth = (g = 0) => { const up = seq(9, (t) => { const u = t * 2 - 1; return [(418 + g) * u, 664 + g + 26 * u * u]; }), low = seq(11, (t) => { const u = 1 - t * 2; return [(418 + g) * spow(u, 0.9), 664 - g + 26 * u * u - 138 * (1 - u * u) ** 0.62 - 10]; }); return [...up, [(436 + g), 672], ...low.slice(1, -1), [-(436 + g), 672]]; };
shell.raw(`  sketch mouth_plan on xz(3200 mm) { area = spline(${pts(mouth())}) }`, `  mouth = cut(mouth_plan, depth: 420 mm)`);
shell.note('헤드램프가 들어앉는 자리');
shell.raw(`  sketch lamp_plan on xz(3200 mm) { a = circle(r: 151 mm, center: [800 mm, 712 mm])\n    b = circle(r: 151 mm, center: [-800 mm, 712 mm]) }`, `  lamp_seats = cut(lamp_plan, depth: 330 mm)`);
shell.note('뒤 엔진 덮개의 틈');
shell.plate('lid_gap', [0, 3200, 840], [0, 1, 0], [-1, 0, 0], 'rect(860 mm, 520 mm, corner: 90 mm) - rect(852 mm, 512 mm, corner: 86 mm)', 460, { cut: true });
shell.raw('', `  color arch_front_left + arch_front_right + arch_rear_left + arch_rear_right + mouth + lamp_seats "${C.dark}"`, `  color body.bottom "${C.dark}"`, `  color cavity + opening + housing_left + housing_right "${C.cream}"`, `  color lid_gap "#2c2a25"`,
  ...Object.keys(P).flatMap((k, i) => (k.endsWith('_low') ? [] : [`  color body.side(patch[${i}]) "${C.cream}"`])));
const hubs = [];
both((s, side) => { for (const [w, y] of [['front', -HUB.y], ['rear', HUB.y]]) hubs.push(`  frame hub_${w}_${side} = place(origin: ${pt([s * HUB.x, y, HUB.z])}, z: [${s}, 0, 0], x: [0, 0, 1])`); });
shell.raw(...hubs);

// ── 발판 ────────────────────────────────────────────────
const boards = part('step_boards', '나무 발판', 'Oak', C.deck), stepTrim = part('step_trim', '발판 테두리', '304 stainless', C.chrome), sills = part('sills', '발판 받침', '1018 steel', C.sea);
both((s, side) => {
  for (const i of [0, 1, 2]) boards.box(`slat_${side}_${i}`, [s > 0 ? 962 + i * 41 : -(962 + i * 41 + 36), -1172, 352], [s > 0 ? 962 + i * 41 + 36 : -(962 + i * 41), 1172, 370]);
  sills.box(`tray_${side}`, [s > 0 ? 900 : -1084, -1180, 296], [s > 0 ? 1084 : -900, 1180, 352]);
  stepTrim.rail(`edge_${side}`, [-1176, -400, 400, 1176].map((y) => [s * 1087, y, 344]), oval(8, 9, 29, 0.6));
});

// ── 옆선의 나무 난간 ────────────────────────────────────────
const cap = part('gunwale', '나무 옆선', 'Walnut', C.wood);
{ const wall = (y, z) => S.sideAt(y, 1000) + 1 - 0.0001 * max(0, z - 900) ** 2 - 26, yb = 2064, r = 80;
  const left = S.waveLine(60, 8).filter((p) => p[0] < yb - r - 20).map(([y, z]) => [wall(y, z), y, z]), ex = wall(1950, 1390) - r;
  const turn = seq(6, (t) => { const a = (t * PI) / 2; return [ex + r * cos(a), yb - r + r * sin(a), 1396]; }), across = seq(15, (t) => { const x = lerp(1, -1, t) * (ex - 40); return [x, yb, max(1396, S.topAt(x, yb) + 1)]; });
  const half = [...left, ...turn], path = resample([...half, ...across, ...half.map(([x, y, z]) => [-x, y, z]).reverse()], 521);
  // 단면의 가로 방향은 언제나 바깥쪽을 본다
  const side = path.map(([x, y]) => { const s = Math.sign(x), u = abs(x) - ex, v = y - (yb - r); return v <= 0 ? [s, 0, 0] : u <= 0 ? [0, 1, 0] : unit([s * u, v, 0]); });
  cap.rail('gunwale', path, oval(8, 33, 12, 0.72).map(([u, v]) => [u, v + 5]), (_, i) => side[i]); }

// ── 허리의 크롬 띠와 옆 손잡이 ─────────────────────────────
const belt = part('belt', '허리 크롬 띠', '304 stainless', C.chrome), strip = oval(6, 9, 16, 0.9);
const onSide = (s, y, z, d = 0) => [s * (S.sideAt(y, z) + d), y, z];
const nose = (end, yTo) => { let l = S.around(end, S.beltZ(end * 2900), 41).filter((p) => abs(p[1]) > 2350); l = l.map((p) => { const o = [p[0] * 0.5, end * 2100, S.beltZ(p[1])]; return S.hit(o, unit([p[0] - o[0], p[1] - o[1], 0])); }); const ys = seq(4, (t) => lerp(yTo, end * 2300, t)); return [...ys.map((y) => onSide(1, y, S.beltZ(y))), ...(l[0][0] > 0 ? l : l.reverse()), ...ys.reverse().map((y) => onSide(-1, y, S.beltZ(y)))]; };
const outward = (path) => path.map((p, i) => { const T = unit(sub(path[min(path.length - 1, i + 1)], path[max(0, i - 1)])); return unit(cross(T, [0, 0, 1])); });
for (const [name, end, y] of [['front', -1, -1172], ['rear', 1, 1645]]) { const l = nose(end, y), o = outward(l); belt.rail(`belt_${name}`, l, strip, (_, i) => o[i]); }
both((s, side) => { for (const [i, y0, y1] of [[1, -520, -92], [2, 560, 988]]) belt.rail(`belt_${i}_${side}`, seq(4, (t) => onSide(s, lerp(y0, y1, t), S.beltZ(lerp(y0, y1, t)))), strip, [s, 0, 0]); });
const grips = part('grips', '크롬 손잡이', '304 stainless', C.chrome);
// 네 점을 지나는 손잡이. 모서리는 짧은 곡선으로 돌린다.
const handle = (name, [a, b, c, d], r, w) => { const n = unit(cross(sub(c, b), sub(a, b))), arc = (p, u, v) => seq(4, (t) => add(add(add(p, u, r * (1 - t) ** 2), v, r * t ** 2), [0, 0, 0])); grips.rail(name, [a, ...arc(b, unit(sub(a, b)), unit(sub(c, b))), ...arc(c, unit(sub(b, c)), unit(sub(d, c))), d], oval(5, w / 2, w / 2), n); };
both((s, side) => { for (const [i, y, z] of [[0, -1192, 800], [1, -488, 760], [2, 592, 860], [3, 1722, 1080]]) { const h = i === 3 ? 150 : 230, f = (z) => S.sideAt(y, z); handle(`grip_${i}_${side}`, [[s * (f(z) - 4), y, z], [s * (f(z) + 44), y, z], [s * (f(z + h) + 44), y, z + h], [s * (f(z + h) - 4), y, z + h]], 26, 18); } });

// ── 앞 얼굴 ──────────────────────────────────────────────
const face = part('face', '그릴과 램프 테두리', '304 stainless', C.chrome), F = [0, -1, 0];
const LAMP = { x: 800, y: -2934, z: 712, r: 150 };
{ const l = mouth(2).map(([x, z]) => [x, S.frontAt(x, z) - 2, z]), o = resample([...l, l[0]], 49).slice(0, -1); face.rail('mouth_ring', o, oval(6, 11, 11), F, () => 1, { closed: true });
  for (const [i, k] of [0.2, 0.4, 0.6, 0.8].entries()) { const u0 = (1 - (k * 1.02) ** (1 / 0.62)) ** 0.5; face.rail(`slat_${i}`, seq(11, (t) => { const u = lerp(-1, 1, t) * u0, x = 418 * spow(u, 0.95), z = 662 + 26 * u * u - k * 146; return [x, S.frontAt(x, z) + 22, z]; }), oval(6, 12, 9), F); } }
both((s, side) => {
  face.rev(`lamp_ring_${side}`, [s * LAMP.x, LAMP.y, LAMP.z], F, [[148, -30], [149, 20], [160, 27], [174, 14], [180, -8], [178, -40]]);
  const y = -2890; face.rev(`signal_ring_${side}`, [s * 812, y, 486], F, [[34, -30], [34, 6], [40, 10], [48, 0], [48, -30]]);
});
const emblem = part('emblem', '해돋이 엠블럼', 'enamel', '#f3e6cb'), sunrise = part('emblem_sun', '엠블럼의 해', 'enamel', '#d4622a');
const sunBadge = (id, o, f, x, k) => {
  face.rev(`${id}_ring`, o, f, [[56 * k, -16], [56 * k, 8], [61 * k, 13], [67 * k, 10], [70 * k, 3], [70 * k, -16]]);
  emblem.rev(`${id}_disc`, o, f, [[0, -10], [58 * k, -10], [58 * k, 5], [0, 5]]);
  sunrise.raw(`  frame ${id}_seat = place(origin: ${pt(add(o, f, 4))}, z: ${dir(f)}, x: ${dir(x)})`, `  sketch ${id}_plan on ${id}_seat {
    sun = circle(r: ${mm(21 * k)}) & rect(${mm(90 * k)}, ${mm(30 * k)}, center: [0, ${mm(9 * k)}])
    rays = ${[18, 54, 90, 126, 162].map((a) => `turn(rect(${mm(17 * k)}, ${mm(6 * k)}, center: [${mm(38 * k)}, 0]), ${a} deg)`).join(' + ')}
    sea = rect(${mm(86 * k)}, ${mm(6 * k)}, center: [0, ${mm(-16 * k)}]) + rect(${mm(56 * k)}, ${mm(6 * k)}, center: [0, ${mm(-29 * k)}])
  }`, `  ${id}_sunrise = extrude(${id}_plan, 3 mm)`); };
{ const o = [0, S.frontAt(0, 806) + 4, 806]; sunBadge('nose', o, S.normalAt([0, S.frontAt(0, 806), 806]), [1, 0, 0], 1.12); }
const headlamps = part('headlamps', '헤드램프', '6061-T6', '#fff0cc'), lens = part('lamp_glass', '헤드램프 유리', 'borosilicate', C.glass);
both((s, side) => { const o = [s * LAMP.x, LAMP.y, LAMP.z];
  headlamps.rev(`lamp_${side}`, o, F, 'path([0, -58 mm], line([96 mm, -58 mm]), line([149 mm, -8 mm]), line([147 mm, 4 mm]), spline([[118 mm, -22 mm], [74 mm, -42 mm], [24 mm, -48 mm]]), line([20 mm, -18 mm]), spline([[12 mm, -6 mm], [0, -2 mm]]))');
  lens.rev(`dome_${side}`, o, F, 'path([0, 12 mm], line([149 mm, 12 mm]), spline([[124 mm, 36 mm], [70 mm, 52 mm], [0, 58 mm]]))'); });
const signals = part('signals', '방향 지시등', 'PC', '#f0a13a');
both((s, side) => signals.rev(`signal_${side}`, [s * 812, -2890, 486], F, 'path([0, -10 mm], line([34.5 mm, -10 mm]), line([34.5 mm, 5 mm]), spline([[25 mm, 17 mm], [0, 24 mm]]))'));

// ── 범퍼와 번호판 ──────────────────────────────────────────
const bumper = part('bumpers', '범퍼', '304 stainless', C.chrome);
for (const [w, e, l, z] of [['front', -1, [[0, 3020], [300, 3018], [560, 3006], [800, 2972], [960, 2905], [1050, 2800], [1084, 2690], [1092, 2580]], 414], ['rear', 1, [[0, 3032], [300, 3030], [560, 3018], [780, 2986], [930, 2924], [1020, 2830], [1064, 2720], [1080, 2600]], 414]]) {
  const half = resample(l.map(([x, y]) => [x, e * y, z]), 18), path = [...half.slice(1).reverse().map(([x, y, h]) => [-x, y, h]), ...half], o = outward(path).map((v) => (v[1] * e < 0 ? v.map((q) => -q) : v));
  o[0] = o[1]; o[o.length - 1] = o.at(-2);
  bumper.rail(`${w}_blade`, path, oval(10, 13, 44, 0.75), (_, i) => o[i], (t) => 1 - 0.45 * max(0, abs(t * 2 - 1) - 0.95) / 0.05);
  both((s, side) => {
    const x = s * 330, y = e * (w === 'front' ? 3020 : 3032);
    bumper.sew(`${w}_overrider_${side}`, [seq(9, (t) => { const zz = z - 72 + 150 * t, r = max(0.05, 1 - abs((t - 0.46) / 0.56) ** 2.6) ** 0.5; const q = oval(8, 21 * r, 19 * r).map(([a, b]) => [x + a, y + e * (b - 4), zz]); q[8] = q[0]; return q; })]);
    bumper.pipe(`${w}_bracket_${side}`, [[x, y - e * 8, z], [x, y - e * 170, z]], 34, 0);
  });
}
const plates = part('plates', '번호판', '6061-T6', '#f4f1ea'), letters = part('plate_letters', '번호판 글자', 'enamel', '#23324f'), plateFrame = part('plate_frames', '번호판 틀', '304 stainless', C.chrome);
for (const [w, y, z, end] of [['front', -2990, 318, -1], ['rear', S.rearAt(0, 545) + 18, 520, 1]]) {
  const zz = [0, end, 0], x = [-end, 0, 0], o = [0, y, z];
  plates.plate(`${w}_plate`, add(o, zz, -5), zz, x, 'rect(330 mm, 92 mm, corner: 8 mm)', 5);
  plateFrame.plate(`${w}_frame`, add(o, zz, -9), zz, x, 'rect(344 mm, 106 mm, corner: 12 mm) - rect(326 mm, 88 mm, corner: 7 mm)', 12);
  plateFrame.plate(`${w}_backing`, add(o, zz, -60), zz, x, 'rect(220 mm, 60 mm)', 56);
  const { shapes } = line('2027 새해', -29, 58, 8, { sides: 10, gap: 0.13, space: 0.28 });
  letters.raw(`  frame ${w}_text_seat = place(origin: ${pt(add(o, zz, -1))}, z: ${dir(zz)}, x: ${dir(x)})`, `  sketch ${w}_text on ${w}_text_seat {\n${shapes.map((g, i) => `    s${i} = ${g}`).join('\n')}\n  }`, `  ${w}_letters = extrude(${w}_text, 2.5 mm)`);
}

// ── 뒤 ──────────────────────────────────────────────────
const tailRings = part('tail_rings', '후미등 테두리', '304 stainless', C.chrome), tail = part('taillamps', '후미등', 'PC', '#b3160f'), blink = part('rear_signals', '뒤 방향 지시등', 'PC', '#e08a24');
both((s, side) => { for (const [x, y, z, r, q, name] of [[806, 2944, 700, 62, tail, 'stop'], [806, 2912, 560, 36, blink, 'turn']]) {
  const o = [s * x, y, z];
  tailRings.rev(`${name}_ring_${side}`, o, [0, 1, 0], [[r, -26], [r, 18], [r + 7, 23], [r + 14, 8], [r + 14, -26]]);
  q.rev(`${name}_lens_${side}`, o, [0, 1, 0], `path([0, 0], line([${mm(r + 0.5)}, 0]), line([${mm(r + 0.5)}, 17 mm]), spline([[${mm(r * 0.72)}, 34 mm], [0, 42 mm]]))`);
} });
const louvers = part('louvers', '엔진 덮개의 숨구멍', '1018 steel', C.sea);
both((s, side) => { for (const i of [0, 1, 2, 3, 4]) { const z = 690 + i * 38; louvers.rail(`louver_${i}_${side}`, seq(5, (t) => { const x = s * 215 + lerp(-130, 130, t); return [x, S.rearAt(x, z) - 2, z]; }), [[0, -9], [17, -9], [13, 3], [0, 13], [-8, 13], [-8, -9], [0, -9]], [0, 1, 0]); } });
handle('lid_handle', [[-62, S.rearAt(0, 622) - 6, 622], [-62, S.rearAt(0, 622) + 34, 622], [62, S.rearAt(0, 622) + 34, 622], [62, S.rearAt(0, 622) - 6, 622]], 20, 15);

// ── 의자 ────────────────────────────────────────────────
const seats = part('seats', '가죽 의자', 'Leather', C.leather), piping = part('piping', '의자 파이핑', 'Leather', C.piping), backs = part('seat_backs', '나무 등판', 'Walnut', C.wood), bases = part('seat_bases', '의자 받침', '1018 steel', C.sea);
const BW = 898, PLEATS = 5, P0 = 186, P1 = 816, PW = (P1 - P0) / PLEATS;
// 너비 방향의 점: 두 사람의 자리마다 세로 누빔 다섯 줄. 골의 점은 두 번 적어 꺾인다.
const halfAcross = [0, 90, 150, ...Array.from({ length: PLEATS }, (_, i) => [P0 + i * PW, P0 + i * PW, P0 + (i + 0.3) * PW, P0 + (i + 0.7) * PW]).flat(), P1, P1, 850, 882, BW];
const across = [...halfAcross.slice(1).map((x) => -x).reverse(), ...halfAcross];
const pleat = (x, d) => { const a = abs(x); if (a <= P0 || a >= P1) return 0; const u = (((a - P0) / PW) % 1); return -d * (1 - (1 - (2 * abs(u - 0.5)) ** 2.2) ** 0.55); };
const hump = (x) => 0.5 + 0.5 * cos(PI * min(1, abs(abs(x) - 500) / 400)); // 두 사람의 어깨에서 봉긋한 등받이
const TILT = (6.5 * PI) / 180, UP = [0, sin(TILT), cos(TILT)], NF = [0, -cos(TILT), sin(TILT)];
for (const [r, { y: yc, seat, floor }] of ROWS.entries()) {
  const base = [0, yc + 212, seat - 24], at = (x, h, d) => add(add([x, base[1], base[2]], UP, h), NF, d), H = (x) => 372 + 46 * hump(x);
  const HS = [0, 0.08, 0.2, 0.38, 0.56, 0.72, 0.83, 0.91, 0.965, 1], front = [], rear = [], edge = [];
  for (const h of HS) {
    const w = BW * (h > 0.7 ? 1 - 0.085 * (1 - sqrt(max(0, 1 - ((h - 0.7) / 0.3) ** 2))) : 1), t = 62 * (h > 0.72 ? max(0.05, 1 - ((h - 0.72) / 0.28) ** 2.3) ** 0.5 : 1) + 6 * (1 - h);
    const fade = min(1, h / 0.12) * max(0, min(1, (0.93 - h) / 0.16));
    const l = across.map((x0) => { const x = (x0 / BW) * w, q = abs(x0) / BW; return at(x, h * H(x), t * (1 - 0.4 * q ** 22) + 10 * q ** 8 * (1 - h) + pleat(x0, 11) * fade); });
    front.push(l); edge.push([l.at(-1), l[0]]);
    rear.push([l.at(-1), ...across.slice(1, -1).map((x0) => { const x = (x0 / BW) * w; return at(x, h * 0.985 * H(x), -12); }).reverse(), l[0]]);
  }
  { const w = BW * 0.915, l = across.map((x0) => { const x = (x0 / BW) * w; return at(x, H(x), -12); }); front.push(l); rear.push([...l].reverse()); }
  seats.sew(`back_${r}`, [front, rear]);
  const top = seq(33, (t) => { const x = lerp(1, -1, t) * BW * 0.905; return at(x, H(x) - 2, 4); });
  piping.rail(`back_piping_${r}`, [...edge.slice(1, -1).map((e) => e[0]), ...top, ...edge.slice(1, -1).map((e) => e[1]).reverse()], oval(6, 6, 6), (t, i) => (i < 8 ? [0, -1, 0] : [0, -1, 0]));
  // 방석
  const YS = [0, 5, 18, 42, 84, 150, 240, 330, 420, 470], rows = [], low = [], rim = [];
  for (const d of YS) {
    const q = max(0, 1 - d / 66), k = (1 - q ** 2.4) ** 0.42, zt = seat + 6 + 10 * (1 - min(1, d / 130)) , zb = seat - 128 + 40 * q ** 2, y = yc - 258 + d, w = BW * (0.965 + 0.035 * min(1, d / 80)), fade = max(0, min(1, (d - 30) / 45));
    const l = across.map((x0) => { const x = (x0 / BW) * w, e = abs(x0) / BW; return [x, y, lerp(zb + 30, zt, max(0.05, k)) + (16 * e ** 9 - 16 * e ** 30) * k + pleat(x0, 11) * fade]; });
    rows.push(l); rim.push([l.at(-1), l[0]]);
    const R = [w, y, zb], L = [-w, y, zb]; low.push([l.at(-1), R, R, ...seq(5, (u) => [lerp(0.7, -0.7, u) * w, y, zb]), L, L, l[0]]);
  }
  seats.sew(`cushion_${r}`, [rows, low]);
  const nosePipe = seq(17, (t) => { const x = lerp(-1, 1, t) * BW * 0.94; return [x, yc - 238, seat + 9]; });
  piping.rail(`cushion_piping_${r}`, nosePipe, oval(6, 6, 6), [0, -1, 0]);
  // 나무 등판: 의자보다 조금 크고, 위가 두 번 봉긋하다
  const o = at(0, 0, -13), outline = [[-926, -90], [926, -90], [926, 300], ...seq(25, (t) => { const x = lerp(900, -900, t); return [x, H(x) + 16 - (abs(x) > 880 ? 18 : 0)]; }), [-926, 300]];
  backs.raw(`  frame panel_${r}_seat = place(origin: ${pt(o)}, z: ${dir(NF.map((v) => -v))}, x: [-1, 0, 0])`, `  sketch panel_${r}_plan on panel_${r}_seat { area = path(${pt(outline[0])}, line(${pt(outline[1])}), line(${pt(outline[2])}), spline(${pts(outline.slice(3))}), line(${pt(outline.at(-1))})) }`, `  panel_${r} = extrude(panel_${r}_plan, 17 mm)`);
  if (r < 3) both((s, side) => { const g = (x, h, d) => at(s * x, h, d); const hh = H(500); handle(`bar_${r}_${side}`, [g(300, hh - 74, -28), g(300, hh - 40, -84), g(700, hh - 40, -84), g(700, hh - 74, -28)], 30, 21); });
  // 받침
  bases.box(`base_${r}`, [-850, yc - 150, floor - 4], [850, yc + 205, seat - 100]);
}

// 첫 줄의 의자와 받침에서 앞바퀴집이 지나가는 곳을 비운다
for (const p of [seats, bases]) both((s, side) => p.raw(`  frame wheel_space_${side}_seat = place(origin: ${pt([s * 1200, -HUB.y, ARCH.z])}, z: [${s}, 0, 0], x: [0, ${s}, 0])`, `  sketch wheel_space_${side}_plan on wheel_space_${side}_seat { area = circle(r: ${mm(ARCH.r + 3)}) }`, `  wheel_space_${side} = cut(wheel_space_${side}_plan, depth: 570 mm)`));

// ── 바닥 널 ──────────────────────────────────────────────
const floor = part('floor', '나무 바닥', 'Oak', C.deck);
for (const [r, [y0, y1]] of [[-2248, -1200], [-1150, -120], [-70, 960], [1010, 2056]].entries()) {
  const x0 = r === 0 ? 622 : 940, n = r === 0 ? 6 : 8, w = (x0 * 2) / n;
  floor.raw(`  sketch deck_${r}_plan on xy(${mm(ROWS[r].floor)}) {\n${seq(n, (_, i) => `    b${i} = rect(${mm(w - 7)}, ${mm(y1 - y0)}, center: ${pt([-x0 + (i + 0.5) * w, (y0 + y1) / 2])})`).join('\n')}\n  }`, `  deck_${r} = extrude(deck_${r}_plan, 12 mm)`);
}

// ── 계기판 ───────────────────────────────────────────────
const DASH = -2152, dash = part('dash', '나무 계기판', 'Walnut', C.wood);
dash.raw(`  sketch plank_plan on xz(${mm(-DASH + 90)}) { board = rect(1860 mm, 196 mm, center: [0, 1070 mm], corner: 52 mm) }`, `  plank = extrude(plank_plan, 90 mm, down: true)`, `  plank_edge = fillet(edges(plank.start), 9 mm)`);
const pad = part('dash_pad', '계기판 덮개', 'Leather', C.backing);
pad.rail('pad', seq(13, (t) => { const x = lerp(-932, 932, t); return [x, -2206, S.topAt(x, -2232) - 6]; }), oval(10, 74, 22, 0.8), [0, -1, 0]);
const rings = part('dial_rings', '계기 테두리', '304 stainless', C.chrome), dials = part('dials', '계기 눈금판', 'enamel', '#f6e9cd'), needles = part('needles', '계기 바늘과 눈금', 'enamel', '#7c2416'), back = [0, 1, 0];
for (const [i, [x, z, r, a]] of [[500, 1086, 62, 205], [350, 1080, 36, 300], [650, 1080, 36, 240], [0, 1080, 48, 60]].entries()) {
  const o = [x, DASH, z];
  rings.rev(`ring_${i}`, o, back, [[r, -2], [r + 4, 11], [r + 10, -2]]);
  dials.rev(`dial_${i}`, o, back, [[0, -3], [r + 1, -3], [r + 1, 3], [0, 3]]);
  const ang = (a * PI) / 180, d = [-cos(ang), sin(ang)], q = [-d[1], d[0]], f = (u, v) => [d[0] * u + q[0] * v, d[1] * u + q[1] * v], clock = i === 3, n = clock ? 12 : r > 50 ? 7 : 5;
  const hour = clock ? `\n    hour = polygon(${pts([[-3, -4], [3, -4], [1.4, r * 0.5], [-1.4, r * 0.5]])})` : '';
  needles.raw(`  frame needle_${i}_seat = place(origin: ${pt(add(o, back, 2.5))}, z: [0, 1, 0], x: [-1, 0, 0])`, `  sketch needle_${i}_plan on needle_${i}_seat {\n    hand = polygon(${pts([f(-r * 0.22, 2.8), f(-r * 0.22, -2.8), f(r * 0.8, -1), f(r * 0.8, 1)])})${hour}\n    cap = ngon(8, across: ${mm(r * 0.24)})\n    marks = ${Array.from({ length: n }, (_, k) => `turn(rect(${mm(r * 0.17)}, ${mm(r * 0.055)}, center: [${mm(r * 0.84)}, 0]), ${clock ? k * 30 : 225 - (270 * k) / (n - 1)} deg)`).join(' + ')}\n  }`, `  needle_${i} = extrude(needle_${i}_plan, 2 mm)`);
}
const knobs = part('knobs', '나무 손잡이', 'Walnut', '#5f3217');
for (const [i, x] of [180, 110, -110, -180].entries()) knobs.rev(`knob_${i}`, [x, DASH, 1080], back, [[0, 0], [13, 0], [15, 17], [11, 23], [0, 23]]);
knobs.rev('glove_knob', [-500, DASH, 1080], back, [[0, 0], [11, 0], [14, 16], [9, 22], [0, 22]]);
dash.raw(`  sketch glove_plan on plank.end { line = rect(420 mm, 128 mm, center: [-500 mm, 1078 mm], corner: 16 mm) - rect(412 mm, 120 mm, center: [-500 mm, 1078 mm], corner: 12 mm) }`, `  glove_gap = cut(glove_plan, depth: 6 mm)`, `  color glove_gap "#3a2010"`);

// ── 운전대 ───────────────────────────────────────────────
const WHEEL = { at: [500, -1860, 1100], r: 185, tilt: 0.6 }, axis = [0, cos(WHEEL.tilt), sin(WHEEL.tilt)], upW = [0, -sin(WHEEL.tilt), cos(WHEEL.tilt)];
shell.raw(`  frame steering_axis = place(origin: ${pt(WHEEL.at)}, z: ${dir(axis)}, x: [1, 0, 0])`);
const wheelAt = (a, r, h = 0) => add(add(add(WHEEL.at, [1, 0, 0], r * cos(a)), upW, r * sin(a)), axis, h);
const rimS = part('steering_rim', '운전대', 'Walnut', '#6d3b1e'), spokes = part('steering_spokes', '운전대 살', '304 stainless', C.chrome), horn = part('steering_horn', '경적 단추', 'enamel', '#f3e6cb');
rimS.rail('rim', seq(29, (t) => wheelAt(t * 2 * PI, WHEEL.r)).slice(0, -1), oval(8, 13.5, 13.5), axis, () => 1, { closed: true });
for (const [i, a] of [PI * 1.5, PI * 0.08, PI * 0.92].entries()) spokes.rail(`spoke_${i}`, [0.12, 0.45, 0.75, 1].map((t) => wheelAt(a, WHEEL.r * t, -26 * (1 - t))), oval(6, 11, 4), cross(axis, sub(wheelAt(a, 1), WHEEL.at)));
spokes.rev('hub', add(WHEEL.at, axis, -44), axis, [[0, 0], [30, 0], [42, 16], [40, 26], [0, 26]]);
horn.rev('button', add(WHEEL.at, axis, -20), axis, 'path([0, 0], line([33 mm, 0]), spline([[24 mm, 9 mm], [0, 14 mm]]))');
for (const p of [rimS, spokes, horn]) p.raw(`  frame wheel_axis = place(origin: ${pt(WHEEL.at)}, z: ${dir(axis)}, x: [1, 0, 0])`);
const levers = part('levers', '운전 장치', '304 stainless', C.chrome);
levers.pipe('column', [add(WHEEL.at, axis, -40), add(WHEEL.at, axis, -330)], 46, 0);
levers.tube('shift', [add(WHEEL.at, axis, -96), add(add(WHEEL.at, axis, -84), [-1, 0, 0], 90), add(add(WHEEL.at, axis, -58), [-1, 0, 0], 172)], 11);
knobs.rev('shift_knob', add(add(WHEEL.at, axis, -58), [-1, 0, 0], 166), [-1, 0.2, 0.18], 'path([0, 0], line([8 mm, 0]), spline([[17 mm, 14 mm], [15 mm, 30 mm], [0, 38 mm]]))');

// ── 앞유리 ──────────────────────────────────────────────
const shieldPoint = (u, h) => { const xb = 922 * u, yb = -2624 + 330 * abs(u) ** 2.8, b = [xb, yb, S.topAt(xb, yb) - 3], t = [868 * u, -2392 + 296 * abs(u) ** 2.8, 2010 - 16 * u * u]; const p = lerp(b, t, h); p[1] -= 16 * 4 * h * (1 - h); return p; };
const frameLine = [...seq(8, (t) => [1, -0.02 + 0.86 * t]), ...seq(7, (t) => { const a = t * (PI / 2); return [1 - 0.075 * (1 - cos(a)), 0.84 + 0.16 * sin(a)]; }).slice(1), ...seq(10, (t) => [0.925 * (1 - t), 1]).slice(1)];
const screen = part('screen_frame', '앞유리 틀', '304 stainless', C.chrome), half = frameLine.map(([u, h]) => shieldPoint(u, h));
{ const hoop = resample([...half.map(([x, y, z]) => [-x, y, z]), ...half.slice(0, -1).reverse()], 57); screen.rail('hoop', hoop, oval(8, 15, 12), F); screen.rail('lower_rail', seq(17, (t) => add(shieldPoint(lerp(-1, 1, t), 0), [0, 0, 4])), oval(8, 15, 11), F); }
const uMax = (h) => (h < 0.84 ? 1 : 1 - 0.075 * (1 - (1 - ((h - 0.84) / 0.16) ** 2) ** 0.5));
const glass = part('glass', '앞유리', 'borosilicate', C.glass);
glass.raw(`  screen = skin([\n${[0, 0.33, 0.66, 0.84, 0.93, 0.98, 0.995].map((h) => '    ' + pts(seq(19, (t) => shieldPoint(lerp(-1, 1, t) * uMax(h) * 0.995, h)))).join(',\n')}\n  ], thick: 5 mm)`);
both((s, side) => {
  const u0 = s * 0.36 + 0.03, b = shieldPoint(u0, 0), base = [b[0], b[1] - 40, S.topAt(b[0], b[1] - 40)], tip = add(shieldPoint(u0 - 0.3, 0.13), [0, -16, 0]);
  screen.rev(`wiper_pivot_${side}`, add(base, [0, 0, -5]), [0, -0.2, 1], [[0, 0], [17, 0], [17, 7], [10, 24], [0, 24]]);
  screen.rail(`wiper_arm_${side}`, [add(base, [0, 0, 14]), add(lerp(base, tip, 0.5), [0, -10, 12]), tip], oval(4, 5, 5), F);
  screen.rail(`wiper_blade_${side}`, seq(5, (t) => add(shieldPoint(u0 - 0.52 + 0.44 * t, 0.05 + 0.15 * (1 - t) ), [0, -9, 0])), oval(4, 6, 6), F);
  // 기둥 받침과 둥근 거울
  const f = shieldPoint(s, 0); screen.sew(`post_foot_${side}`, [seq(6, (t) => { const r = [1, 0.96, 0.8, 0.6, 0.48, 0.42][Math.round(t * 5)]; const l = oval(10, 30 * r, 52 * r).map(([a, c]) => [f[0] + a, f[1] + 10 + t * 14 + c, f[2] - 16 + 52 * t]); l[10] = l[0]; return l; })]);
  const m = shieldPoint(s, 0.28), head = [s * 1026, m[1] - 58, m[2] + 40];
  screen.rail(`mirror_arm_${side}`, [m, add(lerp(m, head, 0.55), [0, 0, -12]), head], oval(6, 6, 6), F);
  screen.rev(`mirror_head_${side}`, add(head, [0, 20, 6]), [-s * 0.12, -1, -0.04], `path([0, 3 mm], line([62 mm, 3 mm]), line([64 mm, 0]), line([68 mm, 4 mm]), spline([[62 mm, 24 mm], [40 mm, 44 mm], [0, 52 mm]], smooth: start))`);
});

// ── 나무 활대 ─────────────────────────────────────────────
const bows = part('bows', '휜 나무 활대', 'Ash', C.ash), sockets = part('sockets', '활대 이음쇠', '304 stainless', C.chrome);
const tip = shieldPoint(0.955, 0.965);
const railLine = resample([[tip[0], tip[1] + 6, tip[2]], [888, -1730, 2196], [900, -1200, 2338], [905, -550, 2410], [907, 200, 2424], [908, 900, 2380], [910, 1500, 2262], [912, 1950, 2060], [912, 2200, 1810], [908, 2310, 1560], [900, 2342, 1380]].map((p) => p), 60);
const smoothRail = (() => { let l = railLine; for (let k = 0; k < 24; k++) l = l.map((p, i) => (i === 0 || i === l.length - 1 ? p : lerp(p, lerp(l[i - 1], l[i + 1], 0.5), 0.6))); return resample(l, 34); })();
const railAt = (y) => { for (let i = 1; i < smoothRail.length; i++) if (smoothRail[i][1] >= y) return lerp(smoothRail[i - 1], smoothRail[i], (y - smoothRail[i - 1][1]) / (smoothRail[i][1] - smoothRail[i - 1][1])); };
both((s, side) => bows.rail(`rail_${side}`, smoothRail.map(([x, y, z]) => [s * x, y, z]), oval(8, 21, 16, 0.85), [1, 0, 0]));
const BOWS = [-1225, -140, 940, 1800], bowPoint = (y, u) => { const e = railAt(y); return [e[0] * u, y, e[2] + 6 + 58 * (1 - u * u)]; };
for (const [i, y] of BOWS.entries()) bows.rail(`bow_${i}`, seq(13, (t) => bowPoint(y, lerp(-1, 1, t))), oval(8, 19, 13, 0.85), [0, 1, 0]);
both((s, side) => {
  for (const [i, y] of BOWS.entries()) { const e = railAt(y), T = unit(sub(railAt(y + 40), railAt(y - 40))); sockets.rail(`clamp_${i}_${side}`, [add([s * e[0], y, e[2]], T, -26), add([s * e[0], y, e[2]], T, 26)], oval(8, 27, 22, 0.85), [1, 0, 0]); }
  for (const [i, y, z] of [[1, -140, 1254], [2, 940, 1354]]) { const e = railAt(y), x = S.sideAt(y, 1000) - 28; sockets.pipe(`post_${i}_${side}`, [[s * x, y, z], [s * e[0], y, e[2]]], 24, 0); sockets.rev(`post_foot_${i}_${side}`, [s * x, y, z + 4], [0, 0, 1], [[0, 0], [30, 0], [28, 9], [17, 18], [15, 34], [0, 34]]); }
  sockets.rail(`front_socket_${side}`, [smoothRail[0], lerp(smoothRail[0], smoothRail[1], 0.9)].map(([x, y, z]) => [s * x, y, z]), oval(8, 26, 21, 0.85), [1, 0, 0]);
  const f = smoothRail.at(-1); sockets.rev(`rear_socket_${side}`, [s * f[0], f[1], S.topAt(f[0] - 30, f[1]) - 34], [0, 0, 1], [[0, 0], [48, 0], [48, 34], [34, 48], [29, 96], [0, 96]]);
});

// ── 전구 줄 ──────────────────────────────────────────────
const bulbs = part('bulbs', '따뜻한 전구', 'borosilicate', '#ffcf87'), caps = part('bulb_caps', '전구 소켓', 'PC', '#3b2a1c'), wire = part('bulb_wire', '전깃줄', 'PC', '#3b2a1c');
const garland = (id, points, side) => { points.forEach((p, i) => {
  caps.rev(`cap_${id}_${i}`, add(p, [0, 0, -44]), [0, 0, 1], [[0, 0], [12, 0], [12, 26], [0, 26]]);
  bulbs.rev(`bulb_${id}_${i}`, add(p, [0, 0, -92]), [0, 0, 1], 'path([0, 52 mm], line([10 mm, 52 mm]), spline([[17 mm, 43 mm], [25 mm, 25 mm], [17 mm, 6 mm], [0, 0]]))');
}); wire.rail(`wire_${id}`, points.flatMap((p, i) => (i ? [add(lerp(points[i - 1], p, 0.5), [0, 0, -62]), add(p, [0, 0, -22])] : [add(p, [0, 0, -22])])), oval(3, 4.6, 4.6), side); };
{ const strand = resample(smoothRail.slice(1, 27), 11); both((s, side) => garland(side, strand.map(([x, y, z]) => [s * (x - 2), y, z]), [1, 0, 0])); }
for (const [i, y] of BOWS.slice(0, 3).entries()) garland(`bow_${i}`, seq(5, (t) => bowPoint(y, lerp(-0.72, 0.72, t))), [0, 1, 0]);

// ── 복조리 장식 ───────────────────────────────────────────
const jori = part('jori', '복조리', 'Bamboo', '#d3ab63'), knot = part('knot', '빨간 매듭', 'Silk', C.red), mirrorIn = part('inner_mirror', '룸미러', '304 stainless', C.chrome);
{ const o = [0, -2300, 1905];
  mirrorIn.pipe('mirror_arm', [shieldPoint(0, 0.99), [0, -2330, 1960]], 11, 0);
  mirrorIn.rail('mirror', [-118, -106, -60, 0, 60, 106, 118].map((x) => [x, -2316, 1950]), oval(8, 12, 30, 0.8), [0, 1, 0], (t) => (t === 0 || t === 1 ? 0.7 : 1));
  // 국자처럼 오목하게 엮은 조리 둘을 엇갈려 묶었다
  for (const [i, s] of [1, -1].entries()) {
    const a = s * 0.42, R = ([x, z]) => [o[0] + x * cos(a) - z * sin(a), o[2] - 150 + x * sin(a) + z * cos(a)], w = (t) => 62 * sin(PI * min(1, 0.1 + t * 0.62)) ** 0.8, y = o[1] + s * 11;
    const grid = seq(7, (t) => seq(7, (u) => { const q = u * 2 - 1, [x, z] = R([q * w(t), lerp(-92, 52, t)]); return [x, y + 26 * (1 - q * q) * sin(PI * min(1, t * 0.9 + 0.08)), z]; }));
    jori.raw(`  scoop_${i} = skin([\n${grid.map((l) => `    ${pts(l)}`).join(',\n')}\n  ], thick: 4 mm)`);
    const h0 = R([0, 40]), h1 = R([0, 150]); jori.pipe(`handle_${i}`, [[h0[0], y, h0[1]], [h1[0], y, h1[1]]], 12, 0);
  }
  knot.rail('string', [[0, -2322, 1925], [0, -2302, 1880], [0, -2300, 1822]], oval(4, 3.5, 3.5), [1, 0, 0]);
  both((s, side) => knot.rail(`loop_${side}`, seq(9, (t) => { const b = t * 2 * PI; return [s * (4 + 27 * (1 - cos(b)) / 2 * 1.25), -2286, 1822 + 21 * sin(b)]; }).slice(0, -1), oval(5, 6, 6), [0, 1, 0], () => 1, { closed: true }));
  knot.rev('bead', [0, -2286, 1808], [0, 0, 1], 'path([0, 28 mm], line([5 mm, 28 mm]), spline([[13 mm, 21 mm], [14 mm, 10 mm], [0, 0]]))');
  both((s, side) => knot.rev(`tassel_${side}`, [s * 13, -2284, 1640], [-s * 0.05, 0, 1], [[0, 0], [12, 0], [9, 80], [7, 90], [3, 110], [2.4, 172], [0, 172]])); }

// ── 앞 간판 ──────────────────────────────────────────────
const sign = part('sign', '앞 간판', 'Walnut', '#24504d'), signFrame = part('sign_frame', '간판 틀', 'Ash', C.ash), signText = part('sign_letters', '간판 글자', 'enamel', '#f6ead0');
{ const f = unit([0, -1, -0.12]), o = [0, -2424, 2098], X = [1, 0, 0], T = 24;
  sign.plate('board', add(o, f, -T / 2), f, X, 'rect(1010 mm, 142 mm, corner: 40 mm)', T);
  signFrame.plate('rim', add(o, f, -T / 2 - 5), f, X, 'rect(1040 mm, 172 mm, corner: 54 mm) - rect(1002 mm, 134 mm, corner: 36 mm)', T + 12);
  const { shapes } = line('가족 해돋이 버스', -43, 86, 12.5, { sides: 14, gap: 0.12 });
  signText.raw(`  frame text_seat = place(origin: ${pt(add(o, f, T / 2 - 1))}, z: ${dir(f)}, x: ${dir(X)})`, `  sketch text_plan on text_seat {\n${shapes.map((g, i) => `    s${i} = ${g}`).join('\n')}\n  }`, `  letters = extrude(text_plan, 6 mm)`);
  both((s, side) => screen.pipe(`sign_stay_${side}`, [[s * 340, shieldPoint(s * 0.39, 1)[1], 1995], [s * 340, -2416, 2050]], 16, 0)); }

// ── 짐칸 ────────────────────────────────────────────────
const rack = part('rack', '짐칸 난간', '304 stainless', C.chrome), rackSlats = part('rack_slats', '짐칸 나무살', 'Ash', C.ash);
const deckZ = (y) => S.topAt(0, y), RZ = (y) => lerp(1482, 1428, (y - 2170) / 640);
{ const loop = rounded([[-560, 2165], [560, 2165], [560, 2810], [-560, 2810]], 95, 330).map(([x, y]) => [x, y, RZ(y)]);
  rack.rail('floor_rail', loop, oval(6, 10, 10), (t, i) => { const p = loop[i]; return unit([p[0] / 560, (p[1] - 2487) / 322, 0.001]); }, () => 1, { closed: true });
  const upper = loop.map(([x, y, z]) => [x * 1.02, 2487 + (y - 2487) * 1.03, z + 92]); rack.rail('upper_rail', upper, oval(6, 9, 9), (t, i) => unit([upper[i][0] / 571, (upper[i][1] - 2487) / 332, 0.001]), () => 1, { closed: true });
  for (const [i, [x, y]] of [[-560, 2290], [-560, 2680], [560, 2290], [560, 2680], [-280, 2810], [280, 2810], [-280, 2165], [280, 2165]].entries()) rack.pipe(`stanchion_${i}`, [[x * 0.985, y, S.topAt(x, y) - 8], [x * 1.012, 2487 + (y - 2487) * 1.02, RZ(y) + 92]], 15, 0);
  for (const i of [0, 1, 2, 3, 4, 5]) { const x = -430 + i * 172; rackSlats.rail(`slat_${i}`, [2160, 2490, 2816].map((y) => [x, y, RZ(y) + 14]), oval(8, 40, 8, 0.6), [1, 0, 0]); } }
const basket = part('basket', '소풍 바구니', 'Willow', '#a4773f'), leatherBits = part('basket_straps', '가죽 끈', 'Leather', '#6e3a1e'), cloth = part('basket_cloth', '바구니 보자기', 'Cotton', '#e9dcc0');
{ const bx = -262, by = 2478, z0 = RZ(by) + 22, k = (RZ(by - 100) - RZ(by + 100)) / 200, ring = (w, d, z, c) => { const l = rounded([[-w, -d], [w, -d], [w, d], [-w, d]], c, 400).map(([x, y]) => [bx + x, by + y, z0 + z - y * k]); return [...l, l[0]]; };
  basket.sew('box', [[[0, 0], [10, 5], [60, 12], [120, 19], [186, 25]].map(([z, g]) => ring(192 + g, 136 + g * 0.7, z, 52))]);
  for (const [i, z] of [[0, 14], [1, 184]]) { const l = ring(196 + (i ? 27 : 7), 140 + (i ? 19 : 5), z, 54).slice(0, -1); basket.rail(`braid_${i}`, l, oval(6, 11, 12), (t, q) => unit([(l[q][0] - bx) / 200, (l[q][1] - by) / 140, 0.001]), () => 1, { closed: true }); }
  basket.sew('lid', [[[184, 30], [190, 34], [206, 34], [218, 26], [226, 4]].map(([z, g]) => ring(192 + g, 136 + g * 0.8, z, 54))]);
  cloth.sew('cloth', [[[176, 29], [181, 33], [188, 31]].map(([z, g]) => ring(192 + g, 136 + g * 0.8, z, 54))]);
  for (const [i, x] of [-96, 96].entries()) leatherBits.rail(`hamper_${i}`, [[bx + x, by - 168, z0 + 110], [bx + x, by - 172, z0 + 196], [bx + x, by - 160, z0 + 222], [bx + x, by - 100, z0 + 230], [bx + x, by + 100, z0 + 230], [bx + x, by + 160, z0 + 222]].map((p) => [p[0], p[1], p[2] - (p[1] - by) * k]), oval(4, 15, 6, 0.6), [1, 0, 0]);
  basket.rail('handle', seq(15, (t) => { const a = t * PI; return [bx, by + 172 * cos(a), z0 + 150 + 190 * spow(sin(a), 0.8)]; }), oval(6, 13, 9), [1, 0, 0]); }
const roll = part('blanket', '돌돌 만 담요', 'Wool', '#a83a30'), stripes = part('blanket_stripes', '담요 줄무늬', 'Wool', '#f0e2c4');
{ const bx = 262, by = 2478, r = 118, z0 = RZ(by) + 24 + r;
  const ring = (x, k, turn = 0) => { const l = seq(19, (u) => { const a = u * 2 * PI, bump = 1 + 0.016 * sin(3 * a + x / 60); return [x, by + r * k * bump * cos(a), z0 + r * k * bump * sin(a)]; }); l[18] = l[0]; return l; };
  const cuts = [-222, -166, -146, -126, -106, 106, 126, 146, 166, 222];
  cuts.slice(0, -1).forEach((a, i) => { const b = cuts[i + 1], xs = i === 0 ? [a, a + 7, a + 22, b] : i === cuts.length - 2 ? [a, b - 22, b - 7, b] : b - a > 90 ? seq(5, (t) => lerp(a, b, t)) : [a, b]; (i % 2 ? stripes : roll).sew(`roll_${i}`, [xs.map((x) => ring(bx + x, x === cuts[0] || x === cuts.at(-1) ? 0.86 : abs(x) > 212 ? 0.95 : 1))]); });
  both((s, side) => { const spiral = seq(28, (t) => { const a = t * 2 * PI * 2.4, q = lerp(0.12, 0.84, t); return [bx + s * 221, by + r * q * cos(a), z0 + r * q * sin(a)]; }); stripes.rail(`spiral_${side}`, spiral, oval(4, 5, 6), [s, 0, 0]); });
  for (const [i, x] of [-60, 60].entries()) { const l = seq(18, (u) => { const a = (u * 17 / 18) * 2 * PI; return [bx + x, by + (r + 3) * cos(a), z0 + (r + 3) * sin(a)]; }); leatherBits.rail(`strap_${i}`, l, oval(4, 17, 6, 0.6).map(([a, b]) => [a, b]), [1, 0, 0], () => 1, { closed: true }); rack.plate(`buckle_${i}`, [bx + x, by - (r + 3) * cos(0.9), z0 + (r + 3) * sin(0.9)], [0, -cos(0.9), sin(0.9)], [1, 0, 0], 'rect(46 mm, 34 mm, corner: 6 mm) - rect(32 mm, 20 mm, corner: 3 mm)', 10); }
}

// ── 아래쪽 ──────────────────────────────────────────────
const under = part('underbody', '차축과 배기관', '1018 steel', '#4a4845');
for (const [w, y] of [['front', -HUB.y], ['rear', HUB.y]]) under.pipe(`axle_${w}`, [[-830, y, 380], [830, y, 380]], 70, 0);

// ── 바퀴 ────────────────────────────────────────────────
const tyre = part('tyre', '타이어', 'Rubber', C.rubber);
tyre.rev('tread', [0, 0, 0], [0, 0, 1], [[250, 74], [250, -60], [334, -98], [380, -50], [380, 50], [366, 84], [330, 98], [288, 98]]);
tyre.note('옆면의 흰 테');
tyre.raw(`  color tread.side(half.edge[6]) "#efe6d2"`);
const rimW = part('wheel_rim', '강철 휠', '1018 steel', C.cream);
rimW.rev('rim', [0, 0, 0], [0, 0, 1], [[251, 0], [124, 0], [124, 56], [164, 34], [212, 24], [251, 60]]);
rimW.raw(`  sketch vent_plan on xy(140 mm) { vents = spin(polygon([[170 mm, -25 mm], [201 mm, -28 mm], [201 mm, 28 mm], [170 mm, 25 mm]]), count: 8) }`, `  vents = cut(vent_plan, depth: 130 mm)`);
const drum = part('drum', '브레이크 드럼', 'Cast iron', '#3a3937');
drum.rev('drum', [0, 0, 0], [0, 0, 1], [[0, -58], [242, -58], [242, 1], [0, 1]]);
const hubcap = part('hubcap', '휠 캡', '304 stainless', C.chrome);
hubcap.rev('cap', [0, 0, 0], [0, 0, 1], 'path([0, 44 mm], line([134 mm, 44 mm]), line([134 mm, 55 mm]), spline([[92 mm, 78 mm], [44 mm, 84 mm]]), line([34 mm, 95 mm]), line([0, 97 mm]))');
hubcap.rev('trim_ring', [0, 0, 0], [0, 0, 1], [[242, 40], [246, 76], [268, 94], [290, 98], [290, 90]]);

// ── 조립 ────────────────────────────────────────────────
const wheelParts = ['tyre', 'wheel_rim', 'drum', 'hubcap'], steering = ['steering_rim', 'steering_spokes', 'steering_horn'];
const wheel = `partdown 3\nassembly "바퀴" {\n${wheelParts.map((n) => `  use ${n} = part("${n}.part")`).join('\n')}\n${wheelParts.slice(1).map((n) => `  joint ${n}_fix = fixed(tyre.origin, ${n}.origin, same_way: true)`).join('\n')}\n}\n`;
const fixed = files.filter((f) => f.lines.length && !wheelParts.includes(f.file) && !steering.includes(f.file));
let asm = `partdown 3\nassembly "가족 해돋이 버스" {\n${fixed.map((f) => `  use ${f.file} = part("${f.file}.part")`).join('\n')}\n${steering.map((n) => `  use ${n} = part("${n}.part")`).join('\n')}\n`;
const WH = { fl: 'front_left', fr: 'front_right', rl: 'rear_left', rr: 'rear_right' };
for (const k in WH) asm += `  use wheel_${k} = assembly("wheel.asm")\n`;
asm += '\n  // 고정된 부품\n' + fixed.slice(1).map((f) => `  joint ${f.file}_fix = fixed(shell.origin, ${f.file}.origin, same_way: true)`).join('\n') + '\n\n  // 네 바퀴가 돈다\n';
for (const k in WH) asm += `  joint spin_${k} = revolute(shell.hub_${WH[k]}, wheel_${k}.tyre.origin, same_way: true, limit: -180..180 deg, at: 0 deg)\n`;
asm += `\n  // 운전대\n  joint steer = revolute(shell.steering_axis, steering_rim.wheel_axis, same_way: true, limit: -120..120 deg, at: 0 deg)\n  joint spokes_fix = fixed(steering_rim.wheel_axis, steering_spokes.wheel_axis, same_way: true)\n  joint horn_fix = fixed(steering_rim.wheel_axis, steering_horn.wheel_axis, same_way: true)\n}\n`;
save(out, files, { 'wheel.asm': wheel, 'main.asm': asm }, { title: '가족 해돋이 버스', couldInjure: true, hideNote: undefined });
console.log('파일', files.length);
