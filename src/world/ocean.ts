import { BufferAttribute, BufferGeometry, Mesh, type PerspectiveCamera, ShaderMaterial, Vector3, type Texture } from 'three';
import type { Land } from './land';
import { airChunk, light, litChunk, mirrorChunk, outputChunk, panoChunk, shadowChunk } from './light';
import { currentMap } from './map-choice';

const G = 9.81;
/** 너울. [파장(m), 높이(m), 나아가는 방향(라디안, +x에서 +z 쪽), 뾰족한 정도] */
const WAVES: [number, number, number, number][] = [
  [58, 0.2, Math.PI + 0.12, 0.5],
  [34, 0.13, Math.PI + 0.46, 0.6],
  [21, 0.085, Math.PI - 0.38, 0.6],
  [12.5, 0.05, Math.PI + 0.9, 0.7],
  [7.7, 0.03, Math.PI - 0.72, 0.7],
];
const waves = WAVES.map(([length, height, angle, steep]) => {
  const k = (Math.PI * 2) / length;
  return { k, a: height, dx: Math.cos(angle), dz: Math.sin(angle), w: Math.sqrt(G * k), q: steep / (k * height * WAVES.length) };
});
const f = (v: number): string => v.toFixed(5);

/**
 * 항구 안쪽의 잔잔한 물. [x가 여기보다 작아지면, 여기부터 잔잔, z가 북쪽 끝에서 들어오는 두 값, 남쪽 끝에서 들어오는 두 값]
 * 등대마을은 항구마을 앞, 광안리는 방파제로 막힌 민락 어항, 제주는 일출봉 뒤의 성산포항이다.
 */
const HARBOR = {
  gwangalli: { x: [258, 240], north: [-420, -400], south: [-248, -268] },
  village: { x: [262, 226], north: [-344, -326], south: [-186, -204] },
  jeju: { x: [196, 176], north: [-492, -466], south: [-392, -402] },
}[currentMap()];
/** 이보다 서쪽의 물은 바다와 이어지지 않은 호수이다. */
const INLAND = { gwangalli: [-60, -40], village: [98, 124], jeju: [-20, 0] }[currentMap()];

/** 부서지는 파도의 줄이 구불거리는 정도. 바닥이 완만한 광안리에서는 조금만 흔들어도 파도가 물가와 엇갈린다. */
const WANDER = currentMap() === 'gwangalli' ? 1.1 : 2.6;

/** 해변의 물가가 오르내리는 높이. ocean.ts의 swash와 같은 식이다. */
export const shoreChunk = /* glsl */ `
/** 바깥 바다와 이어진 물가이면 1, 호수와 항구 안쪽이면 0에 가깝다. */
float shoreline(vec2 p) {
  float bay = smoothstep(${f(INLAND[0])}, ${f(INLAND[1])}, p.x);
  float harbor = smoothstep(${f(-HARBOR.south[0])}, ${f(-HARBOR.south[1])}, -p.y) * smoothstep(${f(HARBOR.north[0])}, ${f(HARBOR.north[1])}, p.y) * smoothstep(${f(-HARBOR.x[0])}, ${f(-HARBOR.x[1])}, -p.x);
  return bay * (1.0 - harbor * 0.82);
}
float swashLevel(vec2 p, float t) {
  float along = sin(p.y * 0.043) * 1.7 + sin(p.y * 0.117 + 1.3) * 0.8;
  return 0.13 + 0.15 * sin(t * 0.66 + along) + 0.055 * sin(t * 0.41 - along * 1.6 + 2.0);
}`;

function shoreline(x: number, z: number): number {
  const s = ([a, b]: number[], v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return s(INLAND, x) * (1 - s(HARBOR.south, z) * s(HARBOR.north, z) * s(HARBOR.x, x) * 0.82);
}

/** 바다의 높이. 셰이더의 seaHeight와 같다(부서지는 파도는 뺀다). */
export function seaHeight(x: number, z: number, time: number, ground: number): number {
  const open = shoreline(x, z);
  const depth = Math.max(0, -ground);
  const calm = open * Math.min(1, depth / 5);
  let y = 0;
  for (const wave of waves) y += wave.a * Math.sin(wave.k * (wave.dx * x + wave.dz * z) - wave.w * time);
  const along = Math.sin(z * 0.043) * 1.7 + Math.sin(z * 0.117 + 1.3) * 0.8;
  const swash = 0.13 + 0.15 * Math.sin(time * 0.66 + along) + 0.055 * Math.sin(time * 0.41 - along * 1.6 + 2);
  return y * calm + swash * open * (1 - Math.min(1, depth / 3));
}

export class Ocean {
  readonly mesh: Mesh;

  constructor(land: Land, normals: Texture, tier: number) {
    const material = new ShaderMaterial({
      transparent: true,
      defines: { MIRROR_TAPS: tier === 0 ? 2 : 4 },
      uniforms: { ...light, uWaves: { value: normals }, uEye: { value: new Vector3() } },
      vertexShader: /* glsl */ `
uniform vec3 uEye;
uniform float uTime;
uniform sampler2D uLand;
varying vec3 vAt;
varying float vCalm;
${shoreChunk}
void main() {
  vec2 p = uEye.xz + position.xz;
  float far = length(position.xz);
  vec2 inside = step(abs(p), vec2(511.0));
  float ground = mix(-14.0, textureLod(uLand, (p + 512.5) / 1024.0, 0.0).z, inside.x * inside.y);
  float open = shoreline(p), depth = max(-ground, 0.0);
  float calm = open * min(depth / 5.0, 1.0) * (1.0 - smoothstep(300.0, 900.0, far));
  vec3 at = vec3(p.x, 0.0, p.y);
${waves
  .map(
    (w) => `  { float s = ${f(w.k)} * dot(vec2(${f(w.dx)}, ${f(w.dz)}), p) - ${f(w.w)} * uTime;
    at += vec3(${f(w.q * w.a * w.dx)} * cos(s), ${f(w.a)} * sin(s), ${f(w.q * w.a * w.dz)} * cos(s)) * calm; }`,
  )
  .join('\n')}
  at.y += swashLevel(p, uTime) * open * (1.0 - min(depth / 3.0, 1.0));
  vAt = at;
  vCalm = calm;
  vec4 clip = projectionMatrix * viewMatrix * vec4(at, 1.0);
  // 수평선까지 이어지는 바깥 고리는 먼 절단면에 잘리지 않게 한다.
  clip.z = min(clip.z, clip.w * 0.99999);
  gl_Position = clip;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uLand, uWaves, uNoise;
uniform float uTime, uSunAngle;
uniform vec3 uGlintDir, uGlint;
varying vec3 vAt;
varying float vCalm;
${panoChunk}
${airChunk.replace('uniform float uSunAngle;', '')}
${litChunk}
${shadowChunk}
${mirrorChunk}
${shoreChunk}
void main() {
  vec3 toEye = cameraPosition - vAt;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec2 p = vAt.xz;
  bool inside = max(abs(p.x), abs(p.y)) < 511.0;
  vec4 land = inside ? textureLod(uLand, worldUv(p), 0.0) : vec4(0.0, 0.0, -14.0, 1.0);
  float depth = vAt.y - land.z;
  if (depth < -0.02) discard;
  float open = shoreline(p);

  // 너울의 기울기와 잔물결
  vec2 slope = vec2(0.0);
${waves
  .map(
    (w) => `  slope += vec2(${f(w.dx)}, ${f(w.dz)}) * ${f(w.k * w.a)} * cos(${f(w.k)} * dot(vec2(${f(w.dx)}, ${f(w.dz)}), p) - ${f(w.w)} * uTime);`,
  )
  .join('\n')}
  slope *= vCalm;
  float ripple = mix(0.34, 1.0, open) * smoothstep(0.0, 0.5, depth + 0.1);
  vec3 n1 = texture2D(uWaves, p * 0.021 + vec2(uTime * 0.012, uTime * 0.004)).rgb;
  vec3 n2 = texture2D(uWaves, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.083 + vec2(uTime * 0.03, -uTime * 0.008)).rgb;
  vec3 n3 = texture2D(uWaves, mat2(0.6, -0.8, 0.8, 0.6) * p * 0.31 + vec2(uTime * 0.045, uTime * 0.06)).rgb;
  float near = (1.0 - smoothstep(8.0, 90.0, dist));
  vec2 fine = (n1.xy * 2.0 - 1.0) * 0.15 / (1.0 + dist * 0.004) + (n2.xy * 2.0 - 1.0) * 0.12 / (1.0 + dist * 0.016) + (n3.xy * 2.0 - 1.0) * 0.09 * near;
  // 바람이 스친 자리와 잔잔한 자리
  float gust = texture2D(uNoise, p * 0.0026 + uTime * 0.0012).y;
  slope -= fine * ripple * (0.45 + gust * 0.9);

  // 밀려오며 부서지는 파도
  float foam = 0.0;
  vec4 lace = texture2D(uNoise, p * 0.13 + vec2(-uTime * 0.012, uTime * 0.01));
  vec4 lace2 = texture2D(uNoise, p * 0.47 + vec2(uTime * 0.02, 0.0));
  if (inside && depth < 3.4) {
    float wander = texture2D(uNoise, vec2(p.y * 0.006, p.x * 0.002)).x;
    float phase = depth * 1.25 + uTime * 0.17 + wander * ${f(WANDER)};
    float front = fract(phase);
    float order = floor(phase);
    float gap = texture2D(uNoise, vec2(p.y * 0.011 + order * 0.37, order * 0.13)).y;
    float zone = (1.0 - smoothstep(1.3, 2.6, depth)) * smoothstep(0.02, 0.2, depth) * open * smoothstep(0.36, 0.56, gap);
    // 그물처럼 얽힌 거품
    float web = smoothstep(0.35, 0.85, lace2.w * 0.62 + lace.y * 0.5) * 0.75 + texture2D(uNoise, p * 1.9).z * 0.25;
    float crest = smoothstep(0.86, 0.965, front) * (1.0 - smoothstep(0.985, 1.0, front));
    float trail = smoothstep(0.25, 0.95, front) * smoothstep(0.52, 0.82, web);
    foam = max(crest * smoothstep(0.2, 0.5, web), trail * 0.55) * zone;
    slope.x += zone * smoothstep(0.8, 0.95, front) * 0.22;
    // 물가의 가장자리와 바위에 부딪는 거품
    float rim = (1.0 - smoothstep(0.0, 0.075, depth - web * 0.06)) * open;
    float steep = 1.0 - sqrt(max(1.0 - dot(land.xy, land.xy), 0.0));
    float surge = 0.5 + 0.5 * sin(uTime * 0.8 + p.x * 0.11 + p.y * 0.07);
    float splash = smoothstep(0.12, 0.4, steep) * (1.0 - smoothstep(0.2, 2.4, depth)) * smoothstep(0.62 - surge * 0.2, 0.86, web + 0.12) * mix(0.3, 1.0, open);
    foam = max(foam, max(rim * smoothstep(0.2, 0.6, web) * 0.85, splash));
  }

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float spread = mix(0.004, 0.024, smoothstep(6.0, 420.0, dist)) * mix(0.35, 1.0, open);
  vec3 S = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(60.0, 1500.0, dist) * 0.72));
  float cosine = max(dot(S, V), 0.0);
  float sigma = sqrt(spread);
  float fresnel = 0.02 + 0.98 * pow(1.0 - cosine, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  vec3 R = reflect(-V, S);
  // 먼 바다는 물결의 기울기 때문에 조금 더 높은 하늘을 비춘다.
  R.y = abs(R.y) + 0.085 * smoothstep(20.0, 700.0, dist) * mix(0.3, 1.0, open);
  vec3 mirror = skyAt(normalize(R), mix(0.6, 1.8, smoothstep(10.0, 400.0, dist)));

  mirror += uFlash * 0.35;
  // 밤에는 다리와 도시, 드론의 불빛이 물결마다 부서지며 보는 사람 쪽으로 길게 늘어진다.
  float shade = 0.0;
  if (uMirrorOn > 0.0) {
    vec2 toward = V.xz / max(length(V.xz), 1e-3);
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    // 먼 물은 화소 하나에 여러 물결이 들어 있으므로 기울기를 넓게 흩뜨린다. 기울기가 클수록 드물다.
    float loose = mix(0.05, 0.19, smoothstep(6.0, 160.0, dist)) * mix(0.3, 1.0, open);
    vec2 lean = slope * mix(1.0, 0.4, smoothstep(30.0, 500.0, dist));
    vec4 lights = vec4(0.0);
    float weight = 0.0;
    for (int i = 0; i < MIRROR_TAPS; i++) {
      float k = (float(i) + dither) / float(MIRROR_TAPS) * 1.35 - 0.35;
      vec2 s = lean - toward * k * loose;
      vec3 r = reflect(-V, normalize(vec3(-s.x, 1.0, -s.y)));
      r.y = abs(r.y) + 0.002;
      float w = 1.0 - 0.6 * abs(k);
      lights += mirrorSoft(vAt, r) * w;
      weight += w;
    }
    lights /= weight;
    // 잔잔한 물에는 모습이 또렷하게 비친다.
    vec4 crisp = mirrorSharp(vAt, normalize(vec3(-V.x - lean.x * 1.6, V.y + 0.004, -V.z - lean.y * 1.6)));
    lights = mix(lights, crisp, 0.22);
    mirror = mirror * (1.0 - clamp(lights.a, 0.0, 1.0)) + lights.rgb;
    // 물결의 마루마다 불빛이 끊어져서 반짝인다.
    float g = texture2D(uWaves, vec2(dot(p, vec2(-toward.y, toward.x)) * 0.035, dot(p, toward) * 0.16) + uTime * vec2(0.006, 0.03)).b;
    mirror += lights.rgb * (smoothstep(0.42, 0.75, g) * 1.7 - 0.35) * (1.0 - smoothstep(30.0, 420.0, dist));
    mirror = max(mirror, 0.0);
    // 해돋이 때 다리가 해를 가리면 물 위의 빛의 길도 그만큼 어두워진다.
    // 해는 점이 아니고 다리의 트러스는 틈이 많아서, 그림자는 번지고 빛의 길이 끊기지는 않는다.
    if (uGlintDir.x > 0.03) {
      for (int i = 0; i < 4; i++) shade += min(mirrorSharp(vAt, uGlintDir + vec3(0.0, (float(i) + dither - 2.0) * 0.011, 0.0)).a, 1.0);
      shade *= 0.25 * 0.62;
    }
  }

  vec3 skylight = uAmbUp + uAmbSun * 0.45 + uAmbAway * 0.4 + uFlash * 0.5;
  float seen = inside ? sunVisible(p, 0.0, uSunAngle) : 1.0;
  vec3 deep = vec3(0.0085, 0.034, 0.05), shallow = vec3(0.03, 0.125, 0.125);
  vec3 body = mix(shallow, deep, smoothstep(0.4, 9.0, depth)) * (skylight + uSun * seen * 0.35);
  // 해를 등진 물마루를 빛이 통과한다.
  body += uSun * seen * vec3(0.02, 0.075, 0.05) * max(slope.x * uSunAz.x + slope.y * uSunAz.y, 0.0) * pow(max(dot(-V, uSunDir), 0.0), 3.0) * 6.0;
  vec3 color = mix(body, mirror, fresnel);

  // 해가 만드는 빛의 길
  vec3 H = normalize(V + uGlintDir);
  vec2 offset = H.xz / max(H.y, 0.01) + slope * mix(1.0, 0.25, smoothstep(60.0, 1500.0, dist));
  // 가까운 물결은 화소마다 기울기가 달라서 반짝임이 조각조각 부서진다.
  float variance = mix(0.0007, spread * 0.8, smoothstep(12.0, 260.0, dist));
  float glint = exp(-dot(offset, offset) / (2.0 * variance)) / (6.2832 * variance);
  float f0 = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  float streak = texture2D(uWaves, vec2(dot(p, vec2(-uGlintDir.z, uGlintDir.x)) * 0.02, dot(p, uGlintDir.xz) * 0.11) + uTime * vec2(0.004, 0.021)).b;
  float broken = mix(1.0, smoothstep(0.38, 0.72, streak), 0.86);
  float path = min(glint * f0 / (4.0 * max(V.y, 0.03) * H.y * H.y * H.y * H.y), mix(3.2, 16.0, smoothstep(25.0, 300.0, dist))) * broken;
  color += uGlint * (uSunAngle > -0.05 ? seen : 1.0) * path * (1.0 - foam) * (1.0 - shade);

  vec3 foamLight = (uAmbUp * 1.1 + uAmbSun * 0.22 + uAmbAway * 0.3) * 0.95 + uSun * seen * 0.5 + lampLight(vAt, N, 0.5);
  color = mix(color, vec3(0.86, 0.9, 0.92) * foamLight, min(foam, 1.0) * 0.88);
  color += body * lampLight(vAt, N, 0.3) * 1.5;

  // 호수는 탁해서 바닥이 가장자리에서만 보인다.
  float clear = exp(-max(depth, 0.0) * mix(4.5, 1.15, open));
  float alpha = 1.0 - clear * (1.0 - fresnel) * (1.0 - foam) * (1.0 - smoothstep(20.0, 80.0, dist));
  alpha *= smoothstep(-0.01, 0.035, depth);

  float air = min(airAmount(cameraPosition, cameraPosition - V * min(dist, 4200.0)), 1.0);
  color = mix(color, airColor(-V), air * 0.8);
  gl_FragColor = vec4(color, alpha);
  ${outputChunk}
}`,
    });
    this.around = tier === 0 ? 72 : 104;
    this.mesh = new Mesh(polarGrid(this.around, tier === 0 ? 60 : 84), material);
    this.mesh.name = 'ocean';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
    material.uniforms.uLand.value = land.landTexture;
  }

  update(eye: Vector3, camera: PerspectiveCamera): void {
    (this.mesh.material as ShaderMaterial).uniforms.uEye.value.copy(eye);
    this.aim(camera);
  }

  /** 카메라가 바라보는 쪽의 부채꼴만 그린다. */
  private aim(camera: PerspectiveCamera): void {
    const { around } = this;
    const { x, y, z } = camera.getWorldDirection(this.ahead);
    const up = Math.tan((camera.fov * Math.PI) / 360);
    const level = Math.hypot(x, z);
    const half = Math.atan2(up * camera.aspect, level - up * Math.abs(y)) + 0.1;
    const columns = Math.min(around, Math.ceil((half * around) / Math.PI) + 2);
    const first = Math.floor(((Math.atan2(z, x) - half) / (Math.PI * 2)) * around) - 1;
    const { geometry } = this.mesh;
    const each = geometry.getIndex()!.count / (around * 2);
    geometry.setDrawRange((((first % around) + around) % around) * each, columns * each);
  }
  private readonly around: number;
  private readonly ahead = new Vector3();
}

/** 카메라를 중심으로 멀어질수록 성기어지는 격자. 바깥 고리는 수평선까지 이어진다. */
function polarGrid(around: number, rings: number): BufferGeometry {
  const positions = new Float32Array((around * rings + 1) * 3);
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    const radius = r === rings - 1 ? 60000 : 1.2 * Math.pow(3600 / 1.2, Math.pow(t, 0.88));
    for (let a = 0; a < around; a++) {
      const angle = ((a + (r % 2) * 0.5) / around) * Math.PI * 2;
      positions.set([Math.cos(angle) * radius, 0, Math.sin(angle) * radius], (r * around + a) * 3);
    }
  }
  // 부채꼴마다 이어서 적고 두 바퀴를 돌려 둔다. 그러면 어느 쪽을 보아도 이어진 한 구간만 그리면 된다.
  const index: number[] = [];
  const center = around * rings;
  for (let k = 0; k < around * 2; k++) {
    const a = k % around;
    const b = (a + 1) % around;
    index.push(center, b, a);
    for (let r = 0; r < rings - 1; r++) {
      const i = r * around + a;
      const j = r * around + b;
      if (r % 2 === 0) index.push(i, j, i + around, j, j + around, i + around);
      else index.push(i, j, j + around, i, j + around, i + around);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  return geometry;
}
