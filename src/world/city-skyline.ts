import type { Land } from './land';
import { SUN_AZIMUTH } from './layout';
import type { CityData } from './city-data';
import type { Shade } from './city-mesh';

const CELL = 2;
const SIDE = 1024 / CELL;
const HALF = 512;

/** 건물의 높이를 격자에 적어 두고, 해와 하늘이 어디까지 가려지는지 잰다. 해가 뜨는 방위는 거의 변하지 않으므로 한 번만 재면 된다. */
export class Skyline {
  private readonly tops = new Float32Array(SIDE * SIDE);
  private readonly owner = new Int16Array(SIDE * SIDE).fill(-1);
  private readonly sx = Math.cos(SUN_AZIMUTH);
  private readonly sz = Math.sin(SUN_AZIMUTH);

  constructor(private readonly land: Land, private readonly data: CityData) {
    for (let k = 0; k < SIDE * SIDE; k++) this.tops[k] = land.groundAt((k % SIDE) * CELL - HALF, Math.floor(k / SIDE) * CELL - HALF);
    data.footprints.forEach(([x, z, hx, hz, a, height], i) => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const top = this.groundOf(i) + height;
      for (let u = -hx; u <= hx; u += 1) {
        for (let v = -hz; v <= hz; v += 1) {
          const k = this.index(x + u * c + v * s, z - u * s + v * c);
          if (k >= 0 && this.tops[k] < top) {
            this.tops[k] = top;
            this.owner[k] = i;
          }
        }
      }
    });
  }

  /** 건물 앞의 길 높이 */
  groundOf(i: number): number {
    const [x, z, , hz, a] = this.data.footprints[i];
    return this.land.groundAt(x + Math.sin(a) * (hz + 0.6), z + Math.cos(a) * (hz + 0.6));
  }

  /** 건물의 모서리 가운데 가장 낮은 땅 */
  footOf(i: number): number {
    const [x, z, hx, hz, a] = this.data.footprints[i];
    const c = Math.cos(a);
    const s = Math.sin(a);
    let low = Infinity;
    for (const u of [-hx, hx]) for (const v of [-hz, hz]) low = Math.min(low, this.land.groundAt(x + u * c + v * s, z - u * s + v * c));
    return low;
  }

  private index(x: number, z: number): number {
    const ix = Math.floor((x + HALF) / CELL);
    const iz = Math.floor((z + HALF) / CELL);
    return ix < 0 || iz < 0 || ix >= SIDE || iz >= SIDE ? -1 : iz * SIDE + ix;
  }

  /** (x, y, z)에서 (dx, dz) 쪽을 볼 때 가장 높은 것의 기울기 */
  private slope(x: number, y: number, z: number, dx: number, dz: number, self: number, reach: number, floor: number): number {
    let best = floor;
    for (let d = 1.5; d < reach; d += d < 40 ? 2 : 4) {
      const k = this.index(x + dx * d, z + dz * d);
      if (k < 0) break;
      if (this.owner[k] === self && self >= 0) continue;
      best = Math.max(best, (this.tops[k] - y) / d);
    }
    return best;
  }

  sunAt(x: number, y: number, z: number, self = -1): number {
    return this.slope(x, y, z, this.sx, this.sz, self, 180, -0.05);
  }

  /** 건물 하나의 면들에 쓰는 그늘. 면의 방향과 좌우, 2 m 높이마다 한 번씩만 잰다. */
  shadeOf(i: number): Shade {
    const [cx, cz, hx, hz, a] = this.data.footprints[i];
    const c = Math.cos(a);
    const s = Math.sin(a);
    const known = new Map<number, readonly [number, number]>();
    return (x, y, z, nx, nz) => {
      const across = nx * c - nz * s;
      const ahead = nx * s + nz * c;
      const face = Math.abs(nx) + Math.abs(nz) < 0.3 ? 4 : Math.abs(ahead) >= Math.abs(across) ? (ahead > 0 ? 0 : 1) : across > 0 ? 2 : 3;
      const dx = x - cx;
      const dz = z - cz;
      const u = dx * c - dz * s;
      const v = dx * s + dz * c;
      const side = (face === 2 || face === 3 ? v : u) > 0 ? 1 : 0;
      const step = Math.round(y / 2);
      const key = (step * 5 + face) * 2 + side;
      let found = known.get(key);
      if (!found) {
        const k = side ? 0.8 : -0.8;
        const lu = face === 2 ? hx : face === 3 ? -hx : k * hx;
        const lv = face === 0 ? hz : face === 1 ? -hz : face === 4 ? 0 : k * hz;
        const px = cx + lu * c + lv * s;
        const pz = cz - lu * s + lv * c;
        const length = Math.hypot(nx, nz) || 1;
        found = [this.sunAt(px, step * 2, pz, i), face === 4 ? 0 : this.slope(px, step * 2, pz, nx / length, nz / length, i, 90, 0)];
        known.set(key, found);
      }
      return found;
    };
  }
}
