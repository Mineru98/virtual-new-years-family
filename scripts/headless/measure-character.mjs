import { createEnv } from './env.mjs';
const env = await createEnv({ width: 1400, height: 700 });
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const renderer = new THREE.WebGLRenderer({ canvas: env.stage, context: env.gl, antialias: true });
renderer.setSize(1400, 700, false);
const ktx2 = new KTX2Loader().detectSupport(renderer);
const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#9ab');
const sun=new THREE.DirectionalLight('#fff',2);sun.position.set(2,4,5);scene.add(new THREE.HemisphereLight('#fff', '#998', 2),sun, new THREE.GridHelper(10, 20));
const camera = new THREE.PerspectiveCamera(22, 2, 0.1, 100); camera.position.set(0, 1.2, 11); camera.lookAt(0, .75, 0);
let x = -3.4;
for (const who of ['a', 'b']) for (const clip of ['idle', 'sit', 'cheer', 'hold-left']) {
  const g = await loader.loadAsync(`models/character-${who}.glb`);
  g.scene.position.x = x; if (clip==='sit'||clip==='cheer') g.scene.rotation.y = 0.9; scene.add(g.scene); x += 1;
  const m = new THREE.AnimationMixer(g.scene); const c=g.animations.find((a) => a.name === clip); m.clipAction(c).play(); m.setTime(c.duration*.5); g.scene.updateMatrixWorld(true);
  const box = new THREE.Box3(); g.scene.traverse((n) => { if (n.isSkinnedMesh) { n.computeBoundingBox(); box.union(n.boundingBox.clone().applyMatrix4(n.matrixWorld)); } });
  const P = (name) => { const b = g.scene.getObjectByName(name); const v=b.getWorldPosition(new THREE.Vector3()); v.x-=g.scene.position.x; v.applyAxisAngle(new THREE.Vector3(0,1,0),-g.scene.rotation.y); return v.toArray().map(n=>+n.toFixed(2)); };
  console.log(who, clip, 'size', box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)), 'minY', box.min.y.toFixed(2), 'maxY', box.max.y.toFixed(2), 'hips', P('hips'), 'foot', P('foot-l'), 'knee', P('lower-leg-l'), 'handL', P('hand-l'), 'shoulderL', P('upper-arm-l'), 'head', P('head'));
}
renderer.render(scene, camera);
await env.shot('/tmp/characters.png');
process.exit(0);
