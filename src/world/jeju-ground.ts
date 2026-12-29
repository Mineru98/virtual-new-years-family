import { spots } from './layout';
import { PEAK } from './maps/jeju';

/** 제주의 땅빛. ground.ts의 셰이더에 끼워 넣는다. 바닷가는 검은 현무암, 일출봉은 누런 응회암, 등대 언덕은 붉은 송이이다. */

const f = (v: number): string => v.toFixed(1);

export const jejuRockChunk = /* glsl */ `
vec3 jejuRock(vec3 c, vec3 at, float patchy) {
  float grey = dot(c, vec3(0.34, 0.46, 0.2));
  float tuff = (1.0 - smoothstep(150.0, 176.0, distance(at.xz, vec2(${f(PEAK.x)}, ${f(PEAK.z)})))) * smoothstep(1.5, 9.0, at.y + (patchy - 0.5) * 7.0);
  vec3 lava = grey * vec3(0.5, 0.49, 0.49);
  return mix(lava, grey * mix(vec3(1.12, 0.94, 0.68), vec3(0.86, 0.79, 0.66), patchy), tuff);
}`;

export const jejuSoilChunk = /* glsl */ `
  // 광치기의 모래는 현무암 가루가 섞여 거뭇하다.
  albedo = mix(albedo, vec3(dot(albedo, vec3(0.34, 0.46, 0.2))) * vec3(0.66, 0.6, 0.52), w[0] * (0.55 + 0.35 * broad.x));
  albedo = mix(albedo, jejuRock(albedo, vAt, broad.x), w[3]);
  // 물이 드나드는 용암 바닥에는 겨울 이끼가 푸르다.
  float moss = w[3] * smoothstep(0.12, 0.34, vAt.y) * (1.0 - smoothstep(0.75, 1.35, vAt.y)) * smoothstep(0.42, 0.62, patchy.x * 0.6 + broad.y * 0.5) * smoothstep(0.8, 0.95, N.y);
  albedo = mix(albedo, vec3(0.085, 0.15, 0.022) * (0.6 + 0.8 * bump.z), moss * 0.85);
  // 따뜻한 섬이라 겨울에도 풀이 다 마르지 않는다.
  albedo = mix(albedo, albedo * vec3(0.72, 1.0, 0.62), w[1] * smoothstep(0.35, 0.62, broad.x * 0.6 + patchy.y * 0.4) * 0.75);
  float cinder = (1.0 - smoothstep(20.0, 31.0, distance(vAt.xz, vec2(${f(spots.lighthouse.x)}, ${f(spots.lighthouse.z)})) + (patchy.x - 0.5) * 12.0)) * smoothstep(20.0, 24.0, vAt.y) * (1.0 - w[5]);
  albedo = mix(albedo, vec3(0.17, 0.062, 0.036) * (0.55 + 0.9 * bump.z) * (0.8 + 0.4 * broad.y), cinder * 0.9);
  grass *= 1.0 - cinder;`;

/** 밭: extra.b에 적힌 값이 크면 유채, 가운데이면 무, 0이면 갈아 둔 검은 흙이나 귤밭이다. */
export const jejuCropChunk = /* glsl */ `
    float crop = texture2D(uExtra, uv).b, green = 0.5 + 0.5 * bump.z;
    vec3 till = mix(vec3(0.062, 0.046, 0.036), vec3(0.092, 0.069, 0.052), dice.x) * (0.7 + 0.6 * bump.z) * mix(1.0, 0.72 + 0.5 * rows, close);
    vec3 radish = mix(till, vec3(0.05, 0.115, 0.024) * green * 1.5, smoothstep(0.35, 0.62, mix(0.6, rows, close) * 0.75 + patchy.x * 0.4));
    vec3 canola = mix(vec3(0.075, 0.13, 0.022) * green, vec3(0.62, 0.43, 0.018), smoothstep(0.22, 0.5, patchy.y * 0.7 + bump.z * 0.35) * mix(0.35, 0.94, smoothstep(8.0, 26.0, dist)));
    paddy = mix(mix(till, radish, smoothstep(0.12, 0.2, crop)), canola * (0.8 + 0.4 * broad.y), smoothstep(0.46, 0.6, crop));`;
