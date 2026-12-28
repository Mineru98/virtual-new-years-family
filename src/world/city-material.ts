import { Color, FrontSide, ShaderMaterial, Vector2, type DataArrayTexture, type Texture } from 'three';
import { PORTRAIT } from './indoors/portraits';
import { airChunk, light, litChunk, outputChunk, panoChunk } from './light';

export interface CityTextures {
  /** [벽의 색, 유리] */
  color: DataArrayTexture;
  /** [법선 x, y, 그늘, 건물 색을 입히는 정도]. 유리에서는 [가운데에서 떨어진 정도, 높이, 그늘, 불이 켜지는 창] */
  relief: DataArrayTexture;
  /** 가게의 실내(indoors/portraits.ts) */
  room: Texture;
  /** 간판 글자의 거리장 */
  glyph: Texture;
}

/** 간판과 차양의 바탕색 */
export const BOARDS = ['#f6f1e4', '#b3261e', '#1d3f73', '#0e6b57', '#f2b632', '#26221f', '#e8742c', '#5b2a6e', '#f7d9df', '#2a7fa8', '#7a4a2a', '#d9e6ea', '#8f1d3a', '#3d5a34', '#141c2c', '#efe6d2'] as const;

const vertexShader = /* glsl */ `
attribute vec4 info;
attribute vec4 tint;
attribute vec4 shade;
attribute vec4 facing;
varying vec4 vAt, vN, vInfo, vTint, vShade;
varying vec3 vAir;
varying vec2 vUv;
${panoChunk}
${airChunk}
void main() {
  vAt = vec4(position, shade.z * 160.0);
  vN = facing;
  vUv = uv;
  vInfo = info;
  vTint = vec4(tint.rgb * tint.rgb, tint.a);
  vShade = vec4(shade.xy * 4.0, airAmount(cameraPosition, position), shade.w);
  vAir = airColor(position - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uWallColor, uWallRelief;
uniform sampler2D uGlyph, uRoom, uNoise;
/** 실내 그림의 1 m에 들어 있는 화소의 수 */
uniform float uRoomGrain;
uniform vec2 uCell[LAYERS];
uniform vec3 uBoard[16];
uniform float uTime, uNight, uSunAngle, uShow, uGala;
varying vec4 vAt, vN, vInfo, vTint, vShade;
varying vec3 vAir;
varying vec2 vUv;
${panoChunk}
${litChunk}
float dice(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** 폭이 w인 띠. 화소보다 가늘어지면 옅어진다. */
float bar(float d, float w, float px) { return clamp((w - d) / px + 0.5, 0.0, 1.0) * min(w * 2.0 / px, 1.0); }

/** 유리에 비친 하늘. 맞은편 건물이 있으면 그 높이까지는 어두운 거리가 비친다. */
vec3 mirroredCity(vec3 R, float rough) {
  float slope = R.y / max(length(R.xz), 0.05);
  vec3 sky = skyAt(normalize(vec3(R.x, max(R.y, 0.015), R.z)), rough * 6.5);
  vec3 street = uBounce * 1.1 + uAmbUp * 0.06 + uAmbSun * 0.1 + vec3(1.0, 0.62, 0.32) * 0.035 * uNight;
  // 바다를 마주한 유리에는 아래쪽에도 물에 비친 하늘이 담긴다.
  street = mix(skyAt(normalize(vec3(R.x, abs(R.y) + 0.02, R.z)), 3.0 + rough * 5.0) * 0.6, street, smoothstep(0.03, 0.3, vShade.y));
  float soft = 0.05 + rough * 0.25;
  return mix(street, sky, smoothstep(vShade.y - soft, vShade.y + soft, slope) * smoothstep(-0.12 - soft, 0.02, R.y));
}

/** 창 너머의 방. p는 칸 안의 자리(m), dir는 유리에 맞춘 시선이다. 천장이 가장 밝고 안쪽 벽에는 가구의 그림자가 있다. */
float insideRoom(vec2 p, vec2 size, vec3 dir, float seed) {
  vec3 t = vec3((dir.x > 0.0 ? size.x - p.x : -p.x) / (abs(dir.x) < 1e-3 ? 1e-3 : dir.x), (dir.y > 0.0 ? size.y - 0.35 - p.y : 0.1 - p.y) / (abs(dir.y) < 1e-3 ? 1e-3 : dir.y), 3.6 / max(-dir.z, 0.05));
  if (t.y < t.x && t.y < t.z && t.y > 0.0) {
    if (dir.y < 0.0) return 0.24;
    vec2 q = vec2(p.x + dir.x * t.y - size.x * 0.5, dir.z * t.y + 1.7);
    return 0.85 + 2.6 * exp(-dot(q, q) * 2.2);
  }
  if (t.x < t.z) return 0.62 - 0.05 * abs(dir.z) * t.x;
  vec2 q = p + dir.xy * t.z;
  float block = dice(floor(vec2(q.x * 1.1 + seed * 9.0, seed * 31.0)));
  float dark = step(q.y, 0.5 + block * 1.5) * step(0.35, block);
  float frame = step(0.72, dice(floor(vec2(q.x * 0.9, seed * 17.0)))) * step(abs(q.y - 1.7), 0.35);
  return 0.62 + 0.16 * q.y / size.y - 0.34 * dark - 0.2 * frame;
}

/** 가게의 실내 그림(indoors/portraits.ts)을 읽는다. at는 칸 안의 자리(0..1)이다. */
vec4 roomPicture(float id, vec2 at, float layer, float lod) {
  vec2 cell = vec2(mod(id, ROOM_COLUMNS), floor(id / ROOM_COLUMNS) + layer * ROOM_ROWS);
  return textureLod(uRoom, (cell + clamp(at, vec2(0.006, 0.02), vec2(0.994, 0.98))) / vec2(ROOM_COLUMNS, ROOM_ROWS * ROOM_LAYERS), lod);
}
/** 두 면이 나누어 쓰는 칸. 이웃한 면의 색이 섞이지 않게 가운데를 조금 비운다. */
vec2 halfOf(float side, float u, float v) { return vec2(0.5 * side + 0.5 * clamp(u, 0.02, 0.98), v); }

void main() {
  int kind = int(vInfo.x + 0.5);
  vec3 info = floor(vInfo.yzw + 0.5);
  vec3 P = vAt.xyz, toEye = cameraPosition - P;
  float dist = length(toEye);
  vec3 V = toEye / dist, N = normalize(vN.xyz);
  // 벽에 맞춘 좌표축
  vec3 T = abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x)), B = cross(N, T);
  float lift = vAt.w;
  float seen = smoothstep(vShade.x - 0.012, vShade.x + 0.022, tan(uSunAngle));
  // 골목은 위로 갈수록 트인다.
  float ao = vN.w * mix(0.62, 1.0, smoothstep(0.0, 14.0, lift));
  vec3 dir = vec3(dot(-V, T), dot(-V, B), dot(-V, N));
  float calm = 1.0 - 0.35 * uShow;
  // 가로등과 가게의 불빛이 거리의 아래쪽에 고여 있다.
  vec3 street = vec3(1.0, 0.6, 0.3) * uNight * calm * (0.16 * exp(-lift * 0.15) + 0.022 * exp(-lift * 0.03)) * max(1.0 - N.y * 0.8, 0.0);
  // 스스로 내는 빛은 안개를 더 잘 뚫고 나오므로 따로 모은다.
  vec3 color, shine = vec3(0.0);

  if (kind == 0) {
    vec2 px = fwidth(vUv);
    vec4 wall = texture(uWallColor, vec3(vUv, info.x));
    vec4 relief = texture(uWallRelief, vec3(vUv, info.x));
    float glass = wall.a;
    // 한 칸이 화소 하나에 가까워지면 창마다 다른 값을 평균으로 바꾼다.
    float blur = smoothstep(0.22, 0.7, max(px.x, px.y));
    vec2 id = floor(vUv) + info.y * 7.0;
    float h = dice(id), h2 = dice(id + 91.7);

    vec3 M = normalize(N + (T * (relief.x * 2.0 - 1.0) + B * (relief.y * 2.0 - 1.0)) * (1.0 - glass) * (1.0 - smoothstep(20.0, 90.0, dist)));
    vec3 albedo = wall.rgb * mix(vec3(1.0), vTint.rgb * 1.4, relief.a * (1.0 - glass));
    float cavity = relief.z;
    vec3 lit = ambient(M) * ao * cavity + uSun * seen * max(dot(M, uSunDir), 0.0) * mix(cavity, 1.0, 0.45) + lampLight(P, M, 0.15) + street;
    color = albedo * lit;

    if (glass > 0.01) {
      float always = step(0.995, vTint.a);
      // 불이 하나둘 켜지고 꺼진다.
      float slot = floor(uTime / 47.0 + h * 13.0);
      float share = mix(vTint.a, 0.5, uGala * 0.6);
      float on = mix(step(dice(id + slot * 3.1), share), share, blur) * relief.a;
      on = mix(on, 1.0, always);
      vec3 warm = mix(vec3(1.0, 0.48, 0.16), vec3(1.0, 0.74, 0.44), h2), cool = vec3(0.78, 0.92, 1.0);
      vec3 lamp = mix(warm, cool, mix(step(0.8, h), 0.18, blur));
      vec2 size = uCell[int(info.x)];
      float room = 0.72, curtain = 0.0;
      vec3 scene = vec3(1.0);
      float painted = 0.0;
      if (always > 0.5) {
        room = wall.r * 1.5;
        lamp = mix(vec3(1.0, 0.86, 0.66), vec3(0.86, 0.95, 1.0), step(0.5, fract(info.y * 0.37)));
      } else {
        #ifdef INTERIOR
        float detail = (1.0 - smoothstep(60.0, 95.0, dist)) * (1.0 - blur);
        if (info.x == LOFT) {
          // 카페의 위층은 아래층과 같은 실내가 이어진다.
          if (detail > 0.0) {
            vec2 at = fract(vUv) * size - vec2(0.0, 0.3) + dir.xy * (3.4 / max(-dir.z, 0.06));
            float lod = log2(max(max(px.x * size.x, px.y * size.y) * uRoomGrain, 0.02)) + 0.8;
            vec2 spot = vec2(at.x * 0.7, (2.95 + 0.3 - fract(vUv.y) * size.y) / max(dir.y, 0.02) * -dir.z);
            spot = (fract(spot / 1.3) - 0.5) * 1.3;
            vec3 back = at.y > 2.95 ? vec3(0.78, 0.6, 0.42) + 1.6 * exp(-dot(spot, spot) * 22.0) : at.y < 0.0 ? vec3(0.3, 0.2, 0.13) : roomPicture(floor(h * 2.99), vec2(abs(mod(at.x / 8.0 + h2, 2.0) - 1.0), at.y / ROOM_HEIGHT), 0.0, lod).rgb;
            vec2 m = fract(vUv) * size - vec2(0.0, 0.3) + dir.xy * (1.2 / max(-dir.z, 0.06));
            if (m.y > 0.0 && m.y < 3.0) {
              vec4 thing = roomPicture(floor(h * 2.99), vec2(abs(mod(m.x / 8.0 + h2, 2.0) - 1.0), m.y / ROOM_HEIGHT), 1.0, lod);
              back = mix(back, thing.rgb * 0.8, smoothstep(0.35, 0.65, thing.a));
            }
            scene = back * 1.25;
            painted = detail;
          }
        } else if (detail > 0.0) room = mix(room, insideRoom(fract(vUv) * size, size, dir, h2), detail);
        #endif
        // 커튼은 가운데에서 갈라지고, 절반쯤의 집은 조금만 열어 둔다.
        float open_ = info.x == LOFT ? 1.2 : h2 * 1.5 - 0.25;
        curtain = mix(smoothstep(open_, open_ + 0.05, relief.x), 0.45, blur);
        room = mix(room * (0.75 + 0.5 * relief.y), 0.36 + 0.3 * relief.y, curtain) * mix(1.0, wall.r * 1.3, curtain);
        lamp *= mix(vec3(1.0), vec3(1.0, 0.8, 0.58), curtain);
        // 그림에는 불빛의 색이 이미 들어 있다.
        lamp = mix(lamp, scene * mix(vec3(1.0), lamp, 0.3), painted);
        // 텔레비전만 켜 둔 방
        float tv = step(0.955, h) * (1.0 - blur);
        lamp = mix(lamp, vec3(0.34, 0.5, 0.95) * (0.7 + 0.3 * sin(uTime * 5.0 + h2 * 40.0) * sin(uTime * 3.1 + h * 90.0)), tv);
      }
      vec3 inner = (wall.r * mix(curtain * 0.34, 0.6, always) + 0.025) * mix(vec3(0.9, 0.86, 0.8), vec3(0.74, 0.8, 0.88), h2) * lit;
      // 집마다 불의 밝기가 다르다.
      float strong = mix(0.4 + 1.5 * pow(dice(id + 53.1), 2.0), 0.9, blur);
      vec3 fire = lamp * room * on * mix(strong, 0.8, always) * 1.25 * uNight * calm * cavity;
      // 유리판마다 조금씩 다르게 기울어 비친 모습이 어긋난다.
      vec2 pane = floor(vUv * vec2(2.0, 1.0)) + info.y;
      vec2 tilt = (vec2(dice(pane), dice(pane + 17.3)) - 0.5) * 0.03 * (1.0 - blur) + (texture2D(uNoise, vUv * 0.31).xy - 0.5) * 0.008;
      vec3 G = normalize(N + T * tilt.x + B * tilt.y);
      float nv = max(dot(G, V), 0.0), f0 = info.x == 11.0 || info.x == 2.0 ? 0.32 : 0.2;
      float F = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0);
      vec3 mirror = mirroredCity(reflect(-V, G), 0.12 + blur * 0.2) * mix(0.55, 1.0, cavity);
      mirror += uSun * seen * min(specular(G, V, uSunDir, 0.12 + blur * 0.16), 12.0) * 0.5;
      F *= 1.0 - always;
      color = mix(color, inner * (1.0 - F) + mirror * F, glass);
      shine = fire * (1.0 - F) * glass;
    }
  } else if (kind == 1) {
    // 가게: 문틀과 유리는 계산으로 그리고, 안쪽은 시선에 따라 어긋나는 두 겹의 그림이다.
    float width = info.z / 8.0, count = max(floor(width / 1.3 + 0.5), 1.0), step_ = width / count;
    vec2 px = fwidth(vUv) + 1e-4;
    float x = vUv.x, y = vUv.y, column = floor(x / step_);
    float side = min(fract(x / step_), 1.0 - fract(x / step_)) * step_;
    float door = step(abs(column - floor(count * 0.5)), 0.1);
    float frame = max(bar(side, 0.03, px.x), max(bar(abs(y - 2.35), 0.035, px.y), max(bar(y, mix(0.22, 0.07, door), px.y), bar(3.1 - y, 0.05, px.y))));
    frame = max(frame, door * bar(abs(side - 0.1), 0.018, px.x) * step(abs(y - 1.15), 0.42));
    vec3 inside = vec3(0.0);
    float open_ = vTint.a;
    vec3 ray = vec3(dir.xy, max(-dir.z, 0.06));
    // 유리에서의 화소 크기로 그림의 흐린 정도를 정한다.
    float grain = log2(max(max(px.x * 8.0 / width, px.y) * uRoomGrain, 0.02));
    float deep = info.x > 20.5 ? 5.7 : 8.2;
    // 방을 상자로 보고, 시선이 가장 먼저 닿는 면의 그림을 읽는다.
    float tz = deep / ray.z, tx = (ray.x > 0.0 ? width - x : x) / max(abs(ray.x), 1e-3), ty = (ray.y > 0.0 ? ROOM_HEIGHT - y : y) / max(abs(ray.y), 1e-3);
    vec3 wash = roomPicture(info.x, vec2(0.5, 0.5), 0.0, 6.0).rgb;
    if (tz <= tx && tz <= ty) {
      vec2 q = vUv + ray.xy * tz;
      inside = roomPicture(info.x, vec2(q.x / width, q.y / ROOM_HEIGHT), 0.0, grain + 0.4).rgb;
    } else if (tx <= ty) {
      float along = ray.z * tx / deep;
      inside = roomPicture(info.x, halfOf(step(0.0, ray.x), ray.x > 0.0 ? 1.0 - along : along, (y + ray.y * tx) / ROOM_HEIGHT), 2.0, grain + 1.0).rgb;
    } else {
      float along = ray.z * ty / deep;
      inside = roomPicture(info.x, halfOf(step(ray.y, 0.0), (x + ray.x * ty) / width, ray.y > 0.0 ? 1.0 - along : along), 3.0, grain + 1.0).rgb;
    }
    vec2 m = vUv + ray.xy * (1.4 / ray.z);
    if (m.x > 0.0 && m.x < width && m.y > 0.0 && m.y < 3.0) {
      vec4 thing = roomPicture(info.x, vec2(m.x / width, m.y / ROOM_HEIGHT), 1.0, grain);
      inside = mix(inside, thing.rgb / max(thing.a, 0.05), smoothstep(0.35, 0.65, thing.a));
    }
    // 그림은 방의 불빛을 그대로 담고 있다.
    float lampOn = mix(0.72, 1.0, uNight) * open_;
    vec3 lit = ambient(N) * ao + uSun * seen * max(dot(N, uSunDir), 0.0) + lampLight(P, N, 0.15) + street;
    vec3 pane = inside * lit * 0.12;
    float nv = max(dot(N, V), 0.0), F = 0.08 + 0.92 * pow(1.0 - nv, 5.0);
    pane = pane * (1.0 - F) + mirroredCity(reflect(-V, N), 0.1) * F;
    pane += uSun * seen * min(specular(N, V, uSunDir, 0.1), 20.0) * F;
    color = mix(pane, vTint.rgb * (lit + wash * lampOn * 0.16), frame);
    shine = inside * lampOn * (1.0 - F) * (1.0 - frame);
  } else if (kind == 2) {
    // 간판
    float s = texture2D(uGlyph, vUv).r;
    float edge = max(fwidth(s), 0.012);
    float letter = clamp((s - 0.75) / edge + 0.5, 0.0, 1.0);
    vec3 board = uBoard[int(info.y)], ink = vTint.rgb;
      float halo = s * s * s;
    float pulse = info.z > 0.0 ? 0.82 + 0.18 * sin(uTime * 1.4 + info.z) : 1.0;
    float power = vTint.a * 2.0 * uNight * calm * pulse;
    vec3 lit = ambient(N) * ao + uSun * seen * max(dot(N, uSunDir), 0.0) + lampLight(P, N, 0.15) + street;
    color = mix(board, ink, letter) * lit;
    if (info.x < 0.5) shine = mix(board, ink, letter) * power * 0.85;
    else if (info.x < 1.5) shine = ink * (letter * 1.7 + halo * 0.42) * power;
    else shine = ink * letter * power * 0.3;
    float f = 0.04 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    color += mirroredCity(reflect(-V, N), 0.45) * f * 0.6;
  } else if (kind == 5) {
    // LED 띠: 천천히 흐르는 빛
    float flow = info.x < 0.5 ? 1.0 : 0.55 + 0.45 * sin(vUv.y * 0.16 - uTime * 0.7 + info.y);
    vec3 other = info.x < 1.5 ? vTint.rgb : vTint.brg;
    vec3 glow = mix(other, vTint.rgb, flow) * (0.35 + 0.65 * flow);
    glow = mix(glow, vec3(1.0, 0.72, 0.3), uGala * 0.7);
    color = vec3(0.35) * ambient(N);
    shine = glow * vTint.a * 2.2 * uNight * calm;
  } else {
    float rough = info.y / 255.0, metal = info.z / 255.0;
    vec3 albedo = vTint.rgb, M = N;
    float cavity = 1.0;
    if (kind == 4) {
      vec4 tile = texture(uWallColor, vec3(vUv, info.x));
      vec4 relief = texture(uWallRelief, vec3(vUv, info.x));
      albedo *= tile.rgb * 1.4 * (0.85 + 0.3 * texture2D(uNoise, P.xz * 0.021).y);
      M = normalize(N + vec3(relief.x * 2.0 - 1.0, 0.0, 1.0 - relief.y * 2.0) * (1.0 - smoothstep(10.0, 40.0, dist)));
      cavity = relief.z;
      rough = 0.62;
      metal = 0.0;
      if (info.z > 0.5) {
        // 횡단보도의 흰 줄
        vec2 px = fwidth(vUv);
        float stripe = bar(abs(fract(vUv.x * 4.0 / 0.9) - 0.5) * 0.9, 0.235, px.x * 4.0);
        float worn = smoothstep(0.2, 0.42, texture2D(uNoise, P.xz * 0.6).y * 0.7 + texture2D(uNoise, P.xz * 2.3).x * 0.3);
        if (stripe * worn < 0.4) discard;
        albedo = vec3(0.62, 0.63, 0.62);
      }
      ao = vN.w;
      // 가로등 밑과 가게 앞은 멀리서도 밝다. 가까이에서는 진짜 불빛이 비춘다.
      street = vec3(1.0, 0.63, 0.32) * (0.05 + vTint.a * 1.05 * mix(0.5, 1.0, smoothstep(9.0, 32.0, dist))) * uNight * calm;
    } else if (info.x > 0.5) {
      vec4 tile = texture(uWallColor, vec3(vUv, info.x - 1.0));
      vec4 relief = texture(uWallRelief, vec3(vUv, info.x - 1.0));
      albedo *= tile.rgb * 1.4;
      M = normalize(N + (T * (relief.x * 2.0 - 1.0) + B * (relief.y * 2.0 - 1.0)) * (1.0 - smoothstep(15.0, 50.0, dist)));
      cavity = relief.z;
    }
    vec3 lit = ambient(M) * ao * cavity + uSun * seen * max(dot(M, uSunDir), 0.0) + lampLight(P, M, 0.15) + street;
    vec3 f0 = mix(vec3(0.04), albedo, metal);
    float nv = max(dot(M, V), 0.0);
    vec3 F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
    color = albedo * (1.0 - metal) * lit * (1.0 - F);
    color += mirroredCity(reflect(-V, M), rough) * F * ao * mix(1.0, 0.45, rough);
    color += uSun * seen * min(specular(M, V, uSunDir, max(rough, 0.12)), 20.0) * F;
    if (kind == 3) shine = albedo * vTint.a * 2.6 * uNight * calm;
  }
  color = mix(color, vAir, vShade.z) + shine * (1.0 - vShade.z * 0.6);
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`;

/** 도시의 모든 면이 함께 쓰는 재질. 바닥은 땅과 겹치므로 조금 앞으로 당겨 그린다. */
export function cityMaterial({ color, relief, room, glyph }: CityTextures, cells: readonly (readonly [number, number])[], { interior, loft, ground = false }: { interior: boolean; loft: number; ground?: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    name: ground ? 'city-floor' : 'city',
    side: FrontSide,
    defines: { LAYERS: cells.length, ROOM_COLUMNS: `${PORTRAIT.columns}.0`, ROOM_ROWS: `${PORTRAIT.rows}.0`, ROOM_LAYERS: `${PORTRAIT.layers}.0`, ROOM_HEIGHT: PORTRAIT.height.toFixed(2), LOFT: `${loft}.0`, ...(interior ? { INTERIOR: '' } : {}) },
    polygonOffset: ground,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
    uniforms: {
      ...light,
      uWallColor: { value: color },
      uWallRelief: { value: relief },
      uRoom: { value: room },
      uRoomGrain: { value: ((room as { image?: { width: number } }).image?.width ?? 1024) / PORTRAIT.columns / PORTRAIT.width },
      uGlyph: { value: glyph },
      uCell: { value: cells.map(([w, h]) => new Vector2(w, h)) },
      uBoard: { value: BOARDS.map((hex) => new Color(hex)) },
    },
    vertexShader,
    fragmentShader,
  });
}
