/** public/world/gwangalli의 지형 높이를 읽는다. 게임(land.ts)과 똑같이 삼각형으로 나누어 잰다. */
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export function loadTerrain(root) {
  const base = `${root}/public/world/gwangalli`;
  if (!existsSync(`${base}/height.bin`)) throw new Error('광안리 지형이 아직 없습니다. scripts/world/build-terrain.mjs를 먼저 실행하세요.');
  const world = JSON.parse(readFileSync(`${base}/world.json`, 'utf8')), N = 1024, count = N * N;
  const bytes = gunzipSync(readFileSync(`${base}/height.bin`)), q = new Uint16Array(count), h = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = i % N, first = i < N, a = x > 0 ? q[i - 1] : first ? 0 : q[i - N], b = first ? a : q[i - N], c = x > 0 && !first ? q[i - N - 1] : b;
    const p = Math.max(0, Math.min(65535, a + b - c)), e = bytes[i] | (bytes[count + i] << 8);
    q[i] = p + ((e >>> 1) ^ -(e & 1));
    h[i] = (q[i] / 65535) * world.range + world.min;
  }
  const heightAt = (x, z) => {
    const fx = Math.max(0, Math.min(N - 1.001, x + N / 2)), fz = Math.max(0, Math.min(N - 1.001, z + N / 2)), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * N + ix;
    return u + v < 1 ? h[i] + (h[i + 1] - h[i]) * u + (h[i + N] - h[i]) * v : h[i + N + 1] + (h[i + N] - h[i + N + 1]) * (1 - u) + (h[i + 1] - h[i + N + 1]) * (1 - v);
  };
  /** 상자 안에서 가장 높은 땅과 가장 낮은 땅 */
  const extent = (x, z, half, heading = 0, step = 0.5) => {
    const c = Math.cos(heading), s = Math.sin(heading);
    let low = Infinity, high = -Infinity;
    for (let u = -half[0]; u <= half[0] + 1e-6; u += step) for (let v = -half[1]; v <= half[1] + 1e-6; v += step) { const y = heightAt(x + u * c + v * s, z - u * s + v * c); low = Math.min(low, y); high = Math.max(high, y); }
    return { low, high };
  };
  return { heightAt, extent, road: world.road, world };
}
