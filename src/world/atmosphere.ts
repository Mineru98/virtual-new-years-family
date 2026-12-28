import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DataUtils,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  RawShaderMaterial,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { SkyClock } from './api';
import { SUN_AZIMUTH } from './layout';
import { light, PANO_FLOOR, PANO_WARP } from './light';
import { panoramaShader } from './panorama.glsl';

const RG = 6360;
const RT = 6460;
const T_SIZE = [256, 64] as const;
const M_SIZE = [64, 32] as const;
const BR = [5.802e-3, 13.558e-3, 33.1e-3];
const BM = 3.996e-3 * 1.35;
const AM = 4.4e-4 * 1.35;
const OZONE = [0.65e-3 * 1.25, 1.881e-3 * 1.25, 0.085e-3 * 1.25];

/** 시계의 값에 따른 모습. [시계, 해의 고도(도), 화면의 밝기 목표, 물안개, 연무, 밝기 차이를 남기는 정도] */
const LOOK: [number, number, number, number, number, number][] = [
  [0, -10.6, 0.045, 0.25, 1.0, 0.56],
  [0.3, -8.2, 0.075, 0.4, 1.0, 0.6],
  [0.55, -6, 0.115, 0.6, 1.0, 0.66],
  [0.75, -4.1, 0.155, 0.85, 1.05, 0.72],
  [0.9, -2.2, 0.18, 1.0, 1.1, 0.8],
  [1, -0.7, 0.195, 1.05, 1.15, 0.84],
  [1.1, 0.45, 0.205, 1.1, 1.15, 0.86],
  [1.25, 2.0, 0.235, 1.0, 1.1, 0.88],
  [1.5, 4.6, 0.29, 0.7, 1.0, 0.9],
  [1.75, 7.8, 0.345, 0.45, 0.9, 0.92],
  [2, 11.5, 0.4, 0.3, 0.8, 0.94],
];

/** 표의 값을 매끄러운 단조 곡선으로 잇는다. */
function lookAt(clock: number, column: 1 | 2 | 3 | 4 | 5): number {
  const x = Math.max(0, Math.min(2, clock));
  let i = 0;
  while (i < LOOK.length - 2 && LOOK[i + 1][0] <= x) i++;
  const slope = (k: number) => (LOOK[k + 1][column] - LOOK[k][column]) / (LOOK[k + 1][0] - LOOK[k][0]);
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === LOOK.length - 1) return slope(k - 1);
    const a = slope(k - 1);
    const b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const width = LOOK[i + 1][0] - LOOK[i][0];
  const t = (x - LOOK[i][0]) / width;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * LOOK[i][column] + (t3 - 2 * t2 + t) * width * tangent(i) + (3 * t2 - 2 * t3) * LOOK[i + 1][column] + (t3 - t2) * width * tangent(i + 1);
}

type RGB = [number, number, number];

/** 새벽부터 아침까지의 하늘. 대기 산란으로 색을 계산하고, 구름까지 그린 파노라마를 조금씩 갱신한다. */
export class Atmosphere implements SkyClock {
  value = 0;
  rate = 0;
  elevation = -0.2;
  readonly sunDirection = light.uSunDir.value;

  private readonly transmittance: Float32Array;
  private readonly multiple: Float32Array;
  private readonly targets: WebGLRenderTarget[];
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: RawShaderMaterial;
  /** 지금 보여 주는 두 장(a, b)과 그리고 있는 한 장 */
  private order = [0, 1, 2];
  private tile = 0;
  /** 달도 없는 하늘의 희미한 푸른빛 */
  private readonly floor = new Color();
  /** 해 뜨기 전 높은 하늘을 보랏빛에서 푸른빛으로 옮기는 색 */
  private readonly tint = new Color();
  private tuned = -1;
  private drawn = -1;
  private time = 0;
  private readonly columns: number;
  private readonly rows: number;

  constructor(
    private readonly renderer: WebGLRenderer,
    lut: ArrayBuffer,
    width: number,
  ) {
    const half = new Uint16Array(lut);
    const [tw, th] = T_SIZE;
    const [mw, mh] = M_SIZE;
    const split = tw * th * 4;
    const table = (from: number, w: number, h: number) => {
      const texture = new DataTexture(half.slice(from, from + w * h * 4), w, h, RGBAFormat, HalfFloatType);
      texture.minFilter = LinearFilter;
      texture.magFilter = LinearFilter;
      texture.needsUpdate = true;
      return texture;
    };
    this.transmittance = Float32Array.from(half.subarray(0, split), (v) => DataUtils.fromHalfFloat(v));
    this.multiple = Float32Array.from(half.subarray(split), (v) => DataUtils.fromHalfFloat(v) / 1000);

    const height = width / 4;
    this.columns = 16;
    this.rows = 6;
    this.targets = [0, 1, 2].map(() => {
      const target = new WebGLRenderTarget(width, height, { type: HalfFloatType, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, generateMipmaps: true });
      target.scissorTest = true;
      return target;
    });
    light.uPanoLods.value = Math.floor(Math.log2(width));
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      ...panoramaShader,
      defines: { PANO_WARP, PANO_FLOOR },
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uT: { value: table(0, tw, th) },
        uM: { value: table(split, mw, mh) },
        uSunDir: { value: new Vector3() },
        uSunAz: light.uSunAz,
        uExposure: { value: 1 },
        uDrift: { value: new Vector2() },
        uCloudAmbient: { value: new Color() },
        uCurve: { value: 1 },
        uKey: { value: 0.2 },
        uFloor: { value: new Color() },
        uTint: { value: new Color() },
        uDawn: { value: 0 },
      },
    });
    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new Mesh(triangle, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.tune();
    this.redraw();
  }

  /** 시계를 크게 옮겼을 때 하늘 전체를 바로 다시 그린다. */
  redraw(): void {
    this.begin();
    for (let i = 0; i < this.columns * this.rows; i++) this.drawTile(i);
    this.publish();
    this.order = [this.order[1], this.order[1], this.order[2]];
    this.show(1);
    // 같은 그림을 두 번 가리키고 있으므로 남은 두 장을 다시 나눈다.
    const shown = this.order[1];
    const rest = [0, 1, 2].filter((i) => i !== shown);
    this.order = [rest[0], shown, rest[1]];
    light.uPanoA.value = this.targets[shown].texture;
    this.begin();
  }

  /** 시간을 바로 옮기고 하늘을 다시 그린다. */
  snap(value: number): void {
    this.value = value;
    this.tune();
    this.redraw();
  }

  update(dt: number, time: number): void {
    this.value = Math.max(0, Math.min(2, this.value + this.rate * dt));
    if (Math.abs(this.value - this.tuned) > 0.0004) this.tune();
    const gap = Math.abs(this.value - this.drawn);
    if (gap > 0.5) {
      this.redraw();
      return;
    }
    this.time = time;
    const count = this.columns * this.rows;
    // 하늘을 빨리 넘길 때는 한 프레임에 여러 조각을 그려서 따라잡는다.
    for (let n = Math.min(14, 1 + Math.floor(gap * 120)); n > 0; n--) {
      this.drawTile(this.tile++);
      if (this.tile < count) continue;
      this.publish();
      this.begin();
      break;
    }
    this.show(Math.min(1, (this.tile + 1) / count));
  }

  private begin(): void {
    this.tile = 0;
    this.drawn = this.value;
    const u = this.material.uniforms;
    u.uSunDir.value.copy(this.sunDirection);
    u.uExposure.value = light.uExposure.value;
    u.uCurve.value = lookAt(this.value, 5);
    u.uKey.value = lookAt(this.value, 2);
    u.uFloor.value.copy(this.floor);
    u.uTint.value.copy(this.tint);
    u.uDawn.value = 1 - smooth(-7, -0.5, lookAt(this.value, 1));
    u.uDrift.value.set(this.time * 0.006, this.time * 0.0024);
  }

  private publish(): void {
    const [a, b, building] = this.order;
    this.order = [b, building, a];
    light.uPanoA.value = this.targets[b].texture;
    light.uPanoB.value = this.targets[building].texture;
  }

  private show(mix: number): void {
    light.uPanoB.value = this.targets[this.order[1]].texture;
    light.uPanoMix.value = mix;
  }

  private drawTile(i: number): void {
    const target = this.targets[this.order[2]];
    const w = target.width / this.columns;
    const h = target.height / this.rows;
    const x = Math.floor((i % this.columns) * w);
    const y = Math.floor(Math.floor(i / this.columns) * h);
    target.scissor.set(x, y, Math.ceil(w) + 1, Math.ceil(h) + 1);
    // 밉맵은 마지막 조각을 그린 뒤 한 번만 만든다.
    target.texture.generateMipmaps = i === this.columns * this.rows - 1;
    const { renderer } = this;
    const before = renderer.getRenderTarget();
    const { autoClear, toneMapping } = renderer;
    renderer.autoClear = false;
    renderer.toneMapping = 0;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
    renderer.toneMapping = toneMapping;
  }

  /** 시계에 맞게 해의 위치와 노출, 주변 빛의 색을 다시 계산한다. */
  private tune(): void {
    const c = (this.tuned = this.value);
    this.elevation = (lookAt(c, 1) * Math.PI) / 180;
    const cos = Math.cos(this.elevation);
    this.sunDirection.set(Math.cos(SUN_AZIMUTH) * cos, Math.sin(this.elevation), Math.sin(SUN_AZIMUTH) * cos);
    light.uSunAngle.value = this.elevation;

    const rad = Math.PI / 180;
    const ring = (el: number, azimuths: number[]): RGB => {
      const sum: RGB = [0, 0, 0];
      for (const az of azimuths) this.radiance(el * rad, az * rad).forEach((v, k) => (sum[k] += v / azimuths.length));
      return sum;
    };
    const up = ring(62, [0, 90, 180, 270]);
    const middle = ring(24, [60, 150, 210, 300]);
    const toSun = ring(7, [-28, -8, 8, 28]);
    const away = ring(9, [150, 180, 210]);
    const luma = (v: RGB) => v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
    const mean = luma(up) * 0.3 + luma(middle) * 0.25 + luma(toSun) * 0.3 + luma(away) * 0.15;
    const key = lookAt(c, 2);
    const curve = lookAt(c, 5);
    const exposure = key / Math.max(mean, 1e-9);
    light.uExposure.value = exposure;
    // panorama.glsl.ts의 shape와 같은 계산
    const shaped = (v: RGB): RGB => {
      const k = Math.pow(Math.max((luma(v) * exposure) / key, 1e-7), curve - 1);
      return [v[0] * k, v[1] * k, v[2] * k];
    };
    const cloudy: RGB = [up[0] * 0.6 + middle[0] * 0.4, up[1] * 0.6 + middle[1] * 0.4, up[2] * 0.6 + middle[2] * 0.4];
    this.material.uniforms.uCloudAmbient.value.setRGB(...cloudy);
    const night = 1 - smooth(-5, 3, lookAt(c, 1));
    light.uNight.value = night;
    light.uFrost.value = 1 - 0.75 * smooth(0.5, 9, lookAt(c, 1));
    const blue = 1 - smooth(-6, 1.5, lookAt(c, 1));
    this.tint.setRGB(1 - 0.52 * blue, 1 + 0.02 * blue, 1 + 0.06 * blue);
    for (const v of [up, middle]) [v[0], v[1], v[2]] = [v[0] * this.tint.r, v[1] * this.tint.g, v[2] * this.tint.b];
    for (const v of [up, middle, toSun, away]) v.splice(0, 3, ...shaped(v));

    const set = (color: Color, parts: [RGB, number][]) => {
      color.setRGB(0, 0, 0);
      for (const [rgb, w] of parts) {
        color.r += rgb[0] * w * exposure;
        color.g += rgb[1] * w * exposure;
        color.b += rgb[2] * w * exposure;
      }
    };
    set(light.uAmbUp.value, [[up, 0.62], [middle, 0.38]]);
    set(light.uAmbSun.value, [[toSun, 0.62], [middle, 0.1]]);
    set(light.uAmbAway.value, [[away, 0.36], [middle, 0.1]]);
    set(light.uBounce.value, [[up, 0.12], [middle, 0.08], [toSun, 0.05]]);
    this.floor.setRGB(0.003, 0.0085, 0.0225).multiplyScalar(night);
    light.uAmbUp.value.add(this.floor);
    // 그늘에는 붉은 하늘빛 대신 높은 하늘의 푸른빛이 조금 더 들게 한다.
    const cool = (color: Color, amount: number) => {
      const l = color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
      color.lerp(new Color(l * 0.76, l * 1.04, l * 1.5), amount);
    };
    cool(light.uAmbUp.value, 0.45);
    cool(light.uAmbAway.value, 0.35);
    cool(light.uAmbSun.value, 0.12);
    // 해 뜨기 전에는 하늘에 맞춘 노출로는 사람이 새까맣게 보이므로 주변 빛을 더 준다.
    const lift = 1 + 1.5 * (1 - smooth(-5, 1, lookAt(c, 1)));
    light.uAmbUp.value.multiplyScalar(1.6 * lift);
    light.uAmbAway.value.multiplyScalar(1.3 * lift);
    light.uAmbSun.value.multiplyScalar(1 + (lift - 1) * 0.4);

    // 해의 원반이 수평선 위로 나온 만큼만 직접 비춘다. 금빛이 또렷하도록 실제보다 조금 일찍, 조금 세게 준다.
    const disc = smooth(-0.9, 0.9, lookAt(c, 1));
    const sun = this.sunlight(0.02, Math.sin(Math.max(this.elevation, 0.4 * rad)));
    const boost = (disc * exposure * 1.35) / Math.PI;
    const sunLuma = luma(sun) * boost;
    // 수평선의 해는 너무 붉어서 땅의 색이 모두 사라진다. 금빛을 섞어 준다.
    light.uSun.value.setRGB(sun[0] * boost, sun[1] * boost, sun[2] * boost).lerp(new Color(sunLuma * 1.52, sunLuma * 0.92, sunLuma * 0.46), 0.68);
    light.uAir.value.set(lookAt(c, 3) * 0.0017, 1 / 11, lookAt(c, 4) * 0.00016, 1);
  }

  /** 해 원반의 아래쪽과 위쪽 색. 수평선에 가까울수록 붉고 어둡다. */
  disc(low: Color, high: Color, radius: number): void {
    const strength = light.uExposure.value * 210;
    const limit = 13 + 34 * smooth(1, 9, (this.elevation * 180) / Math.PI);
    for (const [color, offset] of [[low, -radius], [high, radius]] as const) {
      const [r, g, b] = this.sunlight(0.02, Math.sin(Math.max(this.elevation + offset * 0.85, 0.0008)));
      // 카메라가 담을 수 있는 밝기로 누르면서 색은 남긴다.
      const peak = Math.max(r, g, b) * strength;
      const scale = (strength * limit) / (limit + peak);
      color.setRGB(r * scale, g * scale * 0.8, b * scale * 0.55);
    }
  }

  private lookup(table: Float32Array, [w, h]: readonly [number, number], u: number, v: number): RGB {
    const x = Math.max(0, Math.min(w - 1.001, u * (w - 1)));
    const y = Math.max(0, Math.min(h - 1.001, v * (h - 1)));
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const i = (iy * w + ix) * 4;
    const at = (k: number) => (table[i + k] * (1 - fx) + table[i + 4 + k] * fx) * (1 - fy) + (table[i + w * 4 + k] * (1 - fx) + table[i + w * 4 + 4 + k] * fx) * fy;
    return [at(0), at(1), at(2)];
  }

  /** 높이 h(km)에서 천정각의 코사인이 mu인 해가 얼마나 비치는지 */
  private sunlight(h: number, mu: number): RGB {
    const r = RG + h;
    const horizon = -Math.sqrt(Math.max(0, 1 - (RG / r) ** 2));
    if (mu <= horizon) return [0, 0, 0];
    return this.lookup(this.transmittance, T_SIZE, Math.cbrt((mu - horizon) / (1 - horizon)), Math.sqrt(Math.min(1, h / 100)));
  }

  /** 땅에서 고도 el, 해로부터의 방위각 az 방향으로 본 맑은 하늘의 밝기. panorama.glsl.ts의 계산과 같다. */
  private radiance(el: number, az: number): RGB {
    const mu = Math.sin(el);
    const sunMu = Math.sin(this.elevation);
    const cosine = mu * sunMu + Math.cos(el) * Math.cos(this.elevation) * Math.cos(az);
    const r0 = RG + 0.02;
    const length = -r0 * mu + Math.sqrt(r0 * r0 * (mu * mu - 1) + RT * RT);
    const phaseR = 0.0596831 * (1 + cosine * cosine);
    const g = 0.76;
    const phaseM = (0.1193662 * (1 - g * g) * (1 + cosine * cosine)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * cosine, 1.5));
    const through = [1, 1, 1];
    const sum: RGB = [0, 0, 0];
    const steps = 22;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) ** 2.2 * length;
      const b = ((i + 1) / steps) ** 2.2 * length;
      const t = (a + b) / 2;
      const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu);
      const h = Math.max(0, r - RG);
      const dr = Math.exp(-h / 8);
      const dm = Math.exp(-h / 1.2);
      const dz = Math.max(0, 1 - Math.abs(h - 25) / 15);
      const local = (r0 * sunMu + t * cosine) / r;
      const direct = this.sunlight(h, local);
      const many = this.lookup(this.multiple, M_SIZE, 0.5 + 0.5 * Math.cbrt(local), Math.sqrt(Math.min(1, h / 100)));
      for (let k = 0; k < 3; k++) {
        const e = BR[k] * dr + (BM + AM) * dm + OZONE[k] * dz;
        const s = Math.exp(-e * (b - a));
        const area = (through[k] * (1 - s)) / Math.max(e, 1e-9);
        sum[k] += area * (direct[k] * (BR[k] * dr * phaseR + BM * dm * phaseM) + many[k] * (BR[k] * dr + BM * dm));
        through[k] *= s;
      }
    }
    return sum;
  }
}

function smooth(from: number, to: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
