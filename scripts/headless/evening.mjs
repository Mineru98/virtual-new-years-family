/**
 * 저녁과 드론쇼를 시간에 따라 찍는다. 월드를 한 번만 불러와 여러 시각을 이어서 그린다.
 * 사용법: node scripts/headless/evening.mjs [--clock -2,-1.8] [--show 20,33.5] [--from x,up,z] [--yaw 도] [--pitch 도] [--portrait] [--tier 1] [--size 640x360] [--out dir] [--sheet file.jpg] [--columns 4] [--people 4]
 * --people은 카메라 앞에 가족을 세운다. 밤에 얼굴이 잘 보이는지 확인할 때 쓴다.
 * --show는 드론쇼가 시작하고 지난 초이다. --from을 주지 않으면 드론쇼가 잘 보이는 자리(view)에서 바다를 본다.
 */
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { createEnv, createLoader } from './env.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const portrait = args.includes('--portrait');
const [width, height] = option('size', portrait ? '390x844' : '800x450').split('x').map(Number);
const tier = Number(option('tier', 1));
const out = option('out', '/tmp/evening');
await mkdir(out, { recursive: true });
const env = await createEnv({ width, height, url: `http://localhost/?q=${tier}` });
const { load } = await createLoader();
const { Engine } = await load('/src/core/engine.ts');
const { Assets } = await load('/src/core/assets.ts');
const { qualityFor } = await load('/src/core/quality.ts');
const { World } = await load('/src/world/world.ts');
const { HOUR, SHOW_RATE } = await load('/src/world/timeline.ts');
const { Vector3 } = await import('three');

const engine = new Engine(env.stage, qualityFor(tier, 1));
const assets = new Assets(engine.renderer);
await assets.init();
const world = await World.load(engine, assets);
const { camera } = engine;
const { view } = world.spots;
const [x, up, z] = option('from', `${view.x},2.1,${view.z}`).split(',').map(Number);
const yaw = (Number(option('yaw', 0)) * Math.PI) / 180;
const pitch = (Number(option('pitch', portrait ? 14 : 8)) * Math.PI) / 180;
if (option('fov')) camera.fov = Number(option('fov'));
camera.updateProjectionMatrix();
camera.position.set(x, Math.max(world.terrain.heightAt(x, z), 0) + up, z);
camera.lookAt(x + Math.cos(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), z + Math.sin(yaw) * Math.cos(pitch));
const focus = new Vector3(x + Math.cos(yaw) * 5, world.terrain.heightAt(x + Math.cos(yaw) * 5, z + Math.sin(yaw) * 5), z + Math.sin(yaw) * 5);
const crowd = Number(option('people', 0));
const people = [];
if (crowd > 0) {
  const { loadAvatars } = await load('/src/player/load-avatar.ts');
  const { figureIds } = await load('/src/player/family.ts');
  const maker = await loadAvatars(engine.renderer, assets);
  for (let i = 0; i < crowd; i++) {
    const avatar = maker.make(figureIds[i % figureIds.length], i);
    const side = (i - (crowd - 1) / 2) * 0.85, ahead = Number(option('gap', 3.4));
    const px = x + Math.cos(yaw) * ahead - Math.sin(yaw) * side, pz = z + Math.sin(yaw) * ahead + Math.cos(yaw) * side;
    avatar.group.position.set(px, world.terrain.heightAt(px, pz), pz);
    avatar.group.rotation.y = Math.atan2(x - px, z - pz) + (i % 2 ? 0.35 : -0.25);
    avatar.setBase('idle', 0);
    engine.scene.add(avatar.group);
    people.push(avatar);
  }
}
const moments = [
  ...option('clock', '').split(',').filter(Boolean).map((v) => [`c${v}`, Number(v)]),
  ...option('show', '').split(',').filter(Boolean).map((v) => [`s${v}`, HOUR.showStart + Number(v) * SHOW_RATE]),
];
const files = [];
engine.renderer.info.autoReset = false;
// 물에 비친 불빛을 그리는 데 드는 몫을 따로 센다.
const reflected = { calls: 0, triangles: 0 };
const reflect = world.mirror.update.bind(world.mirror);
world.mirror.update = () => {
  const { render } = engine.renderer.info;
  const { calls, triangles } = render;
  reflect();
  if (render.calls > calls) Object.assign(reflected, { calls: render.calls - calls, triangles: render.triangles - triangles });
};
for (const [name, clock] of moments) {
  world.clock.snap(clock);
  const frames = Number(option('frames', 2));
  for (let i = 0; i < frames; i++) {
    engine.renderer.info.reset();
    for (const avatar of people) avatar.update(1 / 30);
    world.update(1 / 30, 40 + (clock + 2) * 236 + i / 30, camera.position, focus);
    engine.renderer.render(engine.scene, camera);
  }
  const { calls, triangles, points } = engine.renderer.info.render;
  const file = `${out}/${name}${portrait ? '-p' : ''}.jpg`;
  await env.shot(file, 92);
  files.push(file);
  console.log(`${name}: 그리기 ${calls}, 삼각형 ${(triangles / 1000).toFixed(0)}k, 점 ${points} (물에 비친 불빛은 그리기 ${reflected.calls}, 삼각형 ${(reflected.triangles / 1000).toFixed(0)}k)`);
}
const sheet = option('sheet');
if (sheet) {
  const columns = Math.min(files.length, Number(option('columns', portrait ? 6 : 3))), scale = Number(option('scale', 0.5));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const cells = await Promise.all(files.map(async (file, i) => ({ input: await sharp(file).resize(w, h).toBuffer(), left: (i % columns) * w, top: Math.floor(i / columns) * h })));
  await sharp({ create: { width: w * columns, height: h * Math.ceil(files.length / columns), channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 90 }).toFile(sheet);
}
process.exit(0);
