/**
 * 진짜 월드에서 걸어서, 차로 갈 수 있는지 확인한다. 막힌 곳이 있으면 1로 끝난다.
 * 사용법: WORLD_MAP=jeju node scripts/headless/reach.mjs
 */
import { Vector3 } from 'three';
import { createEnv, createLoader } from './env.mjs';

const env = await createEnv({ width: 64, height: 64, url: 'http://localhost/virtual-new-years-family/?q=0' });
const { load } = await createLoader();
const [{ Engine }, { Assets }, { qualityFor }, { World }, { outward }, { Autopilot, laneAt, nearestOnRoad, roadPath }, { CarBody }, { vehicles }] = await Promise.all(
  ['core/engine', 'core/assets', 'core/quality', 'world/world', 'world/indoors/site', 'player/autopilot', 'player/car-physics', 'player/vehicles'].map((path) => load(`/src/${path}.ts`)),
);
const engine = new Engine(env.stage, qualityFor(0, 1));
const assets = new Assets(engine.renderer);
await assets.init();
const world = await World.load(engine, assets);
const land = world.terrain;
const BODY = 0.28;
const problems = [];

/** 점들을 차례로 곧장 따라간다. 부딪히면 밀려나고, 5 cm를 걷는 사이에 0.5 m 넘게 오르내리면 턱에 걸린 것으로 본다. */
function walk(name, points) {
  const p = new Vector3(points[0][0], land.heightAt(...points[0]), points[0][1]);
  for (const [x, z] of points.slice(1)) {
    for (let n = 0; Math.hypot(x - p.x, z - p.z) > 0.4; n++) {
      if (n > 4000) return void problems.push(`${name}: ${p.x.toFixed(1)}, ${p.z.toFixed(1)}에서 막힌다`);
      const d = Math.hypot(x - p.x, z - p.z), before = p.y;
      p.x += ((x - p.x) / d) * 0.05;
      p.z += ((z - p.z) / d) * 0.05;
      land.resolve(p, BODY);
      p.y = land.heightAt(p.x, p.z);
      if (Math.abs(p.y - before) > 0.5) return void problems.push(`${name}: ${p.x.toFixed(1)}, ${p.z.toFixed(1)}에 ${(p.y - before).toFixed(1)} m 턱이 있다`);
    }
  }
  console.log(`${name}: 갈 수 있다 (높이 ${p.y.toFixed(1)} m)`);
}
const pushed = (at, radius) => { const q = at.clone(); land.resolve(q, radius); return Math.hypot(q.x - at.x, q.z - at.z) > 0.05; };

if (process.env.WORLD_MAP === 'jeju') {
  const { BEACON } = await import('../assets/jeju/coast.mjs');
  const [c, s] = [Math.cos(BEACON.heading), Math.sin(BEACON.heading)], beacon = (x, z) => [BEACON.x + x * c + z * s, BEACON.z - x * s + z * c];
  walk('일출봉 꼭대기', [[150, -243], ...land.data.trail.filter((_, i) => i % 4 === 0).map(([x, z]) => [x, z]), [238, -235], [239, -242]]);
  walk('연대 위', [beacon(0, 14), beacon(0, 5), beacon(0, 2), beacon(2, -2), beacon(0, 2), beacon(0, 14)]);
  walk('성산포 부두', [[122, -394], [140, -400], [140, -412], [140, -450]]);
  walk('초가마을', [[88, 40], [70, 40], [66.5, 47.5], [60, 47.5], [36, 48], [24, 48]]);
  walk('섭지코지 등대', [[352, 290], [370, 297], [390, 298]]);
}
for (const room of world.rooms.sites) {
  if (room.house === undefined) continue;
  const [from, to] = [3.2, 0.6].map((d) => outward(room, room.door.x, d)), p = new Vector3(from.x, 0, from.z);
  for (let n = 0; n < 200 && Math.hypot(to.x - p.x, to.z - p.z) > 0.35; n++) {
    p.add(new Vector3(to.x - p.x, 0, to.z - p.z).setLength(0.05));
    land.resolve(p, BODY);
  }
  if (Math.hypot(to.x - p.x, to.z - p.z) > 0.36) problems.push(`${room.name}(${room.x.toFixed(0)}, ${room.z.toFixed(0)})의 문 앞이 막혀 있다`);
}
for (const [name, at] of Object.entries(world.spots)) if (!/boat|candle|telescope|lighthouse|bell|sculpture|foodtruck|swing/.test(name) && pushed(at, 0.4)) problems.push(`${name} 자리에 장애물이 있다`);
for (const { root } of world.bikes) if (pushed(root.position, 0.4)) problems.push(`${root.position.x.toFixed(0)}, ${root.position.z.toFixed(0)}의 자전거에 장애물이 겹친다`);
world.pouches.forEach((at, i) => pushed(at, 0.3) && problems.push(`복주머니 ${i + 1}에 장애물이 겹친다`));

// 버스로 한 바퀴
const place = { x: 0, z: 0, heading: 0 }, bus = new CarBody(land, vehicles.find(({ model }) => model === 'bus')), pilot = new Autopilot(), seen = new Set();
laneAt(20, 1, place);
bus.place(place.x, place.z, place.heading);
pilot.start(place.x, place.z, place.heading);
let stopped = 0;
for (let t = 0; t < 420; t += 1 / 60) {
  bus.drive(1 / 60, pilot.steer(bus.position.x, bus.position.z, bus.heading, bus.speed));
  seen.add(nearestOnRoad(bus.position.x, bus.position.z) >> 3);
  if (t > 6 && Math.abs(bus.speed) < 0.6) stopped += 1 / 60;
}
const whole = Math.ceil(roadPath.length / 16);
console.log(`버스: 길 ${whole}칸 가운데 ${seen.size}칸을 지났고, ${stopped.toFixed(1)}초 멈춰 있었다`);
if (seen.size < whole * 0.98 || stopped > 3) problems.push('버스가 길을 한 바퀴 돌지 못한다');
for (const problem of problems) console.log(`확인: ${problem}`);
console.log(problems.length ? `${problems.length}곳이 막혀 있다` : '모두 갈 수 있다');
process.stdout.write('', () => process.exit(problems.length ? 1 : 0));
