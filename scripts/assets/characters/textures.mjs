/** 캐릭터 GLB의 KTX2 텍스처를 PNG로 푼다(작업용). 사용법: node scripts/assets/characters/textures.mjs /tmp/폴더 */
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { createEnv } from '../../headless/env.mjs';
const out = process.argv[2] ?? '/tmp/character-textures';
await mkdir(out, { recursive: true });
const env = await createEnv({ width: 1024, height: 1024, antialias: false });
const T = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const renderer = new T.WebGLRenderer({ canvas: env.stage, context: env.gl });
renderer.setSize(1024, 1024, false);
const loader = new GLTFLoader().setKTX2Loader(new KTX2Loader().detectSupport(renderer)).setMeshoptDecoder(MeshoptDecoder);
for (const who of ['a', 'b']) {
  const gltf = await loader.loadAsync(`models/character-${who}.glb`);
  let mesh;
  gltf.scene.traverse((node) => { if (node.isMesh) mesh = node; });
  for (const [name, map] of [['color', mesh.material.map], ['normal', mesh.material.normalMap], ['orm', mesh.material.roughnessMap]]) {
    const target = new T.WebGLRenderTarget(1024, 1024);
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { map: { value: map }, srgb: { value: name === 'color' } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D map; uniform bool srgb; void main() { vec4 c = textureLod(map, vUv, 0.0); if (srgb) c.rgb = pow(c.rgb, vec3(1.0 / 2.2)); gl_FragColor = c; }', depthTest: false }));
    renderer.setRenderTarget(target);
    renderer.render(new T.Scene().add(quad), new T.Camera());
    const pixels = new Uint8Array(1024 * 1024 * 4);
    renderer.readRenderTargetPixels(target, 0, 0, 1024, 1024, pixels);
    await sharp(pixels, { raw: { width: 1024, height: 1024, channels: 4 } }).png().toFile(`${out}/${who}-${name}.png`);
  }
  console.log(who, Object.keys(gltf.parser.json), mesh.material.map.flipY, mesh.material.map.format, mesh.morphTargetDictionary);
}
process.exit(0);
