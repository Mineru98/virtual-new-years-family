import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, Points, ShaderMaterial } from 'three';
import type { Land } from './land';
import { airChunk, light, litChunk, outputChunk, panoChunk } from './light';

const hash = (x: number, z: number): number => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (x: number, z: number): number => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const u = (x - ix) ** 2 * (3 - 2 * (x - ix));
  const v = (z - iz) ** 2 * (3 - 2 * (z - iz));
  return (hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u) * (1 - v) + (hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u) * v;
};
const ridge = (x: number, z: number): number => {
  let sum = 0;
  let amount = 0.5;
  for (let i = 0; i < 6; i++) {
    sum += (1 - Math.abs(noise(x, z) * 2 - 1)) ** 2 * amount;
    [x, z] = [(x * 0.8 - z * 0.6) * 2.03 + 11.3, (x * 0.6 + z * 0.8) * 2.03 + 4.7];
    amount *= 0.5;
  }
  return sum;
};
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 지도 바깥의 해안선. 곶이 겹겹이 바다로 뻗는다. */
const coastAt = (z: number): number => {
  const far = Math.max(0, Math.abs(z) - 512);
  const reach = z < 0 ? 520 * smooth(500, 2600, far) + 420 * smooth(2900, 5200, far) : 260 * smooth(700, 2300, far) + 700 * smooth(2800, 5600, far);
  return 118 + (noise(z / 420, 3.1) - 0.5) * 420 * smooth(0, 500, far) + (noise(z / 1500, 9.7) - 0.45) * 900 * smooth(400, 2500, far) + reach;
};

function heightAt(land: Land, x: number, z: number): number {
  const out = Math.max(Math.abs(x) - 508, Math.abs(z) - 508);
  const edge = land.groundAt(x, z);
  if (out < 0) return edge - 14;
  const inland = coastAt(z) - x;
  const rise = smooth(0, 260, inland) * 46 + smooth(200, 1500, inland) * 150 + smooth(1200, 4200, inland) * 330;
  // 오래 깎인 산이라 능선이 둥글다.
  const round = noise(x / 760 + 5, z / 760) * 0.55 + noise(x / 330, z / 330 + 9) * 0.28 + noise(x / 140 + 3, z / 140) * 0.12;
  const body = rise * (0.12 + 0.85 * round + 0.55 * ridge(x / 1300 + 5, z / 1300)) + smooth(-30, 60, inland) * 22 * ridge(x / 160, z / 160) - 8;
  const wild = inland < -40 ? -30 : body;
  return edge - 1.2 + (wild - edge) * smooth(0, 420, out);
}

/** 멀리 보이는 백두대간과 바다로 뻗은 곶. 대기에 잠겨 겹겹이 옅어진다. */
function createMountains(land: Land): Mesh {
  const around = 190;
  const rings = 34;
  const positions = new Float32Array(around * rings * 3);
  const normals = new Float32Array(around * rings * 3);
  const tones = new Float32Array(around * rings * 2);
  // 동쪽 바다를 뺀 나머지 방향만 만든다.
  const from = Math.PI * 0.36;
  const to = Math.PI * 1.64;
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    for (let a = 0; a < around; a++) {
      const angle = from + ((to - from) * a) / (around - 1);
      const square = 505 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
      const radius = square + (t ** 1.9) * 7600;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const e = 6 + radius * 0.012;
      const h = heightAt(land, x, z);
      const nx = heightAt(land, x - e, z) - heightAt(land, x + e, z);
      const nz = heightAt(land, x, z - e) - heightAt(land, x, z + e);
      const l = Math.hypot(nx, 2 * e, nz);
      const i = r * around + a;
      positions.set([x, h, z], i * 3);
      normals.set([nx / l, (2 * e) / l, nz / l], i * 3);
      const steep = 1 - (2 * e) / l;
      tones.set([smooth(190, 520, h + 150 * noise(x / 130, z / 130)) * smooth(0.5, 0.2, steep), noise(x / 210, z / 210)], i * 2);
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rings - 1; r++) {
    for (let a = 0; a < around - 1; a++) {
      const i = r * around + a;
      const drowned = [i, i + 1, i + around, i + around + 1].every((k) => positions[k * 3 + 1] < -6);
      if (!drowned) index.push(i, i + 1, i + around, i + 1, i + around + 1, i + around);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('tone', new BufferAttribute(tones, 2));
  geometry.setIndex(index);
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: light,
      vertexShader: /* glsl */ `
attribute vec2 tone;
varying vec3 vAt, vN, vAir;
varying vec2 vTone;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  vAt = position;
  vN = normal;
  vTone = tone;
  vec3 to = position - cameraPosition;
  vFog = airAmount(cameraPosition, cameraPosition + to * 0.75);
  vAir = airColor(to);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999);
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
varying vec3 vAt, vN, vAir;
varying vec2 vTone;
varying float vFog;
${panoChunk}
${litChunk}
void main() {
  vec3 N = normalize(vN);
  vec4 n = texture2D(uNoise, vAt.xz * 0.0031);
  vec4 f = texture2D(uNoise, vAt.xz * 0.013);
  vec3 albedo = mix(vec3(0.075, 0.062, 0.042), vec3(0.028, 0.036, 0.024), smoothstep(0.35, 0.6, n.y * 0.6 + f.x * 0.5));
  albedo = mix(albedo, vec3(0.16, 0.145, 0.13), smoothstep(0.62, 0.8, f.w) * 0.5);
  albedo = mix(albedo, vec3(0.72, 0.76, 0.82), smoothstep(0.35, 0.65, vTone.x + (f.y - 0.5) * 0.7 + (n.x - 0.5) * 0.4));
  N = normalize(N + vec3(f.x - 0.5, 0.0, f.y - 0.5) * 0.5);
  vec3 color = albedo * (ambient(N) + uSun * max(dot(N, uSunDir), 0.0) * smoothstep(-0.02, 0.05, uSunDir.y + 0.02));
  color = mix(color, vAir, min(vFog, 0.93));
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.name = 'mountains';
  mesh.renderOrder = 45;
  return mesh;
}

/** 수평선에 떠 있는 오징어잡이배의 불빛. [방위각(도), 거리(m), 밝기, 색조] */
const BOATS: [number, number, number, number][] = [
  [-34, 3100, 1, 0], [-31.6, 3500, 0.7, 0.2], [-19, 4200, 0.55, 0], [-9, 3700, 0.9, 0.1], [2.5, 4700, 0.5, 0.35],
  [33, 4300, 0.8, 0], [35.2, 3900, 0.45, 0.4], [47, 3300, 0.95, 0.05], [58, 4600, 0.5, 0.2],
];

function createFishingLights(pointScale: () => number): Points {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const kind: number[] = [];
  for (const [degrees, distance, power, tint] of BOATS) {
    const a = (degrees * Math.PI) / 180;
    positions.push(Math.cos(a) * distance, 9, Math.sin(a) * distance);
    kind.push(power, tint);
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('kind', new BufferAttribute(new Float32Array(kind), 2));
  const scale = { value: 1 };
  const points = new Points(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uNight: light.uNight, uTime: light.uTime, uScale: scale },
      vertexShader: /* glsl */ `
attribute vec2 kind;
uniform float uNight, uTime, uScale;
varying vec3 vLight;
void main() {
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9998);
  gl_PointSize = clamp(uScale * 0.0085, 5.0, 16.0);
  float twinkle = 0.86 + 0.14 * sin(uTime * 2.3 + position.x);
  vLight = mix(vec3(0.82, 0.94, 1.0), vec3(1.0, 0.8, 0.5), kind.y) * kind.x * twinkle * smoothstep(0.15, 0.9, uNight);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vLight;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  // 가운데 점과 둘레의 번짐, 물에 길게 비친 빛
  float a = smoothstep(0.24, 0.08, d) * 1.6 + pow(max(1.0 - d, 0.0), 3.0) * 0.32 + smoothstep(0.16, 0.0, abs(p.x)) * smoothstep(1.0, 0.0, p.y) * step(0.0, p.y) * 0.28;
  gl_FragColor = vec4(vLight * a, 1.0);
  ${outputChunk}
}`,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 62;
  points.onBeforeRender = () => {
    scale.value = pointScale();
  };
  return points;
}

export function createFar(land: Land, pointScale: () => number): Group {
  return new Group().add(createMountains(land), createFishingLights(pointScale));
}
