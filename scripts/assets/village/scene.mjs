/**
 * 지형 위에 마을과 구조물을 올려 실제 배치를 확인한다. 게임의 무늬 셰이더를 그대로 빌려 쓴다.
 * 사용법: node scripts/assets/village/scene.mjs 결과.png "눈x,y,z>대상x,y,z;..." [--size 1200x700] [--fov 45] [--noon] [--split 폴더] [--one 이름] [--who x,z]
 *   눈과 대상의 y는 지형에서의 높이이다. --one은 모델 하나만 원점에 놓고 본다(이때 y는 절대 높이).
 */
import { createEnv } from '../../headless/env.mjs';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { loadTerrain } from './terrain.mjs';
const root = path.resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2), [output, viewText] = args;
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const [W, H] = opt('size', '1200x700').split('x').map(Number), noon = args.includes('--noon'), one = opt('one');
const env = await createEnv({ width: W, height: H });
const T = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const renderer = new T.WebGLRenderer({ canvas: env.stage, context: env.gl, antialias: true });
renderer.setSize(W, H, false);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const loader = new GLTFLoader().setKTX2Loader(new KTX2Loader().detectSupport(renderer)).setMeshoptDecoder(MeshoptDecoder);
const load = (file) => loader.loadAsync(`file://${file}`);

const source = readFileSync(`${root}/src/world/materials.ts`, 'utf8').match(/const patternChunk = \/\* glsl \*\/ `([\s\S]*?)`;/)?.[1];
const pixels = await sharp(`${root}/public/textures/noise.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const noiseMap = new T.DataTexture(new Uint8Array(pixels.data), pixels.info.width, pixels.info.height);
Object.assign(noiseMap, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, needsUpdate: true });
const kit = new T.MeshStandardMaterial({ vertexColors: true });
kit.onBeforeCompile = (s) => {
  s.uniforms.uNoise = { value: noiseMap };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _surf; varying vec4 vSurf; varying vec3 vObj, vObjN, vAt;').replace('#include <begin_vertex>', `#include <begin_vertex>
  vSurf = _surf; vObjN = normal;
  vec3 size = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vObj = position * size; vAt = (modelMatrix * vec4(position, 1.0)).xyz;`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec4 vSurf; varying vec3 vObj, vObjN, vAt; float kitRough, kitHeight;\n${source}`)
    .replace('#include <color_fragment>', 'vec3 kitColor = vColor.rgb * vColor.rgb; float kitCavity; kitRough = vSurf.x; applyPattern(int(vSurf.w * 255.0 + 0.5), vObj, vObjN, kitColor, kitRough, kitHeight, kitCavity); diffuseColor.rgb = kitColor; float kitAO = vColor.a * kitCavity;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kitRough;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
    .replace('#include <normal_fragment_maps>', 'if (vSurf.w > 0.002) { vec3 wn = inverseTransformDirection(normal, viewMatrix); normal = normalize((viewMatrix * vec4(bumped(wn, vAt, kitHeight), 0.0)).xyz); }')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z * 2.4;')
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= kitAO; reflectedLight.directDiffuse *= mix(1.0, kitAO, 0.35); reflectedLight.indirectSpecular *= kitAO;');
};
const scene = new T.Scene();
const dress = (o) => { o.traverse((m) => { if (m.isMesh && m.geometry.attributes._surf) { m.material = kit; m.castShadow = m.receiveShadow = true; } }); return o; };

const terrain = await loadTerrain(root), heightAt = one ? () => 0 : terrain.heightAt;
const views = viewText.split(';').map((v) => v.split('>').map((p) => p.split(',').map(Number)));
const split = opt('split');
const nodes = {};
for (const file of ['village', 'coast']) {
  if (split && one) continue;
  const f = `${root}/public/models/${file}.glb`;
  if (existsSync(f)) for (const n of (await load(f)).scene.children) nodes[n.name] = dress(n);
}
if (split && one) nodes[one] = dress((await load(path.resolve(split, `${one}.glb`))).scene);
const data = existsSync(`${root}/public/world/village/village.json`) ? JSON.parse(readFileSync(`${root}/public/world/village/village.json`, 'utf8')) : null;
const put = (type, x, y, z, ry = 0, s = 1) => { if (!nodes[type]) return; const g = new T.Group(); g.add(nodes[type].clone()); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s); scene.add(g); return g; };

if (one) {
  put(one, 0, 0, 0);
  const g = new T.Mesh(new T.CircleGeometry(200, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#6f6257', roughness: 1 })); g.receiveShadow = true; scene.add(g);
} else {
  const cx = views.reduce((s, v) => s + v[1][0], 0) / views.length, cz = views.reduce((s, v) => s + v[1][2], 0) / views.length, R = Number(opt('area', 130));
  const geometry = new T.PlaneGeometry(R * 2, R * 2, R * 2, R * 2).rotateX(-Math.PI / 2), p = geometry.attributes.position, color = [];
  const ox = Math.round(cx), oz = Math.round(cz);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + ox, z = p.getZ(i) + oz, y = heightAt(x, z); p.setXYZ(i, x, y, z); const k = 0.85 + 0.3 * Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5 % 1); color.push(...(y > 2.35 && y < 2.55 && x > 60 ? [0.3, 0.29, 0.27] : x > 112 && z > -160 && z < 100 ? [0.42, 0.34, 0.24] : [0.2, 0.17, 0.1]).map((v) => v * k)); }
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3)); geometry.computeVertexNormals();
  const land = new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); land.receiveShadow = true; land.castShadow = true; scene.add(land);
  const sea = new T.Mesh(new T.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#1c3a48', roughness: 0.18, metalness: 0.2 })); scene.add(sea);
  const strip = [], index = [];
  terrain.road.forEach(([x, z, y, tilt], i) => { const a = terrain.road.at(i - 1), b = terrain.road[(i + 1) % terrain.road.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; for (const o of [-3.6, 3.6]) strip.push(x - tz * o, y + o * tilt + 0.01, z + tx * o); const n = terrain.road.length, j = (i + 1) % n; index.push(i * 2, i * 2 + 1, j * 2, i * 2 + 1, j * 2 + 1, j * 2); });
  const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(strip, 3)); rg.setIndex(index); rg.computeVertexNormals();
  const road = new T.Mesh(rg, new T.MeshStandardMaterial({ color: '#3b3b3e', roughness: 0.85, side: T.DoubleSide })); road.receiveShadow = true; scene.add(road);
  for (const name of ['pier', 'breakwater', 'seawall', 'slipway', 'bridge']) if (nodes[name]) scene.add(nodes[name]);
  for (const b of data?.buildings ?? []) put(b.type, b.x, heightAt(b.x, b.z), b.z, b.heading, b.scale);
  for (const b of data?.items ?? []) put(b.type, b.x, b.y ?? heightAt(b.x, b.z), b.z, b.heading);
  if (nodes.tetrapod && data) for (const [x, y, z, rx, ry, rz, s] of data.tetrapods) { const g = nodes.tetrapod.clone(); const h = new T.Group(); h.add(g); h.position.set(x, y, z); h.rotation.set(rx, ry, rz); h.scale.setScalar(s); scene.add(h); }
  const wires = [];
  for (const [i, j] of data?.wires ?? []) for (const key of Object.keys(data.wirePoints)) { const ends = [i, j].map((k) => { const pole = data.items[k], [x, y, z] = data.wirePoints[key], c = Math.cos(pole.heading), s = Math.sin(pole.heading); return new T.Vector3(pole.x + x * c + z * s, heightAt(pole.x, pole.z) + y, pole.z - x * s + z * c); }); for (let k = 0; k < 12; k++) for (const t of [k / 12, (k + 1) / 12]) { const q = ends[0].clone().lerp(ends[1], t); q.y -= 4 * t * (1 - t) * 0.8; wires.push(q); } }
  if (wires.length) scene.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(wires), new T.LineBasicMaterial({ color: '#17181a' })));
  if (args.includes('--colliders')) for (const c of data.colliders) { const m = new T.Mesh(c.type === 'box' ? new T.BoxGeometry(c.half[0] * 2, 1.2, c.half[1] * 2) : new T.CylinderGeometry(c.r, c.r, 1.2, 8), new T.MeshBasicMaterial({ color: '#ff3355', wireframe: true })); m.position.set(c.x, Math.max(0.5, heightAt(c.x, c.z)) + 0.8, c.z); m.rotation.y = c.angle ?? 0; scene.add(m); }
}
const who = opt('who');
if (who) for (const [k, name] of ['a', 'b'].entries()) {
  const [x, z, y = 0] = who.split(',').map(Number), g = await load(`${root}/public/models/character-${name}.glb`);
  g.scene.position.set(x + k * 0.8, heightAt(x + k * 0.8, z) + y, z); g.scene.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; } });
  const mixer = new T.AnimationMixer(g.scene); mixer.clipAction(g.animations.find((c) => c.name === 'idle')).play(); mixer.setTime(0.5); scene.add(g.scene);
}

const [saz, sel] = opt('sun', noon ? '60,45' : '70,7').split(',').map((v) => (Number(v) * Math.PI) / 180);
const sun = new T.DirectionalLight(noon ? '#fff0dc' : '#ff9a55', noon ? 3 : 3.6), hemi = new T.HemisphereLight(noon ? '#cfe0ff' : '#8a98d8', '#8a7464', noon ? 1.3 : 1.3);
scene.add(sun, sun.target, hemi);
const sky = new T.Mesh(new T.SphereGeometry(1500, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { s: { value: new T.Vector3(Math.sin(saz) * Math.cos(sel), Math.sin(sel), Math.cos(saz) * Math.cos(sel)) } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} ', fragmentShader: `uniform vec3 s; varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(${noon ? '0.62,0.72,0.86' : '0.95,0.52,0.32'}), vec3(${noon ? '0.24,0.44,0.8' : '0.17,0.22,0.45'}), smoothstep(-0.02, 0.45, n.y)); c += vec3(1.0,0.55,0.25) * pow(max(dot(n, s), 0.0), 40.0); gl_FragColor = vec4(c,1.0);} ` }));
const pmrem = new T.PMREMGenerator(renderer), dome = new T.Scene(); dome.add(sky.clone()); scene.environment = pmrem.fromScene(dome, 0.02, 1, 3000).texture; scene.environmentIntensity = 0.45; scene.add(sky);
const camera = new T.PerspectiveCamera(Number(opt('fov', 45)), W / H, 0.1, 4000);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05;
const shots = [];
for (const [eye, target] of views) {
  camera.position.set(eye[0], Math.max(0, heightAt(eye[0], eye[2])) + eye[1], eye[2]);
  const at = new T.Vector3(target[0], Math.max(0, heightAt(target[0], target[2])) + target[1], target[2]), reach = Math.min(90, camera.position.distanceTo(at) * 1.1 + 6);
  camera.lookAt(at);
  sun.position.copy(at).addScaledVector(new T.Vector3(Math.sin(saz) * Math.cos(sel), Math.sin(sel), Math.cos(saz) * Math.cos(sel)), 200); sun.target.position.copy(at);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 420 }); sun.shadow.camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const file = `/tmp/scene-${process.pid}-${shots.length}.png`; await env.shot(file); shots.push(file);
}
const columns = Math.ceil(Math.sqrt(shots.length)), rows = Math.ceil(shots.length / columns);
await sharp({ create: { width: W * columns, height: H * rows, channels: 3, background: '#000' } }).composite(shots.map((file, i) => ({ input: file, left: (i % columns) * W, top: Math.floor(i / columns) * H }))).png().toFile(output);
process.exit(0);
