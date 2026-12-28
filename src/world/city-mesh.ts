import { BufferAttribute, BufferGeometry, Color } from 'three';

/** 도시의 면이 그려지는 방법. city-material.ts의 셰이더와 번호가 같아야 한다. */
export const KIND = {
  /** 벽: a = 벽의 무늬, b = 씨앗, e = 불 켜진 창의 비율(1이면 늘 켜짐) */
  wall: 0,
  /** 가게 유리: a = 실내 그림, b = 씨앗, c = 폭 * 8, 색 = 문틀, e = 불빛 */
  shop: 1,
  /** 간판: a = 방식, b = 바탕색, 색 = 글자색, e = 밝기 */
  sign: 2,
  /** 색만 있는 면: a = 무늬(0이면 없음) + 1, b = 거칠기, c = 금속성, e = 밤에 스스로 내는 빛 */
  plain: 3,
  /** 바닥: a = 무늬, c = 그림(0 없음, 1 횡단보도), e = 불빛에 물드는 정도 */
  floor: 4,
  /** 건물 가장자리의 LED 띠: a = 움직임, b = 씨앗 */
  led: 5,
} as const;

export interface Paint {
  kind: number;
  a?: number;
  b?: number;
  c?: number;
  /** 선형 색의 제곱근 */
  tint: readonly [number, number, number];
  e?: number;
  /** 아래쪽과 위쪽 꼭짓점의 그늘 */
  ao?: readonly [number, number];
}

const shared = new Color();
/** '#rrggbb'를 꼭짓점에 적는 값(선형 색의 제곱근)으로 바꾼다. */
export function tintOf(hex: string, scale = 1): [number, number, number] {
  const { r, g, b } = shared.set(hex);
  return [Math.sqrt(Math.min(1, r * scale)), Math.sqrt(Math.min(1, g * scale)), Math.sqrt(Math.min(1, b * scale))];
}

export type V3 = readonly [number, number, number];

/** 건물이나 부품의 좌표계. 앞쪽이 +z이고, angle은 캐릭터의 heading과 같다. */
export class Frame {
  private readonly c: number;
  private readonly s: number;

  constructor(readonly x: number, readonly y: number, readonly z: number, readonly angle: number) {
    this.c = Math.cos(angle);
    this.s = Math.sin(angle);
  }

  at([x, y, z]: V3): V3 {
    return [this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c];
  }

  inner(x: number, y: number, z: number, angle = 0): Frame {
    const p = this.at([x, y, z]);
    return new Frame(p[0], p[1], p[2], this.angle + angle);
  }
}

/** 꼭짓점의 자리에서 [해가 보이기 시작하는 높이의 기울기, 마주 보이는 건물의 기울기]를 구한다. */
export type Shade = (x: number, y: number, z: number, nx: number, nz: number) => readonly [number, number];
const open: Shade = () => [-1, 0];

const STRIDE = { position: 3, normal: 4, uv: 2, info: 4, tint: 4, shade: 4 } as const;

/** 도시의 면을 모아서 하나의 geometry로 만든다. */
export class Shell {
  private room = 4096;
  private position = new Float32Array(this.room * 3);
  private normal = new Int8Array(this.room * 4);
  private uv = new Float32Array(this.room * 2);
  private info = new Uint8Array(this.room * 4);
  private tint = new Uint8Array(this.room * 4);
  private shadeOf = new Int16Array(this.room * 4);
  private count = 0;
  /** 지금 짓는 건물의 그늘과, 건물이 선 땅의 높이 */
  shade: Shade = open;
  ground = 0;

  /** 지금까지 만든 면의 수. 다음에 만들 면의 번호이다. */
  get quads(): number {
    return this.count / 4;
  }

  get empty(): boolean {
    return this.count === 0;
  }

  private grow(): void {
    this.room *= 2;
    const copy = <T extends Float32Array | Int8Array | Uint8Array | Int16Array>(from: T, stride: number): T => {
      const to = new (from.constructor as new (n: number) => T)(this.room * stride);
      to.set(from as never);
      return to;
    };
    this.position = copy(this.position, 3);
    this.normal = copy(this.normal, 4);
    this.uv = copy(this.uv, 2);
    this.info = copy(this.info, 4);
    this.tint = copy(this.tint, 4);
    this.shadeOf = copy(this.shadeOf, 4);
  }

  /** 바깥에서 볼 때 왼쪽 아래, 오른쪽 아래, 오른쪽 위, 왼쪽 위의 순서로 적는다. uv는 [u0, v0, u1, v1]. */
  quad(frame: Frame, a: V3, b: V3, c: V3, d: V3, uv: readonly [number, number, number, number], paint: Paint, normal?: V3): void {
    if (this.count + 4 > this.room) this.grow();
    const [p0, p1, p2, p3] = [frame.at(a), frame.at(b), frame.at(c), frame.at(d)];
    let nx: number;
    let ny: number;
    let nz: number;
    if (normal) {
      const t = frame.at(normal);
      [nx, ny, nz] = [t[0] - frame.x, t[1] - frame.y, t[2] - frame.z];
    } else {
      // 한 변이 0인 삼각형도 있으므로 대각선으로 구한다.
      const [ux, uy, uz] = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const [vx, vy, vz] = [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]];
      nx = uy * vz - uz * vy;
      ny = uz * vx - ux * vz;
      nz = ux * vy - uy * vx;
    }
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    this.corner(p0, uv[0], uv[1], nx, ny, nz, paint, 0);
    this.corner(p1, uv[2], uv[1], nx, ny, nz, paint, 0);
    this.corner(p2, uv[2], uv[3], nx, ny, nz, paint, 1);
    this.corner(p3, uv[0], uv[3], nx, ny, nz, paint, 1);
  }

  /** 꼭짓점마다 법선이 다른 면. 둥근 물체에 쓴다. */
  curved(frame: Frame, points: readonly [V3, V3, V3, V3], normals: readonly [V3, V3, V3, V3], paint: Paint): void {
    if (this.count + 4 > this.room) this.grow();
    for (let k = 0; k < 4; k++) {
      const p = frame.at(points[k]);
      const n = frame.at(normals[k]);
      const [nx, ny, nz] = [n[0] - frame.x, n[1] - frame.y, n[2] - frame.z];
      const l = Math.hypot(nx, ny, nz) || 1;
      this.corner(p, k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0, nx / l, ny / l, nz / l, paint, k > 1 ? 1 : 0);
    }
  }

  private corner(p: V3, u: number, v: number, nx: number, ny: number, nz: number, { kind, tint, a = 0, b = 0, c = 0, e = 0, ao }: Paint, high: 0 | 1): void {
    const i = this.count++;
    const i4 = i * 4;
    this.position[i * 3] = p[0];
    this.position[i * 3 + 1] = p[1];
    this.position[i * 3 + 2] = p[2];
    this.normal[i4] = nx * 127;
    this.normal[i4 + 1] = ny * 127;
    this.normal[i4 + 2] = nz * 127;
    this.normal[i4 + 3] = (ao ? ao[high] : 1) * 127;
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = v;
    this.info[i4] = kind;
    this.info[i4 + 1] = a;
    this.info[i4 + 2] = b;
    this.info[i4 + 3] = c;
    this.tint[i4] = tint[0] * 255;
    this.tint[i4 + 1] = tint[1] * 255;
    this.tint[i4 + 2] = tint[2] * 255;
    this.tint[i4 + 3] = e * 255;
    const [sun, wall] = this.shade(p[0], p[1], p[2], nx, nz);
    this.shadeOf[i4] = clamp(sun / 4) * 32767;
    this.shadeOf[i4 + 1] = clamp(wall / 4) * 32767;
    this.shadeOf[i4 + 2] = clamp((p[1] - this.ground) / 160) * 32767;
  }

  /** 상자. faces에 적은 면만 만든다: f 앞(+z), b 뒤, r 오른쪽(+x), l 왼쪽, t 위, d 아래. size는 무늬 한 장의 크기(m)이다. */
  box(frame: Frame, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint, faces = 'fbrlt', size = 1): void {
    const s = 1 / size;
    for (const face of faces) {
      if (face === 'f') this.quad(frame, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0 * s, y0 * s, x1 * s, y1 * s], paint);
      else if (face === 'b') this.quad(frame, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [-x1 * s, y0 * s, -x0 * s, y1 * s], paint);
      else if (face === 'r') this.quad(frame, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [-z1 * s, y0 * s, -z0 * s, y1 * s], paint);
      else if (face === 'l') this.quad(frame, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [z0 * s, y0 * s, z1 * s, y1 * s], paint);
      else if (face === 't') this.quad(frame, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0 * s, -z1 * s, x1 * s, -z0 * s], paint);
      else this.quad(frame, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0 * s, z0 * s, x1 * s, z1 * s], paint);
    }
  }

  /** 두 점을 잇는 원통이나 원뿔대. 법선은 옆으로 부드럽게 둥글다. */
  tube(frame: Frame, from: V3, r0: number, to: V3, r1: number, sides: number, paint: Paint, cap = false): void {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const [dx, dy, dz] = [d[0] / l, d[1] / l, d[2] / l];
    // 축에 수직인 두 방향
    const flat = Math.abs(dy) > 0.9;
    let [ux, uy, uz] = flat ? [1 - dx * dx, -dx * dy, -dx * dz] : [dz, 0, -dx];
    const ul = Math.hypot(ux, uy, uz);
    [ux, uy, uz] = [ux / ul, uy / ul, uz / ul];
    const [wx, wy, wz] = [uy * dz - uz * dy, uz * dx - ux * dz, ux * dy - uy * dx];
    const ring = (p: V3, r: number, a: number): V3 => {
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r;
      return [p[0] + ux * c + wx * s, p[1] + uy * c + wy * s, p[2] + uz * c + wz * s];
    };
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const b = ((i + 1) / sides) * Math.PI * 2;
      const first = this.count;
      this.quad(frame, ring(from, r0, b), ring(from, r0, a), ring(to, r1, a), ring(to, r1, b), [0, 0, 1, 1], paint);
      const o = frame.at([0, 0, 0]);
      for (const [k, angle] of [[0, b], [1, a], [2, a], [3, b]] as const) {
        const n = frame.at(ring([0, 0, 0], 1, angle));
        this.normal.set([(n[0] - o[0]) * 127, (n[1] - o[1]) * 127, (n[2] - o[2]) * 127], (first + k) * 4);
      }
    }
    if (!cap) return;
    for (let i = 1; i < sides - 1; i += 2) {
      const p = [0, i, i + 1, Math.min(i + 2, sides)].map((k) => ring(to, r1, (k / sides) * Math.PI * -2));
      this.quad(frame, p[0], p[1], p[2], p[3], [0, 0, 1, 1], paint);
    }
  }

  build(): BufferGeometry {
    const n = this.count;
    const quads = n / 4;
    const index = n > 65535 ? new Uint32Array(quads * 6) : new Uint16Array(quads * 6);
    for (let q = 0; q < quads; q++) index.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position.slice(0, n * STRIDE.position), STRIDE.position));
    // 네 번째 값에 그늘이 들어 있으므로 three가 쓰는 이름(normal)을 피한다.
    geometry.setAttribute('facing', new BufferAttribute(this.normal.slice(0, n * STRIDE.normal), STRIDE.normal, true));
    geometry.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * STRIDE.uv), STRIDE.uv));
    geometry.setAttribute('info', new BufferAttribute(this.info.slice(0, n * STRIDE.info), STRIDE.info));
    geometry.setAttribute('tint', new BufferAttribute(this.tint.slice(0, n * STRIDE.tint), STRIDE.tint, true));
    geometry.setAttribute('shade', new BufferAttribute(this.shadeOf.slice(0, n * STRIDE.shade), STRIDE.shade, true));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
