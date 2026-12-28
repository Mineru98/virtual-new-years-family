/**
 * 버스에 여덟 명을 앉혀서 자리와 시야를 확인한다. scripts/headless/preview.mjs와 같은 방법으로 쓴다.
 * 사용법: node assets-src/3d-builds/bus/generator/riders.mjs 모델.glb 결과.png [--size 1200x800] [--views "az,el,dist;..."] [--target x,y,z] [--fov 35] [--who] [--sun az,el] [--noon]
 *   views의 az는 +Z(앞쪽)에서 +X쪽으로 도는 각도, dist는 모델 크기에 대한 배율이다. --who를 붙이면 크기 비교용으로 캐릭터를 세운다.
 */
import { createEnv } from '../../../../scripts/headless/env.mjs';
import path from 'node:path';
import sharp from 'sharp';
const args = process.argv.slice(2);
const [input, output] = args;
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const [W, H] = opt('size', '1000x700').split('x').map(Number);
const views = opt('views', '35,12,1.5').split(';').map((v) => v.split(',').map(Number));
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
const gltf = await loader.loadAsync(`file://${path.resolve(input)}`);
const noon = args.includes('--noon');
const scene = new T.Scene();
scene.background = new T.Color(noon ? '#a9bccd' : '#b98a78');
const [saz, sel] = opt('sun', noon ? '40,50' : '55,14').split(',').map((v) => (Number(v) * Math.PI) / 180);
const sun = new T.DirectionalLight(noon ? '#fff4e6' : '#ffb478', noon ? 3 : 4.2);
const hemi = new T.HemisphereLight(noon ? '#cfe0ff' : '#8fa0d8', '#8a7464', noon ? 1.4 : 1.7);
const patch = (m) => {
  m.vertexColors = true;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _surf; varying vec4 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = _surf;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vColor.rgb * vColor.rgb; float kitAO = vColor.a;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z * 4.0;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= kitAO; reflectedLight.directDiffuse *= mix(1.0, kitAO, 0.35); reflectedLight.indirectSpecular *= kitAO;');
  };
};
gltf.scene.traverse((node) => {
  if (!node.isMesh) return;
  const glass = node.material.name === 'glass';
  const m = new T.MeshStandardMaterial({ side: node.material.name === 'leaf' ? T.DoubleSide : T.FrontSide, transparent: glass, opacity: glass ? 0.35 : 1, vertexColors: true });
  if (node.geometry.attributes._surf) patch(m);
  node.material = m;
  node.castShadow = !glass;
  node.receiveShadow = !glass;
});
scene.add(gltf.scene, sun, sun.target, hemi);
const box = new T.Box3().setFromObject(gltf.scene);
const size = box.getSize(new T.Vector3());
const center = opt('target', null) ? new T.Vector3(...opt('target').split(',').map(Number)) : box.getCenter(new T.Vector3());
const radius = size.length() / 2;
const pmrem = new T.PMREMGenerator(renderer);
const sky = new T.Scene();
sky.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({ side: T.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} ', fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(${noon ? '0.75,0.82,0.95' : '1.0,0.5,0.28'}), vec3(${noon ? '0.25,0.45,0.85' : '0.16,0.2,0.42'}), smoothstep(-0.02, 0.6, n.y)); if (n.y < 0.0) c = vec3(0.16,0.13,0.12); gl_FragColor = vec4(c,1.0);} ` })));
scene.environment = pmrem.fromScene(sky, 0.02).texture;
scene.environmentIntensity = 0.5;
const ground = new T.Mesh(new T.CircleGeometry(radius * 12, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#6f6257', roughness: 1 }));
ground.position.y = Math.min(0, box.min.y);
ground.receiveShadow = true;
if (!args.includes('--no-ground')) scene.add(ground);
// 여덟 자리에 캐릭터를 앉힌다. 운전사의 손은 핸들까지의 거리를 재어 본다.
const [bus] = (await import('../../../../src/player/vehicles.ts')).vehicles;
const sizes = [1, 0.97, 0.68, 0.95, 1, 0.68, 0.94, 1];
for (const [i, seat] of bus.seats.entries()) {
  const k = sizes[i], g = await loader.loadAsync(`file://${path.resolve('public/models')}/character-${i % 2 ? 'b' : 'a'}.glb`), m = g.scene;
  m.scale.setScalar(k);
  m.rotation.x = -bus.recline;
  m.position.set(...seat.at).sub(new T.Vector3(0, 0.42 * k, 0).applyEuler(m.rotation));
  m.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; } });
  const mixer = new T.AnimationMixer(m);
  mixer.clipAction(g.animations.find((c) => c.name === 'sit')).play();
  mixer.setTime(0.5);
  scene.add(m);
  if (i === 0) { m.updateMatrixWorld(true); const s = m.getObjectByName('upper-arm-l').getWorldPosition(new T.Vector3()); const { at, radius, tilt } = bus.steeringWheel, a = 0.35, up = Math.sin(a) * radius; console.log('운전사의 왼어깨에서 핸들까지', s.distanceTo(new T.Vector3(at[0] + Math.cos(a) * radius, at[1] + up * Math.cos(tilt), at[2] + up * Math.sin(tilt))).toFixed(3), '(팔 0.35)'); }
}
sun.position.set(Math.sin(saz) * Math.cos(sel), Math.sin(sel), Math.cos(saz) * Math.cos(sel)).multiplyScalar(radius * 6).add(center);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -radius * 1.6, right: radius * 1.6, top: radius * 1.6, bottom: -radius * 1.6, near: 0.1, far: radius * 14 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = radius * 0.004;
const camera = new T.PerspectiveCamera(Number(opt('fov', 35)), W / H, radius / 200, radius * 60);
const shots = [];
for (const [az, el, dist] of views) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const d = (radius * dist) / Math.sin((camera.fov * Math.PI) / 360);
  camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(center);
  camera.lookAt(center);
  renderer.render(scene, camera);
  const file = `/tmp/preview-${process.pid}-${shots.length}.png`;
  await env.shot(file);
  shots.push(file);
}
const columns = Math.ceil(Math.sqrt(shots.length));
const rows = Math.ceil(shots.length / columns);
await sharp({ create: { width: W * columns, height: H * rows, channels: 3, background: '#000' } })
  .composite(shots.map((file, i) => ({ input: file, left: (i % columns) * W, top: Math.floor(i / columns) * H })))
  .png().toFile(output);
let tris = 0;
gltf.scene.traverse((n) => { if (n.isMesh) tris += n.geometry.index.count / 3; });
console.log(`크기 ${size.toArray().map((v) => v.toFixed(2)).join(' x ')} m, y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)}, 삼각형 ${tris}`);
process.exit(0);
