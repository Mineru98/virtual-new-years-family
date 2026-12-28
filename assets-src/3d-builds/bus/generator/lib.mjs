/** 버스와 놀이 소품이 함께 쓰는 Partdown 도구. 오픈카의 도구에 단면 이어 만들기와 저장을 더한다. */
import { writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { PartFile as Base, mm, pt, pts, dir, add, sub, unit, cross, lerp, flipX, spow, resample, rounded } from '../../car/generator/lib.mjs';
export { mm, pt, pts, dir, add, sub, unit, cross, lerp, flipX, spow, resample, rounded };
const { PI, sin, cos, min, max, abs } = Math;
export const seq = (n, f) => Array.from({ length: n }, (_, i) => f(n === 1 ? 0 : i / (n - 1), i));
export const both = (f) => { f(1, 'left'); f(-1, 'right'); };
/** 닫힌 단면. 가로 a, 세로 b의 반지름과 둥근 정도 k(1 타원, 0.5 상자에 가까움) */
export const oval = (n, a, b = a, k = 1) => { const l = seq(n + 1, (t) => { const q = t * 2 * PI; return [a * spow(cos(q), k), b * spow(sin(q), k)]; }); l[n] = l[0]; return l; };
export class PartFile extends Base {
  /**
   * 경로를 따라 단면(가로는 side 방향, 세로는 위쪽)을 이어 만든 막대. side(i)는 가로 방향이다.
   * size(t)로 끝을 가늘게 하고, section(t)로 단면을 바꿀 수 있다.
   */
  rail(name, path, section, side = () => [1, 0, 0], size = () => 1, { closed = false } = {}) {
    const n = path.length;
    const loops = path.map((p, i) => {
      const a = closed ? path[(i + n - 1) % n] : path[max(0, i - 1)], b = closed ? path[(i + 1) % n] : path[min(n - 1, i + 1)], T = unit(sub(b, a));
      let B = typeof side === 'function' ? side(i / (n - 1), i) : side; const U = unit(cross(B, T)); B = unit(cross(T, U));
      const t = i / (n - 1), s = size(t), l = (typeof section === 'function' ? section(t) : section).map(([u, v]) => add(add(p, B, u * s), U, v * s)); l[l.length - 1] = l[0];
      return l;
    });
    if (closed) loops.push(loops[0]);
    return this.sew(name, [loops]);
  }
  /** 바닥이 z인 네모난 판 */
  box(name, [x0, y0, z0], [x1, y1, z1], corner = 0) {
    this.lines.push(`  sketch ${name}_plan on xy(${mm(z0)}) { area = rect(${mm(x1 - x0)}, ${mm(y1 - y0)}, center: ${pt([(x0 + x1) / 2, (y0 + y1) / 2])}${corner ? `, corner: ${mm(corner)}` : ''}) }`, `  ${name} = extrude(${name}_plan, ${mm(z1 - z0)})`);
    return this;
  }
}
const DENSITY = { Leather: 860, Walnut: 640, Oak: 700, Ash: 680, Birch: 640, Wool: 300, Willow: 400, Bamboo: 700, Rubber: 1100, enamel: 1200, borosilicate: 2230, PC: 1200, 'Cast iron': 7200, Cotton: 400, Straw: 250, Hanji: 600, Silk: 500, Ceramic: 2300 };
export function save(out, files, extra, design) {
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) if (/\.(part|asm)\.txt$/.test(f)) unlinkSync(`${out}/${f}`);
  for (const f of files) if (f.lines.length) { let t = f.toString(); if (DENSITY[f.material]) t = t.replace(`material "${f.material}"`, `material "${f.material}" (density: ${DENSITY[f.material]} kg/m3)`); writeFileSync(`${out}/${f.file}.part.txt`, t); }
  for (const [name, text] of Object.entries(extra)) writeFileSync(`${out}/${name}.txt`, text);
  writeFileSync(`${out}/design.json`, JSON.stringify({ v: 1, createdOnFiles: { v: 1, at: '2026-12-28T15:20:00Z' }, units: 'metric', couldInjure: false, hideNote: true, risks: [], suggest: [], ...design }) + '\n');
}
