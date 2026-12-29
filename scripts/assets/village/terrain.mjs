/** public/world의 지형 자료를 읽는다. id는 지도의 이름이다. 배치를 확인하고 구조물의 높이를 맞출 때 쓴다. 자료가 없으면 null이다. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

export async function loadTerrain(root, id = 'village') {
  const base = `${root}/public/world/${id}`;
  if (!existsSync(`${base}/height.bin`)) return null;
  const world = JSON.parse(await readFile(`${base}/world.json`, 'utf8')), N = world.size, count = N * N;
  const bytes = gunzipSync(await readFile(`${base}/height.bin`)), q = new Uint16Array(count), h = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = i % N, first = i < N, a = x > 0 ? q[i - 1] : first ? 0 : q[i - N], b = first ? a : q[i - N], c = x > 0 && !first ? q[i - N - 1] : b;
    const p = Math.max(0, Math.min(65535, a + b - c)), e = bytes[i] | (bytes[count + i] << 8);
    q[i] = p + ((e >>> 1) ^ -(e & 1));
    h[i] = (q[i] / 65535) * world.range + world.min;
  }
  const heightAt = (x, z) => {
    const fx = Math.max(0, Math.min(N - 1.001, x + N / 2)), fz = Math.max(0, Math.min(N - 1.001, z + N / 2)), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * N + ix;
    return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + N] * (1 - u) + h[i + N + 1] * u) * v;
  };
  return { heightAt, road: world.road, world, N };
}
