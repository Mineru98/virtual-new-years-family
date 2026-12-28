import type { WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Assets } from '../core/assets';
import type { Who } from '../net/messages';
import { Avatar } from './avatar';

/** 캐릭터 두 명을 불러온다. 캐릭터만 KTX2 텍스처를 쓰므로 여기에서 따로 해석한다. */
export async function loadAvatars(renderer: WebGLRenderer, assets: Assets): Promise<Record<Who, Avatar>> {
  const ktx2 = new KTX2Loader().detectSupport(renderer);
  const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const load = async (who: Who) => new Avatar(await loader.parseAsync(await assets.buffer(`models/character-${who}.glb`), ''));
  const [a, b] = await Promise.all([load('a'), load('b')]);
  ktx2.dispose();
  return { a, b };
}
