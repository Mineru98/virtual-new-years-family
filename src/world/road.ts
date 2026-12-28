import { BufferAttribute, BufferGeometry, Group, Mesh, ShaderMaterial } from 'three';
import { beamChunk, groundChunk, groundUniforms } from './ground';
import type { Land } from './land';
import { ROAD_HALF_WIDTH } from './layout';
import { airChunk, light, litChunk, outputChunk, panoChunk, shadowChunk } from './light';

/** 도로의 단면 [중심에서의 거리, 높이를 낮추는 정도]. 갓길은 흙 속으로 들어간다. */
const PROFILE: [number, number][] = [
  [-ROAD_HALF_WIDTH - 0.75, 0.2],
  [-ROAD_HALF_WIDTH - 0.25, 0.015],
  [-ROAD_HALF_WIDTH * 0.5, -0.025],
  [0, -0.045],
  [ROAD_HALF_WIDTH * 0.5, -0.025],
  [ROAD_HALF_WIDTH + 0.25, 0.015],
  [ROAD_HALF_WIDTH + 0.75, 0.2],
];

/** 한 토막에 넣는 도로의 점(2 m 간격)의 수. 화면 밖의 토막은 그리지 않는다. */
const PART = 172;

/** 해안 도로. 낡은 아스팔트와 차선, 새벽 이슬에 젖어 번들거리는 자리를 그린다. */
export function createRoad(land: Land, shadows: boolean): Group {
  const { road } = land.data;
  const count = road.length;
  const width = PROFILE.length;
  const positions = new Float32Array((count + 1) * width * 3);
  const normals = new Float32Array((count + 1) * width * 3);
  const track = new Float32Array((count + 1) * width * 2);
  const parts: number[][] = [];
  let along = 0;
  for (let i = 0; i <= count; i++) {
    const p = road[i % count];
    const a = road[(i - 1 + count) % count];
    const b = road[(i + 1) % count];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / length;
    const tz = (b[1] - a[1]) / length;
    const slope = (b[2] - a[2]) / length;
    PROFILE.forEach(([across, sink], k) => {
      const v = i * width + k;
      positions.set([p[0] - tz * across, p[2] + across * p[3] - sink, p[1] + tx * across], v * 3);
      const n = [-tx * slope + tz * p[3], 1, -tz * slope - tx * p[3]];
      const l = Math.hypot(...n);
      normals.set([n[0] / l, n[1] / l, n[2] / l], v * 3);
      track.set([across, along], v * 2);
      if (i === count || k === width - 1) return;
      (parts[Math.floor(i / PART)] ??= []).push(v, v + 1, v + width, v + 1, v + width + 1, v + width);
    });
    along += Math.hypot(b[0] - p[0], b[1] - p[1]);
  }
  const position = new BufferAttribute(positions, 3);
  const normal = new BufferAttribute(normals, 3);
  const tracks = new BufferAttribute(track, 2);
  const material = new ShaderMaterial({
    transparent: true,
    defines: shadows ? { USE_DYNAMIC_SHADOW: '' } : {},
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: { ...light, ...groundUniforms },
    vertexShader: /* glsl */ `
attribute vec2 track;
varying vec3 vAt, vN, vAir;
varying vec2 vTrack;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  vAt = position;
  vN = normal;
  vTrack = track;
  vFog = airAmount(cameraPosition, vAt);
  vAir = airColor(vAt - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uLand;
uniform float uTime, uFrost, uSunAngle;
varying vec3 vAt, vN, vAir;
varying vec2 vTrack;
varying float vFog;
${panoChunk}
${litChunk}
${shadowChunk}
${groundChunk}
${beamChunk}
float band(float x, float center, float half_, float soft) { return smoothstep(half_ + soft, half_ - soft, abs(x - center)); }
void main() {
  vec3 toEye = cameraPosition - vAt;
  float dist = length(toEye);
  vec3 V = toEye / dist, N = normalize(vN);
  vec4 broad = texture2D(uNoise, vAt.xz * 0.021);
  vec4 patchy = texture2D(uNoise, vAt.xz * 0.11 + 0.2);
  float side = abs(vTrack.x);
  float edge = smoothstep(${(ROAD_HALF_WIDTH + 0.5).toFixed(2)}, ${(ROAD_HALF_WIDTH + 0.12).toFixed(2)}, side + (patchy.y - 0.5) * 0.7);
  if (edge < 0.01) discard;
  vec3 albedo, bump;
  float far = smoothstep(20.0, 80.0, dist);
  groundLayer(5.0, vAt.xz, dFdx(vAt.xz), dFdy(vAt.xz), far, albedo, bump);
  albedo *= 0.62 + 0.34 * broad.y;
  // 바퀴가 지나는 자리는 닳아서 매끈하고, 군데군데 새로 메운 자국이 있다.
  float wheel = band(side, 1.05, 0.28, 0.25) + band(side, 2.5, 0.28, 0.25);
  albedo *= 1.0 + 0.1 * wheel;
  vec2 cell = floor(vec2(vTrack.x / ${ROAD_HALF_WIDTH.toFixed(2)} + 1.0, vTrack.y / 9.0));
  float repair = step(0.86, fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5)) * band(fract(vTrack.y / 9.0), 0.45, 0.22, 0.01) * band(fract(vTrack.x / ${ROAD_HALF_WIDTH.toFixed(2)} + 1.0), 0.5, 0.36, 0.01);
  albedo *= 1.0 - 0.32 * repair;
  // 차선: 가운데는 노란 점선, 가장자리는 흰 실선
  float w = max(fwidth(vTrack.x), 0.004);
  float worn = smoothstep(0.22, 0.5, patchy.x * 0.6 + bump.z * 0.55);
  float dash = smoothstep(0.0, 0.02, 0.25 - abs(fract(vTrack.y / 8.0) - 0.5));
  float yellow = band(vTrack.x, 0.0, 0.065, w) * dash;
  float white = band(side, ${(ROAD_HALF_WIDTH - 0.32).toFixed(2)}, 0.06, w);
  albedo = mix(albedo, vec3(0.62, 0.36, 0.05), yellow * worn * 0.88);
  albedo = mix(albedo, vec3(0.6, 0.62, 0.64), white * worn * 0.85);

  // 젖은 자리: 낮은 가장자리와 얼룩진 곳에 하늘이 비친다.
  float damp = smoothstep(0.62, 0.76, broad.x + (1.0 - bump.z) * 0.12 + smoothstep(1.6, 3.2, side) * 0.07) * (1.0 - 0.12 * repair);
  albedo *= 1.0 - 0.42 * damp;
  float frost = uFrost * (1.0 - wheel) * smoothstep(0.5, 0.75, patchy.y * 0.6 + texture2D(uNoise, vAt.xz * 0.83).y * 0.45) * (1.0 - damp) * 0.13;
  albedo = mix(albedo, vec3(0.5, 0.56, 0.66), frost);

  vec3 M = normalize(N + vec3(bump.x, 0.0, bump.y) * mix(0.55, 0.12, damp));
  vec4 land = texture2D(uLand, worldUv(vAt.xz));
  // 바다 위의 다리에서는 아래쪽 땅의 그늘을 받지 않는다.
  float lift = max(vAt.y - max(land.z, 0.0) - 0.5, 0.0);
  float ao = mix(land.w, 1.0, min(lift, 1.0));
  float seen = sunVisible(vAt.xz, lift, uSunAngle) * dynamicShadow(vAt, N);
  vec3 lit = ambient(M) * ao * (0.7 + 0.5 * bump.z) + uSun * max(dot(M, uSunDir) + 0.01, 0.0) * seen + lampLight(vAt, M, 0.1) + headBeam(vAt) * (0.7 + 0.6 * bump.z);
  vec3 color = albedo * lit;
  float f = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, normalize(mix(M, N, 0.75)));
  R.y = abs(R.y);
  float shine = f * mix(0.1, 0.75, damp);
  color = mix(color, skyAt(R, mix(5.0, 2.6, damp)) * ao, shine);
  color += uSun * 2.4 * seen * specular(M, V, uSunDir, mix(0.55, 0.26, damp)) * (f + 0.06);
  color = mix(color, vAir, vFog);
  gl_FragColor = vec4(color, edge);
  ${outputChunk}
}`,
  });
  const group = new Group();
  parts.forEach((index, i) => {
    const geometry = new BufferGeometry();
    const from = i * PART * width;
    const size = Math.min(PART + 1, count + 1 - i * PART) * width;
    const cut = ({ array, itemSize }: BufferAttribute) => new BufferAttribute(array.slice(from * itemSize, (from + size) * itemSize), itemSize);
    geometry.setAttribute('position', cut(position));
    geometry.setAttribute('normal', cut(normal));
    geometry.setAttribute('track', cut(tracks));
    geometry.setIndex(index.map((v) => v - from));
    const mesh = new Mesh(geometry, material);
    mesh.name = 'road';
    mesh.renderOrder = 55;
    group.add(mesh);
  });
  return group;
}
