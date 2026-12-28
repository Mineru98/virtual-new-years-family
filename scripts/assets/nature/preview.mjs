/**
 * 잎 텍스처까지 입혀서 자연물을 렌더한다. 카메라와 물체의 자리를 미터로 적는다.
 * node 대신 far에 나무 이름을 적으면 먼 그림(pine-far)을 첫 카메라 쪽으로 세운다.
 * 사용법: node scripts/assets/nature/preview.mjs 결과.png '{"items":[{"node":"pine-a","x":0,"z":0,"ry":0}],"cams":[{"eye":[0,1.5,14],"look":[0,5,0],"fov":45}],"light":"dawn"}'
 *   light: bright(흐리고 밝은 하늘), dawn(해가 뜨는 바다, 해는 +x), noon. who: [x, z] 자리에 캐릭터를 세운다. file로 다른 GLB를 볼 수 있다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { createEnv, root } from '../../headless/env.mjs';

const [output, json] = process.argv.slice(2);
const cfg = { items: [], cams: [], light: 'bright', size: [900, 700], who: null, ground: true, file: 'public/models/nature.glb', groundY: 0, sharpen: 0.12, ...JSON.parse(json) };
const [W, H] = cfg.size;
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
const gltf = await loader.loadAsync(`file://${path.resolve(root, cfg.file)}`);

const { data, info } = await sharp(path.join(root, 'public/textures/leaf.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const atlas = new T.DataTexture(new Uint8Array(data), info.width, info.height, T.RGBAFormat);
Object.assign(atlas, { colorSpace: T.SRGBColorSpace, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 4, needsUpdate: true });

const LIGHT = {
  bright: { sun: ['#fff2e0', 2.2, [50, 35]], hemi: ['#dfe8ff', '#6d6458', 1.9], sky: ['0.86,0.9,0.98', '0.45,0.6,0.85'], glow: 0 },
  noon: { sun: ['#fff4e6', 3.2, [120, 45]], hemi: ['#cfe0ff', '#8a7464', 1.4], sky: ['0.75,0.82,0.95', '0.25,0.45,0.85'], glow: 0 },
  dawn: { sun: ['#ffa860', 4.5, [90, 5]], hemi: ['#8794c8', '#5a4c4a', 1.1], sky: ['1.0,0.52,0.26', '0.2,0.26,0.5'], glow: 1 },
}[cfg.light];
const [saz, sel] = LIGHT.sun[2].map((v) => (v * Math.PI) / 180);
const sunDir = new T.Vector3(Math.sin(saz) * Math.cos(sel), Math.sin(sel), Math.cos(saz) * Math.cos(sel));

const patch = (m, leaf) => {
  m.vertexColors = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uAtlas = { value: atlas };
    s.uniforms.uSunView = { value: sunDir };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _surf; varying vec4 vSurf; varying vec2 vLeaf;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSurf = _surf; ${leaf ? 'vLeaf = uv;' : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurf; varying vec2 vLeaf; uniform sampler2D uAtlas; uniform vec3 uSunView;')
      .replace('#include <color_fragment>', `diffuseColor.rgb = vColor.rgb * vColor.rgb; float kitAO = vColor.a; ${leaf ? `vec4 leafTex = texture2D(uAtlas, vLeaf);
        vec2 lp = vLeaf * 1024.0; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(lp), dFdx(lp)), dot(dFdy(lp), dFdy(lp))))); leafTex.a *= 1.0 + lod * ${cfg.sharpen.toFixed(3)};
        ${cfg.a2c ? 'float cover = clamp((leafTex.a - 0.4) / max(fwidth(leafTex.a), 0.02) + 0.5, 0.0, 1.0); if (cover <= 0.0) discard; diffuseColor.a = cover;' : 'if (leafTex.a < 0.4) discard;'} diffuseColor.rgb *= leafTex.rgb;` : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= kitAO; reflectedLight.directDiffuse *= mix(1.0, kitAO, 0.35); reflectedLight.indirectSpecular *= ${leaf ? '0.0; reflectedLight.directSpecular *= 0.0' : 'kitAO'};
        ${leaf ? 'vec3 sv = normalize((viewMatrix * vec4(uSunView, 0.0)).xyz); reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * pow(max(dot(sv, -geometryViewDir), 0.0), 3.0) * 0.35 * kitAO * kitAO;' : ''}`);
    // 잎은 뒷면에서도 휜 법선을 그대로 쓴다.
    if (leaf) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
};
const kitMaterial = new T.MeshStandardMaterial();
patch(kitMaterial, false);
const leafMaterial = new T.MeshStandardMaterial({ side: T.DoubleSide, alphaToCoverage: !!cfg.a2c });
patch(leafMaterial, true);
const leafDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
leafDepth.onBeforeCompile = (s) => {
  s.uniforms.uAtlas = { value: atlas };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; uniform sampler2D uAtlas;').replace('#include <map_fragment>', 'if (texture2D(uAtlas, vLeaf).a < 0.4) discard;');
};

const scene = new T.Scene();
const skyMaterial = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { sun: { value: sunDir } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);}',
  fragmentShader: `varying vec3 d; uniform vec3 sun; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(${LIGHT.sky[0]}), vec3(${LIGHT.sky[1]}), smoothstep(-0.02, 0.55, n.y)); float g = max(dot(n, sun), 0.0); c += ${LIGHT.glow.toFixed(1)} * (vec3(1.0,0.55,0.2) * pow(g, 12.0) * 0.8 + vec3(1.0,0.85,0.5) * smoothstep(0.9988, 0.9992, g) * 4.0); if (n.y < 0.0) c *= 0.35; gl_FragColor = vec4(c,1.0); }` });
const sky = new T.Mesh(new T.SphereGeometry(900, 32, 24), skyMaterial);
const probe = new T.Scene();
probe.add(sky);
scene.environment = new T.PMREMGenerator(renderer).fromScene(probe, 0.02, 1, 2000).texture;
scene.environmentIntensity = 0.45;
scene.add(sky);
const sun = new T.DirectionalLight(LIGHT.sun[0], LIGHT.sun[1]);
scene.add(sun, sun.target, new T.HemisphereLight(...LIGHT.hemi));
if (cfg.ground) {
  const material = new T.MeshStandardMaterial({ color: cfg.groundColor ?? '#6f6450', roughness: 1 });
  if (cfg.texture) {
    const load = async (name, space) => {
      const image = await sharp(path.join(root, `public/textures/ground-${name}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const map = new T.DataTexture(new Uint8Array(image.data), image.info.width, image.info.height, T.RGBAFormat);
      return Object.assign(map, { colorSpace: space, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 8, needsUpdate: true });
    };
    material.color.set('#ffffff');
    material.map = await load(cfg.texture, T.SRGBColorSpace);
    material.normalMap = await load(`${cfg.texture}-n`, T.NoColorSpace);
    // 파란 채널은 높이라서 z를 다시 계산한다.
    material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', T.ShaderChunk.normal_fragment_maps.replace(/vec3 mapN = [^;]+;/, 'vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0; mapN.z = sqrt(max(0.0, 1.0 - dot(mapN.xy, mapN.xy)));')); };
  }
  const plane = new T.CircleGeometry(400, 64).rotateX(-Math.PI / 2);
  plane.attributes.uv.array.set(Array.from({ length: plane.attributes.uv.count }, (_, i) => [plane.attributes.position.getX(i) / 2, plane.attributes.position.getZ(i) / 2]).flat());
  const ground = new T.Mesh(plane, material);
  ground.position.y = cfg.groundY; ground.receiveShadow = true;
  scene.add(ground);
}
const box = new T.Box3();
const far = {};
async function billboard({ far: name, x = 0, z = 0, ry = 0, s = 1 }) {
  const { columns, cell, sink, rows } = gltf.scene.userData.impostor, row = rows.findIndex((r) => r.name === name), size = rows[row].size;
  for (const [key, file] of [['color', 'pine-far'], ['normal', 'pine-far-normal']]) {
    if (far[key]) continue;
    const image = await sharp(path.join(root, `public/textures/${file}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    far[key] = Object.assign(new T.DataTexture(new Uint8Array(image.data), image.info.width, image.info.height, T.RGBAFormat), { colorSpace: key === 'color' ? T.SRGBColorSpace : T.NoColorSpace, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, needsUpdate: true });
  }
  const [ex, , ez] = cfg.cams[0].eye, facing = Math.atan2(ex - x, ez - z);
  const k = ((Math.round((facing - ry) / (2 * Math.PI / columns)) % columns) + columns) % columns;
  const material = new T.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, { farColor: { value: far.color }, farNormal: { value: far.normal } });
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFar;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvFar = vec2((${k}.0 + uv.x) / ${columns}.0, (${row}.0 + 1.0 - uv.y) / ${rows.length}.0);`);
    p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFar; uniform sampler2D farColor, farNormal;')
      .replace('#include <color_fragment>', 'vec4 f = texture2D(farColor, vFar); if (f.a < 0.4) discard; diffuseColor.rgb = f.rgb;')
      .replace('#include <normal_fragment_begin>', `vec3 fn = texture2D(farNormal, vFar).xyz * 2.0 - 1.0; float fc = ${Math.cos(ry).toFixed(5)}, fs = ${Math.sin(ry).toFixed(5)}; vec3 normal = normalize((viewMatrix * vec4(fn.x * fc + fn.z * fs, fn.y, fn.z * fc - fn.x * fs, 0.0)).xyz); vec3 nonPerturbedNormal = normal;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= 0.0; reflectedLight.directSpecular *= 0.0;');
  };
  const quad = new T.Mesh(new T.PlaneGeometry(size * s, size * s), material);
  quad.position.set(x, size * s * (0.5 - sink), z); quad.rotation.y = facing;
  scene.add(quad); box.expandByObject(quad);
}
for (const item of cfg.items) {
  if (item.far) { await billboard(item); continue; }
  const { node, x = 0, y = 0, z = 0, ry = 0, s = 1 } = item;
  const source = gltf.scene.getObjectByName(node);
  if (!source) throw new Error(`노드가 없다: ${node}`);
  const holder = new T.Group();
  holder.add(source.clone());
  holder.position.set(x, y, z); holder.rotation.y = ry; holder.scale.setScalar(s);
  holder.traverse((n) => {
    if (!n.isMesh) return;
    const leaf = n.material.name === 'leaf';
    n.material = leaf ? leafMaterial : kitMaterial;
    if (leaf) n.customDepthMaterial = leafDepth;
    n.castShadow = n.receiveShadow = true;
  });
  scene.add(holder);
  box.expandByObject(holder);
}
if (cfg.who) for (const [who, dx] of [['a', 0.45], ['b', -0.45]]) {
  const g = await loader.loadAsync(`file://${path.join(root, 'public/models')}/character-${who}.glb`);
  g.scene.position.set(cfg.who[0] + dx, cfg.who[2] ?? 0, cfg.who[1]);
  g.scene.rotation.y = cfg.whoTurn ?? 0;
  g.scene.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; } });
  const mixer = new T.AnimationMixer(g.scene);
  mixer.clipAction(g.animations.find((c) => c.name === 'idle')).play();
  mixer.setTime(0.5);
  scene.add(g.scene);
}
const center = box.getCenter(new T.Vector3()), radius = box.getSize(new T.Vector3()).length() / 2;
sun.position.copy(sunDir).multiplyScalar(radius * 3).add(center);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.1, far: radius * 6 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
const shots = [];
for (const { eye, look, fov = 45 } of cfg.cams) {
  const camera = new T.PerspectiveCamera(fov, W / H, 0.05, 2000);
  camera.position.set(...eye); camera.lookAt(...look);
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
  const file = `/tmp/nature-${process.pid}-${shots.length}.png`;
  await env.shot(file);
  shots.push(file);
}
const columns = cfg.columns ?? Math.ceil(Math.sqrt(shots.length)), rows = Math.ceil(shots.length / columns);
await sharp({ create: { width: W * columns, height: H * rows, channels: 3, background: '#000' } })
  .composite(shots.map((file, i) => ({ input: file, left: (i % columns) * W, top: Math.floor(i / columns) * H }))).png().toFile(output);
process.exit(0);
