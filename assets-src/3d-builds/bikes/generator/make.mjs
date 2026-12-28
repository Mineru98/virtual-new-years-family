// 해돋이 월드의 자전거와 오토바이를 Partdown 파일로 쓴다. 단위는 mm, 앞쪽은 -Y, 위쪽은 +Z이다.
import { writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/\.(part|asm)\.txt$/.test(f)) rmSync(`${out}/${f}`);
const n = (v) => (Math.abs(v) < 0.005 ? '0' : `${Math.round(v * 100) / 100} mm`);
const p3 = (p) => `[${p.map(n).join(', ')}]`;
const list = (points) => `[${points.map(p3).join(', ')}]`;
const flip = ([x, y, z]) => [-x, y, z];
const dir = (v) => `[${v.map((k) => Math.round(k * 1e6) / 1e6).join(', ')}]`;
const parts = { bicycle: [], motorbike: [] };

/** 부품 하나를 모은다. */
class Part {
  constructor(set, id, title, { material, color, made = 'form', note }) {
    this.lines = [];
    this.count = 0;
    this.id = `${set}_${id}`;
    this.head = `partdown 3\npart "${title}" {\n  material ${material}\n  color "${color}"\n  made by ${made}\n`;
    if (note) this.lines.push(`// ${note}`);
    parts[set].push({ id, part: this });
  }
  say(text) { this.lines.push(`// ${text}`); return this; }
  name(base) { return `${base}_${++this.count}`; }
  rod(points, d, { smooth = false, bend = 0, both = false, base = 'rod' } = {}) {
    for (const set of both ? [points, points.map(flip)] : [points]) this.lines.push(`${this.name(base)} = tube(along: ${smooth ? `spline(${list(set)})` : list(set)}, d: ${n(d)}${bend ? `, bend: ${n(bend)}` : ''})`);
    return this;
  }
  /** 바퀴 축을 도는 모양. 단면의 [반지름, 옆으로 벗어난 거리] */
  lathe([y, z], section, { from = 0, sweep = 360, x = 0, base = 'turned' } = {}) {
    const id = this.name(base);
    const a = ((from + (sweep < 360 ? sweep : 0)) * Math.PI) / 180;
    this.lines.push(`frame ${id}_seat = place(origin: ${p3([x, y, z])}, z: ${dir([0, Math.cos(a), Math.sin(a)])}, x: ${dir([0, -Math.sin(a), Math.cos(a)])})`);
    this.lines.push(`sketch ${id}_half on ${id}_seat { half = ${section} }`);
    this.lines.push(`${id} = revolve(${id}_half, axis: y${sweep < 360 ? `, angle: ${sweep} deg` : ''})`);
    return this;
  }
  /** 옆모습을 그려 폭만큼 밀어낸다. 점은 [y, z]이다. */
  side(shape, x0, width, { soft = 0, base = 'side', ends = ['start', 'end'] } = {}) {
    const id = this.name(base);
    this.lines.push(`sketch ${id}_plan on yz(${n(x0)}) { shape = ${shape} }`, `${id} = extrude(${id}_plan, ${n(width)})`);
    if (soft) this.lines.push(`${id}_soft = fillet(${ends.map((end) => `edges(${id}.${end})`).join(' + ')}, ${n(soft)})`);
    return this;
  }
  flat(shape, z, height, { soft = 0, base = 'flat' } = {}) {
    const id = this.name(base);
    this.lines.push(`sketch ${id}_plan on xy(${n(z)}) { shape = ${shape} }`, `${id} = extrude(${id}_plan, ${n(height)})`);
    if (soft) this.lines.push(`${id}_soft = fillet(edges(${id}.end), ${n(soft)})`);
    return this;
  }
  /** 앞뒤로 늘어선 단면을 잇는다. [y, 폭, 높이, 가운데 z] */
  hull(sections, { base = 'hull', round = 0.36 } = {}) {
    const id = this.name(base);
    sections.forEach(([y, w, h, z], i) => this.lines.push(`sketch ${id}_s${i} on xz(${n(-y)}) { ring = rect(${n(w)}, ${n(h)}, center: [0, ${n(z)}], corner: ${n(Math.min(w, h) * round)}) }`));
    this.lines.push(`${id} = loft([${sections.map((_, i) => `${id}_s${i}`).join(', ')}])`);
    return this;
  }
  raw(...lines) { this.lines.push(...lines); return this; }
  save() { writeFileSync(`${out}/${this.id}.part.txt`, `${this.head}${this.lines.map((l) => `  ${l}\n`).join('')}\n  frame origin = place(origin: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0])\n}\n`); }
}
const poly = (points) => `polygon([${points.map((p) => `[${p.map(n).join(', ')}]`).join(', ')}])`;
const at = ([y, z], r, deg, x = 0) => [x, y - r * Math.sin((deg * Math.PI) / 180), z + r * Math.cos((deg * Math.PI) / 180)];
const steel = '"1018 steel"', chrome = '"Chrome steel" (density: 7850 kg/m3)', alu = '"6061-T6"', rubber = '"Rubber" (density: 1100 kg/m3)', leather = '"Leather" (density: 860 kg/m3)', wicker = '"Rattan" (density: 600 kg/m3)', glass = '"Polycarbonate"';

// ───────── 자전거 ─────────
{
  const F = [-480, 270], R = [440, 270];
  const wheels = (id, hub) => {
    new Part('bicycle', `tyre_${id}`, '두툼한 타이어', { material: rubber, color: '#3a3531' }).lathe(hub, `circle(r: ${n(27)}, center: [${n(243)}, 0])`).save();
    const rim = new Part('bicycle', `rim_${id}`, '림과 살', { material: chrome, color: '#cfd3d6' }).lathe(hub, poly([[208, -15], [226, -18], [226, 18], [208, 15]]));
    rim.lathe(hub, poly([[0, -44], [14, -44], [14, -30], [22, -30], [22, 30], [14, 30], [14, 44], [0, 44]]), { base: 'hub' });
    for (let i = 0; i < 14; i++) rim.rod([at(hub, 16, i * 25.714 + 40, i % 2 ? 24 : -24), at(hub, 214, i * 25.714, 0)], 5, { base: 'spoke' });
    rim.save();
  };
  wheels('front', F);
  wheels('rear', R);
  new Part('bicycle', 'frame', '타고 내리기 쉬운 틀', { material: steel, color: '#c8452f', note: '치마를 입어도 넘어 타기 쉽게 가운데가 낮다' })
    .rod([[0, -378, 612], [0, -282, 524], [0, -206, 425], [0, -118, 312], [0, 60, 252]], 38, { smooth: true })
    .rod([[0, -350, 700], [0, -222, 566], [0, -100, 446], [0, 20, 400], [0, 98, 404]], 30, { smooth: true })
    .rod([[0, 60, 240], [0, 138, 562]], 36)
    .rod([[0, -391, 565], [0, -342, 738]], 48, { base: 'head' })
    .rod([[-40, 60, 250], [40, 60, 250]], 50, { base: 'shell' })
    .rod([[24, 70, 250], [52, 440, 270]], 20, { both: true, base: 'chain_stay' })
    .rod([[18, 116, 486], [52, 440, 270]], 17, { both: true, base: 'seat_stay' })
    .save();
  new Part('bicycle', 'fork', '앞바퀴 포크', { material: steel, color: '#c8452f' })
    .rod([[-46, -393, 560], [46, -393, 560]], 32, { base: 'crown' })
    .rod([[46, -393, 562], [48, -424, 450], [50, -462, 345], [48, -480, 266]], 22, { smooth: true, both: true, base: 'blade' })
    .save();
  new Part('bicycle', 'guard_front', '앞 흙받이', { material: steel, color: '#f1e6cf' })
    .lathe(F, poly([[284, -36], [292, -34], [297, 0], [292, 34], [284, 36], [289, 0]]), { from: -98, sweep: 134 }).save();
  new Part('bicycle', 'guard_rear', '뒤 흙받이와 체인 덮개', { material: steel, color: '#f1e6cf' })
    .lathe(R, poly([[284, -36], [292, -34], [297, 0], [292, 34], [284, 36], [289, 0]]), { from: -104, sweep: 172 })
    .save();
  new Part('bicycle', 'chain_cover', '체인 덮개', { material: steel, color: '#f1e6cf', note: '바지가 체인에 끼지 않게 덮는다' })
    .side(`slot(from: [${n(62)}, ${n(252)}], to: [${n(440)}, ${n(270)}], width: ${n(124)}, end_width: ${n(62)})`, -74, 18, { soft: 5 }).save();
  new Part('bicycle', 'chrome', '짐받이와 안장 기둥', { material: chrome, color: '#cfd3d6' })
    .rod([[0, 130, 530], [0, 156, 600]], 24, { base: 'post' })
    .rod([[70, 300, 578], [70, 640, 578], [-70, 640, 578], [-70, 300, 578]], 14, { bend: 30, base: 'rack' })
    .rod([[-70, 400, 578], [70, 400, 578]], 11).rod([[-70, 520, 578], [70, 520, 578]], 11)
    .rod([[70, 310, 578], [16, 128, 540]], 12, { both: true, base: 'brace' })
    .rod([[70, 560, 578], [58, 440, 272]], 12, { both: true, base: 'strut' })
    .rod([[52, 100, 236], [66, 330, 176]], 16, { base: 'stand' })
    .save();
  new Part('bicycle', 'bars', '핸들', { material: chrome, color: '#cfd3d6' })
    .rod([[0, -343, 730], [0, -320, 812]], 28, { base: 'stem' })
    .rod([[-216, -140, 886], [-212, -214, 890], [-130, -300, 858], [0, -322, 814], [130, -300, 858], [212, -214, 890], [216, -140, 886]], 22, { smooth: true, base: 'bar' })
    .rod([[0, -396, 640], [0, -452, 640]], 16, { base: 'lamp_arm' })
    .lathe([-292, 868], poly([[0, 74], [24, 74], [26, 84], [20, 98], [8, 104], [0, 105]]), { base: 'bell' })
    .rod([[70, -392, 700], [90, -440, 664]], 10, { both: true, base: 'basket_arm' })
    .save();
  new Part('bicycle', 'grips', '손잡이', { material: leather, color: '#8a5533' })
    .rod([[216, -118, 884], [212, -216, 890]], 35, { both: true, base: 'grip' }).save();
  new Part('bicycle', 'lamp', '전조등 갓', { material: steel, color: '#f1e6cf' })
    .raw('sketch lamp_half on xz(430 mm) { cup = circle(r: 30 mm, center: [0, 640 mm]) }', 'sketch lamp_wide on xz(486 mm) { cup = circle(r: 47 mm, center: [0, 640 mm]) }', 'lamp = loft([lamp_half, lamp_wide])').save();
  new Part('bicycle', 'lens', '전조등 유리', { material: glass, color: '#ffe6b4' })
    .raw('sketch lens_plan on xz(484 mm) { disc = circle(r: 41 mm, center: [0, 640 mm]) }', 'lens = extrude(lens_plan, 10 mm)', 'lens_soft = fillet(edges(lens.end), 7 mm)').save();
  // 바구니: 위가 넓은 통을 엮은 띠로 감는다
  const basket = new Part('bicycle', 'basket', '등나무 바구니', { material: wicker, color: '#c79a5e', note: '핸들과 함께 돈다' });
  basket.raw('sketch low on xy(672 mm) { ring = rect(270 mm, 196 mm, center: [0, -552 mm], corner: 40 mm) }', 'sketch high on xy(842 mm) { ring = rect(330 mm, 250 mm, center: [0, -560 mm], corner: 52 mm) }', 'body = loft([low, high])',
    'sketch low_in on xy(684 mm) { ring = rect(250 mm, 176 mm, center: [0, -552 mm], corner: 32 mm) }', 'sketch high_in on xy(850 mm) { ring = rect(312 mm, 232 mm, center: [0, -560 mm], corner: 44 mm) }', 'hollow = cut(loft: [low_in, high_in])');
  [[702, 0.18], [742, 0.41], [782, 0.65], [838, 1]].forEach(([z, t], i) => {
    const w = 270 + 60 * t + (i === 3 ? 22 : 9), d = 196 + 54 * t + (i === 3 ? 22 : 9), y = -552 - 8 * t, h = i === 3 ? 18 : 12;
    basket.raw(`sketch band_${i} on xy(${n(z)}) { band = rect(${n(w)}, ${n(d)}, center: [0, ${n(y)}], corner: ${n(50)}) - rect(${n(w - 26)}, ${n(d - 26)}, center: [0, ${n(y)}], corner: ${n(38)}) }`, `band_${i} = extrude(band_${i}, ${n(h)})`.replace(`band_${i} = `, `weave_${i} = `));
  });
  basket.save();
  new Part('bicycle', 'saddle', '안장', { material: leather, color: '#8a5533' })
    .raw('sketch saddle_plan on xy(590 mm) { seat = spline([[0, 8 mm], [30 mm, 40 mm], [44 mm, 100 mm], [88 mm, 172 mm], [92 mm, 226 mm], [48 mm, 256 mm], [0, 260 mm], [-48 mm, 256 mm], [-92 mm, 226 mm], [-88 mm, 172 mm], [-44 mm, 100 mm], [-30 mm, 40 mm]]) }', 'saddle = extrude(saddle_plan, 40 mm)', 'saddle_soft = fillet(edges(saddle.end), 20 mm)').save();
  new Part('bicycle', 'cushion', '뒷자리 방석', { material: '"Wool" (density: 300 kg/m3)', color: '#3f6d73' })
    .flat('rect(200 mm, 290 mm, center: [0, 480 mm], corner: 46 mm)', 584, 48, { soft: 18 }).save();
  new Part('bicycle', 'reflector', '뒤 반사판', { material: glass, color: '#d8321f' })
    .raw('sketch dot on xz(-640 mm) { disc = circle(r: 27 mm, center: [0, 552 mm]) }', 'dot_body = extrude(dot, 18 mm, both: true)').save();
  new Part('bicycle', 'crank', '크랭크', { material: chrome, color: '#b9bec2' })
    .rod([[-88, 60, 250], [88, 60, 250]], 20, { base: 'axle' })
    .rod([[-84, 60, 250], [-90, 60, 148]], 20).rod([[84, 60, 250], [90, 60, 352]], 20)
    .save();
  new Part('bicycle', 'pedals', '페달', { material: rubber, color: '#3a3531' })
    .side(`rect(${n(64)}, ${n(22)}, center: [${n(60)}, ${n(148)}], corner: ${n(6)})`, -172, 84)
    .side(`rect(${n(64)}, ${n(22)}, center: [${n(60)}, ${n(352)}], corner: ${n(6)})`, 88, 84).save();
}

// ───────── 오토바이 ─────────
{
  const F = [-600, 290], R = [560, 290];
  const wheels = (id, hub) => {
    new Part('motorbike', `tyre_${id}`, '두툼한 타이어', { material: rubber, color: '#2e2b2a' }).lathe(hub, poly([[196, -40], [232, -56], [268, -50], [286, -28], [290, 0], [286, 28], [268, 50], [232, 56], [196, 40]])).save();
    const rim = new Part('motorbike', `rim_${id}`, '림과 살', { material: chrome, color: '#cfd3d6' }).lathe(hub, poly([[178, -34], [200, -42], [200, 42], [178, 34]]));
    rim.lathe(hub, poly([[0, -70], [16, -70], [16, -52], [44, -48], [44, 40], [92, 44], [92, 52], [16, 56], [16, 70], [0, 70]]), { base: 'hub' });
    for (let i = 0; i < 16; i++) rim.rod([at(hub, 38, i * 22.5 + (i % 4 < 2 ? 24 : -24), i % 2 ? 34 : -34), at(hub, 186, i * 22.5, 0)], 7, { base: 'spoke' });
    rim.save();
  };
  wheels('front', F);
  wheels('rear', R);
  new Part('motorbike', 'frame', '강철 틀', { material: steel, color: '#39332f' })
    .rod([[0, -462, 640], [0, -418, 790]], 58, { base: 'head' })
    .rod([[0, -430, 740], [0, -150, 640], [0, 140, 560]], 44, { smooth: true, base: 'spine' })
    .rod([[34, -440, 670], [80, -330, 400], [84, -230, 226], [84, 80, 200], [82, 190, 330], [80, 130, 555]], 32, { smooth: true, both: true, base: 'cradle' })
    .rod([[80, 110, 545], [84, 360, 566], [70, 640, 612]], 30, { smooth: true, both: true, base: 'seat_rail' })
    .rod([[78, 176, 300], [88, 560, 290]], 38, { both: true, base: 'swing_arm' })
    .rod([[-90, 640, 610], [90, 640, 610]], 26, { base: 'tail_bar' })
    .rod([[-178, 40, 236], [178, 40, 236]], 24, { base: 'peg_bar' })
    .rod([[-172, 330, 330], [172, 330, 330]], 20, { base: 'pillion_bar' })
    .rod([[86, 330, 330], [84, 190, 300]], 22, { both: true, base: 'pillion_arm' })
    .rod([[92, 110, 214], [150, 210, 60]], 22, { base: 'stand' })
    .save();
  new Part('motorbike', 'pegs', '발판 고무', { material: rubber, color: '#2e2b2a' })
    .rod([[108, 40, 236], [184, 40, 236]], 36, { both: true, base: 'peg' })
    .rod([[104, 330, 330], [176, 330, 330]], 32, { both: true, base: 'pillion_peg' })
    .save();
  // 물방울처럼 앞이 크고 뒤로 갈수록 좁아지는 기름통
  new Part('motorbike', 'tank', '기름통', { material: steel, color: '#2f6f8f', note: '달리는 느낌이 나도록 뒤로 흐르는 모양' })
    .hull([[-372, 96, 60, 716], [-330, 210, 150, 716], [-230, 290, 206, 712], [-90, 282, 196, 700], [30, 210, 150, 676], [96, 130, 96, 654]]).save();
  new Part('motorbike', 'tank_line', '기름통 띠', { material: steel, color: '#f1e6cf' })
    .hull([[-352, 170, 24, 716], [-330, 219, 30, 716], [-230, 299, 34, 712], [-90, 291, 32, 700], [30, 219, 26, 676], [70, 172, 18, 664]], { round: 0.3 }).save();
  new Part('motorbike', 'panels', '옆 덮개', { material: steel, color: '#2f6f8f' })
    .side(`polygon([[${n(112)}, ${n(540)}], [${n(330)}, ${n(556)}], [${n(290)}, ${n(400)}], [${n(170)}, ${n(372)}]], corner: ${n(26)})`, 84, 26, { soft: 7 })
    .side(`polygon([[${n(112)}, ${n(540)}], [${n(330)}, ${n(556)}], [${n(290)}, ${n(400)}], [${n(170)}, ${n(372)}]], corner: ${n(26)})`, -110, 26, { soft: 7 }).save();
  new Part('motorbike', 'guards', '흙받이', { material: steel, color: '#2f6f8f' })
    .lathe(R, poly([[306, -66], [318, -62], [324, 0], [318, 62], [306, 66], [314, 0]]), { from: -96, sweep: 126 }).save();
  new Part('motorbike', 'guard_front', '앞 흙받이', { material: steel, color: '#2f6f8f' })
    .lathe(F, poly([[304, -62], [315, -58], [320, 0], [315, 58], [304, 62], [310, 0]]), { from: -78, sweep: 116 }).save();
  new Part('motorbike', 'seat', '긴 안장', { material: leather, color: '#7a4a2c' })
    .raw('sketch seat_side on yz(-118 mm) { seat = path([64 mm, 590 mm], line([600 mm, 612 mm]), spline([[628 mm, 640 mm], [600 mm, 668 mm]]), line([330 mm, 650 mm]), spline([[290 mm, 632 mm], [250 mm, 624 mm]], smooth: start), line([96 mm, 626 mm]), spline([[62 mm, 612 mm], [64 mm, 590 mm]])) }', 'seat = extrude(seat_side, 236 mm)', 'seat_soft = fillet(edges(seat.start) + edges(seat.end), 16 mm)').save();
  const ribs = new Part('motorbike', 'engine', '공랭 엔진', { material: alu, color: '#b9b5ac' });
  ribs.side(`polygon([[${n(-250)}, ${n(250)}], [${n(-60)}, ${n(206)}], [${n(130)}, ${n(222)}], [${n(176)}, ${n(330)}], [${n(120)}, ${n(430)}], [${n(-200)}, ${n(430)}]], corner: ${n(40)})`, -104, 208, { soft: 16, base: 'case' })
    .side(`circle(r: ${n(74)}, center: [${n(-120)}, ${n(320)}])`, 100, 26, { soft: 8, base: 'cover', ends: ['end'] })
    .side(`circle(r: ${n(88)}, center: [${n(66)}, ${n(318)}])`, -128, 28, { soft: 8, base: 'clutch', ends: ['start'] });
  ribs.flat(`rect(${n(120)}, ${n(130)}, center: [0, ${n(-130)}], corner: ${n(20)})`, 420, 160, { base: 'cylinder' });
  for (let i = 0; i < 6; i++) ribs.flat(`rect(${n(184)}, ${n(188)}, center: [0, ${n(-130)}], corner: ${n(26)})`, 440 + i * 22, 9, { base: 'fin' });
  ribs.flat(`rect(${n(160)}, ${n(160)}, center: [0, ${n(-130)}], corner: ${n(30)})`, 566, 40, { soft: 12, base: 'head' }).save();
  new Part('motorbike', 'exhaust', '배기관', { material: chrome, color: '#d3d6d8' })
    .rod([[-50, -212, 520], [-90, -300, 440], [-128, -270, 290], [-138, -90, 200], [-142, 190, 204]], 42, { smooth: true, base: 'pipe' })
    .raw('frame muffler_seat = place(origin: [-146 mm, 170 mm, 202 mm], z: [0, 0.99, 0.139], x: [1, 0, 0])', 'sketch muffler_a on muffler_seat { ring = circle(r: 22 mm) }')
    .rod([[-144, 180, 203], [-160, 330, 224], [-172, 640, 268]], 78, { smooth: true, base: 'muffler' })
    .rod([[-172, 630, 267], [-174, 676, 274]], 48, { base: 'tip' }).save();
  new Part('motorbike', 'shocks', '뒤 완충기', { material: chrome, color: '#d3d6d8' })
    .rod([[112, 520, 312], [104, 430, 580]], 24, { both: true, base: 'shock' })
    .raw(...[0.28, 0.4, 0.52, 0.64, 0.76].flatMap((t, i) => [1, -1].map((s) => `coil_${i}_${s > 0 ? 'l' : 'r'} = tube(along: ${list([[s * (112 - 8 * t), 520 - 90 * t, 312 + 268 * t], [s * (112 - 8 * t - 0.6), 520 - 90 * t - 6, 312 + 268 * t + 17]])}, d: 48 mm)`))).save();
  // 앞쪽: 핸들과 함께 도는 것들
  const lean = (z) => -600 + ((z - 290) * 150) / 510;
  new Part('motorbike', 'fork', '앞 완충기', { material: alu, color: '#b9b5ac' })
    .rod([[88, lean(270), 270], [88, lean(540), 540]], 50, { both: true, base: 'slider' })
    .rod([[-96, -600, 290], [96, -600, 290]], 26, { base: 'axle' })
    .flat(`rect(${n(236)}, ${n(76)}, center: [0, ${n(lean(660))}], corner: ${n(30)})`, 646, 30, { base: 'clamp' })
    .flat(`rect(${n(236)}, ${n(76)}, center: [0, ${n(lean(800))}], corner: ${n(30)})`, 788, 26, { base: 'clamp' })
    .rod([[70, -575, 560], [84, lean(520), 520]], 14, { both: true, base: 'guard_stay' })
    .save();
  new Part('motorbike', 'bars', '핸들과 거울', { material: chrome, color: '#d3d6d8' })
    .rod([[88, lean(530), 530], [88, lean(806), 806]], 34, { both: true, base: 'tube' })
    .rod([[-296, -196, 878], [-250, -262, 890], [-140, -400, 872], [0, -440, 826], [140, -400, 872], [250, -262, 890], [296, -196, 878]], 25, { smooth: true, base: 'bar' })
    .rod([[206, -322, 884], [262, -330, 1010]], 11, { both: true, base: 'mirror_arm' })
    .rod([[262, -346, 1034], [262, -318, 1034]], 104, { both: true, base: 'mirror' })
    .raw('sketch ring_plan on xz(612 mm) { ring = circle(r: 96 mm, center: [0, 704 mm]) - circle(r: 78 mm, center: [0, 704 mm]) }', 'ring = extrude(ring_plan, 20 mm)')
    .rod([[-52, -470, 850], [-52, -446, 880]], 66, { base: 'dial_l' }).rod([[52, -470, 850], [52, -446, 880]], 66, { base: 'dial_r' })
    .save();
  new Part('motorbike', 'grips', '손잡이', { material: rubber, color: '#2e2b2a' })
    .rod([[300, -186, 876], [252, -262, 890]], 40, { both: true, base: 'grip' }).save();
  new Part('motorbike', 'lamp', '전조등 통', { material: steel, color: '#2f6f8f' })
    .raw('sketch cup_back on xz(510 mm) { cup = circle(r: 40 mm, center: [0, 704 mm]) }', 'sketch cup_mid on xz(550 mm) { cup = circle(r: 78 mm, center: [0, 704 mm]) }', 'sketch cup_front on xz(616 mm) { cup = circle(r: 92 mm, center: [0, 704 mm]) }', 'cup = loft([cup_back, cup_mid, cup_front])')
    .rod([[-96, -540, 704], [96, -540, 704]], 20, { base: 'bracket' }).save();
  new Part('motorbike', 'lens', '전조등 유리', { material: glass, color: '#ffe6b4' })
    .raw('sketch lens_plan on xz(614 mm) { disc = circle(r: 82 mm, center: [0, 704 mm]) }', 'lens = extrude(lens_plan, 26 mm)', 'lens_soft = fillet(edges(lens.end), 18 mm)').save();
  new Part('motorbike', 'tail', '후미등', { material: glass, color: '#d8321f' })
    .raw('sketch tail_plan on xz(-650 mm) { disc = rect(120 mm, 52 mm, center: [0, 588 mm], corner: 24 mm) }', 'tail = extrude(tail_plan, 26 mm, both: true)').save();
}

const GAP = 700;
for (const [set, title] of [['bicycle', '동네 자전거'], ['motorbike', '해안도로 오토바이']]) {
  const ids = parts[set].map(({ id }) => id);
  const uses = ids.map((id) => `  use ${id} = part("${set}_${id}.part")`).join('\n');
  const joints = ids.slice(1).map((id) => `  joint ${id}_fix = fixed(${ids[0]}.origin, ${id}.origin, same_way: true)`).join('\n');
  writeFileSync(`${out}/${set}.asm.txt`, `partdown 3\nassembly "${title}" {\n${uses}\n\n  // 모든 부품은 땅 가운데의 같은 원점에서 그렸다\n${joints}\n}\n`);
}
writeFileSync(`${out}/main.asm.txt`, `partdown 3
assembly "해돋이 월드 자전거와 오토바이" {
  use bicycle = assembly("bicycle.asm")
  use motorbike = assembly("motorbike.asm")
  // 나란히 세워 놓고 본다
  frame bicycle_spot = place(origin: [${n(-GAP / 2)}, 0, 0], z: [0, 0, 1], x: [1, 0, 0])
  frame motorbike_spot = place(origin: [${n(GAP / 2)}, 0, 0], z: [0, 0, 1], x: [1, 0, 0])
  joint bicycle_stand = fixed(bicycle_spot, bicycle.${parts.bicycle[0].id}.origin, same_way: true)
  joint motorbike_stand = fixed(motorbike_spot, motorbike.${parts.motorbike[0].id}.origin, same_way: true)
}
`);
writeFileSync(`${out}/design.json`, `${JSON.stringify({ v: 1, createdOnFiles: { v: 1, at: new Date().toISOString() }, title: '해돋이 월드 자전거와 오토바이', units: 'metric', couldInjure: true, risks: [] }, null, 1)}\n`);
writeFileSync(`${out}/change.json`, `${JSON.stringify({ title: '자전거와 오토바이 만들기', reason: '' })}\n`);
