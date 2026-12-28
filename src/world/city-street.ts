import type { Collider } from './api';
import type { CityData } from './city-data';
import { seeded } from './city-data';
import { Frame, KIND, tintOf, type Paint, type Shell, type V3 } from './city-mesh';
import { BULB, DARK, FROST, METAL, plain, WOOD, type Parts } from './city-parts';
import type { Skyline } from './city-skyline';
import type { Lamp } from './lamps';
import type { Land } from './land';
import { Vector3 } from 'three';

/** 도로 가운데에서 보도의 끝까지(m): 바다 쪽과, 건물이 없는 내륙 쪽, 건물 앞 */
const KERB = 3.42;
const WALK = 5.9;
const FACE = 9.55;

/** 차의 길이와 폭, 뒤에서 앞까지의 단면 [자리 -1..1, 폭의 비율, 어깨 높이, 지붕 높이] */
const CARS: { length: number; width: number; stations: [number, number, number, number][] }[] = [
  { length: 4.3, width: 1.76, stations: [[-1, 0.86, 0.78, 0.8], [-0.94, 0.94, 0.88, 0.92], [-0.66, 1, 0.92, 0.97], [-0.4, 1, 0.92, 1.36], [-0.08, 1, 0.91, 1.43], [0.14, 1, 0.9, 1.38], [0.46, 1, 0.88, 0.95], [0.86, 0.95, 0.78, 0.82], [1, 0.84, 0.64, 0.68]] },
  { length: 3.6, width: 1.62, stations: [[-1, 0.88, 0.9, 0.94], [-0.95, 0.95, 0.95, 1.05], [-0.78, 1, 0.96, 1.42], [-0.3, 1, 0.95, 1.5], [0.12, 1, 0.94, 1.46], [0.52, 1, 0.9, 0.99], [0.88, 0.95, 0.8, 0.85], [1, 0.84, 0.66, 0.7]] },
  { length: 4.5, width: 1.78, stations: [[-1, 0.92, 1, 1.1], [-0.97, 0.98, 1.02, 1.82], [-0.5, 1, 1.02, 1.9], [0.2, 1, 1.02, 1.88], [0.5, 1, 1, 1.78], [0.8, 0.98, 0.96, 1.05], [0.94, 0.94, 0.84, 0.9], [1, 0.86, 0.68, 0.72]] },
];

/** 길거리의 바닥과 물건. shellAt은 그 자리를 맡은 가까운 조각을 돌려준다. */
export class Street {
  readonly lamps: Lamp[] = [];
  readonly colliders: Collider[] = [];

  constructor(private readonly land: Land, private readonly data: CityData, private readonly spill: readonly Lamp[], private readonly parts: Parts, private readonly skyline: Skyline, private readonly shellAt: (x: number, z: number) => Shell) {}

  private stand(x: number, z: number, angle: number): { frame: Frame; shell: Shell } {
    const y = this.land.groundAt(x, z);
    const shell = this.shellAt(x, z);
    shell.ground = y;
    const sun = this.skyline.sunAt(x, y + 2, z);
    shell.shade = () => [sun, 0];
    return { frame: new Frame(x, y, z, angle), shell };
  }

  /** 멀리서도 가로등 밑이 밝은 정도 */
  private pool(x: number, z: number): number {
    let sum = 0;
    for (const { at, power } of this.lamps) {
      const d2 = (at.x - x) ** 2 + (at.z - z) ** 2;
      if (d2 > 260) continue;
      sum += power > 2 ? 26 / (d2 + 26) : 10 / (d2 + 9);
    }
    return Math.min(1, sum * 0.7);
  }

  /** 산비탈의 집 사이에 선 나무와 보안등. 멀리 다리 위에서도 보이도록 집과 함께 그린다. */
  yards(shellOf: (x: number, z: number) => Shell): void {
    for (const [x, z, kind, size] of this.data.yard) {
      const y = this.land.groundAt(x, z);
      const shell = shellOf(x, z);
      const sun = this.skyline.sunAt(x, y + 3, z);
      shell.shade = () => [sun, 0];
      shell.ground = y;
      const frame = new Frame(x, y, z, size * 9);
      if (kind) {
        shell.box(frame, -0.05, 0, -0.05, 0.05, 5, 0.05, METAL, 'fr');
        this.parts.glow(frame, [0, 5, 0], '#ff9a48', 3.4 * size, 0.8);
        continue;
      }
      const leaf = plain(size > 1.1 ? '#2f4530' : '#3a4a33', { rough: 0.95 });
      shell.tube(frame, [0, 0, 0], 0.14, [0, 1.4 * size, 0], 0.12, 3, plain('#4a3d30'));
      shell.tube(frame, [0, 1.1 * size, 0], 1.5 * size, [0, 2.9 * size, 0], 1.25 * size, 6, { ...leaf, ao: [0.55, 0.9] });
      shell.tube(frame, [0, 2.9 * size, 0], 1.25 * size, [0.2, 4.6 * size, 0.1], 0.12, 6, leaf);
    }
  }

  build(floor: Shell): void {
    this.lamps.push(...this.spill);
    for (const lamp of this.data.lamps) this.lampPost(lamp);
    for (const tree of this.data.trees) this.tree(tree);
    for (const signal of this.data.signals) this.signal(signal);
    for (const car of this.data.cars) this.car(car);
    for (const line of this.data.poles) this.poles(line);
    for (const box of this.data.boxes) this.cabinet(box);
    for (const stop of this.data.stops) this.shelter(stop);
    this.pavement(floor);
    this.lanes(floor);
    this.crosswalks(floor);
  }

  // ───── 바닥 ─────

  private strip(floor: Shell, points: { x: number; z: number; nx: number; nz: number; y: number; skip?: boolean }[], columns: { d: number; up: number }[], paint: Omit<Paint, 'kind'>, size: number, closed = false): void {
    const flat = new Frame(0, 0, 0, 0);
    let along = 0;
    const count = points.length - (closed ? 0 : 1);
    for (let i = 0; i < count; i++) {
      const p = points[i];
      const q = points[(i + 1) % points.length];
      const step = Math.hypot(q.x - p.x, q.z - p.z);
      if (!p.skip && !q.skip) {
        for (let c = 0; c < columns.length - 1; c++) {
          const [a, b] = [columns[c], columns[c + 1]];
          const corner = (o: typeof p, k: typeof a): V3 => {
            const x = o.x + o.nx * k.d;
            const z = o.z + o.nz * k.d;
            return [x, Math.max(this.land.groundAt(x, z), Math.abs(k.d) < 4 ? o.y : -99) + k.up, z];
          };
          const ps = [corner(p, a), corner(p, b), corner(q, b), corner(q, a)] as const;
          const [mx, mz] = [(ps[0][0] + ps[2][0]) / 2, (ps[0][2] + ps[2][2]) / 2];
          const e = this.pool(mx, mz);
          floor.ground = p.y;
          const uv: [number, number, number, number] = [a.d / size, along / size, b.d / size, (along + step) / size];
          // 진행 방향의 왼쪽과 오른쪽 띠는 감기는 방향이 반대이다.
          const up = (ps[1][0] - ps[0][0]) * (ps[3][2] - ps[0][2]) - (ps[1][2] - ps[0][2]) * (ps[3][0] - ps[0][0]) < 0;
          if (up) floor.quad(flat, ps[0], ps[1], ps[2], ps[3], uv, { kind: KIND.floor, ...paint, e });
          else floor.quad(flat, ps[1], ps[0], ps[3], ps[2], [uv[2], uv[1], uv[0], uv[3]], { kind: KIND.floor, ...paint, e });
        }
      }
      along += step;
    }
  }

  private pavement(floor: Shell): void {
    const { road } = this.land.data;
    const n = road.length;
    const { land, parts } = this;
    // 다리 위에는 보도가 없다. 땅에서 떨어진 곳을 찾아 뺀다.
    const base = road.map(([x, z, y], i) => {
      const a = road[(i - 1 + n) % n];
      const b = road[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [tx, tz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      return { x, z, y, nx: tz, nz: -tx, tx, tz, air: y - land.groundAt(x, z) > 0.6 };
    });
    const mouth = (x: number, z: number) => this.data.lanes.some(({ w, points: [p, q] }) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [dx, dz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const [ux, uz] = [x - p[0], z - p[1]];
      const t = ux * dx + uz * dz;
      return t > -3 && t < 12 && Math.abs(ux * dz - uz * dx) < w / 2 + 0.4;
    });
    const [first, last] = this.data.front.length ? [this.data.footprints[this.data.front[0].i], this.data.footprints[this.data.front[this.data.front.length - 1].i]] : [null, null];
    const nearest = (p: readonly number[] | null) => (p ? base.reduce((best, b, i) => { const e = Math.hypot(b.x - p[0], b.z - p[1]); return e < best[0] ? [e, i] : best; }, [Infinity, 0])[1] : -1);
    const [i0, i1] = [nearest(first), nearest(last)];
    const built = (i: number) => (i0 <= i1 ? i >= i0 - 4 && i <= i1 + 4 : i >= i0 - 4 || i <= i1 + 4);
    const tile = { a: parts.layer('paver'), tint: tintOf('#a8a097') };
    const kerb = { a: parts.layer('granite'), tint: tintOf('#c4c0b8') };
    // 내륙 쪽: 도로를 따라가다가 골목에서는 끊긴다.
    const wide = base.map((p, i) => ({ ...p, skip: p.air || mouth(p.x + p.nx * 5, p.z + p.nz * 5) || !built(i) }));
    // 건물이 없는 쪽은 성기게 나눈다.
    const slim = base.map((p, i) => ({ ...p, skip: p.air || built(i) })).filter((_, i) => i % 2 === 0);
    const sea = base.map((p) => ({ ...p, skip: p.air })).filter((_, i) => i % 2 === 0);
    const rim = [{ d: KERB, up: -0.04 }, { d: KERB + 0.05, up: 0.05 }, { d: KERB + 0.24, up: 0.05 }];
    this.strip(floor, wide, rim, kerb, 1, true);
    this.strip(floor, wide, [{ d: KERB + 0.24, up: 0.045 }, { d: 6.4, up: 0.04 }, { d: FACE, up: 0.04 }], tile, 1.6, true);
    this.strip(floor, slim, rim, kerb, 1, true);
    this.strip(floor, slim, [{ d: KERB + 0.24, up: 0.045 }, { d: WALK, up: 0.03 }], tile, 1.6, true);
    this.strip(floor, sea, rim.map(({ d, up }) => ({ d: -d, up })), kerb, 1, true);
    this.strip(floor, sea, [{ d: -KERB - 0.24, up: 0.045 }, { d: -WALK, up: 0.03 }], tile, 1.6, true);
  }

  private lanes(floor: Shell): void {
    for (const { w, points } of this.data.lanes) {
      const list = points.map(([x, z], i) => {
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(points.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return { x, z, y: this.land.groundAt(x, z), nx: (b[1] - a[1]) / l, nz: -(b[0] - a[0]) / l };
      });
      this.strip(floor, list, [{ d: -w / 2, up: 0.03 }, { d: 0, up: 0.045 }, { d: w / 2, up: 0.03 }], { a: this.parts.layer('lane'), tint: tintOf('#85827e') }, 4);
    }
  }

  private crosswalks(floor: Shell): void {
    for (const [x, z, a] of this.data.crosswalks) {
      const y = this.land.heightAt(x, z);
      const frame = new Frame(x, y + 0.055, z, a);
      const e = this.pool(x, z);
      const w = 3.3;
      const h = 1.7;
      // 방향의 +z가 바다이므로 줄무늬는 z를 따라 늘어선다.
      floor.quad(frame, [h, 0, w], [h, 0, -w], [-h, 0, -w], [-h, 0, w], [0, 0, (w * 2) / 4, (h * 2) / 4], { kind: KIND.floor, a: this.parts.layer('lane'), c: 1, tint: [1, 1, 1], e });
    }
  }

  // ───── 길가의 물건 ─────

  private lampPost([x, z, a]: readonly [number, number, number]): void {
    const { frame, shell } = this.stand(x, z, a);
    shell.tube(frame, [0, 0, 0], 0.11, [0, 0.9, 0], 0.09, 6, DARK);
    shell.tube(frame, [0, 0.9, 0], 0.065, [0, 6.1, 0], 0.045, 6, DARK);
    shell.tube(frame, [0, 6.05, 0], 0.04, [0, 6.5, 1.5], 0.035, 5, DARK);
    shell.box(frame, -0.13, 6.46, 1.05, 0.13, 6.55, 2, DARK, 'fbrlt');
    shell.box(frame, -0.11, 6.44, 1.1, 0.11, 6.46, 1.95, BULB, 'd');
    const at = frame.at([0, 6.35, 1.5]);
    this.lamps.push({ at: new Vector3(...at), color: [1, 0.7, 0.4], power: 9, radius: 18 });
    this.parts.glow(frame, [0, 6.38, 1.5], '#ffcf94', 2.3, 0.85);
    this.colliders.push({ type: 'circle', x, z, r: 0.14 });
  }

  /** 잎이 진 가로수. 줄기와 가지에 꼬마전구를 감았다. */
  private tree([x, z, a, scale, kind]: readonly [number, number, number, number, number]): void {
    const { frame, shell } = this.stand(x, z, a);
    const { parts } = this;
    const r = seeded(Math.round(x * 31 + z * 17) + kind);
    const bark = plain(kind % 2 ? '#6e6456' : '#5b4f43', { rough: 0.95, e: 0.16 });
    const lights = (p: V3, q: V3, radius: number, turns: number, gap: number) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      const n = Math.max(1, Math.round(l / gap));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const k = i * turns;
        parts.glow(frame, [p[0] + (q[0] - p[0]) * t + Math.cos(k) * radius, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t + Math.sin(k) * radius], '#ffb45e', 0.19, 0.95, 2);
      }
    };
    const grow = (from: V3, dir: V3, length: number, thick: number, level: number) => {
      const bend: V3 = [dir[0] + (r() - 0.5) * 0.25, dir[1] + 0.12, dir[2] + (r() - 0.5) * 0.25];
      const l = Math.hypot(...bend);
      const to: V3 = [from[0] + (bend[0] / l) * length, from[1] + (bend[1] / l) * length, from[2] + (bend[2] / l) * length];
      shell.tube(frame, from, thick, to, thick * (level > 2 ? 0.15 : level ? 0.5 : 0.66), level === 0 ? 6 : level === 1 ? 4 : 3, bark);
      if (level < 3) lights(from, to, thick + 0.03, 1.9, level === 0 ? 0.075 : level === 1 ? 0.17 : 0.34);
      if (level >= 3) return;
      const n = level === 0 ? 5 : level === 1 ? 3 : 2;
      const spin = r() * 6.28;
      for (let i = 0; i < n; i++) {
        const turn = spin + (i / n) * 6.28 + (r() - 0.5) * 0.6;
        const lean = level === 0 ? 0.55 + r() * 0.25 : 0.5 + r() * 0.35;
        // 앞선 가지의 방향을 기울여 갈라진다.
        const d: V3 = [(bend[0] / l) * 0.8 + Math.cos(turn) * lean, (bend[1] / l) * 0.8 + (level ? 0.18 : 0.1), (bend[2] / l) * 0.8 + Math.sin(turn) * lean];
        const t = level === 0 ? 0.8 + (i / n) * 0.2 : 0.55 + (i / n) * 0.45;
        const start: V3 = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
        const dl = Math.hypot(...d);
        grow(start, [d[0] / dl, d[1] / dl, d[2] / dl], length * (level === 0 ? 0.62 : 0.6) * (0.85 + r() * 0.3), thick * (level === 0 ? 0.52 : 0.5), level + 1);
      }
    };
    grow([0, 0, 0], [0, 1, 0], 2.5 * scale, 0.13 * scale, 0);
    shell.box(frame, -0.55, -0.02, -0.55, 0.55, 0.075, 0.55, plain('#4a4239', { rough: 0.95 }), 't');
    this.colliders.push({ type: 'circle', x, z, r: 0.18 });
  }

  /** 새벽이라 노란불만 깜박이는 신호등 */
  private signal([x, z, a]: readonly [number, number, number]): void {
    const { frame, shell } = this.stand(x, z, a);
    shell.tube(frame, [0, 0, 0], 0.09, [0, 5.6, 0], 0.07, 6, METAL);
    shell.tube(frame, [0, 5.4, 0], 0.05, [0, 5.6, 2.9], 0.04, 5, METAL);
    for (const turn of [Math.PI / 2, -Math.PI / 2]) {
      const box = frame.inner(Math.sign(turn) * 0.12, 5.45, 2.5, turn);
      shell.box(box, -0.62, -0.2, -0.08, 0.62, 0.2, 0.08, DARK);
      for (const [k, hex, e] of [[-0.4, '#5a1512', 0], [0, '#ffb020', 0.8], [0.4, '#123f24', 0]] as const) shell.tube(box, [k, 0, 0.08], 0.13, [k, 0, 0.095], 0.12, 8, plain(hex, { rough: 0.35, e }), true);
      this.parts.glow(box, [0, 0, 0.3], '#ffae30', 1.7, 1.1, 3);
    }
    shell.box(frame, -0.12, 2.3, 0.08, 0.12, 2.8, 0.26, DARK);
    this.colliders.push({ type: 'circle', x, z, r: 0.14 });
  }

  /** 골목에 세워 둔 차: 승용차, 해치백, 승합차. 앞뒤로 자른 단면을 이어서 둥근 차체를 만든다. */
  private car([x, z, a, type, hue]: readonly [number, number, number, number, number]): void {
    const { frame, shell } = this.stand(x, z, a);
    const { length, width, stations } = CARS[type];
    const l = length / 2;
    const w = width / 2;
    // 땅의 기울기에 맞춘다.
    const ground = (lx: number, lz: number) => {
      const p = frame.at([lx, 0, lz]);
      return this.land.groundAt(p[0], p[2]) - frame.y;
    };
    const [front, back, right, left] = [ground(0, l * 0.65), ground(0, -l * 0.65), ground(w, 0), ground(-w, 0)];
    const lean = (p: V3): V3 => [p[0], p[1] + 0.04 + (front + back) / 2 + ((front - back) / (l * 1.3)) * p[2] + ((right - left) / width) * p[0], p[2]];
    const body = plain(['#e4e4e2', '#2a2d32', '#9da3a8', '#5f666d', '#2e4a72', '#d8d3c8', '#7a2a26'][hue], { rough: 0.2, metal: 0.1 });
    const glass = plain('#141a20', { rough: 0.06 });
    const seam = plain('#1b1c1e', { rough: 0.7 });
    /** 한 단면의 오른쪽 절반: 바닥, 옆구리 아래, 옆구리, 어깨, 창 위, 지붕 가운데 */
    const section = ([t, wide, belt, roof]: readonly [number, number, number, number]): V3[] => {
      const v = w * wide;
      const zz = l * t;
      const cabin = roof - belt > 0.12;
      const top = cabin ? v * 0.76 : v * 0.82;
      return [[v * 0.86, 0.2, zz], [v * 0.985, 0.36, zz], [v, 0.62, zz], [v * 0.94, belt, zz], [top, cabin ? roof - 0.06 : belt + 0.03, zz], [0, roof, zz]];
    };
    const rows = stations.map(section);
    const normal = (i: number, k: number): V3 => {
      const p = rows[i][Math.max(0, k - 1)];
      const q = rows[i][Math.min(5, k + 1)];
      const e = rows[Math.max(0, i - 1)][k];
      const f = rows[Math.min(rows.length - 1, i + 1)][k];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const v = [f[0] - e[0], f[1] - e[1], f[2] - e[2]];
      // 가운데 줄은 좌우가 이어지므로 옆으로 기울지 않는다.
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      return k === 5 ? [0, Math.max(n[1], 0.01), n[2]] : n;
    };
    const flip = (p: V3): V3 => [-p[0], p[1], p[2]];
    for (let i = 0; i < rows.length - 1; i++) {
      const glazed = (k: number) => {
        const tall = (j: number) => stations[j][3] - stations[j][2] > 0.12;
        // 옆 창은 양쪽 단면이 모두 객실일 때, 앞뒤 유리는 지붕이 솟기 시작하는 칸에 있다.
        return k === 3 ? tall(i) || tall(i + 1) : k === 4 && tall(i) !== tall(i + 1);
      };
      for (let k = 0; k < 5; k++) {
        const paint = glazed(k) ? glass : k === 0 ? { ...body, ao: [0.6, 0.9] as const } : body;
        const p = [rows[i + 1][k], rows[i][k], rows[i][k + 1], rows[i + 1][k + 1]] as const;
        const n = [normal(i + 1, k), normal(i, k), normal(i, k + 1), normal(i + 1, k + 1)] as const;
        shell.curved(frame, [lean(p[0]), lean(p[1]), lean(p[2]), lean(p[3])], n, paint);
        shell.curved(frame, [lean(flip(p[1])), lean(flip(p[0])), lean(flip(p[3])), lean(flip(p[2]))], [flip(n[1]), flip(n[0]), flip(n[3]), flip(n[2])], paint);
      }
    }
    // 앞뒤 끝면
    for (const [i, turn] of [[0, -1], [rows.length - 1, 1]] as const) {
      const r = rows[i];
      for (let k = 0; k < 5; k++) {
        const [p, q] = [r[k], r[k + 1]];
        const face = turn > 0 ? ([flip(p), p, q, flip(q)] as const) : ([p, flip(p), flip(q), q] as const);
        shell.quad(frame, lean(face[0]), lean(face[1]), lean(face[2]), lean(face[3]), [0, 0, 1, 1], k === 1 ? { ...body, ao: [0.75, 0.9] } : body);
      }
    }
    for (const side of [-1, 1]) for (const end of [0.62, -0.62]) {
      const c = lean([side * (w - 0.2), 0.27, end * l]);
      const o = lean([side * (w * 0.99), 0.27, end * l]);
      // 바퀴집과 타이어, 휠
      shell.tube(frame, c, 0.37, [o[0], o[1] + 0.03, o[2]], 0.37, 12, seam, true);
      shell.tube(frame, o, 0.3, [o[0] + side * 0.012, o[1], o[2]], 0.3, 12, DARK, true);
      shell.tube(frame, [o[0] + side * 0.012, o[1], o[2]], 0.19, [o[0] + side * 0.02, o[1], o[2]], 0.17, 9, METAL, true);
    }
    const nose = rows[rows.length - 1];
    const rear = rows[0];
    const patch = (lx: number, ly: number, lz: number, half: number, high: number, paint: Paint, back = false) => {
      const [m, k] = back ? [lx + half, lx - half] : [lx - half, lx + half];
      shell.quad(frame, lean([m, ly, lz]), lean([k, ly, lz]), lean([k, ly + high, lz]), lean([m, ly + high, lz]), [0, 0, 1, 1], paint);
    };
    for (const side of [-1, 1]) {
      patch(side * nose[2][0] * 0.74, 0.55, nose[0][2] + 0.012, 0.17, 0.13, plain('#f1f4f5', { rough: 0.1 }));
      patch(side * rear[2][0] * 0.78, 0.6, rear[0][2] - 0.012, 0.13, 0.16, plain('#8a1613', { rough: 0.2 }), true);
    }
    patch(0, 0.36, nose[0][2] + 0.014, 0.42, 0.12, seam);
    patch(0, 0.42, rear[0][2] - 0.014, 0.24, 0.11, plain('#e8e8e4', { rough: 0.6 }), true);
    this.colliders.push({ type: 'box', x, z, half: [w + 0.02, l + 0.02], angle: a });
  }

  /** 골목의 전봇대와 늘어진 전선 */
  private poles(line: readonly (readonly [number, number, number])[]): void {
    const tops = line.map(([x, z, a], i) => {
      const { frame, shell } = this.stand(x, z, a);
      const pole = plain('#9a958b', { rough: 0.9 });
      shell.tube(frame, [0, 0, 0], 0.17, [0, 9.2, 0], 0.11, 7, { ...pole, ao: [0.7, 1] });
      for (const y of [8.7, 7.6]) shell.box(frame, -0.95, y, -0.05, 0.95, y + 0.1, 0.05, METAL, 'fbtd');
      if (i % 2) shell.tube(frame, [0.42, 6.4, 0], 0.26, [0.42, 7.3, 0], 0.26, 8, plain('#8f979b', { rough: 0.55 }), true);
      shell.box(frame, -0.2, 1.5, 0.12, 0.2, 2.1, 0.22, plain('#b8b4aa'), 'frlt');
      this.colliders.push({ type: 'circle', x, z, r: 0.2 });
      return frame;
    });
    for (let i = 0; i < tops.length - 1; i++) {
      const shell = this.shellAt(line[i][0], line[i][1]);
      const flat = new Frame(0, 0, 0, 0);
      for (const [x, y, sag] of [[-0.85, 8.85, 0.5], [0, 8.85, 0.55], [0.85, 8.85, 0.45], [-0.5, 7.75, 0.8], [0.6, 7.75, 0.95]] as const) {
        const [p, q] = [tops[i].at([x, y, 0]), tops[i + 1].at([x, y, 0])];
        let before = p;
        const steps = 7;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const next: V3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
          const up = (v: V3): V3 => [v[0], v[1] + 0.028, v[2]];
          shell.quad(flat, before, next, up(next), up(before), [0, 0, 1, 1], DARK);
          shell.quad(flat, next, before, up(before), up(next), [0, 0, 1, 1], DARK);
          before = next;
        }
      }
    }
  }

  /** 보도 위의 배전함 */
  private cabinet([x, z, a]: readonly [number, number, number]): void {
    const { frame, shell } = this.stand(x, z, a);
    shell.box(frame, -0.62, 0, -0.32, 0.62, 0.14, 0.32, plain('#a7a298'));
    shell.box(frame, -0.55, 0.14, -0.27, 0.55, 1.35, 0.27, plain('#6f8580', { rough: 0.5 }));
    shell.box(frame, -0.6, 1.35, -0.32, 0.6, 1.42, 0.32, plain('#5c706c', { rough: 0.5 }));
    shell.box(frame, -0.02, 0.2, 0.27, 0.02, 1.3, 0.285, DARK, 'f');
    this.colliders.push({ type: 'box', x, z, half: [0.62, 0.32], angle: a });
  }

  /** 버스 정류장 */
  private shelter([x, z, a]: readonly [number, number, number]): void {
    const { frame, shell } = this.stand(x, z, a);
    const { parts } = this;
    const w = 2.1;
    for (const px of [-w, w]) for (const pz of [-0.62, 0.55]) shell.box(frame, px - 0.04, 0, pz - 0.04, px + 0.04, 2.45, pz + 0.04, DARK, 'fbrl');
    shell.box(frame, -w - 0.2, 2.45, -0.8, w + 0.2, 2.57, 0.85, DARK, 'fbrltd');
    shell.box(frame, -w, 2.42, -0.1, w, 2.45, 0.1, BULB, 'd');
    shell.box(frame, -w + 0.05, 0.35, -0.64, w - 0.05, 2.2, -0.61, FROST, 'fb');
    shell.box(frame, w - 0.02, 0.35, -0.6, w + 0.02, 2.2, 0.3, plain('#f2e6cc', { rough: 0.4, e: 0.34 }), 'rl');
    shell.box(frame, -1.5, 0.42, -0.5, 1, 0.48, -0.12, WOOD, 'fbrltd');
    for (const px of [-1.3, 0.8]) shell.box(frame, px - 0.03, 0, -0.45, px + 0.03, 0.42, -0.17, DARK, 'fbrl');
    parts.sign(shell, frame.inner(0, 2.78, 0.8), '바다전망', { size: 0.26, mode: 0, board: 2, ink: '#ffffff', icon: 'bus', power: 0.7, depth: 0.1 });
    parts.glow(frame, [0, 2.2, 0], '#ffe0b0', 3.4, 0.14);
    this.lamps.push({ at: new Vector3(...frame.at([0, 2.3, 0.1])), color: [1, 0.8, 0.55], power: 1.6, radius: 7 });
    this.colliders.push({ type: 'box', ...this.offset(frame, 0, -0.62), half: [w, 0.08], angle: a });
    for (const px of [-w, w]) this.colliders.push({ type: 'circle', ...this.offset(frame, px, 0.55), r: 0.08 });
  }

  private offset(frame: Frame, x: number, z: number): { x: number; z: number } {
    const p = frame.at([x, 0, z]);
    return { x: p[0], z: p[2] };
  }
}
