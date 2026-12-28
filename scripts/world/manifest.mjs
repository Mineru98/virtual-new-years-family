/** 내려받는 파일의 크기를 public/manifest.json에 적는다. 진행률을 보여 줄 때 쓴다. 사용법: node scripts/world/manifest.mjs */
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const files = {};
for (const folder of ['models', 'textures', 'world']) {
  for (const name of (await readdir(path.join(root, folder)).catch(() => [])).sort()) {
    const info = await stat(path.join(root, folder, name));
    if (info.isFile()) files[`${folder}/${name}`] = info.size;
  }
}
await writeFile(path.join(root, 'manifest.json'), JSON.stringify(files, null, 1));
console.log(`${Object.keys(files).length}개 파일, ${(Object.values(files).reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} MB`);
