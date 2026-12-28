/**
 * 마을과 해안 구조물의 모델과 배치를 만든다.
 * 사용법: node scripts/assets/village/build.mjs [village] [coast] [placements] [--split 폴더] [--only 이름,이름]
 *   --split은 노드마다 GLB를 따로 저장한다. preview.mjs로 하나씩 볼 때 쓴다.
 */
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { exportKit } from '../kit.mjs';
import { Builder } from './lib.mjs';
import * as shops from './shops.mjs';
import * as houses from './houses.mjs';
import { PROPS } from './props.mjs';
import { bridgeRoad, coast } from './coast.mjs';
import { place } from './placements.mjs';
import { loadTerrain } from './terrain.mjs';
import { roadLoop } from '../../../src/world/layout.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
const only = opt('only')?.split(',');
const split = opt('split');
const all = !args.some((a) => ['village', 'coast', 'placements'].includes(a)) ;
const wants = (name) => all || args.includes(name);

const VILLAGE = { cafe: shops.cafe, seafood: shops.seafood, mart: shops.mart, minbak: houses.minbak, giwa: houses.giwa, slate: houses.slate, brick: houses.brick, shed: houses.shed, ...PROPS };

/** 멀리서 쓰는 단순한 모델을 함께 만드는 종류와, 뺄 부품의 크기(m) */
const FAR = { cafe: 0.75, seafood: 0.75, mart: 0.75, minbak: 0.75, giwa: 0.75, slate: 0.75, brick: 0.75, shed: 0.75, 'lamp-post': 0.28, 'utility-pole': 0.55, 'bus-stop': 0.7 };

const count = (part) => [...part.groups.values()].flat().reduce((n, g) => n + g.position.length / 9, 0);
const make = (table) => Object.entries(table).flatMap(([name, fn]) => [[name, fn, 0], ...(FAR[name] ? [[`${name}-far`, fn, FAR[name]]] : [])]).filter(([name]) => !only || only.includes(name)).map(([name, fn, far]) => {
  const b = new Builder(name, { far });
  fn(b);
  console.log(`${name.padEnd(14)} 삼각형 ${count(b.part)}`);
  if (b.profile) console.log([...b.profile].sort((x, y) => y[1] - x[1]).slice(0, 26).map(([k, n]) => `${k} ${n}`).join('  '));
  return b.part;
});

async function save(parts, file, ao) {
  if (split) {
    await mkdir(split, { recursive: true });
    for (const part of parts) await exportKit([part], path.join(split, `${part.name}.glb`), { ao, log: false });
  } else await exportKit(parts, path.join(root, 'public/models', file), { ao });
}

if (wants('village')) await save(make(VILLAGE), 'village.glb', { separate: true, samples: 64, distance: 2.4, strength: 0.92 });
const terrain = await loadTerrain(root);
if (wants('coast')) await save(make(coast(bridgeRoad(terrain?.road, roadLoop))), 'coast.glb', { separate: true, samples: 64, distance: 2.6, floor: -5, strength: 0.9 });
if (wants('placements')) {
  const { data, notes } = place(terrain), file = path.join(root, 'public/models/village.json');
  await writeFile(file, JSON.stringify(data));
  console.log(`village.json: ${Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k} ${v.length}`).join(', ')}, ${(JSON.stringify(data).length / 1024).toFixed(1)} KB`);
  for (const n of notes) console.log(`확인: ${n}`);
}
