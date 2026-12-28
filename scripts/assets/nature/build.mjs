/**
 * 자연물을 모두 만든다. 사용법: node scripts/assets/nature/build.mjs [atlas] [models] [far] [ground]
 * 아무것도 적지 않으면 전부 만든다(약 3분).
 */
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildAtlas } from './atlas.mjs';
import { buildGround } from './ground.mjs';
import { describe, fitImpostors } from './layout.mjs';
import { exportModels } from './mesh.mjs';
import { buildPines } from './pines.mjs';
import { buildPlants } from './plants.mjs';
import { buildRocks } from './rocks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const textures = path.join(root, 'public/textures'), glb = path.join(root, 'public/models/nature.glb');
const wanted = process.argv.slice(2), want = (step) => !wanted.length || wanted.includes(step);
await mkdir(textures, { recursive: true });

if (want('ground')) await buildGround(textures);
if (want('atlas')) await buildAtlas(path.join(textures, 'leaf.webp'));
if (want('models') || want('far')) {
  const { models } = buildPines();
  fitImpostors(models);
  if (want('models')) await exportModels([...models, ...buildPlants(), ...(await buildRocks())], glb, describe());
}
if (want('far')) {
  const { renderImpostors } = await import('./impostor.mjs');
  await renderImpostors(glb, textures);
}
process.exit(0);
