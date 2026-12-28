import type { WebGLRenderer } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { isForeign } from '../world/map-files';

const base = import.meta.env.BASE_URL;

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** public 폴더의 파일을 불러오고 진행률을 알려 준다. 경로는 public을 기준으로 쓴다. */
export class Assets {
  private readonly gltf: GLTFLoader;
  private readonly loaded = new Map<string, number>();
  /** 파일별 크기(byte). scripts/world/manifest.mjs가 만든다. */
  private manifest: Record<string, number> = {};
  private readonly models = new Map<string, Promise<GLTF>>();

  /** 0에서 1 사이의 전체 진행률을 전달받는다. */
  onProgress: (ratio: number) => void = () => {};

  constructor(renderer: WebGLRenderer) {
    // 캐릭터의 텍스처만 KTX2이다.
    this.gltf = new GLTFLoader().setKTX2Loader(new KTX2Loader().detectSupport(renderer)).setMeshoptDecoder(MeshoptDecoder);
  }

  async init(): Promise<void> {
    try {
      const all = await this.json<Record<string, number>>('manifest.json');
      this.manifest = Object.fromEntries(Object.entries(all).filter(([path]) => !isForeign(path)));
    } catch {
      this.manifest = {};
    }
  }

  /** 목록이 있으면 목록으로 판단한다. 목록이 없는 개발 환경에서는 일단 있다고 본다. */
  has(path: string): boolean {
    return Object.keys(this.manifest).length === 0 || path in this.manifest;
  }

  /** file은 models 폴더 안의 이름이다. 같은 모델은 한 번만 받는다. */
  model(file: string): Promise<GLTF> {
    let model = this.models.get(file);
    if (!model) {
      model = this.buffer(`models/${file}`).then((data) => this.gltf.parseAsync(data, `${base}models/`));
      this.models.set(file, model);
    }
    return model;
  }

  async json<T>(path: string): Promise<T> {
    return JSON.parse(new TextDecoder().decode(await this.buffer(path))) as T;
  }

  /** 없거나 잘못된 파일이면 경고만 남기고 null을 돌려준다. */
  async optional<T>(name: string, load: () => Promise<T>): Promise<T | null> {
    if (!this.has(name)) return null;
    try {
      return await load();
    } catch (error) {
      console.warn(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  async image(path: string): Promise<ImageBitmap> {
    const data = await this.buffer(path);
    return createImageBitmap(new Blob([data]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  }

  /** 그림의 화소 값을 읽는다. size를 주면 그 크기로 줄인다. */
  async pixels(path: string, size?: number): Promise<Pixels> {
    const bitmap = await this.image(path);
    const canvas = document.createElement('canvas');
    canvas.width = size ?? bitmap.width;
    canvas.height = size ?? bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('그림을 읽지 못했습니다');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return context.getImageData(0, 0, canvas.width, canvas.height);
  }

  async buffer(path: string): Promise<ArrayBuffer> {
    const response = await fetch(base + path);
    if (!response.ok) throw new Error(`불러오지 못했습니다 (${response.status})`);
    if (!response.body) return response.arrayBuffer();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      this.report(path, size);
    }
    const data = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      data.set(chunk, at);
      at += chunk.length;
    }
    this.report(path, this.manifest[path] ?? size);
    return data.buffer;
  }

  private report(path: string, bytes: number): void {
    if (!(path in this.manifest)) return;
    this.loaded.set(path, Math.min(bytes, this.manifest[path]));
    const total = Object.values(this.manifest).reduce((sum, size) => sum + size, 0);
    const done = [...this.loaded.values()].reduce((sum, size) => sum + size, 0);
    this.onProgress(total > 0 ? Math.min(1, done / total) : 1);
  }
}
