/** 창, 문, 실외기, 홈통처럼 여러 건물에 붙는 부품. 대부분 벽의 좌표계(z가 바깥쪽)에서 만든다. */
import { M, P, at, circle, clamp, fabric, glow, lerp, mat, mesh, noise, paint, plastic, prismGeometry, random, sag, tone } from './lib.mjs';

const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

/** 가운데가 빈 네모 틀. 아래 가운데가 원점이고 z에서 앞으로 depth만큼 나온다. outer가 false이면 보이지 않는 바깥 옆면을 뺀다. */
export function frame(b, material, x, y, z, w, h, t, depth, outer = true) {
  const o = rect(w, h), i = rect(w - 2 * t, h - 2 * t), m = mesh(), sides = !b.far, P3 = ([px, py], pz) => [px, py, pz];
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4, n = [[0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, 0, 0]][k];
    m.quad(P3(o[k], depth), P3(o[j], depth), P3(i[j], depth), P3(i[k], depth), [0, 0, 1]);
    if (sides) m.quad(P3(i[k], depth), P3(i[j], depth), P3(i[j], 0), P3(i[k], 0), n);
    if (outer && sides) m.quad(P3(o[k], 0), P3(o[j], 0), P3(o[j], depth), P3(o[k], depth), n.map((v) => -v));
  }
  return b.put(m.build(), material, x, y + h / 2, z);
}

/** 불 켜진 창과 꺼진 창. 무늬 window를 셰이더가 방 안 모습으로 바꾼다. */
const LIT = {
  warm: ['#ffc57e', 0.85], amber: ['#ffab5e', 0.75], soft: ['#ffd9a8', 0.6], curtain: ['#f0b487', 0.5], white: ['#ffe9c9', 0.95], cool: ['#dbe8f2', 0.7], blue: ['#9fc4e0', 0.35],
};
export const pane = (lit, dark = '#33424e') => (lit ? mat(LIT[lit][0], 0.12, P.window, { emissive: LIT[lit][1], bakeAO: false }) : mat(dark, 0.08, P.window, { metal: 0.3 }));
const glassPane = (b, lit, x, y, z, w, h) => b.put(prismGeometry(rect(w, h), 0, { sides: false }), pane(lit), x, y + h / 2, z);

export function sill(b, w, { material = M.concrete, out = 0.11, snow = 0, seed = 1, high = false } = {}) {
  b.box(material, 0, -0.07, out / 2 - 0.03, w + 0.16, 0.07, out + 0.06, high ? { skip: 'z' } : { bevel: 0.015, skip: 'zy' });
  if (snow) b.snow(0, 0, out / 2 - 0.02, w * 0.96, out + 0.02, { thick: 0.055, cover: 0.25, cell: 0.3, seed, scale: 1.4, edge: 0.05 });
}

/** 창틀, 창짝, 유리. 원점은 구멍의 아래 가운데이고 r은 벽에서 들어간 깊이이다. */
export function windowUnit(b, o) {
  const { w, h, r = 0.12, kind = 'slide', lit = null, metal = M.alu, t = 0.045, bars = false, snow = 0 } = o;
  const lits = Array.isArray(lit) ? lit : [lit, lit, lit, lit];
  frame(b, metal, 0, 0, -r, w, h, t, r * 0.75, false);
  const iw = w - 2 * t, ih = h - 2 * t;
  if (b.far) {
    const n = kind === 'slide' ? o.sashes ?? 2 : kind === 'case' ? o.cols ?? 2 : 1;
    for (let i = 0; i < n; i++) glassPane(b, lits[i % lits.length], -iw / 2 + (iw * (i + 0.5)) / n, t, -r + 0.03, iw / n - (n > 1 ? 0.05 : 0), ih);
    if (o.hood) b.box(M.concrete, 0, h + 0.05, 0.16, w + 0.3, 0.07, 0.34, { skip: 'z' });
    return;
  }
  if (kind === 'slide') {
    const n = o.sashes ?? 2, sw = iw / n + 0.03;
    for (let i = 0; i < n; i++) {
      const x = -iw / 2 + sw / 2 + ((iw - sw) * i) / (n - 1), z = -r + (i % 2 ? 0.012 : 0.045);
      frame(b, metal, x, t, z, sw, ih, 0.04, 0.03, i % 2 === 0);
      glassPane(b, lits[i % lits.length], x, t + 0.03, z + 0.006, sw - 0.06, ih - 0.06);
    }
  } else if (kind === 'fixed') {
    const cols = o.cols ?? 1, rows = o.rows ?? 1, split = o.split ?? null;
    glassPane(b, lits[0], 0, t, -r + 0.012, iw, ih);
    for (let i = 1; i < cols; i++) b.box(metal, -iw / 2 + (iw * i) / cols, t, -r + 0.035, 0.04, ih, 0.05, { skip: 'yYz' });
    for (let i = 1; i < rows; i++) b.box(metal, 0, t + (split && i === rows - 1 ? split : (ih * i) / rows) - 0.02, -r + 0.033, iw, 0.04, 0.045, { skip: 'xXz' });
  } else if (kind === 'case') {
    const cols = o.cols ?? 2, sw = iw / cols;
    for (let i = 0; i < cols; i++) {
      const x = -iw / 2 + sw * (i + 0.5);
      frame(b, metal, x, t, -r + 0.02, sw - 0.012, ih, 0.055, 0.045, false);
      glassPane(b, lits[i % lits.length], x, t + 0.04, -r + 0.028, sw - 0.1, ih - 0.08);
      if (o.rows) for (let k = 1; k < o.rows; k++) b.box(metal, x, t + (ih * k) / o.rows - 0.014, -r + 0.04, sw - 0.1, 0.028, 0.03, { skip: 'xXz' });
    }
  }
  if (o.sill !== false) sill(b, w, { material: o.sill ?? M.concrete, snow, seed: o.seed ?? 1, high: (o.y ?? 0) > 1.6 });
  if (bars) {
    const n = Math.round(w / 0.17), z = 0.05;
    for (const y of [h * 0.12, h * 0.88]) b.box(M.steel, 0, y - 0.012, z, w + 0.06, 0.024, 0.024, { skip: 'xX' });
    for (let i = 0; i <= n; i++) b.box(M.steel, lerp(-w / 2, w / 2, i / n), -0.02, z + 0.012, 0.018, h + 0.04, 0.018, { skip: 'yYz' });
  }
  if (o.hood) b.box(o.hood === true ? M.concrete : o.hood, 0, h + 0.05, 0.16, w + 0.3, 0.07, 0.34, { bevel: 0.015, skip: 'z' });
}

/** 가장자리가 비스듬한 볼록판 */
function raised(b, material, x, y, z, w, h, d, inset = 0.03) {
  const m = mesh(), o = rect(w, h), i = rect(w - 2 * inset, h - 2 * inset);
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; m.flat([...o[k], 0], [...o[j], 0], [...i[j], d], [...i[k], d]); }
  m.flat(...i.map((p) => [...p, d]));
  b.put(m.build(), material, x, y + h / 2, z);
}

export function handle(b, x, y, z, material = M.steel) {
  b.box(material, x, y - 0.09, z, 0.045, 0.18, 0.014, { skip: 'z' });
  b.box(material, x + 0.045, y, z + 0.035, 0.13, 0.02, 0.018, { skip: 'z' });
}

/** 문. style: steel(철문), wood(나무문), glass(유리문), slide(알루미늄 미닫이) */
export function doorUnit(b, o) {
  const { w, h, r = 0.12, style = 'steel', color = '#6d4a3a', lit = null, metal = M.alu } = o;
  if (style === 'slide') { windowUnit(b, { ...o, kind: 'slide', sill: false }); for (const x of o.pulls ?? []) b.box(M.aluDark, x, h * 0.45, -r + 0.075, 0.03, 0.22, 0.02, { bevel: 0.006, skip: 'z' }); return; }
  if (style === 'glass') {
    frame(b, metal, 0, 0, -r, w, h, 0.05, r * 0.7, false);
    frame(b, metal, 0, 0.02, -r + 0.02, w - 0.1, h - 0.07, 0.07, 0.045);
    glassPane(b, lit, 0, 0.08, -r + 0.03, w - 0.22, h - 0.2);
    b.tube(M.steel, [[w * 0.27, h * 0.32, -r + 0.065], [w * 0.27, h * 0.33, -r + 0.12], [w * 0.27, h * 0.62, -r + 0.12], [w * 0.27, h * 0.63, -r + 0.065]], 0.014, { seg: 5 });
    if (o.sign) b.box(paint('#efe6d2'), -w * 0.02, h * 0.62, -r + 0.05, 0.26, 0.17, 0.012, { ry: 0, rz: 0.04 });
    return;
  }
  if (b.far) { b.box(style === 'wood' ? { ...M.wood, color: o.color ?? M.wood.color } : paint(color), 0, 0, -r, w, h, r * 0.6, { skip: 'yYxXz' }); if (lit) glassPane(b, lit, 0, h * 0.55, -r * 0.35, w * 0.6, h * 0.3); return; }
  const leaf = style === 'wood' ? mat(M.wood.color, 0.7) : paint(color, 0.5);
  const body = style === 'wood' && o.color ? { ...leaf, color: o.color } : leaf;
  frame(b, o.frame ?? body, 0, 0, -r, w, h, 0.055, r * 0.85, false);
  const lw = w - 0.12, lh = h - 0.07, z = -r + 0.045;
  b.box(body, 0, 0.012, z, lw, lh, 0.045, { skip: 'yYxXz' });
  const panel = (y, ph, pw = lw - 0.18, x = 0) => { raised(b, body, x, y, z + 0.022, pw, ph, 0.02); };
  if (style === 'wood') {
    if (lit !== undefined && o.light !== false) {
      frame(b, body, 0, lh * 0.52, z + 0.022, lw - 0.16, lh * 0.38, 0.03, 0.03);
      glassPane(b, lit, 0, lh * 0.52 + 0.02, z + 0.026, lw - 0.2, lh * 0.38 - 0.04);
      b.box(body, 0, lh * 0.52, z + 0.036, 0.025, lh * 0.38, 0.02, { skip: 'yYz' });
    } else panel(lh * 0.52, lh * 0.4);
    panel(lh * 0.08, lh * 0.36);
  } else {
    panel(lh * 0.07, lh * 0.25);
    panel(lh * 0.36, lh * 0.2);
    if (o.light) { frame(b, body, 0, lh * 0.62, z + 0.022, lw - 0.26, lh * 0.3, 0.03, 0.028); glassPane(b, lit, 0, lh * 0.62 + 0.02, z + 0.026, lw - 0.3, lh * 0.3 - 0.04); } else panel(lh * 0.62, lh * 0.3);
  }
  handle(b, -lw / 2 + 0.09, h * 0.47, z + 0.028);
}

/**
 * 벽 한 면을 구멍과 함께 만들고 구멍마다 창이나 문을 단다.
 * openings: windowUnit이나 doorUnit의 옵션 + { x, y, door }. fit이 false이면 구멍만 낸다.
 */
export function facade(b, side, distance, material, w, h, openings = [], { shift = 0, y = 0, ...options } = {}) {
  return b.side(side, distance, () => {
    b.wall(material, w, h, openings, options);
    for (const o of openings) {
      if (o.fit === false) continue;
      b.in(at(o.x, o.y, 0), () => (o.door ? doorUnit(b, { ...o, style: o.door }) : windowUnit(b, o)));
    }
  }, shift, y);
}

/** 난간벽이 있는 평지붕 */
export function flatRoof(b, w, d, y, { rise = 0.45, thick = 0.16, wallMat, coping = M.concrete, floor = M.roofGreen, over = 0.05, sides = ['front', 'right', 'back', 'left'] } = {}) {
  b.put(prismGeometry(rect(w - thick, d - thick), 0, { sides: false }), floor, 0, y, 0, { rx: -Math.PI / 2, maxEdge: 1.8 });
  const run = { front: [w, d], back: [w, d], right: [d, w], left: [d, w] };
  for (const s of sides) {
    const [full, across] = run[s], long = s === 'front' || s === 'back', len = long ? full : full - thick * 2;
    b.side(s, across / 2, () => {
      b.box(wallMat, 0, y - 0.02, -thick / 2 + 0.003, len, rise + 0.02, thick, { skip: long ? 'yY' : 'yYxX' });
    });
  }
  const ring = prismGeometry(rect(w + over * 2, d + over * 2), 0.07, { holes: [rect(w - thick * 2 - over, d - thick * 2 - over)], back: true });
  b.put(ring, coping, 0, y + rise, 0, { rx: -Math.PI / 2 });
}

/** 벽에 단 에어컨 실외기. 원점은 아래 가운데의 벽면이다. */
export function acUnit(b, x, y, { w = 0.72, h = 0.52, d = 0.27, bracket = true, pipe = 0.8, color = '#cfccc2' } = {}) {
  const body = mat(color, 0.6, P.paint), z = 0.1 + d / 2, r = h * 0.4, cx = -w * 0.13;
  b.in(at(x, y, 0), () => {
    b.box(body, 0, 0, z, w, h, d, { bevel: 0.02, skip: 'Z' });
    b.put(prismGeometry(rect(w - 0.03, h - 0.03), 0.012, { holes: [circle(r, 10, cx, 0)], sides: false }), body, 0, h / 2, z + d / 2 - 0.012);
    b.put(prismGeometry(circle(r + 0.01, 10, cx, 0), 0, { sides: false }), mat('#2b2d2f', 0.8), 0, h / 2, z + d / 2 - 0.05);
    for (const a of [0, Math.PI / 3, (Math.PI * 2) / 3]) b.box(body, cx, h / 2 - 0.007, z + d / 2 - 0.006, r * 2, 0.014, 0.008, { rz: a, skip: 'zxXyY' });
    b.cyl(body, cx, h / 2, z + d / 2 - 0.02, 0.05, 0.03, { rx: Math.PI / 2, seg: 6 });
    if (bracket) for (const s of [-1, 1]) { b.box(M.steel, s * w * 0.33, -0.04, 0.18, 0.03, 0.04, 0.36, { skip: 'zY' }); b.tube(M.steel, [[s * w * 0.33, -0.02, 0.32], [s * w * 0.33, -0.28, 0.01]], 0.013, { seg: 3 }); }
    if (pipe) b.tube(mat('#d6d0c0', 0.8), [[w / 2 - 0.02, 0.12, z], [w / 2 + 0.06, 0.12, z - 0.02], [w / 2 + 0.08, 0.2, 0.05], [w / 2 + 0.08, pipe, 0.03], [w / 2 + 0.08, pipe + 0.05, -0.05]], 0.022, { seg: 4 });
  });
}

/** 가스 계량기와 노란 배관 */
export function gasMeter(b, x, y, up = 1.4, across = 0) {
  const yellow = paint('#c09a3a', 0.55);
  b.in(at(x, y, 0), () => {
    b.box(mat('#b9b7ae', 0.55, P.paint), 0, 0, 0.13, 0.2, 0.24, 0.15, { bevel: 0.025 });
    b.box(mat('#e9e6da', 0.4), 0, 0.12, 0.208, 0.12, 0.05, 0.008, { skip: 'z' });
    b.tube(yellow, [[-0.06, -y + 0.02, 0.07], [-0.06, -0.14, 0.07], [-0.06, 0.02, 0.1]], 0.017, { seg: 5 });
    b.tube(yellow, [[0.06, 0.2, 0.12], [0.06, 0.34, 0.06], [0.06, up, 0.05], ...(across ? [[0.06 + across, up, 0.05], [0.06 + across, up, -0.05]] : [[0.06, up + 0.04, -0.05]])], 0.017, { seg: 5 });
    for (const [px, py] of [[-0.06, -0.3], [0.06, 0.7]]) b.box(M.steel, px, py, 0.035, 0.05, 0.03, 0.07, { skip: 'z' });
  });
}

/** 처마 홈통에서 땅까지 내려오는 물받이관. 벽의 좌표계에서 쓴다. */
export function downpipe(b, x, top, { from = 0.05, bottom = 0.12, r = 0.035, material = M.pvc } = {}) {
  b.tube(material, [...(from > 0.12 ? [[x, top, from], [x, top - 0.1, from]] : []), [x, top - (from > 0.12 ? 0.32 : 0), 0.06], [x, bottom + 0.1, 0.06], [x, bottom, 0.16]], r, { seg: 5, caps: 'e' });
  for (let y = bottom + 0.4; y < top - 0.3; y += 1.5) b.box(M.steel, x, y, 0.045, r * 2.6, 0.03, 0.09, { skip: 'zyY' });
}

/** 반원 홈통. 벽의 좌표계에서 x0에서 x1까지 단다. */
export function gutter(b, x0, x1, y, z, { r = 0.06, material = M.pvc, n = 2 } = {}) {
  const f = (k) => (u, v) => { const a = Math.PI + v * Math.PI; return [lerp(x0, x1, u), y + Math.sin(a) * r * k, z + Math.cos(a) * r * k]; };
  b.patch(material, f(1), b.far ? 1 : n, b.far ? 2 : 4, { flip: true });
  if (!b.far) b.patch(material, f(0.86), n, 3, {});
  for (const x of [x0, x1]) b.put(prismGeometry(circle(r, 6, 0, 0, Math.PI, Math.PI * 2), 0.01, { back: true }), material, x, y, z, { ry: Math.PI / 2 });
}

export function gooseneck(b, x, y, { reach = 0.45, color = '#33383a', lit = true, size = 1 } = {}) {
  const m = paint(color, 0.45, { metal: 0.3 });
  b.in(at(x, y, 0), () => {
    b.cyl(m, 0, 0, 0, 0.05, 0.02, { rx: Math.PI / 2, seg: 6 });
    b.tube(m, [[0, 0, 0.01], [0, 0.11, reach * 0.45], [0, 0.03, reach]], 0.013, { seg: 4 });
    b.lathe(m, 0, -0.1 * size, reach, [[0.13 * size, 0], [0.09 * size, 0.06 * size], [0.02, 0.13 * size]], 8, {});
    b.lathe(mat('#e8dcc4', 0.6, P.none, lit ? { emissive: 0.35, bakeAO: false } : {}), 0, -0.1 * size, reach, [[0.0, 0.085 * size], [0.125 * size, 0.002]], 8, {});
    if (lit) b.lathe(glow('#ffc98a', 1), 0, -0.1 * size, reach, [[0, 0], [0.04, 0.03], [0.015, 0.08]], 5);
  });
}

/** 벽에 붙은 둥근 외등 */
export function wallLamp(b, x, y, { color = '#ffc98a' } = {}) {
  b.box(M.iron, x, y - 0.06, 0.02, 0.08, 0.14, 0.04, { bevel: 0.01, skip: 'z' });
  b.lathe(glow(color, 0.95), x, y - 0.02, 0.1, [[0, -0.075], [0.06, -0.045], [0.06, 0.04]], 7);
  b.lathe(M.iron, x, y - 0.02, 0.1, [[0.085, 0.035], [0, 0.085]], 7);
}

export function vent(b, x, y, s = 0.22) {
  b.box(M.steel, x, y, 0.02, s, s, 0.04, { bevel: 0.012, skip: 'z' });
  for (let i = 0; i < 4; i++) b.box(M.aluDark, x, y + s * (0.14 + i * 0.2), 0.05, s * 0.82, 0.012, 0.045, { rx: 0.7, skip: 'xXyz' });
}

/** 보일러 연통 */
export function flue(b, x, y, up = 0) {
  b.tube(M.zinc, [[x, y, -0.02], [x, y, 0.22], ...(up ? [[x, y + 0.1, 0.27], [x, y + up, 0.27]] : [[x, y, 0.42]])], 0.045, { seg: 7, caps: up ? '' : 'e' });
  b.cyl(M.steel, x, y, 0, 0.08, 0.015, { rx: Math.PI / 2, seg: 9 });
  if (up) { b.lathe(M.zinc, x, y + up, 0.27, [[0.1, 0.05], [0, 0.12]], 8); b.tube(M.zinc, [[x, y + up - 0.02, 0.27], [x, y + up + 0.08, 0.27]], 0.02, { seg: 4 }); }
}

export function gasTank(b, x, z, { ry = 0, h = 1 } = {}) {
  const m = mat((X, Y, Z) => { const k = 0.75 + 0.3 * noise(X * 5, Y * 4, Z * 5); const c = Y < 0.42 ? [0.3, 0.31, 0.32] : [0.42, 0.42, 0.4]; return c.map((v) => v * k); }, 0.5, P.paint, { metal: 0.25 });
  b.lathe(m, x, 0, z, [[0.15, 0], [0.165, 0.06], [0.165, 0.86 * h], [0.13, 0.96 * h], [0.04, 1.0 * h]], 9, { ry });
  b.lathe(M.steel, x, 1.0 * h, z, [[0.105, -0.03], [0.105, 0.13]], 7); b.lathe(M.steel, x, 1.0 * h, z, [[0.1, 0.13], [0.1, -0.03]], 7);
  b.cyl(paint('#6d6a5e'), x, 0.98 * h, z, 0.03, 0.09, { seg: 5 });
}

export function waterTank(b, x, y, z, { color = '#4d7691', r = 0.55, h = 1.05, stand = 0.35 } = {}) {
  const m = mat((X, Y, Z, nx, ny) => { const k = 0.8 + 0.35 * noise(X * 2, Y * 2, Z * 2) + (ny > 0.4 ? 0.1 : 0); return tint(color).map((v) => v * k); }, 0.55);
  b.in(at(x, y, z), () => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(M.rusty, sx * r * 0.62, 0, sz * r * 0.62, 0.05, stand, 0.05, { skip: 'yY' });
    for (const s of [-1, 1]) { b.box(M.rusty, 0, stand - 0.05, s * r * 0.62, r * 1.5, 0.05, 0.05, { skip: 'yY' }); b.box(M.rusty, s * r * 0.62, stand - 0.05, 0, 0.05, 0.05, r * 1.5, { skip: 'yY' }); }
    b.lathe(m, 0, stand, 0, [[r * 0.97, 0], [r, h * 0.28], [r * 1.045, h * 0.32], [r, h * 0.36], [r * 1.045, h * 0.68], [r, h * 0.72], [r * 0.96, h * 0.88], [r * 0.68, h * 1.0], [r * 0.3, h * 1.05]], 11, { crease: 1.2 });
    b.lathe(m, 0, stand + h * 1.03, 0, [[r * 0.34, 0], [r * 0.34, 0.06], [0, 0.09]], 8);
    b.tube(M.pvcGrey, [[r * 0.98, stand + 0.1, 0], [r * 1.25, stand + 0.1, 0], [r * 1.25, 0.05, 0]], 0.025, { seg: 4 });
  });
}
const cache = new Map();
export const tint = (hex) => { if (!cache.has(hex)) { const n = parseInt(hex.slice(1), 16); cache.set(hex, [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })); } return cache.get(hex); };

export function antenna(b, x, y, z, h = 1.6, ry = 0.4) {
  b.in(at(x, y, z, ry), () => {
    b.tube(M.steel, [[0, 0, 0], [0, h, 0]], 0.014, { seg: 4 });
    b.tube(M.steel, [[-0.45, h - 0.1, 0], [0.45, h - 0.1, 0]], 0.009, { seg: 3 });
    for (let i = 0; i < 6; i++) { const X = lerp(-0.42, 0.42, i / 5), l = lerp(0.3, 0.17, i / 5); b.tube(M.steel, [[X, h - 0.1, -l], [X, h - 0.1, l]], 0.006, { seg: 3 }); }
  });
}

export function dish(b, x, y, z, ry = 0.5) {
  b.in(at(x, y, z, ry), () => {
    b.tube(M.steel, [[0, 0, 0], [0, 0.35, 0]], 0.02, { seg: 5 });
    b.in(at(0, 0.42, 0.05, 0, 1, 1, 1, 0.9), () => {
      const prof = [[0, 0], [0.16, 0.02], [0.28, 0.075]];
      b.lathe(mat('#c3c4c0', 0.5, P.paint), 0, 0, 0, prof, 12, { rx: 0 });
      b.lathe(mat('#d2d1ca', 0.5, P.paint), 0, 0.006, 0, [...prof].reverse(), 12, {});
      b.tube(M.steel, [[0, 0.04, 0.26], [0, 0.32, 0.05]], 0.008, { seg: 3 });
      b.box(mat('#8f8f8a', 0.6), 0, 0.29, 0.03, 0.05, 0.08, 0.06);
    });
  });
}

/** 동그랗게 다듬은 회양목. y는 밑바닥이다. */
export function shrub(b, x, y, z, r, { flat = 0.92, seed = 1, material = M.leaf, seg = 7 } = {}) {
  const f = (u, v) => { const a = u * Math.PI * 2, t = v * Math.PI * 0.86 + Math.PI * 0.14, k = r * (0.92 + 0.2 * noise(Math.sin(a) * 1.6 + seed * 7, v * 3, Math.cos(a) * 1.6 + 4)); return [x + Math.sin(a) * Math.sin(t) * k, y + r * flat * 0.8 - Math.cos(t) * k * flat, z + Math.cos(a) * Math.sin(t) * k]; };
  b.patch(material, f, seg, 4, {});
}

export function pot(b, x, z, { r = 0.15, h = 0.26, y = 0, material = M.terracotta, plant = 'shrub', seed = 1 } = {}) {
  b.lathe(material, x, y, z, [[r * 0.68, 0], [r * 0.97, h * 0.8], [r * 1.08, h * 0.82], [r * 1.08, h], [r * 0.88, h * 0.98], [0, h * 0.86]], 8);
  if (plant === 'shrub') shrub(b, x, y + h * 0.86, z, r * 1.3, { seed });
  if (plant === 'twig') { const rand = random(seed); for (let i = 0; i < 4; i++) { const a = rand() * 6.28, l = r * (2 + rand() * 2.5), t = 0.25 + rand() * 0.4; b.tube(M.woodDark, [[x, y + h * 0.86, z], [x + Math.sin(a) * l * t * 0.4, y + h + l * 0.5, z + Math.cos(a) * l * t * 0.4], [x + Math.sin(a) * l * t, y + h + l, z + Math.cos(a) * l * t]], 0.009, { seg: 3 }); } }
}

/** 옹기 항아리 */
export function jar(b, x, z, r = 0.24, { y = 0, snow = true } = {}) {
  const glaze = mat((X, Y, Z) => { const k = 0.75 + 0.5 * noise(X * 6, Y * 6, Z * 6); return [0.115 * k, 0.05 * k, 0.03 * k]; }, 0.32, P.none);
  b.lathe(glaze, x, y, z, [[r * 0.55, 0], [r * 0.88, r * 0.65], [r, r * 1.2], [r * 0.9, r * 1.75], [r * 0.7, r * 2.1]], 9, { crease: 1.0 });
  b.lathe(glaze, x, y + r * 2.1, z, [[r * 0.84, -r * 0.03], [r * 0.84, r * 0.1], ...(snow ? [[r * 0.6, r * 0.18]] : [[r * 0.16, r * 0.24], [r * 0.14, r * 0.38], [0, r * 0.4]])], 9, { crease: 0.6 });
  if (snow) b.lathe(M.snow, x, y + r * 2.13, z, [[r * 0.8, r * 0.08], [r * 0.55, r * 0.28], [0, r * 0.48]], 9);
}

export function bucket(b, x, z, r, h, material, { y = 0, water = null } = {}) {
  b.lathe(material, x, y, z, [[r * 0.8, 0], [r, h], [r * 1.07, h], [r * 1.07, h - 0.03]].slice(0, 3), 10);
  b.lathe(material, x, y, z, [[r * 1.07, h], [r * 0.95, h - 0.005], [r * 0.82, h * 0.35], [0, h * 0.35]], 10);
  if (water) b.cyl(water, x, y + h * 0.35, z, r * 0.9, h * 0.35, { seg: 10 });
}

export const stool = (b, x, z, color, y = 0) => { const m = plastic(color); b.lathe(m, x, y, z, [[0.185, 0], [0.15, 0.36], [0.165, 0.38], [0.15, 0.42], [0, 0.42]], 8); };

/** 등받이가 있는 나무와 쇠로 된 의자. 앞쪽이 +z이다. */
export function chair(b, x, z, ry, { y = 0, seat = M.wood, leg = M.iron } = {}) {
  b.in(at(x, y, z, ry), () => {
    b.box(seat, 0, 0.4, 0, 0.4, 0.035, 0.38);
    for (const s of [-1, 1]) {
      b.tube(leg, [[s * 0.18, 0, 0.17], [s * 0.16, 0.4, 0.15]], 0.013, { seg: 3 });
      b.tube(leg, [[s * 0.18, 0, -0.2], [s * 0.16, 0.42, -0.16], [s * 0.16, 0.8, -0.2]], 0.013, { seg: 3 });
    }
    b.box(seat, 0, 0.62, -0.185, 0.36, 0.15, 0.022, { rx: -0.1 });
  });
}

export function cafeTable(b, x, z, { y = 0, r = 0.33, h = 0.66, top = M.wood } = {}) {
  b.lathe(top, x, y + h, z, [[r - 0.02, -0.035], [r, -0.02], [r - 0.004, 0], [0, 0]], 11, { crease: 0.9 });
  b.cyl(M.iron, x, y + 0.02, z, 0.025, h - 0.05, { seg: 5, caps: '' });
  b.lathe(M.iron, x, y, z, [[0.2, 0], [0.18, 0.025], [0.03, 0.045]], 7);
}

/** 두 기둥 사이에 늘어뜨린 전구 줄 */
export function stringLights(b, from, to, drop = 0.18, n = 7) {
  const line = sag(from, to, drop, n + 1);
  b.tube(M.black, line, 0.007, { seg: 3 });
  for (let i = 1; i <= n; i++) {
    const [x, y, z] = line[i];
    b.cyl(M.black, x, y - 0.045, z, 0.013, 0.045, { seg: 3, caps: '' });
    b.lathe(glow('#ffc27a', 1), x, y - 0.115, z, [[0, 0], [0.036, 0.035], [0.012, 0.075]], 5);
  }
}

/** 난간. points는 바닥의 점들이다. rail은 손잡이, balusters는 세로살 간격 */
export function railing(b, points, { h = 0.85, material = M.steel, r = 0.02, gap = 0.16, post = 1.2, mid = 0, bar = 0.009, box = false } = {}) {
  const top = points.map(([x, y, z]) => [x, y + h, z]);
  b.tube(material, top, r, { seg: 5, caps: 'se' });
  if (gap) b.tube(material, points.map(([x, y, z]) => [x, y + 0.08, z]), r * 0.7, { seg: 4 });
  for (let k = 1; k <= mid; k++) b.tube(material, points.map(([x, y, z]) => [x, y + (h * k) / (mid + 1), z]), r * 0.6, { seg: 3 });
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i], q = points[i + 1], l = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const spot = (t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
    const n = Math.max(1, Math.round(l / post));
    for (let k = i ? 1 : 0; k <= n; k++) { const [x, y, z] = spot(k / n); box ? b.box(material, x, y, z, r * 2.4, h, r * 2.4, { skip: 'yY' }) : b.tube(material, [[x, y, z], [x, y + h, z]], r, { seg: 4 }); }
    if (gap) { const c = Math.round(l / gap); for (let k = 1; k < c; k++) { const [x, y, z] = spot(k / c); b.tube(material, [[x, y + 0.08, z], [x, y + h, z]], bar, { seg: 3 }); } }
  }
}

/** 어닝(차양). 벽의 좌표계에서 가운데 x, 벽에 붙은 높이 y */
export function awning(b, x, y, w, { reach = 1, fall = 0.38, colors = ['#4f7f96', '#ded8c8'], stripes = 10, valance = 0.16 } = {}) {
  const m = colors.map(fabric), under = colors.map((c) => fabric(c));
  b.in(at(x, y, 0), () => {
    for (let i = 0; i < stripes; i++) {
      const x0 = lerp(-w / 2, w / 2, i / stripes), x1 = lerp(-w / 2, w / 2, (i + 1) / stripes), k = i % colors.length;
      const f = (u, v) => [lerp(x0, x1, u), -fall * v + 0.05 * Math.sin(v * Math.PI) * -1, 0.02 + reach * v];
      b.patch(m[k], f, 1, 2, { flip: true, double: true, under: under[k] });
      const c = (x0 + x1) / 2, hw = (x1 - x0) / 2;
      const shape = [[-hw, 0], [-hw, -valance * 0.7], [-hw * 0.5, -valance * 0.95], [0, -valance], [hw * 0.5, -valance * 0.95], [hw, -valance * 0.7], [hw, 0]];
      b.prism(m[k], c, -fall, reach + 0.018, shape, 0.004, { sides: false, back: true });
    }
    for (const s of [-1, 1]) {
      b.tube(M.steel, [[s * (w / 2 - 0.03), -0.02, 0.03], [s * (w / 2 - 0.03), -fall - 0.02, reach], [s * (w / 2 - 0.03), -fall - 0.16, 0.03]], 0.014, { seg: 4 });
      const side = [[0, 0], [reach, -fall], [reach, -fall - valance * 0.7], [0, -valance * 0.4]];
      b.prism(m[0], s * w / 2, 0, 0, side, 0.004, { ry: -Math.PI / 2, back: true, sides: false });
    }
    b.tube(M.steel, [[-w / 2, -fall - 0.02, reach], [w / 2, -fall - 0.02, reach]], 0.016, { seg: 4 });
  });
}

/** 플라스틱 상자. 앞뒤와 옆에 손잡이 구멍과 살이 있다. */
export function crate(b, x, y, z, color, { w = 0.52, h = 0.28, d = 0.36, ry = 0, fill = null } = {}) {
  const m = plastic(color), t = 0.02;
  b.in(at(x, y, z, ry), () => {
    for (const [W, D, a] of [[w, d, 0], [d, w, Math.PI / 2], [w, d, Math.PI], [d, w, -Math.PI / 2]]) b.in(at(0, 0, 0, a), () => {
      b.put(prismGeometry(rect(W, h), 0, { holes: [rect(W * 0.3, h * 0.17).map(([p, q]) => [p, q + h * 0.27])], sides: false }), m, 0, h / 2, D / 2);
      b.box(m, 0, h - 0.035, D / 2 + 0.006, W + 0.02, 0.035, 0.014, { skip: 'xXzY' });
      b.put(prismGeometry(rect(W - 2 * t, h - 0.02), 0, { sides: false }), m, 0, h / 2 + 0.01, -(D / 2 - t));
      b.box(m, 0, h - 0.002, D / 2 - t / 2 + 0.006, W + 0.02, 0.002, t + 0.014, { skip: 'xXyzZ' });
    });
    b.box(m, 0, 0.02, 0, w - 0.03, 0.01, d - 0.03, { skip: 'xXyzZ' });
    if (fill) fill(b, w, d, h);
  });
}

/** 귤처럼 작은 공을 담는다. */
export const fruit = (color, n = 14, r = 0.045) => (b, w, d, h) => {
  const rand = random(n * 7 + 3), m = mat(color, 0.55);
  b.box(tone(m, color), 0, h - 0.09, 0, w - 0.05, 0.01, d - 0.05, { skip: 'xXyzZ' });
  for (let i = 0; i < n; i++) { const cols = Math.ceil(Math.sqrt((n * w) / d)); b.lathe(m, -w / 2 + ((i % cols) + 0.5 + (rand() - 0.5) * 0.4) * (w / cols), h - 0.095 + rand() * 0.02, -d / 2 + (Math.floor(i / cols) + 0.5 + (rand() - 0.5) * 0.4) * (d / Math.ceil(n / cols)), [[0, 0], [r, r * 0.9], [0, r * 1.75]], 6, { crease: 3 }); }
};

export function buoy(b, x, y, z, r, color, { rope = 0.15, rx = 0, rz = 0 } = {}) {
  const m = mat(typeof color === 'string' ? color : color.color, 0.55);
  b.in(at(x, y, z, 0, 1, 1, 1, rx, rz), () => {
    b.lathe(m, 0, -r, 0, [[0, 0], [r * 0.78, r * 0.36], [r * 0.98, r], [r * 0.7, r * 1.7], [r * 0.18, r * 1.95], [r * 0.14, r * 2.2]], 8, { crease: 2 });
    if (rope) b.tube(mat('#a08a62', 0.95, P.rope), [[0, r * 1.1, 0], [0.01, r * 1.1 + rope, -0.02]], 0.01, { seg: 3 });
  });
}

/** 밧줄 타래 */
export function ropeCoil(b, x, y, z, r = 0.22, turns = 3, color = '#9c8558') {
  const m = mat(color, 0.95, P.rope);
  for (let i = 0; i < turns; i++) { const R = r * (1 - 0.08 * (i % 2)), Y = y + 0.03 + i * 0.045; b.tube(m, Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * Math.PI * 2 + i; return [x + Math.cos(a) * R, Y + 0.008 * Math.sin(a * 2 + i), z + Math.sin(a) * R]; }), 0.03, { seg: 3, closed: true }); }
}

/** 둥근 통발 */
export function trap(b, x, y, z, { r = 0.27, h = 0.22, color = '#33433f', rx = 0, ry = 0 } = {}) {
  const net = mat(color, 0.9, P.fabric), wire = mat('#8a7a58', 0.9, P.rope);
  b.in(at(x, y, z, ry, 1, 1, 1, rx), () => {
    b.lathe(net, 0, 0, 0, [[r * 0.94, 0], [r * 0.85, h - 0.02], [r * 0.3, h - 0.035], [r * 0.2, h * 0.5]], 9, { crease: 0.3 });
    b.lathe(wire, 0, 0, 0, [[r * 0.93, 0], [r, 0.012], [r * 0.93, 0.026]], 9, { crease: 2 });
    b.lathe(wire, 0, h - 0.026, 0, [[r * 0.85, 0], [r * 0.92, 0.014], [r * 0.82, 0.026]], 9, { crease: 2 });
  });
}

/** 걸어 둔 그물. 세로로 주름이 진다. */
export function netCurtain(b, x, y, z, w, h, color, { seed = 1, folds = 5 } = {}) {
  const base = tint(color);
  const f = (u, v) => [x + (u - 0.5) * w * (1 - 0.16 * v), y - h * v * (0.82 + 0.3 * noise(u * 4 + seed, 1, 1)), z + (0.03 + 0.08 * v) * Math.sin(u * folds * 6.283 + seed) + 0.1 * v * noise(u * 3, v * 2, seed)];
  const m = mat((X, Y, Z) => { const k = 0.45 + 0.9 * noise(X * 7, Y * 1.2, Z * 7); return base.map((c) => c * k); }, 0.95, P.fabric, { bakeAO: false });
  b.patch(m, f, folds * 3, 3, { flip: true });
}

/** 축 늘어진 천(이불, 그물). f의 v = 0이 줄에 걸린 곳이다. */
export function drape(b, material, x, y, z, w, h, { ry = 0, seed = 0, back = 0.4, wave = 0.05, nu = 6, nv = 4 } = {}) {
  b.in(at(x, y, z, ry), () => {
    const f = (len, s) => (u, v) => [(u - 0.5) * w, -len * v + (v < 0.01 ? 0.012 : 0), s * (0.018 + 0.05 * v) + wave * v * (noise(u * 4 + seed, v * 1.5, s) - 0.5) * 2];
    const m = { ...material, bakeAO: false };
    b.patch(m, f(h, 1), nu, nv, { flip: true });
    if (back) b.patch(m, f(h * back, -1), nu, 1, {});
    b.patch(m, f(h, 1), Math.ceil(nu / 2), 2, {});
  });
}

export { rect, clamp };
