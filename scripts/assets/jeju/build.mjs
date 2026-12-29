/**
 * 제주의 모델과 배치를 만든다. 땅의 높이가 있어야 하므로 build-terrain을 먼저 돌리고, 배치가 바뀌면 다시 돌린다.
 * 사용법: node scripts/assets/jeju/build.mjs [models] [coast] [placements]
 */
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import './env.mjs';
import { exportKit } from '../kit.mjs';
import { Builder } from '../village/lib.mjs';
import { coast as shore } from '../village/coast.mjs';
import { PROPS } from '../village/props.mjs';
import { shed } from '../village/houses.mjs';
import { loadTerrain } from '../village/terrain.mjs';
import * as houses from './houses.mjs';
import { PLANTS, THINGS } from './things.mjs';
import { coast } from './coast.mjs';
import { place } from './placements.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2), wants = (name) => !args.length || args.includes(name);
const HOUSES = { angeori: houses.angeori, bakgeori: houses.bakgeori, haenyeo: houses.haenyeo, 'orange-cafe': houses.orangeCafe, 'orange-store': houses.orangeStore, 'stone-shop': houses.stoneShop, 'stone-home': houses.stoneHome, inn: houses.inn, shed };
const { boardwalk } = shore([]);
const { 'hay-bale': _, guardrail: __, ...props } = PROPS;
/** 멀리서 쓰는 단순한 모델에서 뺄 부품의 크기(m) */
const FAR = { ...Object.fromEntries(Object.keys(HOUSES).map((name) => [name, 0.75])), 'lamp-post': 0.28, 'utility-pole': 0.55, 'bus-stop': 0.7, ...Object.fromEntries(Object.keys(PLANTS).map((name) => [name, 1])) };

const make = (table) => Object.entries(table).flatMap(([name, fn]) => [[name, fn, 0], ...(FAR[name] ? [[`${name}-far`, fn, FAR[name]]] : [])]).map(([name, fn, far]) => { const b = new Builder(name, { far, bare: true }); fn(b); return b.part; });
const save = (parts, file, ao) => exportKit(parts, path.join(root, 'public/models', file), { ao: { separate: true, samples: 64, distance: 2.4, strength: 0.92, ...ao } });
const terrain = await loadTerrain(root, 'jeju');
if (wants('models')) await save(make({ ...HOUSES, ...props, ...THINGS, ...PLANTS, boardwalk }), 'jeju.glb');
if (wants('coast')) await save(make(coast(terrain)), 'jeju-coast.glb', { floor: -5 });
if (wants('placements')) {
  const { data, notes } = place(terrain), text = JSON.stringify(data);
  await writeFile(path.join(root, 'public/world/jeju/village.json'), text);
  console.log(`village.json: ${Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k} ${v.length}`).join(', ')}, ${(text.length / 1024).toFixed(1)} KB`);
  for (const note of notes) console.log(`확인: ${note}`);
}
