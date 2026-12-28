/** 오픈카의 Partdown 파일을 만든다. 사용법: node gen.mjs 프로젝트폴더 */
import { writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import * as S from './shape.mjs';
import { PartFile, mm, pt, pts, dir, add, sub, unit, cross, lerp, flipX, spow, resample, rounded } from './lib.mjs';
const { sin, cos, PI, abs, max, min, tan } = Math;
const out = process.argv[2];
const C = { ivory: '#efe3cc', sill: '#cdb68f', chrome: '#d8dbde', leather: '#a06a44', cover: '#80502f', piping: '#e9dbc0', carpet: '#8a6748', wood: '#8a4f2a', dark: '#1d1a18', rubber: '#2b2a29', glass: '#dfeaec', steel: '#8b8d90' };
const files = [];
const part = (file, title, material, color) => { const p = new PartFile(file, title, material, color); files.push(p); return p; };
const sym = (l) => [...flipX([...l].reverse()), ...l.slice(l.at(0)[0] === 0 ? 1 : 0)];
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1), i));
const norm = (x, y, z) => S.normalAt([x, y, z]);
const both = (f) => { f(1, 'left'); f(-1, 'right'); };
export const HUB = { x: 722, y: 1125, z: 300 }, ARCH = { r: 328, z: 304 };

// ── 차체 ────────────────────────────────────────────────
const shell = part('shell', '차체', '1018 steel', C.ivory);
const P = S.patches({ nx: 25, ny: 49, lo: 7, up: 9, ridges: true });
shell.raw(`  param arch_r = ${mm(ARCH.r)} in 320..345 mm "바퀴집 반지름"`, `  param floor_z = 205 mm in 195..230 mm "실내 바닥 높이"`);
shell.note('코에서 꼬리까지 점의 격자로 만든 겉면: 위, 앞, 뒤, 왼쪽, 오른쪽을 각각 캐릭터 라인에서 나누었다');
for (const [k, rows] of Object.entries(P)) shell.raw(`  let ${k} = [\n${rows.map((r) => `    ${pts(r)}`).join(',\n')}\n  ]`);
shell.raw(`  body = sew([${Object.keys(P).join(', ')}])`);
shell.note('바퀴집. 앞바퀴는 방향을 바꾸므로 더 깊다');
both((s, side) => {
  for (const [w, y, deep] of [['front', -HUB.y, 530], ['rear', HUB.y, 400]]) shell.raw(
    `  frame arch_${w}_${side}_seat = place(origin: ${pt([s * 1000, y, ARCH.z])}, z: [${s}, 0, 0], x: [0, ${s}, 0])`,
    `  sketch arch_${w}_${side}_plan on arch_${w}_${side}_seat { hole = circle(r: arch_r) }`,
    `  arch_${w}_${side} = cut(arch_${w}_${side}_plan, depth: ${mm(deep)})`);
});
// 콕핏의 입구 (평면도)
const openHalf = [[0, -336], [330, -328], [560, -306], [672, -262], [728, -170], [748, -20], [752, 180], [750, 400], [738, 590], [700, 722], [600, 806], [420, 842], [200, 853], [0, 856]];
const openPlan = [...openHalf, ...flipX(openHalf.slice(1, -1).map((p) => [...p, 0])).map((p) => p.slice(0, 2)).reverse()];
shell.note('콕핏: 뒤 선반까지 이어지는 입구, 좌석이 놓이는 깊은 바닥, 계기판 아래의 발 공간');
shell.raw(`  let opening = formula(is: spline(${pts(openPlan)}))`,
  `  sketch shelf_plan on xy(900 mm) { area = opening() }`, `  shelf = cut(shelf_plan, depth: 268 mm)`,
  `  sketch cockpit_plan on xy(900 mm) { area = opening() & rect(1600 mm, 1060 mm, center: [0, 130 mm]) }`, `  cockpit = cut(cockpit_plan, depth: 900 mm - floor_z)`,
  `  sketch footwell_plan on xy(622 mm) { area = rect(1380 mm, 440 mm, center: [0, -440 mm], corner: 40 mm) }`, `  footwell = cut(footwell_plan, depth: 622 mm - floor_z)`);
shell.note('타원형 그릴과 헤드램프 자리');
const mouth = (g, n = 36) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * PI; return [(312 + g) * spow(cos(a), 0.86), 470 + (60 + g) * spow(sin(a), 0.92)]; });
shell.raw(`  sketch mouth_plan on xz(1900 mm) { area = spline(${pts(mouth(0))}) }`, `  mouth = cut(mouth_plan, depth: 330 mm)`);
const LAMP = { x: 572, z: 597, y: -1642 };
shell.raw(`  sketch lamp_plan on xz(1900 mm) { a = circle(r: 97 mm, center: [${mm(LAMP.x)}, ${mm(LAMP.z)}])\n    b = circle(r: 97 mm, center: [${mm(-LAMP.x)}, ${mm(LAMP.z)}]) }`, `  lamp_seats = cut(lamp_plan, depth: ${mm(1900 + LAMP.y + 46)})`);
shell.note('문, 보닛, 트렁크 뚜껑의 틈');
const onSide = (s, y, z) => [s * S.sideAt(y, z), y, z];
const onTop = (x, y, h = 0) => [x, y, S.topAt(x, y) + h];
// 틈은 옆이나 위에서 곧게 파 내려간다. 바닥은 겉면보다 충분히 깊고, 실내까지는 뚫리지 않는다.
// 모서리의 둥근 부분은 짧은 직선 네 개로 나누어, 삼각형을 줄여도 틈의 너비가 고르게 남는다.
const corner = (poly, radii, n = 4) => poly.flatMap((p, i) => { const r = Array.isArray(radii) ? radii[i] : radii; if (!r) return [p]; const a = unit(sub(poly[(i + poly.length - 1) % poly.length], p)), b = unit(sub(poly[(i + 1) % poly.length], p));
  const h = Math.acos(a[0] * b[0] + a[1] * b[1]) / 2, m = unit(add(a, b)), c = add(p, m, r / sin(h)), t = r / tan(h), s0 = sub(add(p, a, t), c), s1 = sub(add(p, b, t), c), w = Math.acos((s0[0] * s1[0] + s0[1] * s1[1]) / r ** 2);
  return Array.from({ length: n + 1 }, (_, k) => { const q = k / n; return [0, 1].map((j) => c[j] + (s0[j] * sin((1 - q) * w) + s1[j] * sin(q * w)) / sin(w)); }); });
const bow = (a, b, d, n = 4) => Array.from({ length: n + 1 }, (_, k) => { const q = k / n; return add(lerp(a, b, q), [0, 1], 4 * d * q * (1 - q)); });
const DOOR = corner([[-290, 900], [-286, 268], [492, 268], [580, 900]], [0, 95, 115, 0]);
shell.raw(`  let door_line = formula(is: polygon(${pts(DOOR)}))`);
both((s, side) => shell.raw(
  `  frame door_${side}_seat = place(origin: ${pt([s * 1000, 0, 0])}, z: [${s}, 0, 0], x: [0, ${s}, 0])`,
  `  sketch door_${side}_plan on door_${side}_seat { area = ${s > 0 ? 'door_line() - offset(door_line(), -4 mm)' : 'mirror(door_line() - offset(door_line(), -4 mm), across: y)'} }`,
  `  door_gap_${side} = cut(door_${side}_plan, depth: 226 mm)`));
// 앞뒤 선은 살짝 휜다. 모서리는 위와 같이 나눈다.
const panel = (l, front, back, r) => { const c = corner(l, r), at = (y) => (y < (l[0][1] + l[2][1]) / 2 ? front : back); const full = []; c.forEach((p, i) => { full.push(p); const q = c[(i + 1) % c.length]; if (abs(p[0] - q[0]) > 500) full.push(...bow(p, q, at(p[1])).slice(1, -1)); }); return full; };
const BONNET = panel([[-385, -1548], [385, -1548], [492, -498], [-492, -498]], -26, -14, 85), BOOT = panel([[-452, 1058], [452, 1058], [428, 1630], [-428, 1630]], 14, 24, 85);
shell.raw(`  let bonnet_line = formula(is: polygon(${pts(BONNET)}))`, `  let boot_line = formula(is: polygon(${pts(BOOT)}))`,
  `  sketch bonnet_plan on xy(900 mm) { area = bonnet_line() - offset(bonnet_line(), -4 mm) }`, `  bonnet_gap = cut(bonnet_plan, depth: 272 mm)`,
  `  sketch boot_plan on xy(900 mm) { area = boot_line() - offset(boot_line(), -4 mm) }`, `  boot_gap = cut(boot_plan, depth: 320 mm)`);
shell.raw('', `  color arch_front_left + arch_front_right + arch_rear_left + arch_rear_right "${C.dark}"`, `  color body.bottom "${C.dark}"`, `  color shelf + cockpit + footwell "${C.leather}"`, `  color cockpit.floor + footwell.floor "${C.carpet}"`, `  color mouth + lamp_seats "${C.dark}"`, `  color door_gap_left + door_gap_right + bonnet_gap + boot_gap "#3b3028"`);
const frames = [];
both((s, side) => { for (const [w, y] of [['front', -HUB.y], ['rear', HUB.y]]) frames.push(`  frame hub_${w}_${side} = place(origin: ${pt([s * HUB.x, y, HUB.z])}, z: [${s}, 0, 0], x: [0, 0, 1])`); });
shell.raw(...frames);

// 바퀴집의 말린 테두리
const lips = part('lips', '바퀴집 테두리', '1018 steel', C.ivory);
both((s, side) => { for (const [w, y] of [['front', -HUB.y], ['rear', HUB.y]]) {
  const a0 = Math.asin((176 - ARCH.z) / ARCH.r);
  lips.tube(`lip_${w}_${side}`, seq(25, (t) => { const a = a0 + t * (PI - 2 * a0), yy = y + ARCH.r * cos(a), z = ARCH.z + ARCH.r * sin(a); return [s * (S.sideAt(yy, z) - 3.5), yy, z]; }), 13);
} });

// ── 문턱 ────────────────────────────────────────────────
const sill = part('sill', '문턱', '1018 steel', C.sill);
const sillTrim = [];
both((s, side) => {
  const Y = seq(15, (t) => lerp(-803, 803, t));
  sill.sew(`sill_${side}`, [Y.map((y) => {
    const e = 1 - spow(abs(y) / 810, 40), o = [[176, -20], [174, 2], [184, 7], [205, 8], [228, 7.5], [243, 5], [247, -4], [240, -22], [200, -30]].map(([z, d]) => [s * (S.sideAt(y, max(z, 174)) + d), y, z]);
    return [...o, o[0]].map((p) => [p[0] * 1, p[1], p[2] + 0 * e]);
  })]);
  sillTrim.push([side, seq(9, (t) => { const y = lerp(-801, 801, t); return [s * (S.sideAt(y, 252) + 2), y, 252]; })]);
});

// ── 크롬 장식 ────────────────────────────────────────────
const trim = part('trim', '크롬 장식', '304 stainless', C.chrome);
for (const [side, l] of sillTrim) trim.tube(`sill_trim_${side}`, l, 9);
// 문 손잡이
both((s, side) => {
  const h = seq(7, (t) => { const y = lerp(356, 484, t), z = 668; return [s * (S.sideAt(y, z) + 25 * spow(sin(PI * min(1, max(0, t * 1.0))), 0.55) - 4 * (t === 0 || t === 1)), y, z]; });
  trim.tube(`door_handle_${side}`, h, 15);
  const n = norm(s * S.sideAt(500, 668), 500, 668), o = [s * S.sideAt(500, 668), 500, 668];
  trim.rev(`door_lock_${side}`, add(o, n, -5), n, [[0, 0], [12, 0], [12, 8], [8, 11], [0, 11]]);
});
// 보닛과 트렁크의 경첩
for (const [w, x, y, d] of [['bonnet', 330, -486, 1], ['boot', 300, 1068, 1]]) both((s, side) => {
  const a = onTop(s * x, y - 24, 5), b = onTop(s * x, y + 24, 5);
  trim.tube(`${w}_hinge_${side}`, [a, lerp(a, b, 0.5), b], 13);
  for (const [i, k] of [-15, 15].entries()) { const p = onTop(s * x, y + k), n = norm(...p); trim.plate(`${w}_hinge_leaf_${side}_${i}`, add(p, n, -4), n, [1, 0, 0], `rect(44 mm, 17 mm)`, 7); }
});
// 주유구
{ const p = onTop(-600, 1000), n = norm(...p); trim.rev('fuel_cap', add(p, n, -6), n, [[0, 0], [50, 0], [47, 9], [39, 11], [36, 22], [0, 25]]); trim.plate('fuel_lever', add(p, n, 18), n, [1, 0, 0], 'rect(62 mm, 11 mm, corner: 5 mm)', 8); }
// 트렁크 손잡이
{ const y = 1604, h = seq(7, (t) => { const x = lerp(-60, 60, t), p = onTop(x, y); return add(p, norm(...p), 18 * spow(sin(PI * t), 0.6) - 3); }); trim.tube('boot_handle', h, 13); }
// 펜더 거울
both((s, side) => {
  const p = onTop(s * 694, -500), n = norm(...p), top = add(p, [s * 0.34, 0.06, 1], 62);
  trim.rev(`mirror_foot_${side}`, add(p, n, -4), n, [[0, 0], [17, 0], [17, 5], [8, 12], [0, 12]]);
  trim.tube(`mirror_stem_${side}`, [add(p, n, 4), add(lerp(p, top, 0.5), [s * 3, 0, 0]), top], 11);
  trim.rev(`mirror_head_${side}`, add(top, [s * 4, 26, 26]), [-s * 0.1, -1, -0.04], `path([0, 3 mm], line([41 mm, 3 mm]), line([43 mm, 0]), line([46 mm, 3 mm]), spline([[44 mm, 26 mm], [31 mm, 56 mm], [0, 78 mm]], smooth: start))`);
});

// ── 앞 얼굴 ──────────────────────────────────────────────
const face = part('face', '그릴과 램프 테두리', '304 stainless', C.chrome);
face.tube('mouth_ring', mouth(3, 40).map(([x, z]) => [x, S.frontAt(x, z) - 3, z]), 17, { closed: true });
const inMouth = (z, g) => (312 - g) * (1 - min(1, abs((z - 470) / (60 - g * 0.4))) ** (2 / 0.92)) ** 0.43;
for (const [i, z] of [432, 451, 470, 489, 508].entries()) { const w = inMouth(z, 0); face.tube(`slat_${i}`, seq(7, (t) => { const x = lerp(-w, w, t); return [x, S.frontAt(x, z) + 26, z]; }), 7.5); }
both((s, side) => {
  face.rev(`lamp_ring_${side}`, [s * LAMP.x, LAMP.y, LAMP.z], [0, -1, 0], [[84, -8], [86, 18], [95, 21], [103, 9], [104, -12]]);
  const y = S.frontAt(572, 474); face.rev(`side_ring_${side}`, [s * 572, y + 8, 474], [0, -1, 0], [[23, 0], [23, 14], [28, 17], [34, 0]]);
});
// 그릴 가운데의 해돋이 엠블럼
const emblem = part('emblem', '해돋이 엠블럼', 'enamel', '#f3e6cb'), sunrise = part('emblem_sun', '엠블럼의 해', 'enamel', '#d4622a');
{ const o = [0, S.frontAt(0, 470) + 12, 470], f = [0, -1, 0];
  face.rev('emblem_ring', o, f, [[38, -14], [38, 8], [41, 12], [45, 10], [47, 4], [47, -14]]);
  emblem.rev('emblem_disc', o, f, [[0, -10], [39, -10], [39, 5], [0, 5]]);
  sunrise.raw(`  frame sun_seat = place(origin: ${pt(add(o, f, 4))}, z: [0, -1, 0], x: [1, 0, 0])`, `  sketch sun_plan on sun_seat {
    sun = circle(r: 14 mm) & rect(60 mm, 20 mm, center: [0, 6 mm])
    rays = ${[18, 54, 90, 126, 162].map((a) => `turn(rect(12 mm, 4 mm, center: [26 mm, 0]), ${a} deg)`).join(' + ')}
    sea = rect(58 mm, 4 mm, center: [0, -11 mm]) + rect(38 mm, 4 mm, center: [0, -20 mm])
  }`, `  sunrise = extrude(sun_plan, 2.5 mm)`); }
// 헤드램프: 오목한 반사경과 전구(빛나는 부분), 그 앞의 유리 돔
const headlamps = part('headlamps', '헤드램프 반사경과 전구', '6061-T6', '#fff0cc'), lens = part('lamp_glass', '헤드램프 유리', 'borosilicate', C.glass);
both((s, side) => { const o = [s * LAMP.x, LAMP.y, LAMP.z], f = [0, -1, 0];
  headlamps.rev(`lamp_${side}`, o, f, 'path([0, -38 mm], line([60 mm, -38 mm]), line([87 mm, -4 mm]), line([85 mm, 2 mm]), spline([[70 mm, -14 mm], [46 mm, -26 mm], [15 mm, -31 mm]]), line([13 mm, -12 mm]), spline([[8 mm, -4 mm], [0, -1 mm]]))');
  lens.rev(`dome_${side}`, o, f, 'path([0, 7 mm], line([85.5 mm, 7 mm]), spline([[70 mm, 26 mm], [40 mm, 37 mm], [0, 41 mm]]))'); });
const signals = part('signals', '방향 지시등', 'PC', '#f0a13a');
both((s, side) => signals.rev(`signal_${side}`, [s * 572, S.frontAt(572, 474) + 8, 474], [0, -1, 0], 'path([0, 0], line([23.5 mm, 0]), line([23.5 mm, 13 mm]), spline([[17 mm, 21 mm], [0, 25 mm]]))'));

// ── 범퍼 ────────────────────────────────────────────────
const bumperPath = (end, z, gap) => {
  const l = [], f = end < 0 ? S.frontAt : S.rearAt, stop = end < 0 ? 1488 : 1492;
  for (let i = 0; i <= 60; i++) { const a = (i / 60) * 1.5, o = [0, end * 1200, z]; // 평면에서 부채꼴로 광선을 쏜다
    const p = S.hit([350 * min(1, i / 24), end * 1250, z], unit([sin(a) ** 1.5, end * cos(a), 0])); const n = S.normalAt(p); const m = unit([n[0], n[1], 0]); const q = add(p, m, gap); if (abs(q[1]) > stop) l.push(q); }
  let line = resample(sym([[0, l[0][1], z], ...l.slice(1)]), 37);
  for (let k = 0; k < 14; k++) line = line.map((p, i) => (i === 0 || i === 36 ? p : lerp(p, lerp(line[i - 1], line[i + 1], 0.5), 0.6))); // 펜더의 굴곡을 따라가지 않고 한 번에 휘는 선
  return resample(line, 37);
};
const bumper = (file, title, end, z) => {
  const b = part(file, title, '304 stainless', C.chrome), line = bumperPath(end, z, 40), N = line.length;
  const rows = line.map((p, i) => {
    const d = unit(sub(line[min(N - 1, i + 1)], line[max(0, i - 1)])), n = unit([d[1] * -end * -1, -d[0] * -end * -1, 0]), o = n[1] * end < 0 ? n.map((v) => -v) : n;
    const t = abs(i / (N - 1) - 0.5) * 2, e = 1 - max(0, (t - 0.94) / 0.06) ** 2 * 0.6, h = (27 - 5 * t * t) * e, w = 11 * e;
    const loop = seq(13, (u) => { const a = u * 2 * PI; return add(add(p, o, w * spow(cos(a), 0.8) - (1 - e) * 10), [0, 0, 1], h * spow(sin(a), 0.75)); });
    loop[12] = loop[0]; return loop;
  });
  b.sew('blade', [rows]);
  both((s, side) => {
    const x = s * 292, i = line.reduce((m, p, k) => (abs(p[0] - x) < abs(line[m][0] - x) ? k : m), 0), y = line[i][1] + end * 4;
    b.sew(`overrider_${side}`, [seq(11, (t) => { const zz = z - 62 + 132 * t, r = max(0.05, 1 - abs((t - 0.46) / 0.56) ** 2.6) ** 0.5; const l = seq(11, (u) => { const a = u * 2 * PI; return [x + 18 * r * cos(a), y + end * (4 + 32 * r * sin(a)), zz]; }); l[10] = l[0]; return l; })]);
    b.pipe(`bracket_${side}`, [[x, y, z], [x, y - end * 95, z]], 26, 0);
  });
  return b;
};
const front = bumper('bumper_front', '앞 범퍼', -1, 346), rear = bumper('bumper_rear', '뒤 범퍼', 1, 372);

// ── 뒤 ──────────────────────────────────────────────────
const TAIL = { x: 574, z: 590 }, AMBER = { x: 574, z: 508 };
const tailRings = part('tail_rings', '후미등 테두리', '304 stainless', C.chrome);
const tail = part('taillamps', '후미등', 'PC', '#b3160f'), blink = part('rear_signals', '뒤 방향 지시등', 'PC', '#e08a24');
both((s, side) => {
  for (const [p, r, q, name] of [[TAIL, 40, tail, 'stop'], [AMBER, 27, blink, 'turn']]) {
    const y = S.rearAt(p.x, p.z) - 9, o = [s * p.x, y, p.z];
    tailRings.rev(`${name}_ring_${side}`, o, [0, 1, 0], [[r, 0], [r, 16], [r + 5, 20], [r + 10, 0]]);
    q.rev(`${name}_lens_${side}`, o, [0, 1, 0], `path([0, 0], line([${mm(r + 0.5)}, 0]), line([${mm(r + 0.5)}, 15 mm]), spline([[${mm(r * 0.72)}, 27 mm], [0, 34 mm]]))`);
  }
});
// 번호판 ("2027 새해"는 획을 직접 그린다)
const plates = part('plates', '번호판', '6061-T6', '#f4f1ea'), letters = part('plate_letters', '번호판 글자', 'enamel', '#23324f'), plateFrame = part('plate_frames', '번호판 틀', '304 stainless', C.chrome);
const gon = (x, y, r) => Array.from({ length: 10 }, (_, i) => [x + r * cos((i / 5) * PI), y + r * sin((i / 5) * PI)]);
const hangul = (x, y, h) => { const w = 9, k = h / 50, q = (a) => `stroke(${pts(a.map(([u, v]) => [x + u * k, y + v * k]))}, width: ${mm(w * k)})`;
  return [q([[13, 46], [13, 34], [2, 6]]), q([[13, 34], [25, 6]]), q([[32, 48], [32, 0]]), q([[46, 50], [46, -2]]), q([[32, 26], [46, 26]]),
    q([[66, 50], [82, 50]]), q([[60, 39], [88, 39]]), `(polygon(${pts(gon(x + 74 * k, y + 15 * k, 13.5 * k))}) - polygon(${pts(gon(x + 74 * k, y + 15 * k, 5.5 * k))}))`, q([[95, 48], [95, 0]]), q([[109, 50], [109, -2]]), q([[95, 26], [109, 26]])]; };
for (const [w, y, z, end] of [['front', -1741, 262, -1], ['rear', S.rearAt(0, 482) + 16, 486, 1]]) {
  const zz = [0, end, 0], x = [-end, 0, 0], o = [0, y, z];
  plates.plate(`${w}_plate`, add(o, zz, -5), zz, x, 'rect(330 mm, 92 mm, corner: 8 mm)', 5);
  plateFrame.plate(`${w}_frame`, add(o, zz, -8), zz, x, 'rect(342 mm, 104 mm, corner: 12 mm) - rect(326 mm, 88 mm, corner: 7 mm)', 11);
  const ST2 = (x, l) => `stroke(${pts(l.map(([u, v]) => [x + u, v - 24]))}, width: 9 mm)`, two = (x) => ST2(x, [[4, 35], [8, 43], [17, 44], [25, 38], [24, 27], [4, 5], [31, 5]]);
  const ring8 = (x, rx, ry) => `polygon(${pts(Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 2 * PI + PI / 12; return [x + rx * cos(a), ry * sin(a)]; }))})`;
  const glyphs = [two(-152), `(${ring8(-98, 18, 25)} - ${ring8(-98, 8.5, 15.5)})`, two(-78), ST2(-40, [[2, 44], [28, 44], [10, 0]]), ...hangul(20, -24, 46)];
  letters.raw(`  frame ${w}_text_seat = place(origin: ${pt(add(o, zz, -1))}, z: ${dir(zz)}, x: ${dir(x)})`, `  sketch ${w}_text on ${w}_text_seat {\n${glyphs.map((g, i) => `    s${i} = ${g}`).join('\n')}\n  }`, `  ${w}_letters = extrude(${w}_text, 2.5 mm)`);
}
both((s, side) => plateFrame.pipe(`front_stay_${side}`, [[s * 110, -1738, 288], [s * 110, -1650, 288]], 14, 0));
plateFrame.plate('rear_backing', [0, S.rearAt(0, 482) - 14, 486], [0, 1, 0], [-1, 0, 0], 'rect(300 mm, 60 mm, corner: 6 mm)', 24);
// 번호판 등
{ const y = S.rearAt(0, 556); plateFrame.sew('plate_light', [seq(9, (t) => { const x = lerp(-92, 92, t), e = max(0.08, 1 - abs(x / 94) ** 5) ** 0.5; const l = seq(11, (u) => { const a = u * 2 * PI; return [x, y + 8 + 26 * e * cos(a), 555 + 13 * e * sin(a) - 5 * cos(a)]; }); l[10] = l[0]; return l; })]); }

// ── 앞유리 ──────────────────────────────────────────────
const shieldPoint = (u, h) => { const xb = 668 * u, yb = -438 + 108 * abs(u) ** 2.4, b = [xb, yb, S.topAt(xb, yb) - 3], t = [600 * u, -222 + 56 * u * u, 1172 - 14 * u * u]; const p = lerp(b, t, h); p[1] -= 12 * 4 * h * (1 - h); return p; };
const frameLine = (() => { const l = []; for (let i = 0; i <= 8; i++) l.push([1, -0.02 + 0.84 * (i / 8)]); for (let i = 1; i <= 7; i++) { const a = (i / 7) * (PI / 2); l.push([1 - 0.1 * (1 - cos(a)), 0.82 + 0.18 * sin(a)]); } for (let i = 1; i <= 7; i++) l.push([0.9 * (1 - i / 7), 1]); return l; })();
const frame = part('screen_frame', '앞유리 틀', '304 stainless', C.chrome);
const half = frameLine.map(([u, h]) => shieldPoint(u, h));
frame.tube('hoop', resample([...flipX(half), ...half.slice(0, -1).reverse()], 47), 21);
frame.tube('lower_rail', seq(15, (t) => add(shieldPoint(lerp(-1, 1, t), 0), [0, 0, 3])), 17);
const uMax = (h) => (h < 0.82 ? 1 : 1 - 0.1 * (1 - (1 - ((h - 0.82) / 0.18) ** 2) ** 0.5));
const glass = part('glass', '앞유리', 'borosilicate', C.glass);
glass.raw(`  screen = skin([\n${[0, 0.3, 0.6, 0.82, 0.92, 0.97, 0.995].map((h) => '    ' + pts(seq(13, (t) => shieldPoint(lerp(-1, 1, t) * uMax(h) * 0.997, h)))).join(',\n')}\n  ], thick: 5 mm)`);
// 삼각 창
both((s, side) => {
  const m = (p) => [p[0] * s, p[1], p[2]];
  const A = m(add(shieldPoint(1, 0.02), [6, 10, 6])), T = m(add(shieldPoint(1, 0.84), [2, 8, 0])), B = m([738, -84, S.topAt(738, -84) + 9]);
  const x = unit(sub(B, A)), n0 = unit(cross(sub(T, A), sub(B, A))), n = n0[0] * s > 0 ? n0 : n0.map((v) => -v), y = cross(n, x);
  const R = add(T, unit(sub(B, A)), 58);
  const flat = [A, B, R, T].map((p) => { const d = sub(p, A); return [d[0] * x[0] + d[1] * x[1] + d[2] * x[2], d[0] * y[0] + d[1] * y[1] + d[2] * y[2]]; });
  const loop = rounded(flat, [22, 40, 26, 26], 60), world = ([a, b]) => add(add(A, x, a), y, b);
  frame.tube(`quarter_${side}`, loop.map(world), 12, { closed: true });
  glass.plate(`quarter_glass_${side}`, add(A, n, -2), n, x, `polygon(${pts(flat)}, corner: [14 mm, 26 mm, 16 mm, 16 mm])`, 4);
  // 기둥 받침
  const f = shieldPoint(s, 0); frame.sew(`post_foot_${side}`, [seq(6, (t) => { const r = [1, 0.96, 0.8, 0.6, 0.48, 0.42][Math.round(t * 5)]; const l = seq(11, (u) => { const a = u * 2 * PI; return [f[0] + 24 * r * cos(a), f[1] + 8 + t * 14 + 40 * r * sin(a), f[2] - 10 + 40 * t]; }); l[10] = l[0]; return l; })]);
});
// 와이퍼와 룸미러
both((s, side) => {
  const base = onTop(s * 250 + 60, -478), u0 = (s * 250 + 40) / 668, tip = add(shieldPoint(u0 - 0.38, 0.1), [0, -14, 0]), mid = add(shieldPoint(u0 - 0.06, 0.06), [0, -22, 6]);
  frame.rev(`wiper_pivot_${side}`, add(base, [0, 0, -4]), [0, -0.2, 1], [[0, 0], [15, 0], [15, 6], [9, 20], [0, 20]]);
  frame.tube(`wiper_arm_${side}`, [add(base, [0, 0, 12]), mid, tip], 7);
  frame.tube(`wiper_blade_${side}`, seq(5, (t) => add(shieldPoint(u0 - 0.6 + 0.44 * t, 0.075 + 0.05 * (1 - t)), [0, -9, 0])), 9);
});
{ const p = shieldPoint(0, 0.93); frame.pipe('mirror_arm', [add(p, [0, 4, 6]), add(p, [0, 48, -14])], 9, 0); frame.sew('inner_mirror', [seq(6, (t) => { const r = [0.86, 1, 1, 0.94, 0.7, 0.4][Math.round(t * 5)]; const l = seq(15, (q) => { const a = q * 2 * PI; return [92 * (r + (1 - r) * 0.4) * spow(cos(a), 0.6), p[1] + 66 - t * 24, p[2] - 18 + 27 * r * spow(sin(a), 0.7)]; }); l[14] = l[0]; return l; })]); }

// ── 가죽: 콕핏 테두리와 접은 지붕 ──────────────────────────
const leather = part('leather', '콕핏 가죽 테두리', 'Leather', C.leather);
const rim = resample([...openPlan, openPlan[0]].map(([x, y]) => [x, y, 0]), 61).slice(0, -1).map(([x, y]) => onTop(x, y, 4));
leather.tube('cockpit_roll', rim, 30, { closed: true });
leather.note('계기판 위를 덮는 가죽 패드');
leather.raw(`  sketch pad_plan on xy(752 mm) { area = spline(${pts(openPlan)}) & rect(1360 mm, 80 mm, center: [0, -306 mm]) }`, `  dash_pad = extrude(pad_plan, 26 mm)`);
const cover = part('hood_cover', '접은 지붕 덮개', 'Leather', C.cover);
{ // 뒤쪽을 감싸는 초승달 모양. 단면은 세 겹으로 접힌 주름이다.
  const plan = resample([[-712, 640], [-700, 730], [-640, 820], [-500, 885], [-280, 915], [0, 925], [280, 915], [500, 885], [640, 820], [700, 730], [712, 640]].map((p) => [...p, 0]), 27);
  cover.sew('bag', [plan.map((p, i) => {
    const d = unit(sub(plan[min(26, i + 1)], plan[max(0, i - 1)])), n = [-d[1], d[0], 0], t = abs(i / 26 - 0.5) * 2, e = (1 - max(0, (t - 0.72) / 0.28) ** 2.2 * 0.75), z0 = S.topAt(max(-735, min(735, p[0])), p[1]) - 16;
    const l = seq(37, (u) => { const a = u < 0.78 ? (u / 0.78) * PI : PI + ((u - 0.78) / 0.22) * PI, ph = (a / PI) * 3.5, fold = sin(a) > 0 ? 1.03 - 0.2 * e * (1 - abs(sin(ph * PI)) ** 0.75) * spow(sin(a), 0.4) : 1; const w = 88 * e * fold * spow(cos(a), 0.85), h = sin(a) > 0 ? (112 * e - 8 * (1 - t)) * fold * spow(sin(a), 0.8) : 20 * sin(a); return add(add([p[0], p[1], z0], n, w), [0, 0, 1], h); });
    l[36] = l[0]; return l;
  })]);
}
const studs = part('studs', '덮개 단추와 버클', '304 stainless', C.chrome);

// ── 좌석 ────────────────────────────────────────────────
const seats = part('seats', '좌석', 'Leather', C.leather), piping = part('piping', '좌석 파이핑', 'Leather', C.piping), shells = part('seat_backs', '좌석 뒤판', 'Leather', C.cover);
export const SEAT = { x: 404, y: 350, z: 420 };
// 앞면의 점: 세로 누빔 여섯 줄. 골의 점은 두 번 적어 꺾인다.
const PLEATS = 6, PW = 0.74;
const across = (() => { const l = [-1, -0.965, -0.9, -0.82]; for (let i = 0; i < PLEATS; i++) { const a = -PW + (2 * PW * i) / PLEATS, d = (2 * PW) / PLEATS; l.push(a, a, a + d * 0.22, a + d * 0.5, a + d * 0.78); } l.push(PW, PW, 0.82, 0.9, 0.965, 1); return l; })();
const pleat = (u, d) => (abs(u) >= PW ? 0 : -d * (1 - (1 - (2 * abs((((u + PW) / ((2 * PW) / PLEATS)) % 1) - 0.5)) ** 2.2) ** 0.55));
both((s, side) => {
  const X = s * SEAT.x, tilt = (11 * PI) / 180, P0 = [0, 548, 372], up = [0, sin(tilt), cos(tilt)], nf = [0, -cos(tilt), sin(tilt)];
  const wide = (h) => 288 * (h > 290 ? max(0.02, 1 - ((h - 290) / 160) ** 2.7) ** 0.42 : 1 - 0.05 * (1 - h / 290));
  const thick = (h) => (h > 385 ? 48 * max(0.03, 1 - ((h - 385) / 65) ** 2.2) ** 0.5 : 48 + 6 * (1 - h / 385));
  const H = [0, 25, 60, 110, 170, 230, 290, 330, 365, 392, 412, 426, 437, 445, 448];
  const outline = [];
  const face1 = [], wrap = [];
  for (const h of H) {
    const w = wide(h), t = thick(h), l = [], at = (x, d) => { const p = add(add(add([X, 0, 0], P0), up, h), nf, d); return [p[0] + x, p[1], p[2]]; };
    const fade = max(0, min(1, (h - 20) / 50)) * max(0, min(1, (385 - h) / 40));
    for (const u of across) l.push(at(w * u, t * (1 - 0.35 * abs(u) ** 14) + 15 * abs(u) ** 5 * (h < 380 ? 1 : 0.5) + pleat(u, 11) * fade));
    face1.push(l);
    const r = seq(11, (k) => { const a = k * PI; return at(w * spow(cos(a), 0.4) * (1 + 0.02 * sin(a)), -t * spow(sin(a), 0.55)); });
    wrap.push([l.at(-1), ...r.map((p, k) => (k === 0 || k === 10 ? null : p)).filter(Boolean), l[0]]);
    outline.push([l.at(-1), l[0]]);
  }
  seats.sew(`back_${side}`, [face1, wrap]);
  const seam = [...outline.slice(1).map((p) => p[0]), ...outline.slice(1).reverse().map((p) => p[1])];
  piping.tube(`back_piping_${side}`, resample(seam, 44), 10);
  // 방석: 앞에서 뒤로 단면을 잇는다
  const Y = [18, 24, 38, 60, 95, 150, 220, 300, 380, 450, 510], rows = [], low = [], edge = [];
  for (const y of Y) {
    const q = max(0, 1 - (y - 18) / 62), r = (1 - q ** 2.4) ** 0.42, zt = 340 + (y < 95 ? 78 : 78 + 10 * ((y - 95) / 415) ** 0 * -1 * min(1, (y - 95) / 120)) * max(0.05, r) + 4, zb = 262 + 60 * q ** 2, w = 284 * (0.93 + 0.07 * min(1, (y - 18) / 90)), l = [];
    const fade = max(0, min(1, (y - 60) / 40));
    for (const u of across) l.push([X + w * u, y, zt + (18 * abs(u) ** 5 - 14 * abs(u) ** 14) * r + pleat(u, 11) * fade]);
    const top = l[0][2];
    rows.push(l); low.push([l.at(-1), ...seq(11, (k) => { const a = k * PI; return [X + w * spow(cos(a), 0.4) * (1 + 0.03 * sin(a)), y, top - (top - zb) * spow(sin(a), 0.55)]; }).slice(1, -1), l[0]]);
    edge.push([l.at(-1), l[0]]);
  }
  seats.sew(`cushion_${side}`, [rows, low]);
  const fr = edge.slice(2), nose = seq(5, (t) => [X + lerp(0.9, -0.9, t) * 272, 40, edge[2][0][2] - 6]);
  piping.tube(`cushion_piping_${side}`, resample([...fr.map((p) => p[0]).reverse(), ...nose, ...fr.map((p) => p[1])], 40), 10);
  shells.plate(`base_${side}`, [X, 270, 205], [0, 0, 1], [1, 0, 0], 'rect(470 mm, 420 mm, corner: 40 mm)', 70);
});

// ── 계기판과 조작 장치 ─────────────────────────────────────
const DASH = -272;
const dash = part('dash', '나무 계기판', 'Walnut', C.wood);
dash.raw(`  sketch plank_plan on xz(${mm(-DASH + 46)}) { board = rect(1290 mm, 132 mm, center: [0, 696 mm], corner: 40 mm) }`, `  plank = extrude(plank_plan, 46 mm, down: true)`, `  plank_edge = fillet(edges(plank.start), 7 mm)`);
const rings = part('dial_rings', '계기 테두리', '304 stainless', C.chrome), dials = part('dials', '계기 눈금판', 'enamel', '#f6e9cd'), needles = part('needles', '계기 바늘과 눈금', 'enamel', '#7c2416');
const back = [0, 1, 0];
for (const [i, [x, z, r, a]] of [[318, 700, 50, 215], [482, 700, 50, 250], [84, 716, 29, 300], [0, 716, 29, 240], [-84, 716, 29, 275]].entries()) {
  const o = [x, DASH, z];
  rings.rev(`ring_${i}`, o, back, [[r, -2], [r + 3, 10], [r + 8, -2]]);
  dials.rev(`dial_${i}`, o, back, [[0, -3], [r + 1, -3], [r + 1, 3], [0, 3]]);
  const ang = (a * PI) / 180, d = [-cos(ang), sin(ang)], q = [-d[1], d[0]], tip = r * 0.8, f = (u, v) => [d[0] * u + q[0] * v, d[1] * u + q[1] * v];
  const n = r > 40 ? 7 : 3;
  needles.raw(`  frame needle_${i}_seat = place(origin: ${pt(add(o, back, 2.5))}, z: [0, 1, 0], x: [-1, 0, 0])`, `  sketch needle_${i}_plan on needle_${i}_seat {\n    hand = polygon(${pts([f(-r * 0.22, 2.4), f(-r * 0.22, -2.4), f(tip, -0.9), f(tip, 0.9)])})\n    cap = ngon(8, across: ${mm(r * 0.26)})\n    marks = ${Array.from({ length: n }, (_, k) => `turn(rect(${mm(r * 0.17)}, ${mm(r * 0.055)}, center: [${mm(r * 0.84)}, 0]), ${225 - (270 * k) / (n - 1)} deg)`).join(' + ')}\n  }`, `  needle_${i} = extrude(needle_${i}_plan, 2 mm)`);
}
// 라디오와 스위치, 조수석 글러브박스
rings.plate('radio_frame', [0, DASH - 2, 662], back, [-1, 0, 0], 'rect(196 mm, 46 mm, corner: 9 mm) - rect(116 mm, 30 mm, corner: 5 mm)', 9);
dials.plate('radio_dial', [0, DASH - 2, 662], back, [-1, 0, 0], 'rect(117 mm, 31 mm, corner: 5 mm)', 5);
needles.plate('radio_marks', [0, DASH + 2.5, 662], back, [-1, 0, 0], `rect(96 mm, 1.6 mm, center: [0, 5 mm]) + repeat(rect(1.6 mm, 8 mm, center: [0, 1 mm]), at: row(from: [-44 mm, 0], to: [44 mm, 0], count: 5)) + rect(3 mm, 24 mm, center: [18 mm, 0])`, 2);
for (const x of [-78, 78]) rings.rev(`radio_knob_${x < 0 ? 'a' : 'b'}`, [x, DASH + 4, 662], back, [[0, 0], [13, 0], [11, 20], [0, 21]]);
rings.rev('glove_knob', [-400, DASH - 2, 722], back, [[0, 0], [7, 0], [13, 14], [10, 22], [0, 23]]);
rings.plate('glove_line', [-400, DASH - 2, 696], back, [-1, 0, 0], 'rect(330 mm, 92 mm, corner: 16 mm) - rect(323 mm, 85 mm, corner: 13 mm)', 4);
for (const [i, x] of [200, 228, 256].entries()) rings.rev(`switch_${i}`, [x - 18, DASH - 2, 660], back, [[0, 0], [8, 0], [5, 6], [4, 18], [0, 19]]);

const ST = { x: 400, y: 10, z: 702, a: (23 * PI) / 180 }, axis = [0, cos(ST.a), sin(ST.a)], sUp = [0, -sin(ST.a), cos(ST.a)], sx = [-1, 0, 0];
export const HUBPOINT = add([ST.x, ST.y, ST.z], axis, -42);
const onWheel = (a, r, d = 0) => add(add(add([ST.x, ST.y, ST.z], sx, r * cos(a)), sUp, r * sin(a)), axis, d);
const steerRim = part('steering_rim', '나무 운전대', 'Walnut', '#7a4322'), steerMetal = part('steering_spokes', '운전대 살', '6061-T6', C.chrome), steerHub = part('steering_horn', '경적 단추', 'enamel', C.ivory);
steerRim.tube('rim', Array.from({ length: 24 }, (_, i) => onWheel((i / 24) * 2 * PI, 172)), 23, { closed: true });
for (const [i, a] of [[0, 8], [1, 172], [2, 270]]) { const t = (a * PI) / 180, w = unit(sub(onWheel(t + 0.01, 100), onWheel(t, 100)));
  steerMetal.sew(`spoke_${i}`, [seq(7, (k) => { const r = lerp(26, 172, k), d = -42 * (1 - k ** 1.6), b = lerp(17, 10, k), c = onWheel(t, r, d); const l = [[1, 0], [0.7, 1], [-0.7, 1], [-1, 0], [-0.7, -1], [0.7, -1], [1, 0]].map(([p, q]) => add(add(c, w, b * p), axis, 3.2 * q)); l[6] = l[0]; return l; })]); }
steerMetal.rev('hub', onWheel(0, 0, -54), axis, [[0, 0], [40, 0], [42, 12], [36, 24], [0, 24]]);
steerHub.rev('horn', onWheel(0, 0, -32), axis, 'path([0, 0], line([30 mm, 0]), line([30 mm, 6 mm]), spline([[18 mm, 13 mm], [0, 15 mm]]))');
steerRim.raw(`  frame wheel_axis = place(origin: ${pt(HUBPOINT)}, z: ${dir(axis)}, x: ${dir(sx)})`);
steerMetal.raw(`  frame wheel_axis = place(origin: ${pt(HUBPOINT)}, z: ${dir(axis)}, x: ${dir(sx)})`);
steerHub.raw(`  frame wheel_axis = place(origin: ${pt(HUBPOINT)}, z: ${dir(axis)}, x: ${dir(sx)})`);
shell.raw(`  frame steering_axis = place(origin: ${pt(HUBPOINT)}, z: ${dir(axis)}, x: ${dir(sx)})`);

const levers = part('levers', '변속 레버와 손브레이크', '304 stainless', C.chrome);
levers.pipe('column', [onWheel(0, 0, -50), onWheel(0, 0, -420)], 42, 0);
levers.tube('stalk', [onWheel(PI * 0.98, 20, -78), onWheel(PI * 0.98, 90, -72), onWheel(PI * 0.96, 150, -60)], 9);
levers.tube('gear_rod', [[0, -70, 320], [0, -62, 420], [0, -40, 545]], 13);
levers.tube('brake_rod', [[52, 330, 330], [52, 250, 372], [52, 150, 432]], 16);
both((s, side) => { // 문 안쪽의 창문 손잡이
  const x = s * 746; levers.rev(`winder_boss_${side}`, [x, -20, 560], [-s, 0, 0], [[0, 0], [21, 0], [19, 9], [10, 14], [0, 14]]); levers.pipe(`winder_${side}`, [[x - s * 14, -20, 560], [x - s * 17, 46, 520]], 10, 0); levers.rev(`winder_knob_${side}`, [x - s * 12, 46, 520], [-s, 0, 0], [[0, 0], [9, 0], [11, 22], [0, 24]]);
  levers.pipe(`latch_${side}`, [[x + s * 4, 118, 632], [x - s * 15, 118, 632], [x - s * 15, 196, 632]], 11, 9);
});
const knobs = part('knobs', '나무 손잡이', 'Walnut', '#6d3b1e');
knobs.rev('gear_knob', [0, -45, 528], [0, 0.18, 1], 'path([0, 0], line([13 mm, 0]), spline([[25 mm, 20 mm], [23 mm, 42 mm], [0, 54 mm]]))');
knobs.tube('brake_grip', [[52, 205, 399], [52, 160, 426], [52, 108, 457]], 27);
const carpet = part('tunnel', '가운데 터널', 'Wool', C.carpet);
carpet.sew('tunnel', [seq(8, (t) => { const y = lerp(-655, 655, t), h = 122 + 24 * spow(max(0, 1 - (t / 0.5)), 1.5); const l = [[-108, y, 200], [-108, y, 200], [-104, y, 200 + h * 0.6], [-84, y, 200 + h * 0.93], [-45, y, 200 + h], [0, y, 200 + h * 1.02], [45, y, 200 + h], [84, y, 200 + h * 0.93], [104, y, 200 + h * 0.6], [108, y, 200], [108, y, 200]]; return [...l, l[0]]; })]);
leather.rev('gear_boot', [0, -70, 318], [0, 0.12, 1], 'path([0, 0], line([62 mm, 0]), line([60 mm, 9 mm]), spline([[34 mm, 30 mm], [24 mm, 52 mm], [10 mm, 84 mm]]), line([0, 84 mm]))');
both((s, side) => leather.sew(`armrest_${side}`, [seq(9, (t) => { const y = lerp(60, 440, t), e = max(0.4, 1 - abs(2 * t - 1) ** 9) ** 0.5; const l = seq(11, (u) => { const a = u * 2 * PI; return [s * (750 - 36 * e * spow(cos(a), 0.8)), y, 540 + 27 * e * spow(sin(a), 0.8)]; }); l[10] = l[0]; return l; })]));

// ── 소풍 바구니와 담요 ─────────────────────────────────────
const basket = part('basket', '소풍 바구니', 'Willow', '#7f5b34');
{ const bx = -340, by = 744, z0 = 632, box = (w, d, z, c) => rounded([[-w, -d], [w, -d], [w, d], [-w, d]], c, 400).map(([x, y]) => [bx + x, by + y, z]);
  const ring = (w, d, z, c) => { const l = box(w, d, z, c); return [...l, l[0]]; };
  basket.sew('box', [[[0, 0], [8, 3], [40, 8], [80, 12], [112, 15]].map(([z, g]) => ring(148 + g, 72 + g * 0.6, z0 + z, 34))]);
  basket.sew('lid', [[[108, 21], [113, 25], [122, 25], [131, 18], [137, 2]].map(([z, g]) => ring(148 + g, 72 + g * 0.6, z0 + z, 34))]);
  basket.tube('handle', seq(13, (t) => { const a = t * PI; return [bx + 170 * cos(a), by, z0 + 104 + 128 * spow(sin(a), 0.8)]; }), 14); }
const straps = part('basket_straps', '바구니 끈', 'Leather', '#6e3a1e');
for (const [i, x] of [-400, -280].entries()) straps.tube(`strap_${i}`, [[x, 650, 690], [x, 640, 742], [x, 655, 767], [x, 720, 773]].map((p) => [p[0], p[1], p[2]]), 9);
const blanket = part('blanket', '접은 담요', 'Wool', '#7d2f27'), stripe = part('blanket_stripes', '담요 줄무늬', 'Wool', '#ecdcbd');
{ const bx = 330, by = 742, z0 = 631; // 세 겹으로 접은 단면을 옆으로 늘인다
  const loop = (x, g) => { const l = [[-70, 2], [-79, 14], [-78, 30], [-68, 37], [-80, 45], [-81, 62], [-70, 71], [-79, 80], [-78, 98], [-64, 110], [-20, 112], [30, 112], [62, 109], [76, 97], [77, 80], [69, 71], [79, 60], [78, 44], [68, 36], [77, 28], [76, 12], [66, 2], [0, 0]].map(([y, z]) => [bx + x, by + y + (y < 0 ? -g : g), z0 + z + (z > 90 ? g + 3.5 * sin(x / 45) : 0)]); return [...l, l[0]]; };
  const cuts = [-172, -128, -112, -100, -92, 88, 96, 108, 124, 172];
  cuts.slice(0, -1).forEach((x0, i) => { const x1 = cuts[i + 1], end = (x) => abs(x) === 172, xs = i === 0 ? [x0, x0 + 7, x1] : i === cuts.length - 2 ? [x0, x1 - 7, x1] : x1 - x0 > 60 ? seq(6, (t) => lerp(x0, x1, t)) : [x0, x1];
    (i % 2 ? stripe : blanket).sew(`fold_${i}`, [xs.map((x) => loop(x, end(x) ? -6 : 0))]); }); }

// ── 아래쪽 ──────────────────────────────────────────────
const under = part('underbody', '배기관과 차축', '1018 steel', '#4a4845');
under.pipe('exhaust', [[-250, -560, 158], [-250, 700, 158], [-420, 800, 150], [-420, 1500, 150], [-420, 1742, 190]], 40, 60);
under.sew('silencer', [seq(6, (t) => { const y = lerp(100, 560, t), r = t === 0 || t === 1 ? 0.8 : 1; const l = seq(13, (u) => { const a = u * 2 * PI; return [-250 + 86 * r * cos(a), y, 150 + 40 * r * sin(a)]; }); l[12] = l[0]; return l; })]);
both((s, side) => { under.pipe(`rear_shaft_${side}`, [[s * 560, 1125, 300], [s * 690, 1125, 300]], 56, 0); under.pipe(`front_shaft_${side}`, [[s * 440, -1125, 300], [s * 690, -1125, 300]], 50, 0); });
trim.raw(`  tail_pipe = tube(along: ${pts([[-420, 1690, 181], [-420, 1790, 198]])}, d: 50 mm, wall: 4 mm)`);

// ── 바퀴 ────────────────────────────────────────────────
const tyre = part('tyre', '타이어', 'Rubber', C.rubber);
tyre.rev('tread', [0, 0, 0], [0, 0, 1], [[198, 56], [198, -58], [262, -81], [300, -42], [300, -20], [291, -13], [300, -6], [300, 6], [291, 13], [300, 20], [300, 40], [291, 65], [262, 81], [226, 77]]);
const rimW = part('wheel_rim', '강철 휠', '1018 steel', '#e6d8bd');
rimW.rev('rim', [0, 0, 0], [0, 0, 1], [[199, 4], [60, 4], [60, 42], [100, 44], [130, 28], [168, 20], [187, 34], [199, 52]]);
rimW.raw(`  sketch vent_plan on xy(100 mm) { vents = spin(polygon([[136 mm, -20 mm], [158 mm, -20 mm], [161 mm, 0], [158 mm, 20 mm], [136 mm, 20 mm], [134 mm, 0]]), count: 8) }`, `  vents = cut(vent_plan, depth: 90 mm)`);
const drum = part('drum', '브레이크 드럼', 'Cast iron', '#3a3937');
drum.rev('drum', [0, 0, 0], [0, 0, 1], [[0, -62], [140, -62], [192, -30], [192, 1], [0, 1]]);
const cap = part('hubcap', '휠 캡', '304 stainless', C.chrome);
cap.rev('cap', [0, 0, 0], [0, 0, 1], 'path([0, 34 mm], line([106 mm, 34 mm]), line([107 mm, 43 mm]), spline([[80 mm, 59 mm], [40 mm, 65 mm]]), line([34 mm, 60 mm]), line([26 mm, 70 mm]), line([0, 74 mm]))');
cap.rev('trim_ring', [0, 0, 0], [0, 0, 1], [[187, 36], [193, 57], [206, 67], [218, 61]]);

// ── 조립 ────────────────────────────────────────────────
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/\.(part|asm)\.txt$/.test(f)) unlinkSync(`${out}/${f}`);
const NAMES = { Leather: 860, Walnut: 640, Wool: 300, Willow: 400, Rubber: 1100, enamel: 1200, borosilicate: 2230, PC: 1200, 'Cast iron': 7200 };
for (const f of files) { let t = f.toString(); if (NAMES[f.material]) t = t.replace(`material "${f.material}"`, `material "${f.material}" (density: ${NAMES[f.material]} kg/m3)`); if (f.lines.length) writeFileSync(`${out}/${f.file}.part.txt`, t); }
const wheelParts = ['tyre', 'wheel_rim', 'drum', 'hubcap'], steering = ['steering_rim', 'steering_spokes', 'steering_horn'];
writeFileSync(`${out}/wheel.asm.txt`, `partdown 3\nassembly "바퀴" {\n${wheelParts.map((n) => `  use ${n} = part("${n}.part")`).join('\n')}\n${wheelParts.slice(1).map((n) => `  joint ${n}_fix = fixed(tyre.origin, ${n}.origin, same_way: true)`).join('\n')}\n}\n`);
const fixed = files.filter((f) => f.lines.length && !wheelParts.includes(f.file) && !steering.includes(f.file));
let asm = `partdown 3\nassembly "해돋이 드라이브 오픈카" {\n${fixed.map((f) => `  use ${f.file} = part("${f.file}.part")`).join('\n')}\n${steering.map((n) => `  use ${n} = part("${n}.part")`).join('\n')}\n`;
const W = { fl: 'front_left', fr: 'front_right', rl: 'rear_left', rr: 'rear_right' };
for (const k in W) asm += `  use wheel_${k} = assembly("wheel.asm")\n`;
asm += '\n  // 고정된 부품\n' + fixed.slice(1).map((f) => `  joint ${f.file}_fix = fixed(shell.origin, ${f.file}.origin, same_way: true)`).join('\n') + '\n\n  // 네 바퀴가 돈다\n';
for (const k in W) asm += `  joint spin_${k} = revolute(shell.hub_${W[k]}, wheel_${k}.tyre.origin, same_way: true, limit: -180..180 deg, at: 0 deg)\n`;
asm += `\n  // 운전대\n  joint steer = revolute(shell.steering_axis, steering_rim.wheel_axis, same_way: true, limit: -120..120 deg, at: 0 deg)\n  joint spokes_fix = fixed(steering_rim.wheel_axis, steering_spokes.wheel_axis, same_way: true)\n  joint horn_fix = fixed(steering_rim.wheel_axis, steering_horn.wheel_axis, same_way: true)\n}\n`;
writeFileSync(`${out}/main.asm.txt`, asm);
writeFileSync(`${out}/design.json`, JSON.stringify({ v: 1, createdOnFiles: { v: 1, at: '2026-12-28T13:40:00Z' }, title: '해돋이 드라이브 오픈카', units: 'metric', couldInjure: true, risks: [], suggest: [] }) + '\n');
console.log('파일', files.length, '바퀴 피벗', HUB, '운전대', HUBPOINT, axis);
