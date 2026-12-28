/**
 * 건물의 내부를 찍는다. 브라우저 없이 WebGL2로 그린다.
 * 사용법: node scripts/headless/rooms.mjs [종류,종류…|번호…|all] [--view in|back|front|left|right|out|roof] [--tier 0|1|2] [--clock 0.9] [--size 960x540] [--portrait] [--font 글꼴 폴더] [--out /tmp/rooms] [--sheet /tmp/rooms.jpg]
 */
import { mkdir } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { GlobalFonts } from '@napi-rs/canvas';
import sharp from 'sharp';
import { createEnv, createLoader } from './env.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const fonts = option('font', '');
if (fonts) for (const file of readdirSync(fonts)) if (/(korean|latin)-400-normal\.woff2$/.test(file)) GlobalFonts.registerFromPath(`${fonts}/${file}`, 'Gowun Dodum');
const portrait = args.includes('--portrait');
const [width, height] = option('size', portrait ? '390x844' : '960x540').split('x').map(Number);
const tier = Number(option('tier', 2));
const out = option('out', '/tmp/rooms');
const views = option('view', 'in').split(',');
const clock = Number(option('clock', 0.9));
await mkdir(out, { recursive: true });

const env = await createEnv({ width, height, url: `http://localhost/virtual-new-years-family/?q=${tier}` });
const { load } = await createLoader();
const [{ Engine }, { Assets }, { qualityFor }, { World }, { outward, roomKinds }] = await Promise.all(['core/engine', 'core/assets', 'core/quality', 'world/world', 'world/indoors/site'].map((path) => load(`/src/${path}.ts`)));
const { Vector3 } = await import('three');
const engine = new Engine(env.stage, qualityFor(tier, 1));
const assets = new Assets(engine.renderer);
await assets.init();
const world = await World.load(engine, assets);
const { sites } = world.rooms;
const counts = {};
for (const { kind } of sites) counts[kind] = (counts[kind] ?? 0) + 1;
console.log(`방 ${sites.length}개`, JSON.stringify(counts));

const wanted = !args[0] || args[0] === 'all' || args[0].startsWith('--') ? roomKinds : args[0].split(',');
const files = [];
let time = 40;
for (const name of wanted) {
  const site = /^\d+$/.test(name) ? world.rooms.byId.get(Number(name)) : sites.find((room) => room.kind === name);
  if (!site) continue;
  const { w, d, door } = site;
  /** 방의 좌표로 적은 [눈, 바라보는 곳] */
  const side = door.x > 0 ? -1 : 1;
  const shots = {
    in: [[door.x * 0.5 + side * w * 0.18, 1.95, -0.35], [-door.x * 0.2 - side * w * 0.1, 0.95, -d]],
    back: [[side * (w / 2 - 0.5), 2.1, -d + 2.4], [-side * w * 0.3, 0.7, -0.5]],
    front: [[0, 1.7, -d + 2.6], [door.x, 1.2, 1]],
    left: [[w / 2 - 0.5, 1.9, -d * 0.45], [-w / 2, 0.9, -d * 0.55]],
    right: [[-w / 2 + 0.5, 1.9, -d * 0.45], [w / 2, 0.9, -d * 0.55]],
    out: [[door.x + 1.5, 1.6, 6], [0, 1.3, -1]],
    roof: site.roof ? [[(site.roof.area[0] + site.roof.area[2]) / 2 - 2.2, site.roof.y - site.y + 2.1, site.roof.area[1] + 1.6], [1, site.roof.y - site.y + 0.9, 6]] : null,
  };
  for (const view of views) {
    if (!shots[view]) continue;
    const [eye, at] = shots[view];
    const { camera } = engine;
    const place = ([x, y, z]) => {
      const p = outward(site, x, z);
      return new Vector3(p.x, site.y + y, p.z);
    };
    world.clock.snap(clock);
    camera.position.copy(place(eye));
    camera.lookAt(place(at));
    const focus = view === 'out' ? place([eye[0], 0, 4]) : view === 'roof' ? place([eye[0], site.roof.y - site.y, eye[2]]) : place([door.x, 0, -1.2]);
    if (args.includes('--party')) world.switchRoom(site.id, { screen: true, party: true, spin: true });
    engine.renderer.info.autoReset = false;
    let ms = 0;
    for (let i = 0; i < (view === 'out' || view === 'roof' ? 17 : 2); i++) {
      time += 1 / 15;
      engine.renderer.info.reset();
      const started = performance.now();
      world.update(1, time, camera.position, focus);
      ms = Math.max(ms, performance.now() - started);
    }
    engine.renderer.render(engine.scene, camera);
    env.gl.finish();
    const file = `${out}/${name}-${view}${portrait ? '-p' : ''}.jpg`;
    await env.shot(file, 90);
    files.push(file);
    const { calls, triangles } = engine.renderer.info.render;
    let own = 0;
    engine.scene.traverseVisible((node) => (own += node.name === 'room' ? node.geometry.index.count / 3 : 0));
    console.log(`${name}#${site.id} ${view} ${w.toFixed(1)}x${d.toFixed(1)}: 그리기 ${calls}번, 삼각형 ${(triangles / 1000).toFixed(0)}k, 방 ${(own / 1000).toFixed(1)}k, 가장 느린 준비 ${ms.toFixed(0)} ms`);
  }
}
if (option('sheet')) {
  const columns = Number(option('columns', 3));
  const w = Number(option('cell', 640));
  const h = Math.round((w * height) / width);
  const tiles = await Promise.all(files.map((file) => sharp(file).resize(w, h).toBuffer()));
  await sharp({ create: { width: w * columns, height: h * Math.ceil(tiles.length / columns), channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % columns) * w, top: Math.floor(i / columns) * h })))
    .jpeg({ quality: 86 })
    .toFile(option('sheet'));
}
process.exit(0);
