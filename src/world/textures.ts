import {
  ClampToEdgeWrapping,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  type Texture,
} from 'three';
import type { Assets, Pixels } from '../core/assets';

interface Options {
  repeat?: boolean;
  mipmaps?: boolean;
  srgb?: boolean;
  anisotropy?: number;
}

export function dataTexture({ data, width, height }: Pixels, { repeat, mipmaps, srgb, anisotropy = 1 }: Options = {}): Texture {
  const texture = new DataTexture(new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.length), width, height, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = mipmaps ?? false;
  texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return release(texture);
}

/** GPU에 올린 뒤에는 자바스크립트 쪽 사본을 버려서 휴대폰의 메모리를 아낀다. */
export function release<T extends Texture>(texture: T): T {
  texture.onUpdate = () => {
    (texture.image as { data: unknown }).data = null;
    texture.onUpdate = null;
  };
  return texture;
}

/** 땅 텍스처의 층. ground.ts의 셰이더와 순서가 같아야 한다. */
export const GROUND = { sand: 0, grass: 1, forest: 2, rock: 3, snow: 4, asphalt: 5 } as const;
/** 텍스처가 아직 없을 때 쓰는 평균 색(sRGB) */
const plain: Record<keyof typeof GROUND, [number, number, number, number]> = {
  sand: [196, 176, 146, 10],
  grass: [146, 124, 78, 46],
  forest: [96, 76, 54, 40],
  rock: [128, 122, 116, 44],
  snow: [232, 238, 246, 6],
  asphalt: [82, 82, 86, 22],
};

/** 여섯 가지 땅의 색과 법선을 배열 텍스처 두 장으로 묶는다. 재질 하나가 쓰는 텍스처의 수를 줄인다. */
export async function loadGround(assets: Assets, size: number, anisotropy: number): Promise<{ color: DataArrayTexture; normal: DataArrayTexture }> {
  const names = Object.keys(GROUND) as (keyof typeof GROUND)[];
  const color = new Uint8Array(size * size * 4 * names.length);
  const normal = new Uint8Array(size * size * 4 * names.length);
  await Promise.all(
    names.map(async (name, layer) => {
      const at = size * size * 4 * layer;
      const [c, n] = await Promise.all([
        assets.optional(`textures/ground-${name}.webp`, () => assets.pixels(`textures/ground-${name}.webp`, size)),
        assets.optional(`textures/ground-${name}-n.webp`, () => assets.pixels(`textures/ground-${name}-n.webp`, size)),
      ]);
      const stand = c && n ? null : standIn(size, plain[name], layer);
      color.set(c?.data ?? stand!.color, at);
      normal.set(n?.data ?? stand!.normal, at);
    }),
  );
  const array = (data: Uint8Array<ArrayBuffer>, srgb: boolean): DataArrayTexture => {
    const texture = new DataArrayTexture(data, size, size, names.length);
    texture.format = RGBAFormat;
    texture.type = UnsignedByteType;
    texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
    return release(texture);
  };
  return { color: array(color, true), normal: array(normal, false) };
}

/** 이어 붙여도 끊기지 않는 잡음 */
function wrapNoise(size: number, cells: number, seed: number): Float32Array {
  const lattice = Float32Array.from({ length: cells * cells }, (_, i) => fract(Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453));
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const u = ease(fx - ix);
      const v = ease(fy - iy);
      const at = (a: number, b: number) => lattice[((iy + b) % cells) * cells + ((ix + a) % cells)];
      out[y * size + x] = (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
    }
  }
  return out;
}

function standIn(size: number, [r, g, b, contrast]: [number, number, number, number], seed: number): { color: Uint8Array; normal: Uint8Array } {
  const height = new Float32Array(size * size);
  for (const [cells, amount] of [[8, 0.4], [32, 0.3], [128, 0.3]] as const) wrapNoise(size, cells, seed + cells).forEach((v, i) => (height[i] += (v - 0.5) * amount));
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const v = height[i];
    color.set([r + v * contrast * 2, g + v * contrast * 2, b + v * contrast * 2, 255].map((c) => Math.max(0, Math.min(255, c))), i * 4);
    const dx = height[y * size + ((x + 1) % size)] - v;
    const dy = height[((y + 1) % size) * size + x] - v;
    normal.set([128 - dx * 700, 128 - dy * 700, 128 + v * 200, 255].map((c) => Math.max(0, Math.min(255, c))), i * 4);
  }
  return { color, normal };
}

/** [부드러운 잡음, 구름 같은 잡음, 고운 잡음, 능선] */
export async function loadNoise(assets: Assets): Promise<Texture> {
  const file = await assets.optional('textures/noise.webp', () => assets.pixels('textures/noise.webp'));
  if (file) return dataTexture(file, { repeat: true, mipmaps: true });
  const size = 256;
  const data = new Uint8ClampedArray(size * size * 4);
  const channels = [[4, 9, 19], [7, 15, 31], [128, 64, 90], [6, 13, 27]].map((cells, c) => {
    const sum = new Float32Array(size * size);
    cells.forEach((n, k) => wrapNoise(size, n, c * 7 + k).forEach((v, i) => (sum[i] += (c === 3 ? 1 - Math.abs(v * 2 - 1) : v) * [0.55, 0.3, 0.15][k])));
    return sum;
  });
  for (let i = 0; i < size * size; i++) channels.forEach((channel, c) => (data[i * 4 + c] = channel[i] * 255));
  return dataTexture({ width: size, height: size, data }, { repeat: true, mipmaps: true });
}

/** 바다의 잔물결. RG는 법선, B는 높이이다. */
export async function loadWaves(assets: Assets, anisotropy: number): Promise<Texture> {
  const file = await assets.optional('textures/water-normal.webp', () => assets.pixels('textures/water-normal.webp'));
  if (file) return dataTexture(file, { repeat: true, mipmaps: true, anisotropy });
  const size = 256;
  const height = new Float32Array(size * size);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 60; k++) {
    const angle = (random() - 0.5) * 2.2;
    const n = 2 + Math.floor(random() ** 1.6 * 24);
    const kx = Math.round(Math.cos(angle) * n);
    const ky = Math.round(Math.sin(angle) * n);
    const phase = random() * 6.28;
    const amount = 1 / (1 + Math.hypot(kx, ky)) ** 1.35;
    for (let i = 0; i < size * size; i++) height[i] += amount * (1 - Math.abs(Math.sin(((i % size) * kx + Math.floor(i / size) * ky) * (Math.PI / size) + phase)) * 1.4);
  }
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const dx = height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)];
    const dy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
    data.set([128 - dx * 420, 128 - dy * 420, 128 + height[i] * 40, 255], i * 4);
  }
  return dataTexture({ width: size, height: size, data }, { repeat: true, mipmaps: true, anisotropy });
}

const fract = (v: number): number => v - Math.floor(v);
const ease = (t: number): number => t * t * (3 - 2 * t);
