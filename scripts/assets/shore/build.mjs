/**
 * 광안리의 산책로, 민락 어항, 이기대 산책로, 종각 언덕길의 모델과 배치를 만든다. 지형이 바뀌면 다시 실행한다.
 * 사용법: node scripts/assets/shore/build.mjs [models] [coast] [placements] [--only 이름,이름 --split 폴더]
 *   아무것도 적지 않으면 모두 만든다. --split은 모델마다 GLB를 따로 저장해서 preview.mjs로 하나씩 볼 때 쓴다.
 *   ROOT 환경 변수로 지형을 읽고 결과를 쓸 폴더를 바꿀 수 있다.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { exportKit } from '../kit.mjs';
import { Builder } from '../village/lib.mjs';
import { DECKS, TIER, plazaModel } from './decks.mjs';
import { COAST, HARBOUR } from './harbour.mjs';
import { pads } from './plan.mjs';
import { STALLS } from './stalls.mjs';
import { STREET } from './street.mjs';
import { place } from './placements.mjs';
import { loadTerrain } from './terrain.mjs';
import { TRAILSIDE, wing } from './trail.mjs';
import { TYPES } from './types.mjs';

const root = process.env.ROOT ?? path.resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2), opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
const only = opt('only')?.split(','), split = opt('split'), steps = ['models', 'coast', 'placements'], wants = (step) => args.includes(step) || !args.some((a) => steps.includes(a));

await writeFile(path.join(import.meta.dirname, 'pads.json'), JSON.stringify(pads()));
const terrain = loadTerrain(root), { data, notes, plazaTiers } = place(terrain);
/** 멀리서 쓰는 모델에서 뺄 부품의 크기(m) */
const FAR = 0.3;
const MODELS = { ...DECKS, ...STREET, ...STALLS, ...HARBOUR, ...TRAILSIDE, wing: wing(7, TIER), plaza: plazaModel(plazaTiers) };
const used = new Set([...data.buildings, ...data.items].map((o) => o.type).concat('tetrapod', 'tetrapod-far'));

const count = (part) => [...part.groups.values()].flat().reduce((n, g) => n + g.position.length / 9, 0);
function make(name, fn, far) {
  const b = new Builder(far ? `${name}-far` : name, { far });
  fn(b);
  return b.part;
}

if (wants('models') || split) {
  const parts = [], rows = [];
  for (const [name, fn] of Object.entries(MODELS)) {
    if (only ? !only.includes(name) : !used.has(name)) continue;
    const near = make(name, fn, 0), far = TYPES[name]?.tall ? make(name, fn, FAR) : null;
    rows.push(`${name} ${count(near)}${far ? `/${count(far)}` : ''}`);
    parts.push(near, ...(far ? [far] : []));
  }
  console.log(rows.join(', '));
  const ao = { separate: true, samples: 48, distance: 1.8, strength: 0.92 };
  if (split) {
    await mkdir(split, { recursive: true });
    for (const part of parts) await exportKit([part], path.join(split, `${part.name}.glb`), { ao, log: false });
  } else await exportKit(parts, path.join(root, 'public/models/shore.glb'), { ao });
}
if (wants('coast') && !split && !only) {
  const parts = Object.entries(COAST).map(([name, fn]) => make(name, fn, 0));
  console.log(parts.map((part) => `${part.name} ${count(part)}`).join(', '));
  await exportKit(parts, path.join(root, 'public/models/shore-coast.glb'), { ao: { separate: true, samples: 48, distance: 2.4, floor: null, strength: 0.9 } });
}
if (wants('placements') && !split) {
  const text = JSON.stringify(data);
  await writeFile(path.join(root, 'public/world/gwangalli/village.json'), text);
  console.log(`village.json: ${Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k} ${v.length}`).join(', ')}, ${(text.length / 1024).toFixed(1)} KB`);
  const missing = [...used].filter((t) => !MODELS[t]);
  if (missing.length) console.log(`모델이 없는 종류: ${missing.join(', ')}`);
}
for (const n of notes) console.log(`확인: ${n}`);
