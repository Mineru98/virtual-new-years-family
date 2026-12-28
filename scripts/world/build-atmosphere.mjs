/**
 * 대기의 투과율과 다중 산란을 미리 계산해 public/world/atmosphere.bin에 저장한다.
 * 형식: 반정밀도 실수. 투과율 256 x 64(가로 = 해의 방향, 세로 = 높이), 이어서 다중 산란 64 x 32. 각 칸은 RGBA이다.
 */
import { writeFile } from 'node:fs/promises';
import { DataUtils } from 'three';

const RG = 6360, RT = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3];
const BM = 3.996e-3 * 1.35, AM = 4.4e-4 * 1.35;
const OZ = [0.65e-3, 1.881e-3, 0.085e-3].map((v) => v * 1.25);
const density = (h) => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
const extinction = (h) => { const [r, m, o] = density(h); return BR.map((b, k) => b * r + (BM + AM) * m + OZ[k] * o); };
const toTop = (r, mu) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
const hitsGround = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + RG * RG >= 0;
const muHorizon = (r) => -Math.sqrt(Math.max(0, 1 - (RG / r) ** 2));

const TW = 256, TH = 64, MW = 64, MH = 32;
const transmittance = new Float32Array(TW * TH * 4);
for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
  const h = (y / (TH - 1)) ** 2 * 100, r = RG + h, m0 = muHorizon(r);
  const mu = m0 + (1 - m0) * (x / (TW - 1)) ** 3;
  const length = toTop(r, mu);
  const sum = [0, 0, 0];
  const steps = 160;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) ** 2 * length, b = ((i + 1) / steps) ** 2 * length, t = (a + b) / 2;
    const e = extinction(Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG));
    for (let k = 0; k < 3; k++) sum[k] += e[k] * (b - a);
  }
  transmittance.set([...sum.map((s) => Math.exp(-s)), 1], (y * TW + x) * 4);
}
const sampleT = (h, mu) => {
  const r = RG + h, m0 = muHorizon(r);
  if (mu < m0) return [0, 0, 0];
  const u = Math.cbrt((mu - m0) / (1 - m0)) * (TW - 1), v = Math.sqrt(Math.min(h, 100) / 100) * (TH - 1);
  const x = Math.min(TW - 2, u | 0), y = Math.min(TH - 2, v | 0), fx = u - x, fy = v - y, i = (y * TW + x) * 4;
  return [0, 1, 2].map((k) => (transmittance[i + k] * (1 - fx) + transmittance[i + 4 + k] * fx) * (1 - fy) + (transmittance[i + TW * 4 + k] * (1 - fx) + transmittance[i + TW * 4 + 4 + k] * fx) * fy);
};

const multi = new Float32Array(MW * MH * 4);
for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
  const h = Math.max(0.01, (y / (MH - 1)) ** 2 * 100), r = RG + h;
  const s = (x / (MW - 1)) * 2 - 1, muS = Math.sign(s) * s * s;
  const L2 = [0, 0, 0], F = [0, 0, 0];
  const D = 9;
  for (let a = 0; a < D; a++) for (let b = 0; b < D * 2; b++) {
    const mu = 1 - (2 * (a + 0.5)) / D, phi = ((b + 0.5) / (D * 2)) * Math.PI * 2;
    const cosS = mu * muS + Math.sqrt(1 - mu * mu) * Math.sqrt(1 - muS * muS) * Math.cos(phi);
    const ground = hitsGround(r, mu);
    const length = ground ? -r * mu - Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RG * RG)) : toTop(r, mu);
    const T = [1, 1, 1];
    const steps = 24;
    for (let i = 0; i < steps; i++) {
      const dt = length * (((i + 1) / steps) ** 2 - (i / steps) ** 2), t = length * (((i + 0.5) / steps) ** 2);
      const ri = Math.sqrt(r * r + t * t + 2 * r * t * mu), hi = Math.max(0, ri - RG);
      const [dr, dm] = density(hi), e = extinction(hi), muI = (r * muS + t * cosS) / ri;
      const sun = sampleT(hi, muI);
      for (let k = 0; k < 3; k++) {
        const scatter = BR[k] * dr + BM * dm, step = Math.exp(-e[k] * dt), area = (T[k] * (1 - step)) / Math.max(e[k], 1e-9);
        L2[k] += (area * scatter * sun[k]) / (4 * Math.PI);
        F[k] += area * scatter;
        T[k] *= step;
      }
    }
    if (ground) {
      const muG = (r * muS + length * cosS) / RG, sun = sampleT(0, muG);
      for (let k = 0; k < 3; k++) L2[k] += (T[k] * sun[k] * Math.max(0, muG) * 0.25) / Math.PI;
    }
  }
  const n = D * D * 2;
  multi.set([0, 1, 2].map((k) => L2[k] / n / (1 - Math.min(0.98, F[k] / n))).concat(1), (y * MW + x) * 4);
}
// 새벽의 값은 매우 작다. 반정밀도로 담을 수 있게 1000배로 저장한다.
const all = new Uint16Array((TW * TH + MW * MH) * 4);
transmittance.forEach((v, i) => (all[i] = DataUtils.toHalfFloat(v)));
multi.forEach((v, i) => (all[TW * TH * 4 + i] = DataUtils.toHalfFloat(i % 4 === 3 ? 1 : v * 1000)));
await writeFile('public/world/atmosphere.bin', new Uint8Array(all.buffer));
console.log(`atmosphere.bin ${(all.byteLength / 1024).toFixed(0)} KB`);
