/**
 * 진짜 월드에 여덟 식구를 세워 찍고, 여덟 명이 더하는 그리기 호출과 삼각형(그림자 지도까지)을 잰다.
 * 사용법: node scripts/headless/family-world.mjs [--tier 1] [--out /tmp/family-world]
 */
import { mkdir } from 'node:fs/promises';
import { Vector3 } from 'three';
import { createEnv, createLoader } from './env.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const out = option('out', '/tmp/family-world');
const tier = Number(option('tier', 1));
await mkdir(out, { recursive: true });
const env = await createEnv({ width: 960, height: 540, url: `http://localhost/?q=${tier}` });
const { load } = await createLoader();
const { Engine } = await load('/src/core/engine.ts');
const { Assets } = await load('/src/core/assets.ts');
const { qualityFor } = await load('/src/core/quality.ts');
const { World } = await load('/src/world/world.ts');
const { loadAvatars } = await load('/src/player/load-avatar.ts');
const { joinHands } = await load('/src/player/avatar.ts');
const { figureIds } = await load('/src/player/family.ts');
const engine = new Engine(env.stage, qualityFor(tier, 1));
const assets = new Assets(engine.renderer);
await assets.init();
const world = await World.load(engine, assets);
const maker = await loadAvatars(engine.renderer, assets);
const spot = world.spots.spawn ?? world.spots.view;
const { camera, scene } = engine;
camera.fov = 42; camera.updateProjectionMatrix();
const count = () => { const { info } = engine.renderer; return { calls: info.render.calls, tris: info.render.triangles }; };
const people = figureIds.map((f, i) => maker.make(f, [3, 4, 1, 0, 2, 6, 7, 5][i]));
const place = (list) => people.forEach((a, i) => { const [x, z, h] = list(i); a.group.position.set(spot.x + x, world.terrain.heightAt(spot.x + x, spot.z + z), spot.z + z); a.group.rotation.y = h; });
const run = async (name, clock, list, cam, clip, extra = () => {}) => {
  place(list);
  world.clock.snap(clock);
  camera.position.set(spot.x + cam[0], world.terrain.heightAt(spot.x + cam[0], spot.z + cam[1]) + cam[2], spot.z + cam[1]);
  camera.lookAt(spot.x + cam[3], world.terrain.heightAt(spot.x + cam[3], spot.z + cam[4]) + cam[5], spot.z + cam[4]);
  people.forEach((a) => a.setBase(clip, clip === 'walk' ? 1.3 : 0));
  const focus = new Vector3(spot.x, world.terrain.heightAt(spot.x, spot.z), spot.z);
  for (let t = 0; t < 1.2; t += 1 / 20) { scene.updateMatrixWorld(); extra(); for (const a of people) { a.lod(a.group.position.distanceTo(camera.position)); a.update(1 / 20); } }
  const measure = (on) => { people.forEach((a) => (on ? scene.add(a.group) : scene.remove(a.group))); engine.renderer.info.autoReset = false; for (let i = 0; i < 4; i++) { engine.renderer.info.reset(); world.update(1 / 30, 1 + i / 30, focus, camera); engine.renderer.render(scene, camera); } return count(); };
  measure(true);
  const without = measure(false), withAll = measure(true);
  console.log(name, '사람 없이', without, '여덟 명', withAll, '차이', withAll.calls - without.calls, withAll.tris - without.tris);
  await env.shot(`${out}/${name}.png`);
};
for (const a of people) scene.add(a.group);
const point = new Vector3();
const hands = () => people.slice(1).forEach((a, i) => { joinHands(people[i], a, point); people[i].holdHand('left', point); a.holdHand('right', point); });
// 3 m부터 12 m까지 한 명씩 늘어선 모습. 목표는 삼각형 6만 개와 호출 24번 안쪽이다.
await run('morning', 1.7, (i) => [(i % 2 ? 0.75 : -0.75) - 0.06 * i, 4.6 - i * 1.3, 0.25], [0.6, 7.6, 1.5, -0.3, 0, 0.75], 'idle');
await run('evening', -1.75, (i) => [0, (i - 3.5) * -0.78, Math.PI / 2], [6.6, 0.5, 1.35, 0, 0, 0.8], 'walk', hands);
people.forEach((a) => (a.holding = null));
await run('sunrise', 1.12, (i) => [0, (i - 3.5) * -0.85, Math.PI / 2], [-5.6, 1.2, 1.6, 3, -0.3, 1.1], 'cheer');
process.exit(0);
