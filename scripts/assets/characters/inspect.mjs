/** 캐릭터 GLB의 구조를 출력한다. 사용법: node scripts/assets/characters/inspect.mjs a|b */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(`public/models/character-${process.argv[2] ?? 'a'}.glb`);
const root = doc.getRoot();
console.log('확장', root.listExtensionsUsed().map((e) => e.extensionName));
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
  console.log('mesh', mesh.getName(), 'tri', p.getIndices().getCount() / 3, 'vert', p.getAttribute('POSITION').getCount(), p.listSemantics().map((s) => `${s}:${p.getAttribute(s).getComponentType()}x${p.getAttribute(s).getElementSize()}`).join(' '), 'targets', p.listTargets().length, 'mat', p.getMaterial()?.getName());
}
for (const m of root.listMaterials()) console.log('mat', m.getName(), m.getBaseColorFactor(), 'rough', m.getRoughnessFactor(), 'metal', m.getMetallicFactor(), 'alpha', m.getAlphaMode());
for (const t of root.listTextures()) console.log('tex', t.getName(), t.getMimeType(), t.getSize(), t.getImage().length);
const show = (n, d) => { console.log(' '.repeat(d * 2) + n.getName(), n.getTranslation().map((v) => +v.toFixed(3)), n.getRotation().map((v) => +v.toFixed(3)), n.getScale().map((v) => +v.toFixed(3)), n.getMesh() ? 'MESH' : ''); n.listChildren().forEach((c) => show(c, d + 1)); };
root.listScenes()[0].listChildren().forEach((n) => show(n, 0));
for (const a of root.listAnimations()) { const c = a.listChannels(); const s = a.listSamplers(); console.log('clip', a.getName(), 'channels', c.length, 'dur', Math.max(...s.map((x) => x.getInput().getMax([])[0])).toFixed(2), 'keys', s[0].getInput().getCount(), [...new Set(c.map((x) => x.getTargetPath()))].join(','), 'translated:', c.filter((x) => x.getTargetPath() === 'translation').map((x) => x.getTargetNode().getName()).join(','), 'scaled:', c.filter((x) => x.getTargetPath() === 'scale').length); }
