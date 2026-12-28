/**
 * 광안리의 산책로와 어항, 이기대 산책로를 게임의 하늘과 바다, 빛 속에서 본다. 월드 전체를 부르지 않아서 빠르다.
 * 사용법: node scripts/assets/shore/look.mjs 결과폴더 "이름:눈x,y,z>대상x,y,z[@시계];..." [--tier 0|1|2] [--clock 1.12,-1.45] [--size 960x540] [--who x,z,방향,x,z,방향] [--parts] [--bare]
 *   y는 땅에서 잰 높이이고, "s,d" 앞에 ~를 붙이면 산책로 좌표(~s,y,d)이다. ROOT 환경 변수로 다른 폴더의 소스를 쓸 수 있다.
 */
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { at } from './path.mjs';

const root = process.env.ROOT ?? path.resolve(import.meta.dirname, '../../..');
const { createEnv, createLoader } = await import(`${root}/scripts/headless/env.mjs`);
const args = process.argv.slice(2), [out, viewText] = args;
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const [W, H] = opt('size', '960x540').split('x').map(Number), tier = Number(opt('tier', 1)), bare = args.includes('--bare');
const clocks = opt('clock', '1.12').split(',').map(Number);
await mkdir(out, { recursive: true });

const env = await createEnv({ width: W, height: H, url: `http://localhost/virtual-new-years/?q=${tier}`, publicDir: path.join(root, 'public') });
const { load } = await createLoader();
const mod = async (name) => load(`/src/${name}.ts`);
const { Engine } = await mod('core/engine');
const { Assets } = await mod('core/assets');
const { qualityFor } = await mod('core/quality');
const { Atmosphere } = await mod('world/atmosphere');
const { Land } = await mod('world/land');
const { light, LAMPS } = await mod('world/light');
const { Ground, groundUniforms } = await mod('world/ground');
const { Ocean } = await mod('world/ocean');
const { createSky } = await mod('world/sky');
const { createRoad } = await mod('world/road');
const { Woods } = await mod('world/plants');
const Grass = (await mod('world/grass').catch(() => null))?.Grass ?? (await mod('world/plants')).Grass;
const { LazyView } = await mod('world/scatter');
const { Dresser, Models } = await mod('world/models');
const { lightStandard, setLeafAtlas } = await mod('world/materials');
const { DynamicShadows } = await mod('world/shadows');
const { createLampPools, levelOf, Village } = await mod('world/structures');
const { dataTexture, loadGround, loadNoise, loadWaves } = await mod('world/textures');
const { mapFolder, spots } = await mod('world/layout');
const { AnimationMixer, Group, BoxGeometry, Color, CylinderGeometry, Mesh, MeshBasicMaterial, Vector3 } = await import('three');

const quality = qualityFor(tier, 1), engine = new Engine(env.stage, quality), { scene, camera, renderer } = engine;
const assets = new Assets(renderer);
const picture = async (file, options) => dataTexture(await assets.pixels(file), options);
const dresser = new Dresser(quality.shadow > 0, quality.antialias), models = new Models(assets, dresser);
const [land, table, ground, noise, waves, leaf, data] = await Promise.all([
  Land.load(assets), assets.buffer('world/atmosphere.bin'), loadGround(assets, 512, 4), loadNoise(assets), loadWaves(assets, 4), picture('textures/leaf.webp', { mipmaps: true, srgb: true, anisotropy: 4 }),
  assets.json(`${mapFolder}/village.json`),
  models.load(['nature', 'shore', 'shore-coast', 'shore-far', 'foodtruck', 'bench', 'sculpture', 'telescope', 'swing', 'bell', 'lighthouse', 'boat', 'letter-box', 'campfire-pot', 'car-low']),
]);
groundUniforms.uGroundColor.value = ground.color; groundUniforms.uGroundNormal.value = ground.normal;
light.uNoise.value = noise; light.uLand.value = land.landTexture; light.uExtra.value = land.extraTexture;
setLeafAtlas(leaf);
for (const p of data.platforms ?? []) land.addPlatform({ ...p, y: levelOf(land, p) });
land.data.pines.push(...(data.pines ?? []));
const clock = new Atmosphere(renderer, table, quality.sky);
const shadows = quality.shadow > 0 ? new DynamicShadows(renderer, scene, quality.shadow, 2) : null;
const terrain = new Ground(land, quality.terrain, !!shadows), ocean = new Ocean(land, waves, tier), woods = new Woods(land, models, quality, null), grass = Grass ? new Grass(models, land, quality.grass) : { group: new Group(), update() {} };
const village = new Village(land, models, data);
scene.add(terrain.group, createRoad(land, !!shadows), ocean.mesh, createSky(clock, () => engine.pointScale, 1), woods.group, grass.group, village.group, createLampPools(land, village.lamps));
if (!bare) for (const [name, spot, offset] of [['foodtruck', 'foodtruck', 2.6], ['sculpture', 'sculpture'], ['telescope', 'telescope'], ['swing', 'swing'], ['bell', 'bell', 5.6], ['lighthouse', 'lighthouse', 3.6], ['bench', 'benchNorth'], ['bench', 'benchSouth'], ['bench', 'benchHill'], ['letter-box', 'mailbox'], ['campfire-pot', 'campfire'], ['boat', 'boatA'], ['boat', 'boatB'], ['car-low', 'car']]) {
  const o = models.make(name, offset ? { offset } : {});
  if (!o) continue;
  const s = spots[spot];
  o.position.set(s.x, spot.startsWith('boat') ? 0 : land.heightAt(s.x, s.z), s.z); o.rotation.y = s.heading; o.traverse((n) => { if (n.isMesh) n.layers.enable(2); }); scene.add(o);
}
const who = opt('who', '');
if (who) {
  const list = who.split(',').map(Number);
  for (let i = 0; i < list.length; i += 3) {
    const g = await new Assets(renderer).model(`character-${(i / 3) % 2 ? 'b' : 'a'}.glb`), body = g.scene, mixer = new AnimationMixer(body);
    mixer.clipAction(g.animations.find((c) => c.name === 'idle') ?? g.animations[0]).play(); mixer.update(0.4 + i);
    body.position.set(list[i], land.heightAt(list[i], list[i + 1]), list[i + 1]); body.rotation.y = list[i + 2];
    body.traverse((n) => { if (n.isMesh) { n.frustumCulled = false; n.layers.enable(2); lightStandard(n.material, !!shadows); } });
    scene.add(body);
  }
}
if (args.includes('--colliders')) {
  const red = new MeshBasicMaterial({ color: '#ff3355', wireframe: true }), blue = new MeshBasicMaterial({ color: '#33aaff', wireframe: true });
  for (const c of data.colliders ?? []) { const m = new Mesh(c.type === 'box' ? new BoxGeometry(c.half[0] * 2, 1.2, c.half[1] * 2) : new CylinderGeometry(c.r, c.r, 1.2, 8), red); m.position.set(c.x, land.heightAt(c.x, c.z) + 0.6, c.z); m.rotation.y = c.angle ?? 0; scene.add(m); }
  for (const p of data.platforms ?? []) { const m = new Mesh(new BoxGeometry(p.half[0] * 2, 0.02, p.half[1] * 2), blue); m.position.set(p.x, levelOf(land, p) + 0.02, p.z); m.rotation.y = p.angle; scene.add(m); }
}
// 가까운 불빛 고르기(world.ts와 같은 식)
const lamps = village.lamps.map((l) => ({ ...l, score: 0 })), paint = new Color();
function chooseLamps(focus) {
  for (const l of lamps) { const d = Math.max(0, l.at.distanceTo(focus) - l.radius * 0.3); l.score = l.power / (d * d + 6); }
  const best = [...lamps].sort((a, b) => b.score - a.score).slice(0, LAMPS);
  for (let i = 0; i < LAMPS; i++) {
    const l = best[i], power = l ? l.power * 1.15 * light.uNight.value : 0;
    light.uLampColor.value[i].copy(l ? paint.setRGB(l.color[0] * power, l.color[1] * power, l.color[2] * power) : paint.setRGB(0, 0, 0));
    if (l) light.uLampAt.value[i].set(l.at.x, l.at.y, l.at.z, l.radius);
  }
}
const parse = (text) => {
  const along = text.startsWith('~'), v = text.replace('~', '').split(',').map(Number);
  if (!along) return v;
  const p = at(v[0], v[2]);
  return [p.x, v[1], p.z];
};
const view = new LazyView(), focus = new Vector3(), ahead = new Vector3(), files = [];
let time = 40;
for (const one of viewText.split(';')) {
  const [, name, from, to, own] = one.trim().match(/^(\S+?):(\S+?)>([^@]+?)(?:@(\S+))?$/);
  const a = parse(from), b = parse(to);
  for (const value of own ? own.split(',').map(Number) : clocks) {
    clock.snap(value);
    camera.position.set(a[0], Math.max(land.heightAt(a[0], a[2]), 0) + a[1], a[2]);
    const target = new Vector3(b[0], Math.max(land.heightAt(b[0], b[2]), 0) + b[1], b[2]);
    camera.lookAt(target);
    camera.fov = Number(opt('fov', W < H ? 58 : 42)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    camera.getWorldDirection(ahead);
    focus.copy(camera.position).addScaledVector(ahead, 5); focus.y = land.heightAt(focus.x, focus.z);
    renderer.info.autoReset = false;
    time += 1 / 30; light.uTime.value = time;
    clock.update(1 / 30, time);
    terrain.update(camera, camera.position); ocean.update(camera.position, camera);
    view.update(camera); grass.update(view, camera.position, ahead); woods.update(view, camera.position); village.update(camera.position); chooseLamps(focus);
    renderer.info.reset();
    shadows?.update(focus);
    const shadowInfo = [renderer.info.render.calls, renderer.info.render.triangles];
    renderer.info.reset();
    renderer.render(scene, camera);
    const file = `${out}/${name}${clocks.length > 1 || own ? `@${value}` : ''}.jpg`;
    await env.shot(file, 92); files.push(file);
    // 내 것만 다시 센다.
    const all = { ...renderer.info.render };
    const shown = scene.children.map((o) => o.visible);
    scene.children.forEach((o) => { o.visible = o === village.group; });
    renderer.info.reset(); renderer.render(scene, camera);
    const mine = { ...renderer.info.render };
    scene.children.forEach((o, i) => { o.visible = shown[i]; });
    console.log(`${name} ${value}: 전체 ${all.calls}번 ${(all.triangles / 1000).toFixed(0)}k, 산책로 ${mine.calls}번 ${(mine.triangles / 1000).toFixed(1)}k, 그림자 ${shadowInfo[0]}번 ${(shadowInfo[1] / 1000).toFixed(1)}k`);
    if (args.includes('--parts')) {
      const rows = [];
      village.group.traverseVisible((n) => { if (n.isMesh) rows.push([Math.round(((n.geometry.index?.count ?? n.geometry.attributes.position.count) / 3) * (n.isInstancedMesh ? n.count : 1)), n.material.name, n.name || n.parent.name]); });
      for (const r of rows.sort((x, y) => y[0] - x[0]).slice(0, 40)) console.log('   ', ...r);
    }
  }
}
const sheet = opt('sheet');
if (sheet) {
  const columns = Number(opt('columns', 2)), k = Number(opt('scale', 1)), w = Math.round(W * k), h = Math.round(H * k);
  const cells = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(w, h).toBuffer(), left: (i % columns) * w, top: Math.floor(i / columns) * h })));
  await sharp({ create: { width: w * Math.min(columns, files.length), height: h * Math.ceil(files.length / columns), channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 90 }).toFile(sheet);
}
process.exit(0);
