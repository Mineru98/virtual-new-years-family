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
import { SUN_AZIMUTH, map } from './layout';
import { light, PANO_FLOOR, PANO_WARP } from './light';
import { panoramaShader } from './panorama.glsl';
import { HOUR, MIDNIGHT, showSeconds, SHOW_SECONDS } from './timeline';

const RG = 6360;
const RT = 6460;
const T_SIZE = [256, 64] as const;
const M_SIZE = [64, 32] as const;
const BR = [5.802e-3, 13.558e-3, 33.1e-3];
const BM = 3.996e-3 * 1.35;
const AM = 4.4e-4 * 1.35;
const OZONE = [0.65e-3 * 1.25, 1.881e-3 * 1.25, 0.085e-3 * 1.25];

type Look = [number, number, number, number, number, number];

/** 해가 지는 방위각. 도시와 산 너머 서남서쪽이다. */
const DUSK_AZIMUTH = (162 * Math.PI) / 180;
/** 가장 어두운 때. 이때 하늘의 기준을 해가 진 쪽에서 해가 뜰 쪽으로 옮긴다. */
const TURN = -0.62;
/** 달이 바다에서 떠오르는 때 */
const MOONRISE = -0.8;
/** 도시의 불빛이 밤하늘에 번지는 정도. 등대마을은 작은 마을이라 거의 없다. */
const CITY = map.bridge ? 1 : 0.3;

/** 12월 31일 저녁부터 한밤까지. 열의 뜻은 LOOK과 같다. */
const EVENING: Look[] = [
  [-2, -0.9, 0.225, 0.5, 1.15, 0.82],
  [-1.88, -3.2, 0.175, 0.55, 1.1, 0.68],
  [-1.76, -5.4, 0.125, 0.55, 1.05, 0.6],
  [-1.6, -8.4, 0.07, 0.5, 1.0, 0.56],
  [-1.5, -10.8, 0.036, 0.45, 1.0, 0.56],
  [-1.36, -13.5, 0.016, 0.4, 1.0, 0.6],
  [-0.62, -16, 0.009, 0.3, 0.9, 0.6],
  [-0.3, -13.5, 0.02, 0.25, 0.95, 0.58],
  [0, -10.6, 0.045, 0.25, 1.0, 0.56],
];

/** 시계의 값에 따른 모습. [시계, 해의 고도(도), 화면의 밝기 목표, 물안개, 연무, 밝기 차이를 남기는 정도] */
const LOOK: Look[] = [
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
  const table = clock < 0 ? EVENING : LOOK;
  const last = table.length - 1;
  const x = Math.max(table[0][0], Math.min(table[last][0], clock));
  let i = 0;
  while (i < last - 1 && table[i + 1][0] <= x) i++;
  const slope = (k: number) => (table[k + 1][column] - table[k][column]) / (table[k + 1][0] - table[k][0]);
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === last) return slope(k - 1);
    const a = slope(k - 1);
    const b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const width = table[i + 1][0] - table[i][0];
  const t = (x - table[i][0]) / width;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * table[i][column] + (t3 - 2 * t2 + t) * width * tangent(i) + (3 * t2 - 2 * t3) * table[i + 1][column] + (t3 - t2) * width * tangent(i + 1);
}

type RGB = [number, number, number];

/** 섣달그믐 저녁부터 새해 아침까지의 하늘. 대기 산란으로 색을 계산하고, 구름까지 그린 파노라마를 조금씩 갱신한다. */
export class Atmosphere implements SkyClock {
  value = 0;
  rate = 0;
  running = true;
  gala: number | null = null;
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
  /** 도시의 불빛이 낮은 하늘에 번지는 색과, 한밤의 수평선에 남는 옅은 빛 */
  private readonly glow = new Color();
  private readonly haze = new Color();
  /** 지평선 아래의 해가 하늘에 남기는 빛. 한밤에는 0이 된다. */
  private gleam = 1;
  private tuned = NaN;
  private drawn = NaN;
  /** 지금 보이는 파노라마와 새로 그리고 있는 파노라마가 기준으로 삼은 해의 방위각 */
  private azimuth = SUN_AZIMUTH;
  private building = SUN_AZIMUTH;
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
        uSunAz: { value: new Vector2(1, 0) },
        uGlow: { value: new Color() },
        uExposure: { value: 1 },
        uDrift: { value: new Vector2() },
        uCloudAmbient: { value: new Color() },
        uCurve: { value: 1 },
        uKey: { value: 0.2 },
        uFloor: { value: new Color() },
        uTint: { value: new Color() },
        uDawn: { value: 0 },
        uDusk: { value: 0 },
        uGleam: { value: 1 },
        uHaze: { value: new Color() },
        uNorth: { value: 0 },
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
    this.tune();
    this.begin();
  }

  /** 시간을 바로 옮기고 하늘을 다시 그린다. */
  snap(value: number): void {
    this.value = value;
    this.tune();
    this.redraw();
  }

  update(dt: number, time: number): void {
    this.value = Math.max(HOUR.dusk, Math.min(HOUR.morning, this.value + this.rate * dt));
    this.celebrate();
    if (!(Math.abs(this.value - this.tuned) < 0.0004)) this.tune();
    const gap = Math.abs(this.value - this.drawn);
    if (!(gap < 0.5)) {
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
    this.building = this.value < TURN ? DUSK_AZIMUTH : SUN_AZIMUTH;
    u.uSunAz.value.set(Math.cos(this.building), Math.sin(this.building));
    u.uGlow.value.copy(this.glow);
    u.uExposure.value = light.uExposure.value;
    u.uCurve.value = lookAt(this.value, 5);
    u.uKey.value = lookAt(this.value, 2);
    u.uFloor.value.copy(this.floor);
    u.uTint.value.copy(this.tint);
    u.uDawn.value = 1 - smooth(-7, -0.5, lookAt(this.value, 1));
    u.uDusk.value = this.value < TURN ? 1 : 0;
    // 구름이 많은 쪽은 해의 방위가 바뀌어도 그대로이다.
    u.uNorth.value = this.building - SUN_AZIMUTH;
    u.uGleam.value = this.gleam;
    u.uHaze.value.copy(this.haze);
    u.uDrift.value.set(this.time * 0.006, this.time * 0.0024);
  }

  private publish(): void {
    const [a, b, building] = this.order;
    if (this.building !== this.azimuth) {
      // 기준이 바뀐 그림은 앞의 그림과 섞을 수 없으므로 두 장을 한꺼번에 바꾼다. 한밤이라 두 하늘이 거의 같다.
      this.azimuth = this.building;
      light.uSunAz.value.set(Math.cos(this.azimuth), Math.sin(this.azimuth));
      this.order = [a, building, b];
      light.uPanoA.value = light.uPanoB.value = this.targets[building].texture;
      this.tune();
      return;
    }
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
    const azimuth = c < TURN ? DUSK_AZIMUTH : SUN_AZIMUTH;
    this.sunDirection.set(Math.cos(azimuth) * cos, Math.sin(this.elevation), Math.sin(azimuth) * cos);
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
    /** 해의 빛이 모두 사라진 한밤이면 1. 저녁에는 도시의 불빛 때문에 일찍부터 하늘이 까맣지 않다. */
    const deep = c >= 0 ? 0 : c < TURN ? smooth(-2.5, -11, lookAt(c, 1)) : smooth(-10.6, -14.5, lookAt(c, 1));
    // 서리는 새벽에 내린다.
    light.uFrost.value = (1 - 0.75 * smooth(0.5, 9, lookAt(c, 1))) * (0.15 + 0.85 * smooth(-0.7, 0, c));
    const blue = 1 - smooth(-6, 1.5, lookAt(c, 1));
    this.tint.setRGB(1 - 0.52 * blue, 1 + 0.02 * blue, 1 + 0.06 * blue);
    for (const v of [up, middle]) [v[0], v[1], v[2]] = [v[0] * this.tint.r, v[1] * this.tint.g, v[2] * this.tint.b];
    for (const v of [up, middle, toSun, away]) v.splice(0, 3, ...shaped(v));

    this.gleam = c < 0 ? smooth(-15.6, -10.6, lookAt(c, 1)) : 1;
    const bright = exposure * this.gleam;
    const set = (color: Color, parts: [RGB, number][]) => {
      color.setRGB(0, 0, 0);
      for (const [rgb, w] of parts) {
        color.r += rgb[0] * w * bright;
        color.g += rgb[1] * w * bright;
        color.b += rgb[2] * w * bright;
      }
    };
    set(light.uAmbUp.value, [[up, 0.62], [middle, 0.38]]);
    set(light.uAmbSun.value, [[toSun, 0.62], [middle, 0.1]]);
    set(light.uAmbAway.value, [[away, 0.36], [middle, 0.1]]);
    set(light.uBounce.value, [[up, 0.12], [middle, 0.08], [toSun, 0.05]]);
    this.floor.setRGB(0.003 + 0.0075 * deep, 0.0085 + 0.0115 * deep, 0.0225 + 0.0255 * deep).multiplyScalar(night);
    this.haze.setRGB(0.02, 0.026, 0.04).multiplyScalar(deep);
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
    // 도시의 불빛은 낮은 하늘에 번지고, 육지 쪽에서 사람과 땅을 은은하게 비춘다.
    const lights = CITY * smooth(-0.5, -7, lookAt(c, 1)) * (1 - 0.7 * smooth(-0.6, 0.02, c)) * (1 - smooth(0, 0.6, c));
    this.glow.setRGB(0.05, 0.034, 0.03).multiplyScalar(lights);
    const dusk = this.azimuth === DUSK_AZIMUTH;
    const [landward, seaward] = dusk ? [light.uAmbSun.value, light.uAmbAway.value] : [light.uAmbAway.value, light.uAmbSun.value];
    const town = new Color(0.18, 0.14, 0.118).multiplyScalar(map.bridge ? lights : lights * 1.8);
    landward.add(town);
    // 어두운 바닷가에서도 휴대폰 화면으로 얼굴이 보여야 한다.
    light.uAmbUp.value.add(new Color(0.036, 0.037, 0.046).multiplyScalar(deep));
    seaward.add(new Color(0.04, 0.043, 0.056).multiplyScalar(deep));
    // litChunk에서 위를 보는 면은 해 쪽 빛을 반대쪽 빛보다 조금 덜 받는다. 방위가 바뀔 때 땅의 밝기가 튀지 않게 채운다.
    if (dusk) light.uAmbUp.value.add(town.multiplyScalar(0.052));
    light.uBounce.value.add(new Color(0.012, 0.009, 0.008).multiplyScalar(lights));
    this.stars.value = 1 - (map.bridge ? 0.55 : 0.2) * smooth(-0.35, -0.75, c);
    this.moon(c);

    // 해의 원반이 수평선 위로 나온 만큼만 직접 비춘다. 금빛이 또렷하도록 실제보다 조금 일찍, 조금 세게 준다.
    const disc = smooth(-0.9, 0.9, lookAt(c, 1));
    const sun = this.sunlight(0.02, Math.sin(Math.max(this.elevation, 0.4 * rad)));
    const boost = (disc * exposure * 1.35) / Math.PI;
    const sunLuma = luma(sun) * boost;
    // 수평선의 해는 너무 붉어서 땅의 색이 모두 사라진다. 금빛을 섞어 준다.
    light.uSun.value.setRGB(sun[0] * boost, sun[1] * boost, sun[2] * boost).lerp(new Color(sunLuma * 1.52, sunLuma * 0.92, sunLuma * 0.46), 0.68);
    light.uAir.value.set(lookAt(c, 3) * 0.0017, 1 / 11, lookAt(c, 4) * 0.00016, 1);
  }

  /** 별이 또렷한 정도. 저녁에는 도시의 불빛에 묻힌다. */
  readonly stars = { value: 1 };

  /** 드론쇼가 끝날 무렵 바다에서 그믐달이 떠올라, 새벽에는 남동쪽 하늘에 걸린다. */
  private moon(c: number): void {
    const t = Math.max(-0.05, Math.min(1, (c - MOONRISE) / -MOONRISE));
    const az = (-15 + 77.3 * t) * (Math.PI / 180);
    const el = (-1.2 + 26.1 * Math.sin(Math.max(t, -0.05) * (Math.PI / 2))) * (Math.PI / 180);
    light.uMoonDir.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const low = Math.max(0, 1 - Math.max(0, el) / 0.3);
    const seen = smooth(-0.015, 0.012, el);
    light.uMoon.value.setRGB(1, 0.93 - 0.22 * low, 0.8 - 0.42 * low).multiplyScalar(seen);
    // 물에 길게 비치는 빛은 해가 있으면 해, 없으면 달에서 온다.
    const moonlit = lookAt(c, 1) < -3;
    light.uGlintDir.value.copy(moonlit ? light.uMoonDir.value : this.sunDirection);
    if (moonlit) light.uGlint.value.copy(light.uMoon.value).multiplyScalar(0.05 * smooth(-3, -8, lookAt(c, 1)));
    else light.uGlint.value.copy(light.uSun.value).multiplyScalar(Math.PI);
  }

  /** 드론쇼와 새해 0시에 맞춰 다리와 도시의 불빛이 바뀐다. */
  private celebrate(): void {
    const s = showSeconds(this.value);
    light.uShow.value = s === null ? 0 : smooth(0, 5, s) * smooth(SHOW_SECONDS, SHOW_SECONDS - 9, s);
    const since = (this.value - MIDNIGHT) / ((HOUR.showEnd - HOUR.showStart) / SHOW_SECONDS);
    light.uGala.value = since < 0 || since > 60 ? 0 : smooth(0, 0.5, since) * Math.exp(-since / 12);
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
