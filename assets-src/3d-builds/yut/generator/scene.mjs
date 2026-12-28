/**
 * 놀이 소품을 월드에 놓고 찍는다. 자리와 옵션은 scripts/headless/shots.mjs와 같다.
 * 사용법: node assets-src/3d-builds/yut/generator/scene.mjs [이름,이름…|all] [--tier 0|1|2] [--clock 1.1,1.5] [--portrait] [--size 1280x720] [--out /tmp/shots] [--sheet /tmp/sheet.jpg] [--stats]
 *        node assets-src/3d-builds/yut/generator/scene.mjs at --from x,y,z --yaw 20 --pitch -3   (y는 땅에서의 높이, yaw는 +x에서 +z 쪽으로 도는 각도)
 * 무대는 WORLD_MAP=village로 바꾼다. 하늘의 시간은 -2(저녁)..2(아침)이다.
 */
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { createEnv, createLoader } from '../../../../scripts/headless/env.mjs';

const mapId = process.env.WORLD_MAP === 'village' ? 'village' : 'gwangalli';

/** 이름: [x, 땅에서의 높이, z, yaw(도), pitch(도), 시계] */
const gwangalli = {
  arrive: [22.6, 1.5, 2, 2, 1, 1.12],
  beach: [50, 1.7, -6, 8, 1, 1.1],
  shore: [58, 1.0, 14, -26, 1, 1.2],
  bridge: [54, 1.6, 0, 9, 3, 0.98],
  towers: [70, 1.5, -92, 34, 4, 1.05],
  promenade: [25, 1.6, 40, -82, 0, 1.6],
  promenadeS: [25, 1.6, -40, 80, 0, 1.6],
  back: [56, 1.7, 4, 182, 5, 1.2],
  sculpture: [36, 1.6, -18, -8, 1, 1.12],
  parking: [32, 1.7, 22, 130, -3, 1.5],
  deck: [406.6, 1.6, 40, -95, 2, 1.25],
  deckwalk: [401, 1.6, 66, 60, -2, 1.05],
  deckdrive: [405.8, 2.6, -150, 91, 1, 1.4],
  ontobridge: [392, 2.4, -414, 20, 2, 1.5],
  decktown: [404, 1.7, 30, 178, 1, 1.5],
  harbor: [140, 3, -258, 20, -4, 1.3],
  pier: [176, 2, -276, 40, -3, 1.2],
  mole: [252, 1.6, -300, 92, 3, 1.3],
  trail: [238, 1.8, 326, -72, -4, 1.3],
  swing: [218, 2.2, 326, -50, -4, 1.15],
  telescope: [262, 2, 332, -40, -6, 1.2],
  bell: [46, 3, 250, 18, -2, 1.25],
  knoll: [74, 1.8, 254, -46, -4, 1.1],
  street: [30, 1.8, 74, -98, 2, 1.6],
  shops: [18, 1.6, -34, 172, 4, 1.7],
  mountain: [10, 30, 0, 178, 2, 1.8],
  marine: [250, 2.4, -372, -20, 8, 1.6],
  landing: [470, 12, -330, 200, -8, 1.6],
  roof: [-20, 40, 0, 4, -6, 1.12],
  aerial: [-60, 120, 160, -28, -24, 1.4],
  map: [60, 640, 0, 0, -88, 1.8],
  evening: [50, 1.7, -6, 8, 4, -1.85],
  show: [48, 1.7, 0, 1, 11, -1.3],
  city: [120, 14, 0, 180, 3, -1.45],
};

const village = {
  start: [106, 2.0, 5.6, 14, -3, 1.12],
  beach: [139, 1.7, 6, 20, -1, 1.12],
  shore: [146, 1.1, -20, 40, -4, 1.25],
  sculpture: [118, 1.7, -9, -14, 0, 1.2],
  north: [122, 6, -120, -70, -8, 1.5],
  harbor: [128, 3, -236, 14, -5, 1.15],
  village: [98, 2.2, -262, 200, 2, 1.6],
  road: [92, 2.4, 40, -92, -6, 1.5],
  curve: [330, 2.4, 262, 28, -6, 1.3],
  cape: [350, 3, 240, 205, -10, 1.45],
  swing: [316, 2.4, 240, 24, -4, 1.12],
  lighthouse: [372, 3, 268, 50, 8, 1.3],
  bell: [-216, 3.4, 136, 12, -3, 1.25],
  bellhill: [-188, 2, 152, 14, -9, 1.2],
  forest: [66, 1.7, 10, -30, 4, 1.4],
  reeds: [52, 2.2, 206, 170, -4, 1.6],
  plain: [-60, 3, 30, 170, 0, 1.7],
  night: [139, 1.7, 6, 20, 6, 0.05],
  blue: [139, 1.7, 6, 20, 3, 0.55],
  crimson: [139, 1.7, 6, 20, 2, 0.93],
  morning: [139, 1.7, 6, 20, 1, 1.9],
  pavilion: [-176, 3, 146, 196, 10, 1.7],
  fire: [120.5, 1.6, 30, 34, -5, 0.4],
  drive: [96, 1.7, 6, 22, -3, 0.5],
  shadow: [108, 2, 13, -130, -12, 1.75],
  belldawn: [-218, 2.2, 142, -20, 2, 0.8],
  street: [70, 2.2, -296, -150, 2, 1.6],
  cafe: [100, 2.4, -196, -110, 2, 1.3],
  pier: [150, 4, -205, 24, -6, 1.15],
  quay: [132, 2, -262, -70, 0, 1.4],
  candle: [250, 1.6, 40, 62, 2, 1.2],
  carpark: [96, 2.2, 22, -40, -4, 1.4],
  couple: [107.2, 1.75, 7.2, -4, -4, 1.18],
  face: [114.2, 1.3, 6.2, 184, -3, 1.18],
  aerial: [40, 90, -60, 30, -24, 1.4],
  map: [150, 420, 60, 180, -74, 1.8],
};
const places = { gwangalli, village }[mapId];

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const portrait = args.includes('--portrait');
const [width, height] = option('size', portrait ? '390x844' : '960x540').split('x').map(Number);
const tier = Number(option('tier', 2));
const out = option('out', '/tmp/shots');
const clocks = option('clock', '');
const settle = Number(option('settle', 1));
const names = args[0] && !args[0].startsWith('--') ? args[0].split(',') : ['all'];
if (names[0] === 'at') places.at = [...option('from', '139,1.7,6').split(',').map(Number), Number(option('yaw', 20)), Number(option('pitch', 0)), 1.2];
const chosen = names[0] === 'all' ? Object.keys(places) : names;

await mkdir(out, { recursive: true });
const env = await createEnv({ width, height, url: `http://localhost/virtual-new-years-family/?q=${tier}` });
const { load } = await createLoader();
const { Engine } = await load('/src/core/engine.ts');
const { Assets } = await load('/src/core/assets.ts');
const { qualityFor } = await load('/src/core/quality.ts');
const { World } = await load('/src/world/world.ts');
const { Vector3 } = await import('three');

const engine = new Engine(env.stage, qualityFor(tier, 1));
const assets = new Assets(engine.renderer);
await assets.init();
let started = performance.now();
const world = await World.load(engine, assets);
console.log(`불러오기 ${(performance.now() - started).toFixed(0)} ms`);
if (option('fov')) engine.camera.fov = Number(option('fov'));
engine.camera.updateProjectionMatrix();

if (args.includes('--who')) {
  // 크기를 가늠할 캐릭터 둘을 세운다. --who-at x,z,방향
  const [x, z, heading] = option('who-at', mapId === 'village' ? '111,6,1.57' : '29.5,2,1.57').split(',').map(Number);
  const { AnimationMixer } = await import('three');
  for (const [i, name] of ['character-a', 'character-b'].entries()) {
    const { scene, animations } = await assets.model(`${name}.glb`);
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(animations.find((clip) => clip.name === 'idle') ?? animations[0]).play();
    mixer.update(0.5 + i);
    const side = i ? 0.55 : -0.55;
    scene.position.set(x + Math.cos(heading) * side, 0, z - Math.sin(heading) * side);
    scene.position.y = world.terrain.heightAt(scene.position.x, scene.position.z);
    scene.rotation.y = heading;
    scene.traverse((node) => node.layers.set(1));
    engine.scene.add(scene);
  }
}
/** --play: 모닥불과 전조등, 불꽃놀이, 연기, 하트, 발자국을 켠다. */
const play = args.includes('--play') ? (step) => {
  const { campfire, car, fireworks } = world.spots;
  world.light('campfire', campfire.clone().setY(campfire.y + 0.5), '#ff9446', 9, 13);
  world.setCarLights(0, true, 0.6);
  world.setCarLights(1, true, 0);
  if (step === 0) {
    for (let i = 0; i < 26; i++) world.prints.stamp(car.x + 8 + (i % 2) * 0.18, world.terrain.heightAt(car.x + 8, car.z - 6 + i * 0.35), car.z - 6 + i * 0.35, 0);
    world.particles.emit({ at: new Vector3(fireworks.x + 60, 46, fireworks.z - 20), spread: 16, color: '#ffcf70', size: 0.8, life: 2.2, gravity: 2, count: 420 });
    world.particles.emit({ at: new Vector3(fireworks.x + 90, 60, fireworks.z - 60), spread: 19, color: '#ff6a7a', size: 0.8, life: 2.4, gravity: 2, count: 420 });
    world.hearts.emit(world.spots.spawn, 1.4);
    world.flash('#ffd9a0', 1);
  }
  world.particles.emit({ at: campfire.clone().setY(campfire.y + 0.4), velocity: new Vector3(0, 1.4, 0), spread: 0.5, color: '#ff9a40', size: 0.05, life: 1.2, count: 3 });
  world.particles.emit({ at: campfire.clone().setY(campfire.y + 0.7), velocity: new Vector3(0, 0.8, 0), spread: 0.2, color: '#8a8488', size: 0.35, life: 4, gravity: -0.4, count: 1, glow: false });
} : null;
// 놀이 소품을 게임과 같은 코드로 놓아 본다
const { YutTable } = await load('/src/game/yut-table.ts');
const { Seats } = await load('/src/game/seats.ts');
const { Tumble } = await load('/src/game/yut-sticks.ts');
const { playProp } = await load('/src/game/play-props.ts');
const { TRAY } = await load('/src/game/yut-table.ts');
const table = new YutTable(world, new Seats());
table.throwSticks(new Tumble(7, TRAY), 30, 0);
const spotOf = new Vector3();
for (const [team, piece, at] of [[0, 0, 5], [0, 1, 22], [1, 0, 12], [1, 1, 0]]) table.put(team, piece, table.spot(team, piece, at, spotOf), 0, team ? 0.4 : 2.8);
const frame = playProp(world, 'photo-frame'), envelope = playProp(world, 'envelope');
const { yut } = world.spots;
frame.position.set(yut.x - 6, world.terrain.heightAt(yut.x - 6, yut.z - 5), yut.z - 5); frame.rotation.y = -Math.PI / 2 - 0.2;
envelope.position.set(yut.x - 3.2, world.terrain.heightAt(yut.x - 3, yut.z) + 1.5, yut.z - 0.6); envelope.rotation.y = -Math.PI / 2;
for (const object of [frame, envelope]) world.group.add(object);
const files = [];
let time = 40;
const focus = new Vector3();
for (const name of chosen) {
  const [x, up, z, yaw, pitch, clock] = places[name];
  for (const value of clocks ? clocks.split(',').map(Number) : [clock]) {
    world.clock.snap(value);
    const { camera } = engine;
    camera.position.set(x, Math.max(world.terrain.heightAt(x, z), 0) + up, z);
    const a = (yaw * Math.PI) / 180, e = (pitch * Math.PI) / 180;
    focus.set(x + Math.cos(a) * 6, 0, z + Math.sin(a) * 6);
    focus.y = world.terrain.heightAt(focus.x, focus.z);
    camera.lookAt(x + Math.cos(a) * Math.cos(e), camera.position.y + Math.sin(e), z + Math.sin(a) * Math.cos(e));
    started = performance.now();
    env.gl.finish();
    started = performance.now();
    engine.renderer.info.autoReset = false;
    for (let i = 0; i < settle; i++) {
      time += 1 / 30;
      engine.renderer.info.reset();
      play?.(i);
      world.update(1 / 30, time, camera.position, focus);
      engine.renderer.render(engine.scene, camera);
    }
    env.gl.finish();
    const file = `${out}/${name}${clocks ? `-${value}` : ''}${portrait ? '-p' : ''}.jpg`;
    await env.shot(file, 92);
    files.push(file);
    const { calls, triangles } = engine.renderer.info.render;
    const { textures, geometries } = engine.renderer.info.memory;
    console.log(`${name} ${value}: 그리기 ${calls}번, 삼각형 ${(triangles / 1000).toFixed(0)}k, 텍스처 ${textures}, 지오메트리 ${geometries}, ${(performance.now() - started).toFixed(0)} ms`);
  }
}
if (args.includes('--parts')) {
  // 마지막 장면에서 화면에 걸리는 물체를 삼각형이 많은 순서로
  const { Frustum, Matrix4, Sphere } = await import('three');
  const { camera } = engine;
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const list = [];
  engine.scene.traverseVisible((node) => {
    if (!(node.isMesh || node.isPoints || node.isLine) || !node.layers.test(camera.layers)) return;
    const { index, attributes, boundingSphere, drawRange } = node.geometry;
    const sphere = (node.isInstancedMesh ? node.boundingSphere : null) ?? boundingSphere;
    if (node.frustumCulled && sphere && !frustum.intersectsSphere(new Sphere().copy(sphere).applyMatrix4(node.matrixWorld))) return;
    const triangles = node.isMesh ? (Math.min(drawRange.count, index?.count ?? attributes.position.count) / 3) * (node.isInstancedMesh ? node.count : node.geometry.instanceCount === Infinity ? 1 : node.geometry.instanceCount ?? 1) : 0;
    const names = [];
    for (let up = node; up; up = up.parent) if (up.name) names.unshift(up.name);
    list.push([Math.round(triangles), node.material.name || node.material.type, names.join('/'), node.isInstancedMesh ? node.count : '']);
  });
  const groups = {};
  for (const [triangles, , name] of list) {
    const key = name.split('/')[0].replace(/-?\d+$/, '') || '이름 없음';
    const group = (groups[key] ??= [0, 0]);
    group[0] += triangles;
    group[1]++;
  }
  console.log('   묶음:', Object.entries(groups).sort((a, b) => b[1][0] - a[1][0]).map(([key, [triangles, count]]) => `${key} ${(triangles / 1000).toFixed(1)}k/${count}`).join(', '));
  for (const row of list.sort((a, b) => b[0] - a[0]).slice(0, Number(option('rows', 24)))) console.log('  ', ...row);
  console.log(`   보이는 물체 ${list.length}개`);
}
const sheet = option('sheet');
if (sheet) {
  const columns = Number(option('columns', portrait ? 5 : 3)), scale = Number(option('scale', portrait ? 0.5 : 0.5));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const cells = await Promise.all(files.map(async (file, i) => ({ input: await sharp(file).resize(w, h).toBuffer(), left: (i % columns) * w, top: Math.floor(i / columns) * h })));
  await sharp({ create: { width: w * Math.min(columns, files.length), height: h * Math.ceil(files.length / columns), channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 90 }).toFile(sheet);
}
process.exit(0);
