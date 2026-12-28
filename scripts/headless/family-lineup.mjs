/**
 * 가족 여덟 명을 세워 놓고 찍는다. 월드를 불러오지 않고 하늘빛만 만들어서 빠르다.
 * 사용법: node scripts/headless/family-lineup.mjs [--clock 0.8,1.12,1.8] [--turn 0,180] [--who grandpa,son] [--clip idle] [--at 초] [--close] [--detail 0|1|2] [--tints 0,1,2] [--behind 해를 마주 보는 역광] [--size 1600x620] [--out /tmp/lineup] [--tier 1]
 */
import { mkdir } from 'node:fs/promises';
import { createEnv, createLoader } from './env.mjs';
import { createStudio } from './studio.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const list = (name, fallback) => option(name, fallback).split(',');
const close = args.includes('--close');
const [width, height] = option('size', close ? '1600x900' : '1600x560').split('x').map(Number);
const out = option('out', '/tmp/lineup');
await mkdir(out, { recursive: true });

const env = await createEnv({ width, height });
const { load } = await createLoader();
const studio = await createStudio(env, load, Number(option('tier', 1)));
const { figureIds } = await load('/src/player/family.ts');
const { loadAvatars } = await load('/src/player/load-avatar.ts');
const started = performance.now();
const maker = await loadAvatars(studio.renderer, studio.assets);
console.log(`캐릭터 불러오기 ${(performance.now() - started).toFixed(0)} ms`);

const who = option('who', 'all') === 'all' ? figureIds : list('who');
const tints = list('tints', '3,4,1,0,2,6,7,5').map(Number);
const clip = option('clip', 'idle');
const seconds = Number(option('at', 1.2));
const once = ['wave', 'throw', 'reach', 'pull', 'push', 'cheer', 'release', 'bow'].includes(clip);
const gap = Number(option('gap', 0.92));
let made = performance.now();
const people = who.map((figure, i) => {
  const avatar = maker.make(figure, tints[(option('who', 'all') === 'all' ? i : figureIds.indexOf(figure)) % 8]);
  avatar.group.position.x = (i - (who.length - 1) / 2) * gap;
  studio.scene.add(avatar.group);
  if (once) avatar.playOnce(clip); else avatar.setBase(clip, Number(option('speed', 0)));
  return avatar;
});
console.log(`${people.length}명 만들기 ${(performance.now() - made).toFixed(0)} ms`);
studio.dress();
const level = option('detail', null);
for (let t = 0; t < seconds; t += 1 / 30) for (const avatar of people) {
  if (level !== null) avatar.lod([3, 10, 25][level]);
  avatar.glad = args.includes('--glad');
  avatar.update(1 / 30);
}

const camera = studio.camera;
const fov = Number(option('fov', 18));
camera.fov = fov;
camera.updateProjectionMatrix();
const views = close ? who.map((_, i) => i) : [null];
for (const clock of list('clock', '1.12').map(Number)) {
  studio.setClock(clock);
  for (const turn of list('turn', '0').map(Number)) {
    for (const avatar of people) avatar.group.rotation.y = Math.PI / 2 + (turn * Math.PI) / 180;
    for (const view of views) {
      // 해는 +x 쪽에 뜬다. 카메라는 바다를 등지고 사람들의 얼굴을 본다.
      const spread = who.length * gap;
      const half = Math.tan((fov * Math.PI) / 360);
      people.forEach((avatar, i) => avatar.group.position.set(0, 0, view === null ? -(i - (who.length - 1) / 2) * gap : (i - view) * -60));
      const target = view === null ? 0.72 : people[view].eyeHeight + 0.02;
      const distance = view === null ? Math.max(spread / 2 / half / camera.aspect, 0.98 / half) : Number(option('span', 0.72)) / 2 / half;
      const lift = Number(option('lift', view === null ? 0.06 : 0.04));
      camera.position.set(args.includes('--behind') ? -distance : distance, target + distance * lift, 0);
      camera.lookAt(0, target, 0);
      studio.render();
      const name = `${option('name', close ? 'close' : 'line')}-${clip}-${clock}-${turn}${view === null ? '' : `-${who[view]}`}`;
      await env.shot(`${out}/${name}.png`);
      if (args.includes('--stats')) console.log(name, studio.stats());
    }
  }
}
process.exit(0);
