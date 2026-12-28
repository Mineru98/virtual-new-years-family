/** 가족이 함께하는 자세를 찍는다: 손잡기, 앉기, 인사, 물건 들기. 사용법: node scripts/headless/family-scenes.mjs [이름,…] [--clock 1.8] [--out /tmp/scenes] */
import { mkdir } from 'node:fs/promises';
import { BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { createEnv, createLoader } from './env.mjs';
import { createStudio } from './studio.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const out = option('out', '/tmp/scenes');
await mkdir(out, { recursive: true });
const [width, height] = option('size', '900x520').split('x').map(Number);
const env = await createEnv({ width, height });
const { load } = await createLoader();
const studio = await createStudio(env, load, 1);
const { loadAvatars } = await load('/src/player/load-avatar.ts');
const { joinHands } = await load('/src/player/avatar.ts');
const maker = await loadAvatars(studio.renderer, studio.assets);
studio.setClock(Number(option('clock', 1.8)));

const box = (w, h, d, x, y, z, color = '#8a6a4c') => { const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ color })); mesh.position.set(x, y, z); mesh.layers.set(1); return mesh; };
const point = new Vector3();
/** 장면마다 사람들을 세우고, 매 프레임 할 일을 돌려준다. [모습, 색, x, z, 방향] */
const scenes = {
  walk(put) {
    const line = [['dad', 1], ['son', 2], ['mom', 0], ['daughter', 5], ['grandma', 4], ['grandpa', 3]].map(([figure, tint], i) => put(figure, tint, (i - 2.5) * 0.74, 0, 0));
    line.forEach((avatar) => avatar.setBase('walk', 1.3));
    return () => line.slice(1).forEach((avatar, i) => { joinHands(line[i], avatar, point); line[i].holdHand('left', point); avatar.holdHand('right', point); });
  },
  raise(put) {
    const line = [['grandma', 4], ['grandpa', 3], ['dad', 1], ['uncle', 2], ['aunt', 6]].map(([figure, tint], i) => put(figure, tint, (i - 2) * 1.1, 0, 0));
    line[0].playOnce('wave'); line[1].playOnce('cheer'); line[2].playOnce('cheer'); line[3].playOnce('wave');
    return () => { line[4].reachLocal('left', 0.34, 1.32, 0.2); line[4].reachLocal('right', 0.34, 1.32, 0.2); };
  },
  sit(put) {
    const seat = 0.44;
    studio.scene.add(box(4.6, 0.06, 0.42, 0, seat - 0.03, -0.02), box(4.6, 0.38, 0.05, 0, seat + 0.16, -0.27));
    const line = [['uncle', 2], ['grandpa', 3], ['daughter', 5], ['grandma', 4], ['dad', 1], ['son', 7]].map(([figure, tint], i) => put(figure, tint, (i - 2.5) * 0.74, 0, 0));
    line.forEach((avatar) => { avatar.setBase('sit'); avatar.group.position.y = seat - avatar.seatHeight; avatar.shadow.visible = false; });
    return () => {};
  },
  floor(put) {
    studio.scene.add(box(3.6, 0.02, 2.4, 0, 0.01, 0, '#b9945a'));
    return ((line) => { line.forEach((avatar) => { avatar.setBase('sit-floor'); avatar.group.position.y = 0.02 - avatar.seatHeight; }); return () => line[1].reachLocal('right', 0.2, 1.0, 0.4); })([['grandma', 4, -1.1, 0.2, 1.2], ['mom', 0, -0.5, -0.6, 0.4], ['son', 7, 0.35, -0.65, -0.3], ['dad', 1, 1.1, 0, -1.2]].map((row) => put(...row)));
  },
  bow(put) {
    const line = [['son', 7, -0.6, 1.1, Math.PI], ['daughter', 5, 0.3, 1.1, Math.PI], ['grandpa', 3, -0.5, -0.7, 0], ['grandma', 4, 0.4, -0.7, 0]].map((row) => put(...row));
    line[0].playOnce('bow'); line[1].playOnce('bow');
    line[2].setBase('sit-floor'); line[3].setBase('sit-floor');
    return () => {};
  },
  hold(put) {
    const line = [['dad', 1], ['mom', 0], ['son', 7], ['daughter', 5]].map(([figure, tint], i) => put(figure, tint, (i - 1.5) * 1.05, 0, 0));
    line.forEach((avatar) => { const wand = new Mesh(new CylinderGeometry(0.008, 0.008, 0.5).translate(0, 0.25, 0), new MeshStandardMaterial({ color: '#d8c7a0' })); avatar.wand = wand; avatar.attach(wand, 'right'); wand.layers.set(1); });
    return (time) => line.forEach((avatar, i) => { if (i % 2) { avatar.reachLocal('left', 0.15, 0.83, 0.36); avatar.reachLocal('right', 0.08, 1.05, 0.28); } else { avatar.reachLocal('right', 0.3, 1.3, 0.3); avatar.pointForward(avatar.wand, 0.9); } });
  },
};
const cameras = { walk: [0.35, 0.12, 5.4], raise: [0, 0.05, 6.6], sit: [-0.5, 0.16, 5.4], floor: [-0.35, 0.3, 4.6], bow: [0.9, 0.22, 4.6], hold: [0.35, 0.08, 5] };
const names = args[0] && !args[0].startsWith('--') ? args[0].split(',') : Object.keys(scenes);
for (const name of names) {
  const before = new Set(studio.scene.children);
  const people = [];
  const act = scenes[name]((figure, tint, x, z, heading) => { const avatar = maker.make(figure, tint); avatar.group.position.set(-z, 0, x).applyAxisAngle(new Vector3(0, 1, 0), 0); avatar.group.rotation.y = heading + Math.PI / 2; avatar.group.position.set(z, 0, -x); studio.scene.add(avatar.group); people.push(avatar); return avatar; });
  for (const node of studio.scene.children) if (!before.has(node) && node.isMesh) { node.position.set(node.position.z, node.position.y, -node.position.x); node.rotation.y = Math.PI / 2; }
  studio.dress();
  const seconds = Number(option('at', name === 'bow' ? 2.2 : 1));
  for (let t = 0; t < seconds; t += 1 / 30) { studio.scene.updateMatrixWorld(); act(t); for (const avatar of people) { avatar.lod(3); avatar.update(1 / 30); } }
  const [yaw, pitch, distance] = cameras[name];
  studio.camera.fov = 26;
  studio.camera.updateProjectionMatrix();
  studio.camera.position.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.sin(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(new Vector3(0, 0.65, 0));
  studio.camera.lookAt(0, 0.62, 0);
  studio.render();
  await env.shot(`${out}/${name}.png`);
  for (const avatar of people) avatar.dispose();
  for (const node of [...studio.scene.children]) if (!before.has(node)) studio.scene.remove(node);
}
process.exit(0);
