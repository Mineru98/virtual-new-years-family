/** 내려받는 파일의 크기를 public/manifest.json에 적는다. 진행률을 보여 줄 때 쓴다. 사용법: node scripts/world/manifest.mjs */
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const files = {};
async function list(folder) {
  for (const entry of (await readdir(path.join(root, folder), { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = `${folder}/${entry.name}`;
    if (entry.isDirectory()) await list(name);
    else files[name] = (await stat(path.join(root, name))).size;
  }
}
for (const folder of ['models', 'textures', 'world']) await list(folder);
await writeFile(path.join(root, 'manifest.json'), JSON.stringify(files, null, 1));
// src/world/map-files.ts의 나눔과 같다.
const size = (keep) => (Object.entries(files).filter(([name]) => keep(name)).reduce((sum, [, bytes]) => sum + bytes, 0) / 1e6).toFixed(2);
const only = { 광안리: /^(world\/gwangalli\/|models\/(shore|bridge)|textures\/city)/, 등대마을: /^(world\/village\/|models\/(village|coast))/, 제주: /^(world\/jeju\/|models\/jeju)/ };
console.log(`${Object.keys(files).length}개 파일, ${Object.keys(only).map((map) => `${map} ${size((name) => Object.entries(only).every(([other, own]) => other === map || !own.test(name)))} MB`).join(', ')}`);
