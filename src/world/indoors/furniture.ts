import { MOVE, PAT, type Maker, type Skin } from './maker';
import type { PictureName } from './pictures';

/** 실내에 놓는 가구들. 원점은 가구의 뒤쪽 가운데 바닥이고 +z가 앞이다. 상과 의자처럼 둘레가 열린 것은 한가운데가 원점이다. */

export const skin = (hex: string, pat: number = PAT.none, rough = 0.7, metal = 0, emit = 0): Skin => ({ hex, pat, rough, metal, emit });

export const S = {
  wood: skin('#a97b52', PAT.wood, 0.55),
  pale: skin('#cfae84', PAT.wood, 0.6),
  dark: skin('#5a3a28', PAT.wood, 0.5),
  white: skin('#f2efe8', PAT.none, 0.45),
  cream: skin('#e9dfca', PAT.none, 0.7),
  steel: skin('#b9bfc4', PAT.none, 0.32, 0.9),
  black: skin('#26262a', PAT.none, 0.45),
  brass: skin('#c9a05a', PAT.none, 0.3, 0.9),
  stone: skin('#cfcac0', PAT.stone, 0.35),
  clay: skin('#a35a3c', PAT.none, 0.85),
  soil: skin('#3b2a1f', PAT.none, 1),
  leaf: skin('#4f7f49', PAT.none, 0.8),
  linen: skin('#efe7d8', PAT.fabric, 0.95),
  ink: skin('#1c1d22', PAT.none, 0.25),
} as const;


export function legs(m: Maker, w: number, d: number, h: number, s: Skin, thick = 0.045): void {
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.block((x * (w - thick)) / 2, 0, (z * (d - thick)) / 2, thick, h, thick, s, 'fbrl');
}

export function chair(m: Maker, x: number, z: number, angle: number, frame: Skin, pad: Skin, table?: { y: number; ahead: number }): void {
  m.at(x, z, angle, () => {
    legs(m, 0.42, 0.42, 0.43, frame, 0.035);
    m.block(0, 0.42, 0, 0.44, 0.045, 0.44, pad, 'fbrltd');
    for (const k of [-0.19, 0.19]) m.block(k, 0.46, -0.2, 0.035, 0.42, 0.03, frame, 'fbrlt');
    m.block(0, 0.66, -0.2, 0.4, 0.2, 0.035, pad, 'fbrltd');
    m.shade(0, 0, 0.17, 0.17, 0.3);
    m.seat(0, 0.465, 0.02, 0, { table });
  });
}

export function stool(m: Maker, x: number, z: number, angle: number, h: number, pad: Skin, frame: Skin = S.steel, table?: { y: number; ahead: number }): void {
  m.at(x, z, angle, () => {
    m.lathe(0, 0, 0, [[0.18, 0], [0.18, 0.02], [0.03, 0.04], [0.025, h - 0.06]], 8, frame);
    m.lathe(0, h - 0.06, 0, [[0.05, 0], [0.18, 0.01], [0.18, 0.05], [0.001, 0.06]], 10, pad);
    m.shade(0, 0, 0.12, 0.12);
    m.seat(0, h, 0, 0, { table });
  });
}

export function table(m: Maker, x: number, z: number, w: number, d: number, h: number, top: Skin, frame: Skin, solid = true): void {
  m.at(x, z, 0, () => {
    m.block(0, h - 0.04, 0, w, 0.04, d, top, 'fbrlt');
    m.block(0, h - 0.1, 0, w - 0.1, 0.06, d - 0.1, frame, 'fbrl');
    legs(m, w - 0.06, d - 0.06, h - 0.04, frame);
    if (solid) m.solid(0, 0, w / 2, d / 2);
    else m.shade(0, 0, w / 2, d / 2, 0.4);
  });
}

export function roundTable(m: Maker, x: number, z: number, r: number, h: number, top: Skin, frame: Skin): void {
  m.lathe(x, 0, z, [[r * 0.6, 0], [r * 0.58, 0.025], [0.04, 0.05], [0.035, h - 0.04]], 12, frame);
  m.lathe(x, h - 0.04, z, [[0.05, 0], [r, 0.005], [r, 0.035], [0.001, 0.04]], 18, top);
  m.round(x, z, r);
}

/** 등받이가 긴 소파. w에 맞추어 자리를 나눈다. */
export function sofa(m: Maker, x: number, z: number, angle: number, w: number, cloth: Skin, feet: Skin = S.dark, table?: { y: number; ahead: number }): void {
  m.at(x, z, angle, () => {
    const seats = Math.max(1, Math.round((w - 0.3) / 0.62));
    const inner = w - 0.3;
    legs(m, w - 0.06, 0.74, 0.1, feet, 0.05);
    m.block(0, 0.1, 0, w, 0.2, 0.8, cloth, 'fbrld');
    for (let i = 0; i < seats; i++) {
      const cx = -inner / 2 + ((i + 0.5) * inner) / seats;
      m.box(cx - inner / seats / 2 + 0.008, 0.3, -0.2, cx + inner / seats / 2 - 0.008, 0.44, 0.4, cloth, 'frlt');
      m.box(cx - inner / seats / 2 + 0.008, 0.44, -0.24, cx + inner / seats / 2 - 0.008, 0.82, -0.1, cloth, 'frlt');
      m.seat(cx, 0.44, 0.12, 0, { table });
    }
    m.box(-w / 2, 0.3, -0.4, w / 2, 0.8, -0.24, cloth, 'fbrlt');
    for (const side of [-1, 1]) m.block(side * (w / 2 - 0.075), 0.3, 0.02, 0.15, 0.3, 0.76, cloth, 'fbrlt');
    m.solid(0, 0, w / 2, 0.38);
  });
}

/** 벽에 붙는 긴 의자(식당의 벽 자리) */
export function bench(m: Maker, x: number, z: number, angle: number, w: number, pad: Skin, base: Skin): void {
  m.at(x, z, angle, () => {
    m.box(-w / 2, 0, 0, w / 2, 0.4, 0.42, base, 'frl');
    m.box(-w / 2, 0.4, 0, w / 2, 0.47, 0.46, pad, 'frlt');
    m.box(-w / 2, 0.55, 0, w / 2, 0.95, 0.07, pad, 'frltd');
    m.shade(0, 0.22, w / 2, 0.2);
  });
}

export function pendant(m: Maker, x: number, z: number, y: number, shade: Skin, hex = '#ffd9a0', power = 0.5, r = 0.18): void {
  m.tube([x, y + 0.2, z], 0.006, [x, m.site.h, z], 0.006, 4, S.black);
  m.lathe(x, y, z, [[r, 0], [r * 0.82, 0.1], [r * 0.25, 0.18], [0.02, 0.22]], 12, shade);
  m.lathe(x, y - 0.03, z, [[0.001, 0], [0.05, 0.02], [0.055, 0.07], [0.03, 0.12]], 8, skin(hex, PAT.none, 1, 0, 1));
  m.lamp(x, y - 0.08, z, hex, power);
}

/** 한지를 바른 네모난 등 */
export function lantern(m: Maker, x: number, y: number, z: number, size: number, hex = '#ffdca4', power = 0.6): void {
  m.block(x, y, z, size, size * 0.8, size, skin(hex, PAT.fabric, 1, 0, 0.75), 'fbrld');
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.block(x + (a * size) / 2, y - 0.02, z + (b * size) / 2, 0.025, size * 0.8 + 0.04, 0.025, S.dark, 'fbrl');
  m.block(x, y + size * 0.8, z, size + 0.05, 0.03, size + 0.05, S.dark, 'fbrltd');
  if (y + size < m.site.h) m.tube([x, y + size * 0.8, z], 0.008, [x, m.site.h, z], 0.008, 4, S.dark);
  m.lamp(x, y - 0.05, z, hex, power);
}

export function ceilingLight(m: Maker, x: number, z: number, w: number, d: number, hex = '#fff3dc', power = 1): void {
  const y = m.site.h;
  m.box(x - w / 2, y - 0.05, z - d / 2, x + w / 2, y, z + d / 2, skin(hex, PAT.none, 1, 0, 0.95), 'fbrld');
  const n = Math.max(1, Math.round(w / 1.4));
  for (let i = 0; i < n; i++) m.lamp(x - w / 2 + ((i + 0.5) * w) / n, y - 0.12, z, hex, power / n);
}

export function spot(m: Maker, x: number, z: number, hex = '#ffe2b4', power = 0.35): void {
  const y = m.site.h;
  m.lathe(x, y - 0.12, z, [[0.055, 0], [0.05, 0.1], [0.03, 0.12]], 8, S.black);
  m.lathe(x, y - 0.115, z, [[0.001, 0], [0.048, 0.001]], 8, skin(hex, PAT.none, 1, 0, 1));
  m.lamp(x, y - 0.2, z, hex, power);
}

export function floorLamp(m: Maker, x: number, z: number, hex = '#ffd59a', power = 0.55): void {
  m.lathe(x, 0, z, [[0.15, 0], [0.15, 0.02], [0.014, 0.04], [0.012, 1.4]], 10, S.brass);
  m.lathe(x, 1.36, z, [[0.2, 0], [0.13, 0.28]], 12, skin(hex, PAT.fabric, 1, 0, 0.7));
  m.lamp(x, 1.45, z, hex, power);
  m.round(x, z, 0.12);
}

export function potted(m: Maker, x: number, z: number, h = 1.3, pot: Skin = S.clay): void {
  const r = 0.12 + h * 0.06;
  m.lathe(x, 0, z, [[r * 0.72, 0], [r, h * 0.26], [r * 1.05, h * 0.28], [r * 0.9, h * 0.28]], 12, pot);
  m.lathe(x, h * 0.27, z, [[r * 0.9, 0], [0.001, 0.002]], 10, S.soil);
  for (let i = 0; i < 3; i++) cross(m, 'leaves', x, h * 0.26, z, h * 0.72, h * 0.8, m.r(0, 3) + i * 1.05);
  m.round(x, z, r);
}

/** 앞뒤가 모두 보이는 그림 한 장 */
export function cross(m: Maker, name: PictureName, x: number, y: number, z: number, w: number, h: number, angle: number): void {
  m.picture(name, x, y, z, w, h, angle, { rough: 0.9 });
  m.picture(name, x, y, z, w, h, angle + Math.PI, { rough: 0.9 });
}

export function vase(m: Maker, x: number, y: number, z: number, name: PictureName = 'flowersA', h = 0.34, pot: Skin = S.white): void {
  m.lathe(x, y, z, [[h * 0.14, 0], [h * 0.22, h * 0.2], [h * 0.12, h * 0.42], [h * 0.14, h * 0.45]], 10, pot);
  for (const a of [0.4, 1.97]) cross(m, name, x, y + h * 0.36, z, h * 0.9, h * 0.9, a);
}

/** 액자. 벽에 붙인다. 원점은 벽면이다. */
export function frame(m: Maker, name: PictureName, x: number, y: number, w: number, h: number, edge: Skin = S.dark, emit = 0): void {
  m.box(x - w / 2 - 0.03, y - 0.03, 0, x + w / 2 + 0.03, y + h + 0.03, 0.025, edge, 'frltd');
  m.picture(name, x, y, 0.03, w, h, 0, { emit });
}

/** 켜고 끄는 화면 */
export function screen(m: Maker, name: PictureName, x: number, y: number, z: number, w: number, h: number, angle = 0): void {
  m.at(x, z, angle, () => {
    m.box(-w / 2 - 0.03, y - 0.03, -0.05, w / 2 + 0.03, y + h + 0.03, -0.004, S.ink, 'fbrltd');
    m.picture(name, 0, y, 0, w, h, 0, { pat: PAT.screen, emit: 1, rough: 0.2 });
  });
}

export function wallShelf(m: Maker, x: number, y: number, w: number, d: number, board: Skin): void {
  m.box(x - w / 2, y - 0.03, 0, x + w / 2, y, d, board, 'frltd');
  for (const k of [-1, 1]) m.box(x + k * (w / 2 - 0.12) - 0.012, y - 0.16, 0, x + k * (w / 2 - 0.12) + 0.012, y - 0.03, d * 0.7, S.black, 'frld');
}

/** 칸마다 물건이 가득한 진열장 */
export function shelf(m: Maker, w: number, h: number, d: number, names: readonly PictureName[], board: Skin, { back = true, light = false, solid = true }: { back?: boolean; light?: boolean; solid?: boolean } = {}): void {
  const n = names.length;
  const base = 0.1;
  const step = (h - base) / n;
  m.box(-w / 2, 0, 0, w / 2, base, d, board, 'frl');
  for (const k of [-1, 1]) m.block(k * (w / 2 - 0.02), base, d / 2, 0.04, h - base, d, board, 'fbrlt');
  if (back) m.quad([-w / 2, base, 0.01], [w / 2, base, 0.01], [w / 2, h, 0.01], [-w / 2, h, 0.01], { ...board, hex: '#6b5a4a' });
  names.forEach((name, i) => {
    const y = base + i * step;
    m.box(-w / 2 + 0.03, y, 0, w / 2 - 0.03, y + 0.03, d, board, 'ft');
    // 그림 한 장은 약 1.6m 폭의 물건이다. 넓은 선반에는 여러 장을 잇는다.
    const count = Math.max(1, Math.round((w - 0.1) / ((step - 0.06) * 4.2)));
    const each = (w - 0.1) / count;
    for (let k = 0; k < count; k++) m.picture(name, -w / 2 + 0.05 + (k + 0.5) * each, y + 0.03, d - 0.07, each, step - 0.08, 0, { emit: light ? 0.18 : 0, flip: k % 2 === 1 });
  });
  m.box(-w / 2, h - 0.03, 0, w / 2, h, d, board, 'frt');
  if (light) m.lamp(0, h - 0.1, d + 0.1, '#fff2dc', 0.25);
  if (solid) m.solid(0, d / 2, w / 2, d / 2);
}

/** 가운데 놓는 양면 진열대 */
export function gondola(m: Maker, x: number, z: number, angle: number, length: number, names: readonly PictureName[], board: Skin): void {
  m.at(x, z, angle, () => {
    for (const side of [0, Math.PI]) m.at(0, 0, side, () => shelf(m, length, 0.36 * names.length + 0.12, 0.34, names, board, { back: false, solid: false }));
    // 맨 위에도 상자를 쌓아 둔다.
    const top = 0.36 * names.length + 0.12;
    for (let i = 0; i < Math.floor(length / 0.42); i++) if (m.r() < 0.8) m.block(-length / 2 + 0.25 + i * 0.42, top, m.r(-0.08, 0.08), 0.34, m.r(0.14, 0.26), 0.3, skin(m.pick(['#d98a3a', '#c8453a', '#3a7fa8', '#e8c86a', '#7aa06a', '#d9c9a8']), PAT.plaster, 0.9), 'fbrlt');
    for (const k of [-1, 1]) m.box(Math.min(k * (length / 2), k * (length / 2 + 0.03)), 0, -0.34, Math.max(k * (length / 2), k * (length / 2 + 0.03)), 0.36 * names.length + 0.16, 0.34, board, 'fbrlt');
    m.solid(0, 0, length / 2 + 0.03, 0.34);
  });
}

/** 유리문이 달린 냉장고 */
export function fridge(m: Maker, w: number, names: readonly PictureName[], hex = '#e8edf0'): void {
  const h = 2;
  const body = skin(hex, PAT.none, 0.35);
  m.box(-w / 2, 0, 0, w / 2, 0.14, 0.62, S.black, 'frl');
  m.box(-w / 2, 0.14, 0, w / 2, h, 0.6, body, 'rlt');
  m.box(-w / 2, h - 0.2, 0.55, w / 2, h, 0.62, skin('#2f6f9a', PAT.none, 0.4, 0, 0.35), 'fdt');
  names.forEach((name, i) => {
    const y = 0.18 + (i * (h - 0.42)) / names.length;
    m.box(-w / 2 + 0.03, y, 0.1, w / 2 - 0.03, y + 0.02, 0.5, S.steel, 'ft');
    m.picture(name, 0, y + 0.02, 0.44, w - 0.08, (h - 0.42) / names.length - 0.06, 0, { emit: 0.4 });
  });
  const doors = Math.max(1, Math.round(w / 0.7));
  for (let i = 0; i <= doors; i++) m.box(-w / 2 + (i * (w - 0.04)) / doors, 0.14, 0.58, -w / 2 + (i * (w - 0.04)) / doors + 0.04, h - 0.2, 0.62, body, 'frl');
  for (let i = 0; i < doors; i++) {
    m.pane([-w / 2 + (i * w) / doors, 0.16, 0.6], [-w / 2 + ((i + 1) * w) / doors, 0.16, 0.6], [-w / 2 + ((i + 1) * w) / doors, h - 0.2, 0.6], [-w / 2 + (i * w) / doors, h - 0.2, 0.6]);
    m.box(-w / 2 + ((i + 1) * w) / doors - 0.12, 0.85, 0.62, -w / 2 + ((i + 1) * w) / doors - 0.1, 1.25, 0.65, S.steel, 'frl');
  }
  m.lamp(0, 1.4, 0.8, '#dff0ff', 0.22);
  m.solid(0, 0.31, w / 2, 0.31);
}

/** 손님과 마주하는 계산대. 앞면에는 세로로 긴 나무살을 댄다. */
export function counter(m: Maker, x: number, z: number, w: number, front: Skin, top: Skin, h = 1): void {
  m.box(x - w / 2, 0.08, z - 0.6, x + w / 2, h - 0.05, z, front, 'brl');
  m.panel([x - w / 2, 0.08, z], [x + w / 2, 0.08, z], [x - w / 2, h - 0.05, z], front, 0.8);
  m.box(x - w / 2 + 0.03, 0, z - 0.55, x + w / 2 - 0.03, 0.08, z - 0.05, S.black, 'frl');
  m.box(x - w / 2 - 0.03, h - 0.05, z - 0.64, x + w / 2 + 0.03, h, z + 0.05, top, 'fbrld');
  m.panel([x - w / 2 - 0.03, h, z + 0.05], [x + w / 2 + 0.03, h, z + 0.05], [x - w / 2 - 0.03, h, z - 0.64], top, 0.8);
  const slats = Math.min(26, Math.floor(w / 0.16));
  for (let i = 0; i < slats; i++) m.box(x - w / 2 + ((i + 0.3) * w) / slats, 0.1, z, x - w / 2 + ((i + 0.7) * w) / slats, h - 0.08, z + 0.022, front, 'frl');
}

/** 계산기 */
export function register(m: Maker, x: number, y: number, z: number): void {
  m.block(x, y, z, 0.3, 0.06, 0.26, S.black, 'fbrlt');
  m.at(x, z, Math.PI, () => m.block(0, y + 0.1, 0, 0.3, 0.2, 0.03, S.black, 'fbrlt'));
  m.block(x, y + 0.06, z, 0.05, 0.08, 0.05, S.steel, 'fbrl');
  m.picture('price', x, y + 0.12, z + 0.017, 0.24, 0.15, 0, { emit: 0.7 });
}

/** 손으로 눌러 울리는 종 */
export function bell(m: Maker, x: number, y: number, z: number): void {
  m.lathe(x, y, z, [[0.055, 0], [0.055, 0.012], [0.048, 0.015], [0.04, 0.045], [0.012, 0.055], [0.01, 0.07]], 12, S.brass);
}

/** 유리 진열장. 안에 그림을 눕혀 담는다. */
export function showcase(m: Maker, x: number, z: number, w: number, name: PictureName, base: Skin, trays = 2): void {
  m.box(x - w / 2, 0, z - 0.6, x + w / 2, 0.4, z, base, 'fbrl');
  for (let i = 0; i < trays; i++) {
    const y = 0.45 + i * 0.3;
    m.box(x - w / 2 + 0.03, y - 0.02, z - 0.56 + i * 0.06, x + w / 2 - 0.03, y, z - 0.03, S.steel, 'ft');
    const count = Math.max(1, Math.round(w / 0.9));
    for (let k = 0; k < count; k++) {
      const each = (w - 0.1) / count;
      const cx = x - w / 2 + 0.05 + (k + 0.5) * each;
      m.flat(name, cx, y + 0.012, z - 0.28, each - 0.02, 0.44, { emit: 0.12 });
      if (name === 'cakes') m.picture(name, cx, y + 0.01, z - 0.3, each - 0.04, 0.25, 0, { emit: 0.12 });
    }
  }
  for (const k of [-1, 1]) m.block(x + k * (w / 2 - 0.015), 0.4, z - 0.3, 0.03, 0.75, 0.6, S.steel, 'fbrlt');
  m.box(x - w / 2, 1.13, z - 0.6, x + w / 2, 1.17, z - 0.12, S.white, 'fbrltd');
  m.pane([x - w / 2, 0.4, z + 0.005], [x + w / 2, 0.4, z + 0.005], [x + w / 2, 1.14, z - 0.12], [x - w / 2, 1.14, z - 0.12]);
  m.lamp(x, 1.05, z + 0.05, '#ffe9c4', 0.22);
}

/** 커피 내리는 기계 */
export function espresso(m: Maker, x: number, y: number, z: number, angle = 0): void {
  m.at(x, z, angle, () => {
    m.block(0, y + 0.05, 0, 0.62, 0.34, 0.4, S.steel, 'fbrlt');
    m.block(0, y, 0, 0.56, 0.05, 0.36, S.black, 'fbrl');
    m.block(0, y + 0.39, 0, 0.6, 0.05, 0.38, S.black, 'fbrlt');
    for (const k of [-0.15, 0.15]) {
      m.block(k, y + 0.2, 0.22, 0.08, 0.05, 0.08, S.black, 'frld');
      m.tube([k, y + 0.22, 0.25], 0.012, [k, y + 0.2, 0.36], 0.012, 6, S.dark);
      cup(m, k, y + 0.05, 0.24);
    }
    for (let i = 0; i < 5; i++) cup(m, -0.22 + i * 0.11, y + 0.44, 0, '#f2efe8');
  });
}

export function cup(m: Maker, x: number, y: number, z: number, hex = '#f2efe8', drink?: string): void {
  m.lathe(x, y, z, [[0.025, 0], [0.036, 0.06], [0.032, 0.06]], 8, skin(hex, PAT.none, 0.35));
  if (drink) m.lathe(x, y + 0.05, z, [[0.033, 0], [0.001, 0.001]], 8, skin(drink, PAT.none, 0.3));
}

export function bowl(m: Maker, name: PictureName, x: number, y: number, z: number, w: number, d = w): void {
  m.flat(name, x, y + 0.006, z, w, d);
}

/** 가게를 지키는 고양이. 몸을 말고 잔다. */
export function cat(m: Maker, x: number, y: number, z: number, angle: number, hex = '#d9974f'): void {
  const fur = skin(hex, PAT.fabric, 1);
  const pale = skin('#f7ead6', PAT.fabric, 1);
  m.at(x, z, angle, () => {
    m.lathe(0, y, 0, [[0.13, 0], [0.17, 0.05], [0.15, 0.11], [0.08, 0.15], [0.001, 0.16]], 12, fur);
    m.lathe(0.13, y + 0.02, 0.06, [[0.04, 0], [0.075, 0.04], [0.07, 0.09], [0.001, 0.125]], 10, fur);
    m.lathe(0.17, y + 0.03, 0.115, [[0.001, 0], [0.028, 0.012], [0.001, 0.035]], 6, pale);
    for (const k of [-1, 1]) m.tube([0.13 + k * 0.045, y + 0.115, 0.05], 0.026, [0.13 + k * 0.055, y + 0.175, 0.05], 0.002, 4, fur);
    for (let i = 0; i < 7; i++) {
      const a = 1.2 + i * 0.36;
      const b = a + 0.36;
      m.tube([-Math.sin(a) * 0.17, y + 0.03, Math.cos(a) * 0.17], 0.03, [-Math.sin(b) * 0.17, y + 0.03, Math.cos(b) * 0.17], i === 6 ? 0.012 : 0.03, 6, i > 4 ? pale : fur);
    }
  });
}

/** 인형 뽑기 기계 */
export function claw(m: Maker, x: number, z: number, angle: number): void {
  m.at(x, z, angle, () => {
    const body = skin('#e85a8a', PAT.none, 0.4);
    m.box(-0.45, 0, -0.42, 0.45, 0.85, 0.42, body, 'fbrl');
    m.picture('arcade', 0, 0.12, 0.425, 0.66, 0.62, 0, { emit: 0.35 });
    m.box(-0.45, 0.85, 0.3, 0.45, 0.95, 0.52, skin('#5a48c8', PAT.none, 0.4), 'fbrltd');
    m.tube([-0.2, 0.95, 0.43], 0.012, [-0.2, 1.06, 0.43], 0.012, 6, S.steel);
    m.lathe(-0.2, 1.05, 0.43, [[0.001, 0], [0.028, 0.02], [0.028, 0.04], [0.001, 0.06]], 8, skin('#f2c14b', PAT.none, 0.3));
    m.lathe(0.15, 0.95, 0.43, [[0.05, 0], [0.045, 0.02], [0.001, 0.025]], 10, skin('#ff5a4a', PAT.none, 0.3, 0, 0.6));
    m.quad([-0.42, 0.9, 0.4], [0.42, 0.9, 0.4], [0.42, 0.98, -0.4], [-0.42, 0.98, -0.4], skin('#f7d6e4', PAT.fabric, 0.9));
    m.picture('dolls', 0, 0.94, 0.1, 0.8, 0.36, 0, { emit: 0.15 });
    m.picture('dolls', 0, 0.96, -0.2, 0.8, 0.42, 0, { emit: 0.15 });
    m.quad([-0.42, 0.95, -0.41], [0.42, 0.95, -0.41], [0.42, 1.8, -0.41], [-0.42, 1.8, -0.41], skin('#8f7ae8', PAT.none, 0.7, 0, 0.25));
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.block(a * 0.43, 0.85, b * 0.4, 0.04, 0.95, 0.04, S.steel, 'fbrl');
    m.box(-0.45, 1.8, -0.42, 0.45, 2.02, 0.42, skin('#ffd34f', PAT.none, 0.4, 0, 0.45), 'fbrltd');
    m.tube([0.05, 1.8, 0], 0.01, [0.05, 1.52, 0], 0.01, 5, S.steel);
    for (let i = 0; i < 3; i++) m.tube([0.05, 1.52, 0], 0.012, [0.05 + Math.sin(i * 2.1) * 0.1, 1.38, Math.cos(i * 2.1) * 0.1], 0.008, 5, S.steel);
    m.pane([-0.43, 0.95, 0.41], [0.43, 0.95, 0.41], [0.43, 1.8, 0.41], [-0.43, 1.8, 0.41]);
    m.lamp(0, 1.6, 0.6, '#ffc4e4', 0.3);
    m.solid(0, 0.03, 0.46, 0.47);
    m.thing('claw', '인형 뽑기', 0, 1.1, 0.5, 1.5);
  });
}

/** 물고기가 헤엄치는 수조 */
export function tank(m: Maker, w: number, y0: number, h: number, d: number, base: Skin): void {
  m.box(-w / 2, 0, 0, w / 2, y0, d, base, 'frl');
  m.quad([-w / 2, y0, 0.02], [w / 2, y0, 0.02], [w / 2, y0 + h, 0.02], [-w / 2, y0 + h, 0.02], skin('#1f6f8f', PAT.water, 0.3, 0, 0.45));
  m.box(-w / 2, y0, 0, w / 2, y0 + 0.05, d - 0.02, skin('#c9b68a', PAT.concrete, 0.9, 0, 0.15), 't');
  const names = ['fishA', 'fishB', 'fishC'] as const;
  const count = Math.round(w * 3.4);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [m.r(-w / 2 + 0.25, w / 2 - 0.25), y0 + m.r(0.12, h - 0.2), m.r(0.1, d - 0.12)];
    const size = m.r(0.2, 0.32);
    m.moving(MOVE.swim, () => m.picture(names[i % 3], x, y, z, size, size * 0.5, 0, { emit: 0.35, flip: i % 2 === 1 }), (i * 0.37) % 1);
  }
  for (const k of [-1, 1]) m.block(k * (w / 2 - 0.015), y0, d / 2, 0.03, h, d, S.steel, 'fbrl');
  m.box(-w / 2, y0 + h, 0, w / 2, y0 + h + 0.05, d + 0.01, S.steel, 'frltd');
  m.pane([-w / 2, y0, d], [w / 2, y0, d], [w / 2, y0 + h, d], [-w / 2, y0 + h, d]);
  m.lamp(0, y0 + h * 0.6, d + 0.25, '#8fdcff', 0.4);
  m.solid(0, d / 2, w / 2, d / 2);
}

export function washer(m: Maker, x: number, y: number, turning = true): void {
  m.block(x, y, 0.32, 0.68, 0.86, 0.64, skin('#e4e8e8', PAT.none, 0.35), 'frlt');
  m.picture('washer', x, y + 0.02, 0.645, 0.66, 0.82, 0, { rough: 0.3 });
  // 도는 통
  if (turning) m.at(x, 0.655, 0, () => m.moving(MOVE.spin, () => drum(m, 0, y + 0.37, 0.17), 0));
}

function drum(m: Maker, x: number, y: number, r: number): void {
  const colors = ['#c65b5f', '#4a7a9a', '#f0e8d8', '#e3b04b', '#7a5a8a'];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const b = a + 0.9;
    const s = skin(colors[i], PAT.fabric, 0.9);
    m.quad([x, y, 0], [x + Math.cos(a) * r, y + Math.sin(a) * r, 0], [x + Math.cos((a + b) / 2) * r * 1.05, y + Math.sin((a + b) / 2) * r * 1.05, 0], [x + Math.cos(b) * r, y + Math.sin(b) * r, 0], s, [x, y, x, y]);
  }
}

export function rug(m: Maker, x: number, z: number, w: number, d: number, name: PictureName = 'rug'): void {
  m.flat(name, x, 0.012, z, w, d, { rough: 1 });
}

export function book(m: Maker, x: number, y: number, z: number, hex: string, angle: number): void {
  m.at(x, z, angle, () => {
    m.block(0, y, 0, 0.17, 0.025, 0.23, skin(hex, PAT.fabric, 0.8), 'fbrlt');
  });
}

/** 소반. 방바닥에 앉아 쓰는 작은 상이다. */
export function soban(m: Maker, x: number, z: number, w: number, d: number): void {
  table(m, x, z, w, d, 0.34, S.dark, S.dark, false);
  m.box(x - w / 2, 0.34, z - d / 2, x + w / 2, 0.365, z - d / 2 + 0.025, S.dark, 'fbrlt');
  m.box(x - w / 2, 0.34, z + d / 2 - 0.025, x + w / 2, 0.365, z + d / 2, S.dark, 'fbrlt');
  m.solid(x, z, w / 2 - 0.05, d / 2 - 0.05);
}

/** 방석과 그 위의 자리 */
export function cushion(m: Maker, x: number, z: number, angle: number, table?: { y: number; ahead: number }): void {
  m.at(x, z, angle, () => {
    m.block(0, 0.012, 0, 0.56, 0.06, 0.56, skin('#a83a44', PAT.fabric, 0.95), 'fbrl');
    m.flat('cushion', 0, 0.072, 0, 0.56, 0.56, { rough: 0.95 });
    m.shade(0, 0, 0.24, 0.24);
    m.seat(0, 0.07, 0, 0, { table, floor: true });
  });
}

/** 개어 쌓은 이불과 베개 */
export function bedding(m: Maker, x: number, z: number, angle: number): void {
  m.at(x, z, angle, () => {
    const colors = ['#c65b5f', '#efe7d8', '#4f8a86', '#e8b75a', '#7a5a8a'];
    colors.forEach((hex, i) => m.box(-0.55, 0.42 + i * 0.13, 0.03, 0.55, 0.54 + i * 0.13, 0.52, skin(hex, PAT.fabric, 1), 'frlt'));
    m.block(0, 0, 0.29, 1.3, 0.42, 0.56, S.dark, 'frlt');
    m.picture('pearl', 0, 0.05, 0.575, 1.2, 0.33);
    for (const k of [-0.27, 0.27]) m.block(k, 1.07, 0.28, 0.46, 0.13, 0.26, S.linen, 'fbrlt');
    m.solid(0, 0.3, 0.65, 0.28);
  });
}

export function curtains(m: Maker, x: number, y: number, z: number, w: number, h: number, angle: number): void {
  m.at(x, z, angle, () => {
    m.tube([-w / 2 - 0.1, y + h, 0.05], 0.012, [w / 2 + 0.1, y + h, 0.05], 0.012, 6, S.brass);
    for (const k of [-1, 1]) m.picture('curtain', k * (w / 2 - 0.08), y, 0.05, 0.4, h, 0, { rough: 1, flip: k > 0 });
  });
}

/** 벽난로처럼 생긴 난로. 안에서 불이 탄다. */
export function stove(m: Maker, x: number, z: number, angle: number): void {
  m.at(x, z, angle, () => {
    const iron = skin('#33302e', PAT.metal, 0.6, 0.6);
    m.block(0, 0.12, 0, 0.6, 0.6, 0.46, iron, 'fbrlt');
    legs(m, 0.5, 0.36, 0.12, iron, 0.05);
    m.block(0, 0.72, 0, 0.66, 0.04, 0.52, iron, 'fbrlt');
    m.quad([-0.2, 0.24, 0.235], [0.2, 0.24, 0.235], [0.2, 0.54, 0.235], [-0.2, 0.54, 0.235], skin('#ff8a3a', PAT.fire, 0.4, 0, 1));
    m.tube([0, 0.76, -0.1], 0.07, [0, m.site.h, -0.1], 0.07, 10, iron);
    m.lathe(0.12, 0.76, 0.08, [[0.09, 0], [0.11, 0.06], [0.08, 0.13], [0.03, 0.15]], 10, skin('#c9a05a', PAT.none, 0.35, 0.8));
    m.lamp(0, 0.5, 0.6, '#ff9a4a', 0.55);
    m.solid(0, 0, 0.33, 0.26);
    m.thing('warm', '난로 쬐기', 0, 0.6, 0.4, 1.7);
  });
}

