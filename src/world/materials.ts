import { AddEquation, CustomBlending, DoubleSide, FrontSide, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type Material, type MeshStandardMaterial, type Texture } from 'three';
import { BAKED_MAX } from './lamplight';
import { airChunk, leafChunk, light, litChunk, outputChunk, panoChunk, roomChunk, shadowChunk } from './light';

export type KitKind = 'kit' | 'glass' | 'leaf';

export interface KitOptions {
  /** 움직이는 물체의 그림자를 받는다. */
  shadows?: boolean;
  /** 스스로 만든 그림자에 잠기지 않도록 해 쪽으로 이만큼(m) 옮겨서 햇빛을 확인한다. */
  offset?: number;
  /** 바람에 흔들리는 정도(m). 뿌리에서 멀수록 크게 흔들린다. */
  sway?: number;
  /** 발광하는 부분의 세기를 따로 조절할 때 쓴다(자동차의 등). */
  glow?: { value: number };
  /** 풀처럼 위쪽을 향해 부드럽게 빛나는 잎 */
  soft?: boolean;
  /** 이만큼(m) 멀어지면 사라진다. */
  fade?: number;
  /** 나무껍질 */
  bark?: boolean;
  /** 여러 물체를 합친 geometry(models.ts의 Builder)에 쓴다. */
  merged?: boolean;
  /** 꼭짓점의 home(구역의 가운데)이 이보다(m) 가까우면 그리지 않는다. 가까운 모습이 대신한다. */
  hideNear?: number;
}

const leafAtlas: { value: Texture | null } = { value: null };
export const setLeafAtlas = (texture: Texture): void => {
  leafAtlas.value = texture;
};

/** kit.mjs의 무늬 번호에 맞춰 색과 거칠기, 높이를 바꾼다. */
export const patternChunk = /* glsl */ `
uniform sampler2D uNoise;
void applyPattern(int id, vec3 at, vec3 n, inout vec3 albedo, inout float rough, out float height, out float cavity) {
  height = 0.0;
  cavity = 1.0;
  if (id == 0) return;
  vec3 a = abs(n);
  vec2 p = a.y > 0.72 ? at.xz : a.x > a.z ? at.zy : at.xy;
  vec4 soft = texture2D(uNoise, p * 0.23);
  vec4 fine = texture2D(uNoise, p * 1.7 + 0.31);
  if (id == 1 || id == 10) {
    // 회벽과 콘크리트: 얼룩과 빗물 자국
    float streak = a.y < 0.72 ? texture2D(uNoise, vec2(p.x * 0.9, p.y * 0.06)).x : 0.5;
    float stain = smoothstep(0.42, 0.75, soft.y * 0.6 + streak * 0.5);
    albedo *= 1.06 - 0.28 * stain * (id == 10 ? 1.25 : 0.8) + (fine.z - 0.5) * 0.12;
    height = fine.x * 0.0035 + fine.z * 0.0012;
    if (id == 10 && a.y < 0.72) {
      vec2 g = abs(fract(p / vec2(1.8, 0.9)) - 0.5);
      float seam = smoothstep(0.485, 0.498, max(g.x, g.y));
      cavity = 1.0 - 0.35 * seam;
      height -= seam * 0.004;
    }
  } else if (id == 2) {
    // 나뭇결. 나무껍질은 줄기를 따라 세로로 갈라진다.
    #ifdef BARK
    float grain = texture2D(uNoise, vec2((at.x + at.z) * 2.2, at.y * 0.42)).w * 0.6 + texture2D(uNoise, vec2((at.x - at.z) * 5.0, at.y * 1.3)).y * 0.4;
    albedo *= 0.55 + 0.85 * grain;
    height = grain * 0.02;
    cavity = 0.6 + 0.5 * grain;
    #else
    vec2 q = a.y > 0.72 || abs(p.y) < 4.0 ? p : p.yx;
    float grain = texture2D(uNoise, vec2(q.x * 0.5, q.y * 6.0)).x * 0.6 + texture2D(uNoise, vec2(q.x * 1.4, q.y * 15.0)).z * 0.4;
    albedo *= 0.8 + 0.4 * grain;
    height = grain * 0.0014;
    rough = min(1.0, rough + (grain - 0.5) * 0.16);
    #endif
  } else if (id == 3) {
    float row = floor(p.y / 0.075);
    vec2 g = vec2(fract(p.x / 0.21 + mod(row, 2.0) * 0.5), fract(p.y / 0.075));
    vec2 e = min(g, 1.0 - g) * vec2(0.21, 0.075);
    float brick = smoothstep(0.003, 0.009, min(e.x, e.y));
    float tone = fract(sin(dot(vec2(floor(p.x / 0.21 + mod(row, 2.0) * 0.5), row), vec2(12.99, 78.23))) * 43758.5);
    albedo = mix(vec3(0.36, 0.34, 0.31) * (0.7 + 0.5 * dot(albedo, vec3(0.6))), albedo * (0.72 + 0.5 * tone + (fine.x - 0.5) * 0.25), brick);
    height = brick * 0.005 + fine.x * 0.0015;
    cavity = 0.7 + 0.3 * brick;
  } else if (id == 4) {
    // 기와와 골함석: 처마 쪽으로 흐르는 골
    float u = a.x > a.z ? at.z : at.x;
    float wave = cos(u * 6.2832 / 0.22);
    float course = fract((a.x > a.z ? at.x : at.z) / 0.28);
    albedo *= 0.78 + 0.18 * wave + 0.28 * (soft.x - 0.5) - 0.18 * smoothstep(0.9, 1.0, course);
    height = wave * 0.014 + course * 0.008;
    cavity = 0.76 + 0.24 * smoothstep(-0.9, 0.2, wave);
  } else if (id == 5) {
    albedo *= 0.9 + 0.2 * soft.x;
    rough = clamp(rough + (fine.y - 0.5) * 0.18, 0.05, 1.0);
    height = fine.y * 0.0004;
  } else if (id == 6) {
    float vein = texture2D(uNoise, p * 0.6 + soft.xy * 0.3).w;
    albedo *= 0.74 + 0.34 * soft.y + 0.24 * fine.y - 0.16 * smoothstep(0.7, 0.9, vein);
    height = fine.y * 0.012 + soft.y * 0.03 + fine.z * 0.002 - smoothstep(0.72, 0.9, vein) * 0.012;
    cavity = 0.75 + 0.4 * fine.y;
  } else if (id == 7) {
    float weave = sin(p.x * 900.0) * sin(p.y * 900.0);
    albedo *= 0.9 + 0.2 * soft.x + 0.03 * weave;
    height = soft.x * 0.006;
  } else if (id == 9) {
    float twist = sin((p.x + p.y) * 260.0);
    albedo *= 0.85 + 0.18 * twist;
    height = twist * 0.0015;
  } else if (id == 11) {
    albedo *= 0.72 + 0.6 * fine.x;
    height = fine.x * 0.01;
  } else if (id == 12) {
    // 칠: 아주 옅은 먼지와 이슬
    float dust = smoothstep(0.45, 0.8, soft.y);
    rough = min(1.0, rough + dust * 0.1);
    albedo = mix(albedo, vec3(0.3, 0.27, 0.23), dust * 0.05);
  } else if (id == 13) {
    albedo *= 0.85 + 0.3 * fine.x;
    height = fine.z * 0.0006;
  } else if (id == 14) {
    float crack = texture2D(uNoise, p * 0.4).w;
    albedo = mix(albedo, vec3(0.75, 0.86, 0.92), smoothstep(0.7, 0.9, crack) * 0.4);
    height = soft.x * 0.004;
  } else if (id == 15) {
    // 버너로 구운 화강석: 희고 검은 알갱이
    vec4 speck = texture2D(uNoise, p * 7.3 + 0.13);
    albedo *= 0.8 + 0.2 * soft.y + 0.34 * (speck.z - 0.25) + 0.2 * (speck.x - 0.5);
    height = speck.y * 0.0012 + fine.x * 0.0016;
    rough = min(1.0, rough + (speck.x - 0.5) * 0.2);
  }
}
/** 화면에서 이웃한 높이의 차이로 법선을 기울인다. */
vec3 bumped(vec3 N, vec3 at, float height) {
  vec3 dx = dFdx(at), dy = dFdy(at);
  vec3 r1 = cross(dy, N), r2 = cross(N, dx);
  float det = dot(dx, r1);
  vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * N - clamp(grad, -abs(det) * 1.2, abs(det) * 1.2));
}`;

/** 하늘 파노라마에 비친 모습. 아래쪽을 비추면 땅의 색을 쓴다. */
const reflectChunk = /* glsl */ `
vec3 mirrored(vec3 R, float rough) {
  vec3 sky = skyAt(normalize(vec3(R.x, max(R.y, 0.012), R.z)), rough * 6.5);
  return mix(uBounce * 1.6 + (uAmbUp + uAmbSun) * 0.08, sky, smoothstep(-0.22 - rough * 0.3, 0.05 + rough * 0.2, R.y));
}
vec3 fresnelOf(vec3 f0, float rough, float cosine) {
  return f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - cosine, 5.0);
}`;

const kitVertex = /* glsl */ `
attribute vec4 color;
attribute vec4 _surf;
#ifdef MERGED
/** [돌린 각도의 cos, sin, 해 쪽으로 옮기는 거리 / 12 m, 먼 등불의 밝기] */
attribute vec4 turn;
varying float vLamp;
#endif
#ifdef HIDE_NEAR
attribute vec2 home;
#endif
#ifdef LEAF
varying vec2 vUv;
#endif
uniform sampler2D uLand;
uniform float uTime, uOffset, uSway;
uniform vec4 uWind;
varying vec4 vAt, vN, vAlbedo;
varying vec3 vSurf, vObj, vAir;
#ifndef LEAF
varying vec3 vObjN;
#endif
varying vec2 vSunAt;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  mat4 place = modelMatrix;
  #ifdef USE_INSTANCING
  place = modelMatrix * instanceMatrix;
  #endif
  vec4 world = place * vec4(position, 1.0);
  vec3 root = place[3].xyz;
  vec3 N = normalize(mat3(place) * normal);
  if (uSway > 0.0) {
    float tall = max(world.y - root.y, 0.0);
    float gust = 0.55 + 0.45 * sin(uTime * 0.7 + dot(root.xz, uWind.xy) * 0.09) + 0.25 * sin(uTime * 1.9 + root.x * 0.7);
    float flutter = sin(uTime * 4.6 + world.x * 2.3 + world.z * 1.7) * 0.22;
    #ifdef SOFT
    float reach = uSway * tall * tall;
    #else
    float reach = uSway * smoothstep(1.5, 11.0, tall) + uSway * 0.25 * flutter;
    #endif
    world.xz += uWind.xy * reach * (gust + flutter) * uWind.z;
  }
  vAt = vec4(world.xyz, 1.0);
  vN = vec4(N, color.a);
  vAlbedo = vec4(color.rgb * color.rgb, _surf.z);
  #ifdef USE_INSTANCING_COLOR
  vAlbedo.rgb *= instanceColor;
  #endif
  vSurf = vec3(_surf.xy, _surf.w * 255.0);
  vec3 size = vec3(length(place[0].xyz), length(place[1].xyz), length(place[2].xyz));
  vObj = position * size;
  float offset = uOffset;
  #ifdef MERGED
  vLamp = turn.w;
  #endif
  #ifdef LEAF
  vUv = uv;
  #else
  vObjN = normal;
  #ifdef MERGED
  mat3 back = mat3(turn.x, 0.0, turn.y, 0.0, 1.0, 0.0, -turn.y, 0.0, turn.x);
  vObj = back * vObj;
  vObjN = back * vObjN;
  offset = turn.z * 12.0;
  #endif
  #endif
  vSunAt = world.xz + uSunAz * offset;
  vec2 inside = step(abs(world.xz), vec2(511.0));
  float ground = max(textureLod(uLand, (vSunAt + 512.5) / 1024.0, 0.0).z, 0.0);
  vAt.w = inside.x * inside.y > 0.0 ? max(world.y - ground, 0.0) : 60.0;
  vFog = airAmount(cameraPosition, world.xyz);
  vAir = airColor(world.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(world.xyz, 1.0);
  #ifdef HIDE_NEAR
  if (distance(home, cameraPosition.xz) < HIDE_NEAR) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #endif
}`;

const kitFragment = /* glsl */ `
uniform float uNight, uSunAngle, uGlow, uFade;
#ifdef LEAF
${leafChunk}
varying vec2 vUv;
#endif
varying vec4 vAt, vN, vAlbedo;
varying vec3 vSurf, vObj, vAir;
#ifndef LEAF
varying vec3 vObjN;
#endif
varying vec2 vSunAt;
varying float vFog;
#ifdef MERGED
varying float vLamp;
/** 가까운 네 개를 뺀 나머지 등불의 빛 */
vec3 farLamps(float dist) { return vec3(1.0, 0.6, 0.27) * (vLamp * vLamp * ${BAKED_MAX.toFixed(1)} * uNight * smoothstep(12.0, 26.0, dist)); }
#endif
${panoChunk}
${litChunk}
${shadowChunk}
#ifndef LEAF
${patternChunk}
#endif
#if !defined(MERGED) && !defined(LEAF)
#define ROOMY
${roomChunk}
#endif
${reflectChunk}
void main() {
  vec3 N = normalize(vN.xyz);
  vec3 toEye = cameraPosition - vAt.xyz;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec3 albedo = vAlbedo.rgb;
  float ao = vN.w, seen = sunVisible(vSunAt, vAt.w, uSunAngle), alpha = 1.0;
  #ifdef LEAF
  vec4 leaf = texture2D(uLeaf, vUv, -0.6);
  float a = leafEdge(leaf.a, vUv);
  if (uFade > 0.0) a -= smoothstep(uFade * 0.75, uFade, dist) * 2.0;
  #ifdef COVERAGE
  if (a < 0.05) discard;
  alpha = clamp(a, 0.0, 1.0);
  #else
  if (a < 0.5) discard;
  #endif
  albedo *= leaf.rgb;
  float facing = dot(N, uSunDir);
  seen *= dynamicShadow(vAt.xyz, N);
  float through = pow(max(dot(-V, uSunDir), 0.0), 5.0);
  #ifdef SOFT
  vec3 lit = ambient(normalize(N + vec3(0.0, 0.7, 0.0))) * ao + uSun * seen * (max(facing, 0.0) * 0.45 + 0.2 + through * 1.1) * ao;
  #else
  vec3 lit = ambient(N) * ao + uSun * seen * (max(facing * 0.75 + 0.25, 0.0) * ao + through * 0.7 * ao);
  #endif
  lit += lampLight(vAt.xyz, N, 0.6);
  #ifdef MERGED
  lit += farLamps(dist);
  #endif
  vec3 color = albedo * lit;
  color += uSun * seen * specular(N, V, uSunDir, 0.55) * 0.05 * ao;
  #else
  if (!gl_FrontFacing) N = -N;
  float rough = vSurf.x, metal = vSurf.y, height, cavity;
  int id = int(vSurf.z + 0.5);
  // 32를 더한 무늬는 밤에만 등불을 받은 것처럼 빛난다.
  bool lampLit = id >= 32;
  if (lampLit) id -= 32;
  applyPattern(id, vObj, vObjN, albedo, rough, height, cavity);
  if (id == 8) albedo *= 0.07;
  if (id != 0 && id != 8 && dist < 45.0) N = bumped(N, vAt.xyz, height * (1.0 - smoothstep(15.0, 45.0, dist)));
  ao *= cavity;
  seen *= dynamicShadow(vAt.xyz, N);
  float nv = max(dot(N, V), 0.0);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 F = fresnelOf(f0, rough, nv);
  vec3 lit = ambient(N) * ao + uSun * max(dot(N, uSunDir), 0.0) * seen + lampLight(vAt.xyz, N, 0.12);
  float inRoom = 0.0;
  #ifdef ROOMY
  vec3 q = roomLocal(vAt.xyz);
  inRoom = roomShare(q);
  if (inRoom > 0.0) {
    lit = roomLight(q, N) * ao + roomSun(vAt.xyz, q, uSunAngle) * max(dot(N, uSunDir), 0.0);
    seen = 0.0;
  }
  #endif
  #ifdef MERGED
  lit += farLamps(dist);
  #endif
  vec3 color = albedo * (1.0 - metal) * lit * (1.0 - F);
  vec3 R = reflect(-V, N);
  vec3 around = mirrored(R, rough);
  #ifdef ROOMY
  if (inRoom > 0.0) around = mix(lit * 0.45, around, roomOutlook(q, roomTurned(R), 0.2));
  #endif
  color += around * F * min(ao * 1.15, 1.0);
  vec3 gloss = uSun * seen * specular(N, V, uSunDir, max(rough, 0.09));
  for (int i = 0; i < 2; i++) {
    vec3 to = uLampAt[i].xyz - vAt.xyz;
    float d2 = dot(to, to), r = uLampAt[i].w;
    gloss += uLampColor[i] * specular(N, V, to * inversesqrt(d2), max(rough, 0.16)) * max(1.0 - d2 / (r * r), 0.0) / (d2 + 0.6);
  }
  color += gloss * F * 1.2;
  float emit = vAlbedo.a * uGlow;
  if (id == 8) {
    // 창문: 유리 너머로 방 안이 들여다보이는 것처럼 시선에 따라 어긋나게 그린다.
    bool side = abs(vObjN.x) > abs(vObjN.z);
    vec3 into = -V;
    float deep = 1.4 / max(dot(V, N), 0.35);
    vec2 q = (side ? vObj.zy : vObj.xy) + (side ? into.zy : into.xy) * deep * 0.55;
    vec4 room = texture2D(uNoise, floor(q * vec2(1.1, 2.6)) * 0.137);
    float shelf = smoothstep(0.02, 0.08, abs(fract(q.y * 1.3) - 0.5));
    float lamp = exp(-2.2 * length(fract(q * vec2(0.42, 0.0)).x - 0.5)) ;
    vec2 pane = side ? vObj.zy : vObj.xy;
    float curtain = smoothstep(0.5, 0.62, texture2D(uNoise, vec2(pane.x * 0.16, 0.3)).x + sin(pane.x * 42.0) * 0.03);
    float inside = (0.22 + 0.5 * room.x) * mix(0.55, 1.0, shelf) * (0.45 + 1.1 * lamp);
    emit *= mix(0.3, 1.7, uNight) * mix(inside, 0.62 + 0.1 * sin(pane.x * 42.0), curtain);
  } else {
    emit *= lampLit ? uNight : mix(0.55, 1.0, uNight);
  }
  color += vAlbedo.rgb * emit * 2.4;
  #ifdef GLASS
  alpha = clamp(max(F.r, 0.16) + dot(gloss * F, vec3(0.3)) + emit, 0.0, 1.0);
  color = around * F + gloss * F * 1.4 + albedo * lit * 0.12 + vAlbedo.rgb * emit * 2.4;
  color = mix(color, vAir * alpha, vFog);
  #endif
  #endif
  #ifndef GLASS
  color = mix(color, vAir, vFog);
  #endif
  gl_FragColor = vec4(color, alpha);
  ${outputChunk}
}`;

/** kit 형식의 모델에 쓰는 재질. 하늘과 해, 불빛, 그림자, 대기를 모두 직접 계산한다. */
export function kitMaterial(kind: KitKind, { shadows = false, offset = 0, sway = 0, glow = { value: 1 }, soft = false, fade = 0, bark = false, merged = false, hideNear = 0 }: KitOptions = {}, coverage = false): ShaderMaterial {
  const defines: Record<string, string> = {};
  if (shadows) defines.USE_DYNAMIC_SHADOW = '';
  if (kind === 'leaf') Object.assign(defines, { LEAF: '', LEAF_GAIN: soft ? '0.24' : '0.14' });
  if (kind === 'glass') defines.GLASS = '';
  if (soft) defines.SOFT = '';
  if (bark) defines.BARK = '';
  if (merged) defines.MERGED = '';
  if (hideNear > 0) defines.HIDE_NEAR = hideNear.toFixed(2);
  if (kind === 'leaf' && coverage) defines.COVERAGE = '';
  const material = new ShaderMaterial({
    name: kind,
    defines,
    side: kind === 'kit' ? FrontSide : DoubleSide,
    transparent: kind === 'glass',
    depthWrite: kind !== 'glass',
    uniforms: { ...light, uLeaf: leafAtlas, uOffset: { value: offset }, uSway: { value: sway }, uGlow: glow, uFade: { value: fade } },
    vertexShader: kitVertex,
    fragmentShader: kitFragment,
  });
  if (kind === 'glass') {
    material.blending = CustomBlending;
    material.blendEquation = AddEquation;
    material.blendSrc = OneFactor;
    material.blendDst = OneMinusSrcAlphaFactor;
  }
  if (kind === 'leaf' && coverage) material.alphaToCoverage = true;
  return material;
}

/** 캐릭터처럼 텍스처가 있는 표준 재질을 월드의 빛으로 비춘다. */
export function lightStandard(material: Material, shadows: boolean): void {
  const source = material as MeshStandardMaterial;
  if (!source.isMeshStandardMaterial || source.userData.lit) return;
  source.userData.lit = true;
  source.envMap = null;
  if (shadows) source.defines = { ...source.defines, USE_DYNAMIC_SHADOW: '' };
  source.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldAt, vAirTint;\nvarying float vAirShare, vLift;\nuniform sampler2D uLand;\n${panoChunk}\n${airChunk}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  vWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vLift = max(vWorldAt.y - max(textureLod(uLand, (vWorldAt.xz + 512.5) / 1024.0, 0.0).z, 0.0), 0.0);
  vAirShare = airAmount(cameraPosition, vWorldAt);
  vAirTint = airColor(vWorldAt - cameraPosition);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldAt, vAirTint;\nvarying float vAirShare, vLift;\nuniform float uSunAngle;\n${panoChunk}\n${litChunk}\n${shadowChunk}\n${roomChunk}\n${reflectChunk}`)
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
  {
    vec3 N = normalize(inverseTransformDirection(normal, viewMatrix));
    vec3 V = normalize(cameraPosition - vWorldAt);
    float seen = sunVisible(vWorldAt.xz, vLift, uSunAngle) * dynamicShadow(vWorldAt, N);
    float sunFace = dot(N, uSunDir);
    // 천과 살갗은 빛이 조금 돌아 들어간다.
    float wrap = max((sunFace + 0.22) / 1.22, 0.0);
    float grounded = 0.55 + 0.45 * smoothstep(0.0, 0.7, vLift);
    vec3 lit = ambient(N) * grounded + uSun * wrap * seen + lampLight(vWorldAt, N, 0.25);
    float nv = max(dot(N, V), 0.0);
    // 해를 등진 얼굴이 어둡지 않게, 카메라 쪽에서 반사판을 댄 것처럼 비춘다.
    lit += (uAmbUp * 0.4 + uAmbAway * 0.8 + uAmbSun * 0.12) * nv * (0.45 + 0.35 * max(dot(-V, uSunDir), 0.0));
    float rim = pow(1.0 - nv, 3.0);
    vec3 q = roomLocal(vWorldAt);
    float inRoom = roomShare(q);
    if (inRoom > 0.0) {
      lit = roomLight(q, N) * (0.78 + 0.32 * nv) + roomSun(vWorldAt, q, uSunAngle) * wrap;
      seen = 0.0;
    }
    vec3 back = uSun * seen * rim * pow(max(dot(-V, uSunDir), 0.0), 2.0) * 1.6;
    outgoingLight = diffuseColor.rgb * (lit + back) + totalEmissiveRadiance;
    outgoingLight += skyAt(normalize(vec3(N.x, abs(N.y) + 0.1, N.z)), 5.0) * rim * 0.1 * grounded * (1.0 - inRoom);
    outgoingLight += uSun * seen * specular(N, V, uSunDir, max(roughnessFactor, 0.35)) * 0.06;
    outgoingLight = mix(outgoingLight, vAirTint, vAirShare);
  }
  #include <opaque_fragment>`,
      );
  };
  source.customProgramCacheKey = () => `world-light-${shadows}`;
  source.needsUpdate = true;
}
