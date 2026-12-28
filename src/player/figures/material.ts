import { MeshStandardMaterial, Vector2, Vector3, type Texture } from 'three';
import { DYES, dyeInto } from './palette';
import { light } from '../../world/light';
import type { FigureId } from '../family';

type Compile = MeshStandardMaterial['onBeforeCompile'];

/** 표정을 옮기는 거리의 단위(m). 꼭짓점에는 -1..1로 저장한다. */
export const FACE_UNIT = 0.02;

/**
 * 꼭짓점마다 적힌 값(dye)
 * x: 색 번호 + 16 x 성질(1 무늬 띠, 2 구멍 뚫린 텍스처, 4 살갗, 8 텍스처를 쓰지 않음)
 * y: 그 부분 텍스처의 평균 밝기의 제곱근. 0이면 텍스처의 색을 그대로 둔다.
 * z: 가려진 정도, w: 매끄러운 정도(0이면 텍스처의 거칠기를 쓴다)
 */
const vertexHead = /* glsl */ `
attribute vec4 dye;
attribute vec3 blinkTo, smileTo;
uniform vec3 uDye[${DYES.length}];
uniform vec2 uFace;
flat varying vec4 vTone;
flat varying vec4 vTrait;
varying float vShade;
flat varying float vGloss;
flat varying float vHair;`;

const vertexBody = /* glsl */ `
vec3 transformed = position + (blinkTo * uFace.x + smileTo * uFace.y) * ${FACE_UNIT.toFixed(3)};
{
  int code = int(dye.x + 0.5);
  float mean = dye.y / 255.0;
  vTone = vec4(uDye[code & 15], mean * mean);
  vTrait = vec4(float((code >> 4) & 1), float((code >> 5) & 1), float((code >> 6) & 1), float((code >> 7) & 1));
  vShade = dye.z / 255.0;
  vGloss = dye.w / 255.0;
  vHair = (code & 15) == ${DYES.indexOf('hair')} ? 1.0 : 0.0;
}`;

const fragmentHead = /* glsl */ `
flat varying vec4 vTone;
flat varying vec4 vTrait;
varying float vShade;
flat varying float vGloss;
flat varying float vHair;
uniform vec3 uDye[${DYES.length}];
uniform float uFine, uDollNight;`;

/** 올의 굵기와 짜임은 텍스처의 밝기 비율로 남기고, 색만 그 사람의 색으로 바꾼다. */
const fragmentColor = /* glsl */ `
vec4 texel = texture2D(map, vMapUv);
vec4 orm = texture2D(roughnessMap, vRoughnessMapUv);
if (vTrait.y > 0.5 && texel.a < 0.5) discard;
float light_ = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
float shade = vShade;
if (vTrait.w > 0.5) {
  diffuseColor.rgb = vTone.rgb;
} else if (vTone.a <= 0.0) {
  diffuseColor.rgb = texel.rgb * vTone.rgb;
  // 얼굴과 뒷머리 텍스처의 그늘은 모자를 쓴 모습에 맞춰져 있어서, 꼭짓점에 구워 둔 그늘만 쓴다.
  if (vTrait.z < 0.5) shade *= mix(1.0, orm.r, 0.8);
} else {
  vec3 base = vTone.rgb;
  float mean = vTone.a;
  if (vTrait.x > 0.5) {
    // 스웨터의 무늬: 흰 실과 붉은 실을 찾아서 다른 색 실로 바꿔 짠다.
    float white = smoothstep(0.32, 0.5, texel.g);
    float red = smoothstep(0.12, 0.3, texel.r - texel.b) * (1.0 - white);
    base = mix(mix(base, uDye[15], white), uDye[7], red);
    mean = mix(mix(mean, 0.78, white), 0.24, red);
  }
  // 어두운 텍스처를 밝은 색으로 바꿀 때 틈이 너무 까맣게 남지 않게 한다.
  float ratio = light_ / mean;
  ratio = mix(ratio, sqrt(max(ratio, 0.0)), 0.35);
  diffuseColor.rgb = base * min(ratio, 1.9);
  if (vTrait.z < 0.5) shade *= mix(1.0, orm.r, 0.7);
}
diffuseColor.rgb *= vTrait.z > 0.5 ? pow(vec3(shade), vec3(0.62, 0.95, 1.0)) : vec3(shade);`;

const fragmentRough = 'float roughnessFactor = vGloss > 0.0 ? 1.0 - vGloss : orm.g;';

const fragmentNormal = /* glsl */ `
// 털과 머리카락 조각은 뒷면도 앞면과 같은 쪽에서 빛을 받아야 끝이 어둡게 뜨지 않는다.
if (vTrait.y > 0.5) {
  normal *= gl_FrontFacing ? 1.0 : -1.0;
  // 털은 빛을 머금어서 가장자리까지 밝다.
  normal = normalize(normal + vec3(0.0, 0.0, 0.7));
}
if (uFine < 0.5) {
  // 가벼운 모습은 면이 커서 법선이 눈의 반대쪽으로 넘어가기 쉽다. 역광에서 조각조각 번쩍이지 않게 눈 쪽으로 세운다.
  vec3 toEye = normalize(vViewPosition);
  normal = normalize(normal + toEye * mix(max(0.0, 0.2 - dot(normal, toEye)), 0.7, vHair));
} else if (vTrait.w < 0.5) {
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale;
  normal = normalize(tbn * mapN);
}`;

/** 유리알, 안경테, 눈동자처럼 매끄러운 것에는 하늘이 비친다. */
const fragmentShine = /* glsl */ `
// 밤에는 거리의 불빛이 얼굴 쪽을 은은하게 비춘다고 본다.
outgoingLight += diffuseColor.rgb * vec3(1.0, 0.8, 0.62) * (uDollNight * 0.075 * (1.0 - vAirShare) * (0.35 + 0.65 * max(dot(normal, normalize(vViewPosition)), 0.0)));
// 털과 머리카락 끝은 빛이 스며들어서 해를 비껴도 밝다.
if (vTrait.y > 0.5) outgoingLight += diffuseColor.rgb * uSun * sunVisible(vWorldAt.xz, vLift, uSunAngle) * 0.34;
if (vGloss > 0.4) {
  vec3 N_ = normalize(inverseTransformDirection(normal, viewMatrix));
  vec3 V_ = normalize(cameraPosition - vWorldAt);
  vec3 R_ = reflect(-V_, N_);
  float f_ = 0.04 + 0.96 * pow(1.0 - max(dot(N_, V_), 0.0), 5.0);
  outgoingLight += skyAt(normalize(vec3(R_.x, max(R_.y, 0.03), R_.z)), (1.0 - vGloss) * 7.0) * f_ * vGloss * step(-0.15, R_.y) * vShade;
}
#include <opaque_fragment>`;

const patch = (source: string, from: string, to: string): string => {
  if (!source.includes(from)) throw new Error(`셰이더에서 ${from}을 찾지 못했습니다`);
  return source.replace(from, to);
};

/**
 * 인형의 재질. 텍스처와 셰이더 프로그램은 모두가 함께 쓰고, 색과 표정만 사람마다 다르다.
 * lightStandard로 월드의 빛을 입혀도 색칠이 남도록, 빛의 계산(onBeforeCompile)을 받아서 뒤에 잇는다.
 */
export class DollMaterial extends MeshStandardMaterial {
  readonly dyes = DYES.map(() => new Vector3());
  readonly face = { value: new Vector2() };
  readonly fine = { value: 1 };

  constructor(maps: { map: Texture; orm: Texture; normal: Texture }) {
    super({ map: maps.map, roughnessMap: maps.orm, normalMap: maps.normal, roughness: 1, metalness: 0, side: 2 });
    this.name = 'doll';
    this.userData = {};
    let relight: Compile | null = null;
    const paint: Compile = (shader, renderer) => {
      Object.assign(shader.uniforms, { uDye: { value: this.dyes }, uFace: this.face, uFine: this.fine, uDollNight: light.uNight });
      shader.vertexShader = patch(patch(shader.vertexShader, '#include <common>', `#include <common>${vertexHead}`), '#include <begin_vertex>', vertexBody);
      let fragment = patch(shader.fragmentShader, '#include <common>', `#include <common>${fragmentHead}`);
      fragment = patch(fragment, '#include <map_fragment>', fragmentColor);
      fragment = patch(fragment, '#include <roughnessmap_fragment>', fragmentRough);
      fragment = patch(fragment, '#include <normal_fragment_maps>', fragmentNormal);
      shader.fragmentShader = fragment;
      if (!relight) return;
      relight.call(this, shader, renderer);
      shader.fragmentShader = patch(shader.fragmentShader, '#include <opaque_fragment>', fragmentShine);
    };
    Object.defineProperty(this, 'onBeforeCompile', { get: () => paint, set: (next: Compile) => (relight = next) });
    let lightKey = '';
    Object.defineProperty(this, 'customProgramCacheKey', { get: () => () => `doll-${lightKey}`, set: (next: () => string) => (lightKey = next.call(this)) });
  }

  dress(figure: FigureId, tint: number): void {
    dyeInto(this.dyes, figure, tint);
  }
}
