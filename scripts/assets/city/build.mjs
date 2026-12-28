/**
 * 광안리의 도시를 만든다. 사용법: node scripts/assets/city/build.mjs [--only-layout]
 * public/world/gwangalli/city.json: 건물과 길거리의 배치. src/world/city.ts가 읽어서 짓는다. footprints는 지형(그늘)도 읽는다.
 * public/textures/city-*.webp: 벽의 무늬 세 장(색, 법선, 유리), 가게의 실내, 간판 글자의 거리장
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { loadTerrain } from '../shore/terrain.mjs';
import { buildGlyphs, COLUMNS, MARGIN, SIZE } from './glyphs.mjs';
import { layout } from './layout.mjs';
import { buildRooms, ROOMS } from './rooms.mjs';
import { buildWalls, LAYERS } from './walls.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const textures = path.join(root, 'public/textures');
const r2 = (v) => Math.round(v * 100) / 100;
const city = layout(loadTerrain(root));

/** 층 높이(m). 1층은 4.2 m, 빌라의 1층(주차장)은 2.7 m이다. */
const FLOOR = { cafe: 3.7, food: 3.3, hotel: 3.2, old: 3.1, stay: 3.05, mixed: 3.5, tower: 3.3, villa: 3.0 };
const heightOf = ({ style, floors, shops }) => (shops.length ? 4.2 + (floors - 1) * FLOOR[style] : 2.7 + floors * FLOOR[style]);

const footprints = [];
const foot = (b, height) => footprints.push([r2(b.x), r2(b.z), r2(b.hx), r2(b.hz), r2(b.a), r2(height)]) - 1;
/** 가게 앞 간판과 세로 간판, 층마다 붙는 간판에 쓰는 말 */
const words = ['치과', '당구장', '학원', '0123456789', '노래방', '치킨', '분식', '식당', '미용실', '부동산', '조개구이', '밀면', '커피', '안경', '바다전망', '새해해맞이', '주차장'];
for (const b of [...city.front, ...city.mid]) words.push(...b.shops.map((shop) => shop.split(':')[1]), b.tall ?? '', b.roof ?? '');
const { names, data } = buildGlyphs(words);

const json = {
  layers: LAYERS.map(([name, w, h]) => [name, w, h]),
  glyphs: { names, columns: COLUMNS, margin: MARGIN },
  rooms: ROOMS,
  footprints,
  front: city.front.map((b) => ({ i: foot(b, heightOf(b)), style: b.style, floors: b.floors, shops: b.shops, tall: b.tall, roof: b.roof })),
  mid: city.mid.map((b) => [foot(b, heightOf(b)), b.style, b.floors, b.shops]),
  blocks: city.blocks.map((b) => [foot(b, 3.2 + b.floors * 2.9), b.slab, b.floors, b.number]),
  houses: city.houses.map((b) => [foot(b, b.floors * (b.low ? 2.9 : 3)), b.floors, b.low]),
  towers: city.towers.map((b) => [foot(b, b.height), b.taper, b.twist, b.cut]),
  far: city.far,
  lanes: city.lanes,
  lamps: city.lamps,
  trees: city.trees,
  crosswalks: city.crosswalks,
  signals: city.signals,
  cars: city.cars,
  poles: city.poles,
  boxes: city.boxes,
  stops: city.stops,
  yard: city.yard,
};
const text = JSON.stringify(json);
await writeFile(path.join(root, 'public/world/gwangalli/city.json'), text);
console.log(`건물 ${footprints.length}채 (해변 ${json.front.length}, 뒤쪽 ${json.mid.length}, 아파트 ${json.blocks.length}, 집 ${json.houses.length}, 탑 ${json.towers.length}, 먼 곳 ${json.far.length}), city.json ${(text.length / 1024).toFixed(0)} KB, 글자 ${names.length}개`);

if (!process.argv.includes('--only-layout')) {
  const glyph = await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 1 } }).toColourspace('srgb').webp({ quality: 90, effort: 6 }).toFile(path.join(textures, 'city-glyph.webp'));
  const { sizes } = await buildWalls(textures);
  console.log('텍스처', { glyph: glyph.size, room: await buildRooms(textures), ...sizes });
}
