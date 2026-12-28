import type { WebGLRenderer } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Assets } from '../core/assets';
import { Avatar, type AvatarMaker } from './avatar';
import type { Base } from './figures/build';
import { createWardrobe, inflate, type MeshDecoder } from './figures/wardrobe';

export { puppetMaker, type AvatarMaker } from './avatar';

/** 캐릭터 모델을 불러온다. 캐릭터만 KTX2 텍스처를 쓰므로 여기에서 따로 해석한다. */
export async function loadAvatars(renderer: WebGLRenderer, assets: Assets): Promise<AvatarMaker> {
  const ktx2 = new KTX2Loader().detectSupport(renderer);
  const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const load = async (base: Base): Promise<GLTF> => loader.parseAsync(await assets.buffer(`models/character-${base}.glb`), '');
  const [a, b, figures] = await Promise.all([load('a'), load('b'), assets.buffer('models/figures.bin').then(inflate), MeshoptDecoder.ready]);
  ktx2.dispose();
  const wardrobe = createWardrobe({ a, b }, figures, MeshoptDecoder as unknown as MeshDecoder);
  return { make: (figure, tint) => new Avatar(wardrobe, figure, tint) };
}
