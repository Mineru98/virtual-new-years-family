import { Color, Matrix4, Vector2, Vector3, Vector4, type Texture } from 'three';
import { SUN_AZIMUTH } from './layout';

/** 가까운 불빛 몇 개만 셰이더에서 계산한다. */
export const LAMPS = 4;

/** 창은 방마다 세 개까지 있다. */
export const OPENINGS = 3;

/** 방 하나의 자리와 창, 등불 */
export function roomUniforms() {
  return {
    /** 앞벽 안쪽 가운데의 바닥 x, y, z와 천장의 높이 */
    uRoomAt: { value: new Vector4(0, -999, 0, 0) },
    /** 돌린 각도의 cos, sin, 폭의 절반, 깊이. 깊이가 0이면 방이 없다. */
    uRoomTurn: { value: new Vector4(1, 0, 0, 0) },
    /** 창의 [x0, y0, x1, y1] */
    uRoomOpen: { value: Array.from({ length: OPENINGS }, () => new Vector4(0, 0, 0, 0)) },
    /** 방 안에 고르게 번진 등불의 빛 */
    uRoomGlow: { value: new Color(0, 0, 0) },
  };
}

/** 모든 재질이 함께 쓰는 빛과 대기의 값. 같은 객체를 uniform으로 공유하므로 한 번만 바꾸면 된다. 색에는 노출이 곱해져 있다. */
export const light = {
  uTime: { value: 0 },
  /** 해를 향하는 방향과, 해의 고도(라디안) */
  uSunDir: { value: new Vector3(1, 0, 0) },
  uSunAngle: { value: 0 },
  uSunAz: { value: new Vector2(Math.cos(SUN_AZIMUTH), Math.sin(SUN_AZIMUTH)) },
  uSun: { value: new Color(0, 0, 0) },
  /** 달의 방향과 색 */
  uMoonDir: { value: new Vector3(0.42, 0.42, 0.8).normalize() },
  uMoon: { value: new Color(1, 0.93, 0.8) },
  /** 물에 길게 비치는 빛. 낮에는 해, 밤에는 달이다. */
  uGlintDir: { value: new Vector3(1, 0, 0) },
  uGlint: { value: new Color(0, 0, 0) },
  /** 하늘빛: 위쪽, 해가 있는 쪽, 반대쪽, 땅에서 되비치는 빛 */
  uAmbUp: { value: new Color() },
  uAmbSun: { value: new Color() },
  uAmbAway: { value: new Color() },
  uBounce: { value: new Color() },
  /** 하늘 파노라마 두 장과 섞는 비율 */
  uPanoA: { value: null as Texture | null },
  uPanoB: { value: null as Texture | null },
  uPanoMix: { value: 1 },
  uPanoLods: { value: 8 },
  /** [물안개의 밀도, 물안개 높이의 역수, 옅은 연무의 밀도, 해 주변이 번지는 정도] */
  uAir: { value: new Vector4(0.0005, 1 / 14, 0.00006, 1) },
  /** 지형의 [지평선 각도, 숲, 습지] */
  uExtra: { value: null as Texture | null },
  uLampAt: { value: Array.from({ length: LAMPS }, () => new Vector4(0, -999, 0, 1)) },
  uLampColor: { value: Array.from({ length: LAMPS }, () => new Color(0, 0, 0)) },
  /** 자동차 전조등: 위치와 세기, 방향 */
  uHeadAt: { value: new Vector4(0, -999, 0, 0) },
  uHeadDir: { value: new Vector3(0, 0, 1) },
  uShadowMap: { value: null as Texture | null },
  uShadowMatrix: { value: new Matrix4() },
  uShadowOn: { value: 0 },
  /** 바람: 방향 x, z와 세기, 돌풍의 위상 */
  uWind: { value: new Vector4(0.86, 0.5, 1, 0) },
  /** 불꽃놀이가 터질 때 하늘에서 비치는 빛 */
  uFlash: { value: new Color(0, 0, 0) },
  /** 1이면 밤의 불빛(창문, 가로등)이 완전히 켜진다. */
  uNight: { value: 1 },
  /** 드론쇼를 하는 동안 1. 시작하고 끝날 때 서서히 바뀐다. 다리와 도시의 불빛이 잠잠해진다. */
  uShow: { value: 0 },
  /** 새해 0시의 축하. 0시에 1이 되었다가 천천히 사그라든다. */
  uGala: { value: 0 },
  uExposure: { value: 1 },
  /** 밤바다에 비친 불빛(mirror.ts). 또렷한 그림과 위아래로 늘인 그림, 월드를 그 그림의 자리로 옮기는 행렬, 켜짐, 비치는 것이 있는 곳의 x */
  uMirror: { value: null as Texture | null },
  uMirrorSoft: { value: null as Texture | null },
  uMirrorMatrix: { value: new Matrix4() },
  uMirrorOn: { value: 0 },
  uMirrorReach: { value: 400 },
  /** 새벽 서리. 해가 뜨면 녹는다. */
  uFrost: { value: 1 },
  /** 되풀이되는 잡음 [부드러움, 구름 모양, 고운 점, 능선] */
  uNoise: { value: null as Texture | null },
  /** [법선 x, 법선 z, 높이, 주변광 차폐] */
  uLand: { value: null as Texture | null },
  /** 지금 들어와 있거나 들여다보는 방. 사람과 물건이 그 안에서는 방의 빛을 받는다(roomChunk). */
  ...roomUniforms(),
};

/** 파노라마는 해 쪽과 지평선 쪽에 화소를 더 많이 쓴다. 아래 두 상수는 atmosphere.ts의 역변환과 같아야 한다. */
export const PANO_WARP = 0.42;
export const PANO_FLOOR = 0.07;

export const panoChunk = /* glsl */ `
uniform sampler2D uPanoA, uPanoB;
uniform float uPanoMix, uPanoLods;
uniform vec2 uSunAz;
vec2 panoUv(vec3 d) {
  float el = asin(clamp(d.y, -1.0, 1.0));
  vec2 h = d.xz / max(length(d.xz), 1e-5);
  float c = dot(h, uSunAz), s = uSunAz.x * h.y - uSunAz.y * h.x;
  // 해의 반대쪽에서도 값이 정확하도록 1 + c를 다르게 구한다.
  float half_ = c > 0.0 ? 1.0 + c : s * s / (1.0 - c);
  return vec2(0.5 + atan(s, half_ * ${PANO_WARP} + 1e-9) * 0.31830989, sqrt(max(el + ${PANO_FLOOR}, 0.0) / ${(Math.PI / 2 + PANO_FLOOR).toFixed(6)}));
}
vec4 panoAt(vec2 uv, float lod) {
  return mix(textureLod(uPanoA, uv, lod), textureLod(uPanoB, uv, lod), uPanoMix);
}
vec3 skyAt(vec3 d, float lod) {
  return panoAt(panoUv(d), lod).rgb;
}`;

/** 멀리 있는 것일수록 하늘빛에 잠긴다. 색은 그 방향 지평선의 하늘에서 가져온다. */
export const airChunk = /* glsl */ `
uniform vec4 uAir;
uniform float uSunAngle;
/** 해 쪽으로 볼 때 대기에 번지는 빛. 꼭짓점에서 계산해도 된다. */
vec3 airColor(vec3 dir) {
  vec3 d = normalize(vec3(dir.x, max(abs(dir.y) * 0.4, 0.035), dir.z));
  return skyAt(d, 3.5);
}
float airAmount(vec3 from, vec3 to) {
  float dist = length(to - from);
  float a = max(from.y, 0.0) * uAir.y, b = max(to.y, 0.0) * uAir.y;
  float slope = b - a;
  float mist = abs(slope) < 1e-3 ? exp(-a) : (exp(-a) - exp(-b)) / slope;
  return 1.0 - exp(-dist * (uAir.x * mist + uAir.z));
}
vec3 applyAir(vec3 color, vec3 air, float amount) {
  return mix(color, air, amount);
}`;

/** 해와 하늘, 가까운 불빛으로 불투명한 면을 비춘다. */
export const litChunk = /* glsl */ `
uniform vec3 uSunDir, uSun, uAmbUp, uAmbSun, uAmbAway, uBounce, uFlash, uHeadDir;
uniform vec4 uLampAt[${LAMPS}];
uniform vec3 uLampColor[${LAMPS}];
uniform vec4 uHeadAt;
vec3 ambient(vec3 N) {
  float side = dot(N.xz, uSunAz);
  float up = N.y * 0.5 + 0.5;
  vec3 sky = uAmbUp * up * up * 1.15 + uAmbSun * max(side * 0.7 + 0.14, 0.0) + uAmbAway * max(-side * 0.7 + 0.2, 0.0);
  return sky + uBounce * (1.0 - up) + uFlash * (0.35 + 0.65 * max(N.y, 0.0));
}
vec3 lampLight(vec3 P, vec3 N, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = uLampAt[i].xyz - P;
    float d2 = dot(to, to), r = uLampAt[i].w;
    float fade = max(1.0 - d2 / (r * r), 0.0);
    if (fade <= 0.0) continue;
    float lambert = max((dot(N, to) * inversesqrt(d2) + wrap) / (1.0 + wrap), 0.0);
    sum += uLampColor[i] * (lambert * fade * fade / (d2 + 0.6));
  }
  if (uHeadAt.w > 0.0) {
    vec3 to = P - uHeadAt.xyz;
    float d = length(to);
    vec3 dir = to / max(d, 0.01);
    float cone = smoothstep(0.86, 0.985, dot(dir, uHeadDir)) * step(0.3, d);
    float lambert = max(dot(N, -dir), 0.0) * 0.8 + 0.2 * wrap + 0.05;
    sum += vec3(1.0, 0.86, 0.66) * (uHeadAt.w * cone * lambert * 26.0 / (d * d + 18.0) * exp(-d * 0.018));
  }
  return sum;
}
float specular(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float a = rough * rough, a2 = max(a * a, 1e-4);
  float nh = max(dot(N, H), 0.0), nl = max(dot(N, L), 0.0), lh = max(dot(L, H), 0.05);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return nl * a2 / (d * d * lh * lh * (rough * 4.0 + 2.0));
}`;

/** 잎의 알파는 밉맵으로 갈수록 옅어지므로, 멀리서도 가는 잎이 사라지지 않게 키운 뒤 화소 하나의 폭으로 자른다. */
export const leafChunk = /* glsl */ `
#ifndef LEAF_GAIN
#define LEAF_GAIN 0.24
#endif
uniform sampler2D uLeaf;
float leafEdge(float alpha, vec2 uv) {
  vec2 dx = dFdx(uv) * 1024.0, dy = dFdy(uv) * 1024.0;
  float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))) - 1.0);
  alpha *= 1.0 + lod * LEAF_GAIN;
  return (alpha - 0.42) / max(fwidth(alpha), 0.001) + 0.5;
}`;

/** 해 그림자: 지형과 나무는 지평선 지도에서, 움직이는 물체는 그림자 지도에서 읽는다. */
export const shadowChunk = /* glsl */ `
uniform sampler2D uExtra;
#ifdef USE_DYNAMIC_SHADOW
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowOn;
float dynamicShadow(vec3 P, vec3 N) {
  if (uShadowOn <= 0.0) return 1.0;
  vec3 s = (uShadowMatrix * vec4(P + N * 0.03, 1.0)).xyz;
  if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
  vec2 e = min(s.xy, 1.0 - s.xy);
  float edge = smoothstep(0.0, 0.08, min(e.x, e.y));
  float t = 1.0 / float(textureSize(uShadowMap, 0).x), sum = 0.0;
  s.z -= 0.0012;
  sum += texture(uShadowMap, vec3(s.xy + vec2(-0.7, -0.9) * t, s.z));
  sum += texture(uShadowMap, vec3(s.xy + vec2(0.9, -0.5) * t, s.z));
  sum += texture(uShadowMap, vec3(s.xy + vec2(0.6, 0.9) * t, s.z));
  sum += texture(uShadowMap, vec3(s.xy + vec2(-0.9, 0.6) * t, s.z));
  return mix(1.0, sum * 0.25, edge * uShadowOn);
}
#else
float dynamicShadow(vec3 P, vec3 N) { return 1.0; }
#endif
vec2 worldUv(vec2 xz) { return (xz + 512.5) / 1024.0; }
/** lift는 땅에서 떨어진 높이이다. 높은 곳일수록 가리는 것이 적다. */
float sunVisible(vec2 xz, float lift, float sunAngle) {
  float h = texture2D(uExtra, worldUv(xz)).r;
  float horizon = h * h * 0.42 - lift * 0.022;
  return smoothstep(horizon - 0.012, horizon + 0.022, sunAngle);
}`;

/** 방 안의 빛. litChunk와 shadowChunk 뒤에 넣는다. */
export const roomChunk = /* glsl */ `
uniform vec4 uRoomAt, uRoomTurn, uRoomOpen[${OPENINGS}];
uniform vec3 uRoomGlow;
/** 월드의 자리를 방의 좌표로 바꾼다. */
vec3 roomLocal(vec3 P) {
  vec2 d = P.xz - uRoomAt.xz;
  return vec3(d.x * uRoomTurn.x - d.y * uRoomTurn.y, P.y - uRoomAt.y, d.x * uRoomTurn.y + d.y * uRoomTurn.x);
}
vec3 roomTurned(vec3 v) { return vec3(v.x * uRoomTurn.x - v.z * uRoomTurn.y, v.y, v.x * uRoomTurn.y + v.z * uRoomTurn.x); }
float roomShare(vec3 q) {
  return step(0.01, uRoomTurn.w) * step(abs(q.x), uRoomTurn.z + 0.05) * step(q.z, 0.0) * step(-uRoomTurn.w - 0.05, q.z) * step(-0.4, q.y) * step(q.y, uRoomAt.w);
}
/** q에서 d 쪽을 볼 때 창으로 바깥이 보이는 정도 */
float roomOutlook(vec3 q, vec3 d, float soft) {
  if (d.z < 0.02) return 0.0;
  vec2 hit = q.xy - d.xy * q.z / d.z;
  float sum = 0.0;
  for (int i = 0; i < ${OPENINGS}; i++) {
    vec4 o = uRoomOpen[i];
    if (o.z <= o.x) continue;
    vec2 a = smoothstep(o.xy - soft, o.xy + soft, hit), b = 1.0 - smoothstep(o.zw - soft, o.zw + soft, hit);
    sum += a.x * a.y * b.x * b.y;
  }
  return min(sum, 1.0);
}
/** 창으로 들어와 q에 닿는 햇빛 */
vec3 roomSun(vec3 P, vec3 q, float sunAngle) {
  float beam = roomOutlook(q, roomTurned(uSunDir), 0.03 - q.z * 0.012);
  if (beam <= 0.0) return vec3(0.0);
  vec2 front = P.xz + uSunDir.xz * (-q.z / max(roomTurned(uSunDir).z, 0.05));
  return uSun * (beam * sunVisible(front, max(q.y, 0.0) + 0.5, sunAngle) * 0.85);
}
vec3 roomFront() { return vec3(uRoomTurn.y, 0.0, uRoomTurn.x); }
vec3 roomLight(vec3 q, vec3 N) {
  float face = dot(N, roomFront()) * 0.55 + 0.55;
  return uRoomGlow * (0.8 + 0.3 * N.y) + ambient(roomFront()) * (face * 0.8 / (1.0 - q.z * 0.42));
}`;

/** 물에 비친 다리와 도시, 드론의 불빛. rgb는 빛, a는 뒤의 하늘을 가리는 정도이다. */
export const mirrorChunk = /* glsl */ `
uniform sampler2D uMirror, uMirrorSoft;
uniform mat4 uMirrorMatrix;
uniform float uMirrorOn, uMirrorReach;
/** P에서 R 쪽으로 뻗은 빛줄기가 닿는 곳을 그림에서 찾는다. xy는 자리, z는 그림 안에 들어 있는 정도이다. */
vec3 mirrorUv(vec3 P, vec3 R) {
  float t = R.x > 0.03 ? clamp((uMirrorReach - P.x) / R.x, 12.0, 1400.0) : 420.0;
  vec4 c = uMirrorMatrix * vec4(P + R * t, 1.0);
  vec2 uv = c.xy / max(c.w, 1e-3) * 0.5 + 0.5;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.03), uv) * (1.0 - smoothstep(vec2(0.93), vec2(1.0), uv));
  return vec3(uv, c.w > 0.0 ? edge.x * edge.y : 0.0);
}
vec4 mirrorSoft(vec3 P, vec3 R) {
  vec3 m = mirrorUv(P, R);
  // 물결의 마루마다 반짝이는 것까지 셈하여 조금 밝게 한다.
  return textureLod(uMirrorSoft, m.xy, 0.0) * vec4(vec3(3.4), 1.0) * m.z;
}
vec4 mirrorSharp(vec3 P, vec3 R) {
  vec3 m = mirrorUv(P, R);
  return textureLod(uMirror, m.xy, 0.0) * vec4(vec3(1.8), 1.0) * m.z;
}`;

export const outputChunk = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>`;
