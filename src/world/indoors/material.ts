import { AddEquation, ClampToEdgeWrapping, CustomBlending, DataTexture, DoubleSide, LinearFilter, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ShaderMaterial, UnsignedByteType, type Texture } from 'three';
import { light, litChunk, outputChunk, panoChunk, roomChunk, roomUniforms, shadowChunk } from '../light';
import { patternChunk } from '../materials';
import { FLOOR_SIZE, LIT_MAX, MOVE, PAT } from './maker';

/** 방의 상태. 모두 0에서 1 사이로 서서히 바뀐다. */
export interface RoomState {
  /** 천장의 등 */
  power: number;
  door: number;
  screen: number;
  party: number;
  /** 세탁기 */
  spin: number;
}

const vertexShader = /* glsl */ `
attribute vec4 facing, tint, surf, lit;
uniform float uTime, uSpin;
/** 문이 열린 정도와 미끄러지는 거리 */
uniform vec2 uDoor;
/** 승강기 문이 열린 거리와, 칸의 높이(0..1) */
uniform vec2 uLift;
varying vec4 vPaint, vLit, vSurf;
varying vec3 vAt, vHere, vN, vNHere;
varying vec2 vUv;
void main() {
  vec3 p = position;
  float ao = tint.a;
  int mover = int(facing.w * 127.0 + 0.5);
  if (mover == ${MOVE.door}) p.x += uDoor.x * uDoor.y;
  if (mover == ${MOVE.left}) p.x -= uLift.x;
  if (mover == ${MOVE.right}) p.x += uLift.x;
  if (mover == ${MOVE.rise}) p.y += uLift.y;
  if (mover > 0) ao = 1.0;
  vUv = uv;
  if (mover == ${MOVE.swim}) {
    float t = uTime * (0.35 + tint.a * 0.4) + tint.a * 40.0;
    p.x += sin(t) * 0.22;
    p.y += sin(t * 1.7) * 0.04;
    p.z += sin(uTime * 7.0 + tint.a * 60.0) * 0.012;
  }
  if (mover == ${MOVE.spin}) {
    float a = uTime * 5.0 * uSpin, c = cos(a), s = sin(a);
    vec2 d = p.xy - uv;
    p.xy = uv + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  }
  vec4 world = modelMatrix * vec4(p, 1.0);
  vAt = world.xyz;
  vHere = p;
  vN = normalize(mat3(modelMatrix) * facing.xyz);
  vNHere = facing.xyz;
  vPaint = vec4(tint.rgb * tint.rgb, ao);
  vLit = vec4(lit.rgb * lit.rgb * ${LIT_MAX.toFixed(1)}, lit.a);
  vSurf = vec4(surf.xyz, surf.w * 255.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */ `
uniform float uTime, uNight, uSunAngle, uPower, uScreen, uParty;
uniform sampler2D uFloor, uPicture;
varying vec4 vPaint, vLit, vSurf;
varying vec3 vAt, vHere, vN, vNHere;
varying vec2 vUv;
${panoChunk}
${litChunk}
${shadowChunk}
${roomChunk}
${patternChunk}
float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** 천천히 도는 색색의 점 조명 */
vec3 partyLight(vec3 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 a = vec2(p.x + p.y * 0.7, p.z - p.y * 0.4) * 1.1 + vec2(sin(uTime * 0.6 + k * 2.1), cos(uTime * 0.5 + k * 1.7)) * 1.6;
    vec2 g = fract(a) - 0.5;
    vec3 hue = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + k * 0.33 + uTime * 0.05 + dice(floor(a)) * 0.6));
    sum += hue * smoothstep(0.2, 0.06, length(g));
  }
  return sum;
}
/** 바닥의 줄눈. 화소보다 가늘어지면 옅어진다. */
float seamOf(vec2 e, vec2 p, float w) {
  float px = max(length(fwidth(p)), 1e-4);
  return mix(1.0, smoothstep(w * 0.3, w + px, min(e.x, e.y)), min(1.0, w * 2.4 / px));
}
void floorPattern(int id, vec2 p, inout vec3 albedo, inout float rough, inout float height, inout float cavity) {
  vec4 soft = texture2D(uNoise, p * 0.21), fine = texture2D(uNoise, p * 1.9 + 0.3);
  if (id == ${PAT.floorWood}) {
    float row = floor(p.x / 0.145);
    float along = p.y / 1.35 + dice(vec2(row, 3.0));
    vec2 g = vec2(fract(p.x / 0.145), fract(along));
    vec2 e = min(g, 1.0 - g) * vec2(0.145, 1.35);
    float tone = dice(vec2(row, floor(along)));
    float grain = texture2D(uNoise, vec2(p.x * 7.0 + tone * 9.0, p.y * 0.45 + tone * 3.0)).x * 0.6 + texture2D(uNoise, vec2(p.x * 21.0, p.y * 1.4)).z * 0.4;
    float seam = seamOf(e, p, 0.0035);
    albedo *= (0.72 + 0.34 * tone + 0.42 * (grain - 0.45)) * mix(0.42, 1.0, seam);
    rough = clamp(rough + (grain - 0.5) * 0.18, 0.12, 1.0);
    height = seam * 0.0016 + grain * 0.0005;
  } else if (id == ${PAT.floorTile}) {
    vec2 g = fract(p / 0.6), e = min(g, 1.0 - g) * 0.6;
    float seam = seamOf(e, p, 0.004), tone = dice(floor(p / 0.6));
    float vein = smoothstep(0.62, 0.8, texture2D(uNoise, p * 0.5 + tone).w);
    albedo *= (0.93 + 0.08 * tone + 0.1 * (soft.x - 0.5) - 0.1 * vein) * mix(0.62, 1.0, seam);
    rough = mix(0.8, rough + 0.06 * fine.x, seam);
    height = seam * 0.0012;
  } else if (id == ${PAT.floorStone}) {
    float row = floor(p.y / 0.38);
    vec2 c = vec2(p.x / 0.62 + dice(vec2(row, 1.0)), p.y / 0.38), g = fract(c), e = min(g, 1.0 - g) * vec2(0.62, 0.38);
    float seam = smoothstep(0.003, 0.012, min(e.x, e.y) + (fine.x - 0.5) * 0.006), tone = dice(vec2(floor(c.x), row));
    albedo *= (0.74 + 0.36 * tone + 0.3 * (fine.x - 0.5)) * mix(0.5, 1.0, seam);
    rough = mix(0.95, rough + 0.2 * fine.y, seam);
    height = seam * 0.004 + fine.x * 0.0015;
  } else if (id == ${PAT.floorHanji}) {
    // 기름 먹인 장판지. 겹쳐 붙인 자리가 살짝 진하다.
    vec2 g = fract(p / vec2(0.95, 0.82)), e = min(g, 1.0 - g);
    float lap = 1.0 - smoothstep(0.02, 0.032, min(e.x, e.y)), tone = dice(floor(p / vec2(0.95, 0.82)));
    albedo *= 0.88 + 0.12 * tone + 0.2 * (soft.x - 0.5) + 0.08 * (fine.w - 0.5) - 0.13 * lap;
    height = lap * 0.0008;
    rough += 0.12 * fine.x;
  } else {
    albedo *= 0.72 + 0.5 * fine.x + 0.14 * step(0.5, fract((p.x + p.y) * 1.4)) * step(0.5, fract((p.x - p.y) * 1.4));
    height = fine.x * 0.004;
  }
}
void main() {
  vec3 N = normalize(vN), toEye = cameraPosition - vAt;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  int id = int(vSurf.w + 0.5);
  vec3 albedo = vPaint.rgb;
  float rough = vSurf.x, metal = vSurf.y, emit = vSurf.z, height = 0.0, cavity = 1.0, ao = vPaint.a;
  vec3 shine = vec3(0.0);
  vec4 baked = vLit;
  vec3 q = vHere;
  bool ground = id >= ${PAT.floorWood} && id <= ${PAT.carpet};
  if (ground) {
    floorPattern(id, vHere.xz, albedo, rough, height, cavity);
    #ifndef OUTDOOR
    if (vHere.y < 0.03) {
      vec4 map = texture2D(uFloor, vec2(vHere.x / (uRoomTurn.z * 2.0) + 0.5, 1.0 + vHere.z / uRoomTurn.w));
      baked = vec4(map.rgb * map.rgb * ${LIT_MAX.toFixed(1)}, map.a);
    }
    #endif
  } else if (id == ${PAT.picture}) {
    vec4 texel = texture2D(uPicture, vUv, -0.4);
    if (texel.a < 0.5) discard;
    albedo *= texel.rgb;
  } else if (id == ${PAT.screen}) {
    vec3 texel = texture2D(uPicture, vUv).rgb;
    float roll = 0.94 + 0.06 * sin(vUv.y * 900.0 + uTime * 3.0), flicker = 0.92 + 0.08 * sin(uTime * 2.3) * sin(uTime * 1.1);
    shine = texel * (uScreen * roll * flicker * 1.15);
    albedo = vec3(0.012);
    emit = 0.0;
  } else if (id == ${PAT.tile}) {
    vec2 p = abs(vNHere.x) > abs(vNHere.z) ? vHere.zy : vHere.xy;
    float row = floor(p.y / 0.1);
    vec2 c = vec2(p.x / 0.2 + mod(row, 2.0) * 0.5, p.y / 0.1), g = fract(c), e = min(g, 1.0 - g) * vec2(0.2, 0.1);
    float seam = smoothstep(0.001, 0.004, min(e.x, e.y));
    albedo *= mix(0.72, 0.94 + 0.08 * dice(vec2(floor(c.x), row)), seam);
    rough = mix(0.8, rough, seam);
    height = seam * 0.0014;
  } else if (id == ${PAT.water}) {
    float wave = texture2D(uNoise, vHere.xy * 0.6 + vec2(uTime * 0.02, uTime * 0.03)).x;
    albedo *= 0.6 + 0.9 * wave;
    vec2 b = vec2(vHere.x * 5.0, vHere.y * 3.0 - uTime * 0.6);
    float bubble = smoothstep(0.1, 0.06, length(fract(b) - 0.5)) * step(0.82, dice(floor(b)));
    albedo += bubble * 0.5;
  } else if (id == ${PAT.party}) {
    shine = partyLight(vHere) * uParty * 0.55;
    albedo *= 0.85 + 0.3 * texture2D(uNoise, vHere.xy * 0.7 + vHere.zz * 0.7).x;
  } else if (id == ${PAT.fire}) {
    vec2 f = vec2((abs(vNHere.x) > abs(vNHere.z) ? vHere.z : vHere.x) * 3.0, vHere.y * 1.8 - uTime * 0.9);
    float flame = texture2D(uNoise, f * 0.35).x * 0.65 + texture2D(uNoise, f * 0.9 + 0.3).z * 0.5;
    albedo = mix(vec3(0.5, 0.05, 0.01), vec3(1.0, 0.62, 0.18), smoothstep(0.35, 0.75, flame));
    emit = smoothstep(0.2, 0.7, flame) * 1.1;
  } else if (id == ${PAT.plaster}) {
    // 깨끗하게 칠한 벽. 바깥의 회벽과 달리 얼룩이 없다.
    vec2 p = abs(vNHere.y) > 0.72 ? vHere.xz : abs(vNHere.x) > abs(vNHere.z) ? vHere.zy : vHere.xy;
    vec4 grain = texture2D(uNoise, p * 1.3);
    albedo *= 0.985 + 0.03 * texture2D(uNoise, p * 0.17).x + 0.02 * (grain.z - 0.5);
    height = grain.x * 0.0008;
  } else applyPattern(id, vHere, vNHere, albedo, rough, height, cavity);
  if (height != 0.0 && dist < 16.0) N = bumped(N, vAt, height * (1.0 - smoothstep(8.0, 16.0, dist)));

  float day = mix(0.72, 1.0, uNight);
  vec3 lamps = baked.rgb * uPower * day;
  #ifdef OUTDOOR
  float seen = sunVisible(vAt.xz, 30.0, uSunAngle) * dynamicShadow(vAt, N);
  vec3 lit = ambient(N) * ao + uSun * max(dot(N, uSunDir), 0.0) * seen + lamps;
  float outlook = 1.0;
  #else
  vec3 sun = roomSun(vAt, q, uSunAngle) * dynamicShadow(vAt, N);
  // 창으로 들어오는 하늘빛. 등이 꺼져 있어도 바깥의 불빛이 어슴푸레 들어온다.
  vec3 lit = ambient(roomFront()) * baked.a * 1.7 + lamps + sun * max(dot(N, uSunDir), 0.0) + uFlash * baked.a;
  lit += partyLight(vHere) * uParty * 0.35 * ao;
  lit += vec3(0.012, 0.014, 0.02) * day;
  vec3 R0 = roomTurned(reflect(-V, N));
  float outlook = roomOutlook(q, R0, 0.04 + rough * 0.7);
  #endif
  lit *= cavity;
  float nv = max(dot(N, V), 0.0);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 R = reflect(-V, N);
  // 비친 모습: 창 쪽은 바깥의 하늘, 나머지는 방의 빛깔과 천장의 등
  vec3 sky = skyAt(normalize(vec3(R.x, max(R.y, 0.02), R.z)), 1.0 + rough * 5.5);
  vec3 inside = lamps * (0.42 + 0.5 * smoothstep(0.2, 0.9, R.y)) + ambient(roomFront()) * baked.a * 0.5 + 0.01;
  vec3 color = albedo * (1.0 - metal) * lit * (1.0 - F);
  color += mix(inside, sky, outlook) * F * ao;
  color += uSun * specular(N, V, uSunDir, max(rough, 0.12)) * F * roomOutlook(q, roomTurned(uSunDir), 0.05) * 0.8;
  float on = id == ${PAT.fire} || id == ${PAT.water} ? 1.0 : mix(0.04, 1.0, uPower);
  color += albedo * emit * on * day * (emit > 0.9 ? 2.3 : 1.25) + shine;
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`;

const glassVertex = /* glsl */ `
attribute float move;
uniform vec2 uDoor;
varying vec3 vAt, vN;
${panoChunk}
void main() {
  vec3 p = position;
  if (move > 0.5) p.x += uDoor.x * uDoor.y;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vAt = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const glassFragment = /* glsl */ `
uniform float uNight;
varying vec3 vAt;
${panoChunk}
${litChunk}
void main() {
  vec3 toEye = cameraPosition - vAt, V = normalize(toEye);
  vec3 N = normalize(cross(dFdx(vAt), dFdy(vAt)));
  if (dot(N, V) < 0.0) N = -N;
  float nv = max(dot(N, V), 0.0);
  float F = 0.06 + 0.94 * pow(1.0 - nv, 5.0);
  vec3 R = reflect(-V, N);
  vec3 sky = skyAt(normalize(vec3(R.x, abs(R.y) + 0.03, R.z)), 2.0) * mix(0.55, 1.0, smoothstep(-0.1, 0.3, R.y));
  sky += uSun * min(specular(N, V, uSunDir, 0.1), 8.0) * 0.4;
  float alpha = min(F * 0.8 + 0.03, 0.85);
  gl_FragColor = vec4(sky * F * 0.8, alpha);
  ${outputChunk}
}`;

export interface RoomMaterials {
  solid: ShaderMaterial;
  glass: ShaderMaterial;
  uniforms: ReturnType<typeof makeUniforms>;
}

const makeUniforms = () => ({ ...roomUniforms(), uPower: { value: 1 }, uDoor: { value: [0, 0] as [number, number] }, uLift: { value: [0, 0] as [number, number] }, uScreen: { value: 0 }, uParty: { value: 0 }, uSpin: { value: 0 }, uFloor: { value: null as Texture | null }, uPicture: { value: null as Texture | null } });

export function roomMaterials(shadows: boolean, outdoor = false): RoomMaterials {
  const uniforms = makeUniforms();
  const all = { ...light, ...uniforms };
  const solid = new ShaderMaterial({
    name: 'room',
    defines: { ...(shadows ? { USE_DYNAMIC_SHADOW: '' } : {}), ...(outdoor ? { OUTDOOR: '' } : {}) },
    uniforms: all,
    vertexShader,
    fragmentShader,
  });
  const glass = new ShaderMaterial({
    name: 'room-glass',
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: all,
    vertexShader: glassVertex,
    fragmentShader: glassFragment,
  });
  return { solid, glass, uniforms };
}

export function floorTexture(data: Uint8Array<ArrayBuffer>): DataTexture {
  const texture = new DataTexture(data, FLOOR_SIZE, FLOOR_SIZE, RGBAFormat, UnsignedByteType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}
