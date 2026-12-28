/**
 * 지도 곳곳에서 사방을 둘러보며 그리기 호출과 삼각형이 가장 많은 자리를 찾는다. 작은 화면으로 그리므로 빠르다.
 * 사용법: node scripts/headless/sweep.mjs [--tier 1] [--clock 1.3] [--step 60]   (무대는 WORLD_MAP으로 바꾼다)
 */
import { Vector3 } from 'three';
import { createEnv, createLoader } from './env.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : fallback);
const tier = option('tier', 1);
const step = option('step', 60);
const env = await createEnv({ width: 128, height: 72, url: `http://localhost/virtual-new-years-family/?q=${tier}` });
const { load } = await createLoader();
const { Engine } = await load('/src/core/engine.ts');
const { Assets } = await load('/src/core/assets.ts');
const { qualityFor } = await load('/src/core/quality.ts');
const { World } = await load('/src/world/world.ts');
const engine = new Engine(env.stage, qualityFor(tier, 1));
const assets = new Assets(engine.renderer);
await assets.init();
const world = await World.load(engine, assets);
const { camera, renderer } = engine;
renderer.info.autoReset = false;
world.clock.snap(option('clock', 1.3));

const stops = Object.entries(world.spots).filter(([name]) => !/boat|candle|pier/.test(name)).map(([name, { x, z }]) => [name, x, z]);
const { road } = world.terrain.data;
for (let i = 0; i < road.length; i += Math.round(step / 2)) stops.push([`도로 ${road[i][0].toFixed(0)},${road[i][1].toFixed(0)}`, road[i][0], road[i][1]]);
const rows = [];
const focus = new Vector3();
let time = 10;
for (const [name, x, z] of stops) {
  for (let turn = 0; turn < 8; turn++) {
    const a = (turn * Math.PI) / 4;
    focus.set(x, world.terrain.heightAt(x, z), z);
    camera.position.set(x - Math.cos(a) * 4, 0, z - Math.sin(a) * 4);
    camera.position.y = Math.max(world.terrain.heightAt(camera.position.x, camera.position.z), focus.y - 1) + 2.2;
    camera.lookAt(x + Math.cos(a) * 20, focus.y + 1.6, z + Math.sin(a) * 20);
    let calls = 0, triangles = 0;
    // 밤바다에 비친 모습은 몇 프레임에 한 번 그리므로 많은 쪽을 센다.
    for (let k = 0; k < 2; k++) {
      time += 1 / 30;
      renderer.info.reset();
      world.update(1 / 30, time, camera.position, focus);
      renderer.render(engine.scene, camera);
      calls = Math.max(calls, renderer.info.render.calls);
      triangles = Math.max(triangles, renderer.info.render.triangles);
    }
    rows.push({ name, yaw: turn * 45, calls, triangles });
  }
}
const show = (key) => rows.sort((p, q) => q[key] - p[key]).slice(0, 8).forEach(({ name, yaw, calls, triangles }) => console.log(`   ${name} ${yaw}°: ${calls}번, ${(triangles / 1000).toFixed(0)}k`));
const middle = (key) => rows.map((row) => row[key]).sort((a, b) => a - b)[rows.length >> 1];
console.log(`${process.env.WORLD_MAP ?? 'gwangalli'} 단계 ${tier}, 자리 ${stops.length}곳 × 8방향. 가운데 값: ${middle('calls')}번, ${(middle('triangles') / 1000).toFixed(0)}k`);
console.log('삼각형이 많은 곳');
show('triangles');
console.log('그리기 호출이 많은 곳');
show('calls');
// 그림은 필요 없으므로, 밀려 있는 그리기를 기다리지 않고 끝낸다.
process.stdout.write('', () => process.kill(process.pid, 'SIGKILL'));
