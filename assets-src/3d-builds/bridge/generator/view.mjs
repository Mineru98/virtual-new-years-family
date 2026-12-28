/**
 * 다리만 따로 찍어 보는 도구. 지형이 없어도 하늘과 바다, 도로와 함께 그린다.
 * 사용법: node assets-src/3d-builds/bridge/generator/view.mjs 자리[,자리…] [--tier 1] [--clock -1.4,1.1] [--out /tmp/bridge] [--time 40] [--show 0..1] [--gala 0..1] [--portrait] [--size 960x540] [--reflect]
 *        자리 대신 at --from x,y,z --to x,y,z [--fov 42]
 */
import { mkdir } from 'node:fs/promises';
import { createEnv, createLoader } from '../../../../scripts/headless/env.mjs';

/** 이름: [눈, 바라보는 곳, 세로 화각] */
const places = {
  beach: [[48, 6.5, 0], [405, 34, 0], 42],
  beachwide: [[48, 6.5, 0], [405, 30, -60], 58],
  oblique: [[62, 9, 262], [405, 30, 90], 30],
  zoom: [[48, 6.5, 0], [405, 36, 115], 12],
  deck: [[407, 22.9, 40], [404.5, 24.2, 0], 58],
  drive: [[405.5, 23.4, -150], [405, 27, -110], 58],
  walk: [[409.2, 22.75, 60], [410.8, 23.6, 30], 58],
  side: [[409, 22.6, 6], [415, 22.4, 2], 58],
  tower: [[402, 22.6, 90], [406, 40, 118], 62],
  mid: [[409.2, 22.8, 9], [408, 23.1, -30], 50],
  air: [[300, 78, -190], [405, 24, 20], 42],
  under: [[372, 3, 30], [405, 17, 80], 50],
  anchor: [[352, 14, 236], [404, 18, 200], 42],
  approach: [[424, 26, 372], [408, 20, 280], 50],
  far: [[-20, 40, 300], [405, 25, 0], 24],
  pier: [[370, 5, 140], [405, 16, 114], 50],
};

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const portrait = args.includes('--portrait');
const [width, height] = option('size', portrait ? '390x844' : '960x540').split('x').map(Number);
const tier = Number(option('tier', 1));
const out = option('out', '/tmp/bridge');
const vec = (text) => text.split(',').map(Number);
if (args[0] === 'at') places.at = [vec(option('from', '48,6,0')), vec(option('to', '405,30,0')), 42];
await mkdir(out, { recursive: true });

const env = await createEnv({ width, height, url: `http://localhost/virtual-new-years/?q=${tier}` });
const { load } = await createLoader();
const T = await import('three');
const { Engine } = await load('/src/core/engine.ts');
const { Assets } = await load('/src/core/assets.ts');
const { qualityFor } = await load('/src/core/quality.ts');
const { light } = await load('/src/world/light.ts');
const { Atmosphere } = await load('/src/world/atmosphere.ts');
const { Land } = await load('/src/world/land.ts');
const { map } = await load('/src/world/layout.ts');
const { Ocean } = await load('/src/world/ocean.ts');
const { createRoad } = await load('/src/world/road.ts');
const { createSky } = await load('/src/world/sky.ts');
const { Dresser, Models } = await load('/src/world/models.ts');
const { loadNoise, loadWaves, loadGround } = await load('/src/world/textures.ts');
const { groundUniforms } = await load('/src/world/ground.ts');
const { createBridge } = await load('/src/world/bridge.ts');
const { spline } = await import('../../../../scripts/world/field.mjs');

const engine = new Engine(env.stage, qualityFor(tier, 1));
const assets = new Assets(engine.renderer);
const { quality, renderer, scene, camera } = engine;
light.uNoise.value = await loadNoise(assets);
const ground = await loadGround(assets, 512, 4);
groundUniforms.uGroundColor.value = ground.color;
groundUniforms.uGroundNormal.value = ground.normal;

// 바다와 단순한 두 곶뿐인 지형
const N = 1024, heights = new Float32Array(N * N);
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
for (let i = 0; i < N * N; i++) {
  const x = (i % N) - 512, z = Math.floor(i / N) - 512;
  const cape = smooth(330, 372, Math.abs(z) + 0.12 * (x - 405)) * smooth(90, 200, x);
  const beach = smooth(110, 20, x);
  heights[i] = -13 + Math.max(cape * 30, beach * 18);
}
const flat = (r, g, b, a) => ({ width: 4, height: 4, data: new Uint8ClampedArray(Array.from({ length: 64 }, (_, i) => [r, g, b, a][i % 4])) });
const road = spline(map.road.map(([x, z, y]) => [x, z, y, 0]), 2, true);
const land = new Land(heights, flat(255, 255, 255, 255), flat(0, 0, 0, 255), flat(0, 0, 0, 255), { min: 0, range: 1, road, bridge: { x: 0, z: 0 }, pines: [], rocks: [], shrubs: [], colliders: [] });
light.uLand.value = land.landTexture;
light.uExtra.value = land.extraTexture;
const clock = new Atmosphere(renderer, await assets.buffer('world/atmosphere.bin'), quality.sky);
const ocean = new Ocean(land, await loadWaves(assets, 4), tier);
const models = new Models(assets, new Dresser(quality.shadow > 0, quality.antialias));
await models.load(['bridge']);
let started = performance.now();
const bridge = createBridge(quality, road, models, map.bridge);
console.log(`다리 만들기 ${(performance.now() - started).toFixed(0)} ms`);
const block = new T.Mesh(new T.PlaneGeometry(1024, 1024, 256, 256).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#15171b' }));
{ const p = block.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, heights[Math.min(N - 1, Math.round(p.getZ(i) + 512)) * N + Math.min(N - 1, Math.round(p.getX(i) + 512))]); }
scene.add(createSky(clock, () => engine.pointScale, quality.hdr ? 0.3 : 1), ocean.mesh, createRoad(land, false), block, bridge.group);

const clocks = option('clock', '-1.4').split(',').map(Number), times = option('time', '40').split(',').map(Number);
const eye = new T.Vector3();
for (const name of args[0].split(',')) {
  const [from, to, fov] = places[name];
  for (const value of clocks) for (const time of times) {
    clock.snap(value);
    if (option('show')) light.uShow.value = Number(option('show'));
    if (option('gala')) light.uGala.value = Number(option('gala'));
    camera.fov = Number(option('fov', portrait ? Math.max(fov, 58) : fov));
    camera.position.set(...from);
    camera.lookAt(...to);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    eye.copy(camera.position);
    light.uTime.value = time;
    ocean.update(eye);
    bridge.update(eye, time);
    // 가까운 가로등을 진짜 불빛으로 비춘다
    const near = bridge.lamps.slice().sort((a, b) => a.at.distanceTo(eye) - b.at.distanceTo(eye)).slice(0, 4);
    near.forEach((lamp, i) => { const power = lamp.power * 1.15 * light.uNight.value; light.uLampAt.value[i].set(lamp.at.x, lamp.at.y, lamp.at.z, lamp.radius); light.uLampColor.value[i].setRGB(...lamp.color.map((c) => c * power)); });
    if (args.includes('--reflect')) { camera.layers.set(3); renderer.autoClear = true; } else camera.layers.set(0);
    renderer.info.autoReset = false;
    // 다리만 그린 수를 센다
    const rest = scene.children.filter((child) => child !== bridge.group);
    rest.forEach((child) => (child.visible = false));
    renderer.info.reset();
    renderer.render(scene, camera);
    const only = { ...renderer.info.render };
    rest.forEach((child) => (child.visible = true));
    renderer.render(scene, camera);
    env.gl.finish();
    const file = `${out}/${name}${clocks.length > 1 ? `_${value}` : ''}${times.length > 1 ? `_t${time}` : ''}${portrait ? '_p' : ''}.jpg`;
    await env.shot(file, 93);
    console.log(`${name} ${value}: 다리 ${only.calls}번, 삼각형 ${(only.triangles / 1000).toFixed(1)}k, 점 ${only.points} → ${file}`);
  }
}
process.exit(0);
