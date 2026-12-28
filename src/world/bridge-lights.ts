import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, Points, ShaderMaterial, Vector3, Vector4, type Camera, type WebGLRenderer } from 'three';
import { airChunk, light, outputChunk, panoChunk } from './light';

/**
 * 다리의 불빛. 색은 다리 가운데에서 잰 거리와 시간만으로 정해지므로 점, 주탑을 씻는 빛, 케이블이 모두 같은 물결을 탄다.
 * 얼음빛 → 보라 → 장미 → 금빛으로 천천히 흐르고, 드론쇼 동안에는 잔잔한 청백색, 새해 0시에는 금빛이 된다.
 */
export const ledChunk = /* glsl */ `
vec3 ledPalette(float x) {
  x = fract(x) * 4.0;
  vec3 ice = vec3(0.05, 0.5, 1.0), violet = vec3(0.3, 0.1, 1.0), rose = vec3(1.0, 0.08, 0.36), gold = vec3(1.0, 0.44, 0.06);
  vec3 a = x < 1.0 ? ice : x < 2.0 ? violet : x < 3.0 ? rose : gold;
  vec3 b = x < 1.0 ? violet : x < 2.0 ? rose : x < 3.0 ? gold : ice;
  float t = fract(x);
  return mix(a, b, t * t * (3.0 - 2.0 * t));
}
/** s는 다리 가운데에서 잰 거리(m) */
vec3 ledColor(float s, float time, float show, float gala) {
  float wave = abs(s) * 0.0025 - time * 0.0125 + 0.035 * sin(s * 0.017 + time * 0.21);
  vec3 color = ledPalette(wave);
  color = mix(color, vec3(0.1, 0.36, 1.0), show * 0.86);
  return mix(color, vec3(1.0, 0.5, 0.1), gala);
}
/** 켜진 정도. 해가 뜨기 전에 꺼진다. */
float ledPower(float night, float show, float gala) {
  return smoothstep(0.32, 0.95, night) * mix(mix(1.0, 0.42, show), 1.5, gala);
}`;

/** 불빛의 종류 */
export const LED = { cable: 0, hanger: 1, edge: 2, tower: 3, lamp: 4, traffic: 5, beacon: 6 } as const;

const size4 = new Vector4();

/** 지금 그리는 화면에서, 거리 1에 있는 높이 1인 물체가 차지하는 화소 수. 물에 비친 모습처럼 다른 크기로 그릴 때도 맞는다. */
export function pixelScale(renderer: WebGLRenderer, camera: Camera): number {
  renderer.getCurrentViewport(size4);
  return (size4.w * camera.projectionMatrix.elements[5]) / 2;
}

/** 다리의 모든 불빛 점을 모아 한 번에 그린다. */
export class BridgeLights {
  private readonly at: number[] = [];
  private readonly kind: number[] = [];

  /** s는 다리 가운데에서 잰 거리, h는 종류마다 뜻이 다른 0..1의 값(행어와 주탑에서의 높이, 차의 속도와 차선) */
  add(kind: number, at: Vector3, s: number, h = 0): void {
    this.at.push(at.x, at.y, at.z);
    this.kind.push(kind, s, h);
  }

  build(): Points {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    geometry.setAttribute('led', new BufferAttribute(new Float32Array(this.kind), 3));
    geometry.computeBoundingSphere();
    const scale = { value: 600 };
    const material = new ShaderMaterial({
      name: 'bridge-lights',
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { ...light, uScale: scale },
      vertexShader: /* glsl */ `
/** [종류, 가운데에서 잰 거리, 높이] */
attribute vec3 led;
uniform float uTime, uNight, uShow, uGala, uScale;
varying vec4 vLight;
varying float vCore;
${panoChunk}
${airChunk}
${ledChunk}
float hash(float n) { return fract(sin(n * 91.7) * 43758.5); }
float bump(float x, float width) { return exp(-x * x / (width * width)); }
/** 네 가지 무늬가 26초마다 서로 녹아들며 바뀐다. */
float pattern(float which, float s, float h, float seed) {
  float a = abs(s);
  if (which < 0.5) return 0.72 + 0.28 * sin(a * 0.052 - uTime * 0.7);
  if (which < 1.5) return 0.62 + 0.62 * bump(fract(h * 0.8 - uTime * 0.085 + a * 0.0021) - 0.5, 0.17);
  if (which < 2.5) return 0.8 + 0.2 * sin(uTime * 0.55) * cos(s * 0.0145);
  // 반짝임이 양 끝에서 주탑을 넘어 가운데로 달려간다.
  float run = fract(uTime * 0.05) * 330.0 - 40.0, behind = a - (230.0 - run);
  float tail = step(0.0, behind) * exp(-behind / 26.0);
  return 0.42 + 4.5 * bump(behind, 5.0) + tail * (0.5 + 2.4 * step(0.66, hash(seed + floor(uTime * 6.0))));
}
void main() {
  vec3 at = position;
  float kind = led.x, s = led.y, h = led.z, seed = dot(position, vec3(0.37, 1.13, 0.71));
  float power = ledPower(uNight, uShow, uGala), size = 0.42;
  vec3 color = ledColor(s, uTime, uShow, uGala);
  float cycle = uTime / 26.0, scene = floor(mod(cycle, 4.0)), next = mod(scene + 1.0, 4.0);
  float beat = mix(pattern(scene, s, h, seed), pattern(next, s, h, seed), smoothstep(0.84, 1.0, fract(cycle)));
  beat = mix(beat, 0.8 + 0.12 * sin(uTime * 0.4 + abs(s) * 0.02), uShow);
  // 새해 0시에는 금빛 사이로 하얀 반짝임이 쏟아진다.
  float glint = step(0.86, hash(seed + floor(uTime * 5.0 + hash(seed) * 5.0)));
  beat = mix(beat, 0.85 + 1.4 * glint, uGala);
  color = mix(color, vec3(1.0, 0.9, 0.78), uGala * glint * 0.7);
  // 아주 밝은 반짝임은 희게 탄다.
  color = mix(color, vec3(1.0, 0.95, 0.88), 0.7 * smoothstep(1.5, 3.4, beat));
  float glow = 1.0;
  if (kind < 0.5) { glow = 2.1; size = 0.3; }
  else if (kind < 1.5) { glow = 0.95; size = 0.2; }
  else if (kind < 2.5) { glow = 1.25; size = 0.2; }
  else if (kind < 3.5) { glow = 1.3; size = 0.22; }
  else if (kind < 4.5) {
    // 가로등은 무늬를 타지 않는다.
    color = vec3(1.0, 0.62, 0.3);
    beat = 1.0; glow = 1.9; size = 0.9;
    power = smoothstep(0.2, 0.85, uNight) * mix(1.0, 0.7, uShow);
  } else if (kind < 5.5) {
    // 아래층을 달리는 차들. h의 정수 부분이 차선, 소수 부분이 속도이다.
    float lane = floor(h) * 2.0 - 1.0, z = mod(s + lane * uTime * (9.0 + 7.0 * fract(h)) + 200.0, 400.0) - 200.0;
    at.z += z;
    at.y -= 1.6 * (z / 207.0) * (z / 207.0);
    bool coming = (cameraPosition.z - at.z) * lane > 0.0;
    color = coming ? vec3(1.0, 0.88, 0.7) : vec3(1.0, 0.1, 0.05);
    beat = coming ? 1.3 : 0.9; glow = 1.0; size = 0.5;
    power = smoothstep(0.1, 0.7, uNight);
  } else {
    color = vec3(1.0, 0.07, 0.03);
    beat = pow(0.5 + 0.5 * sin(uTime * 1.9 + s), 3.0); glow = 2.4; size = 0.9;
    power = smoothstep(0.05, 0.5, uNight);
  }
  vec3 to = cameraPosition - at;
  float dist = length(to);
  // 불빛이 달린 케이블이나 보에 절반이 가려지지 않게 눈 쪽으로 조금 당긴다.
  if (kind != 5.0) at += to / dist * min(0.55, dist * 0.2);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  // 멀어도 사라지지 않고, 가까워도 커다란 공이 되지 않는다.
  float real = size * uScale / dist, low = uScale * 0.0046, high = uScale * 0.03;
  gl_PointSize = clamp(real * 1.9, low, high);
  float faint = pow(clamp(real * 1.9 / low, 0.02, 1.0), 0.32);
  float air = airAmount(cameraPosition, at);
  vLight = vec4(color * power * glow * beat * faint * (1.0 - air), 1.0);
  vCore = mix(0.42, 0.2, smoothstep(low, high, gl_PointSize));
  if (power <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec4 vLight;
varying float vCore;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  if (d > 1.0) discard;
  float core = smoothstep(vCore + 0.16, vCore * 0.4, d), halo = pow(1.0 - d, 2.6);
  // 가운데는 희게, 둘레는 제 색으로 번진다.
  vec3 color = vLight.rgb * (halo * 0.8 + core * 1.3) + vec3(dot(vLight.rgb, vec3(0.3))) * core * core * 0.35;
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`,
    });
    const points = new Points(geometry, material);
    points.name = 'bridge-lights';
    points.renderOrder = 63;
    points.onBeforeRender = (renderer, _scene, camera) => {
      scale.value = pixelScale(renderer, camera);
    };
    return points;
  }
}

/**
 * 불빛을 머금은 밤공기. 다리를 세로로 자른 면에 띠를 세워 두므로, 해변에서는 은은한 빛무리로 보이고 다리 위에서는 보이지 않는다.
 * line마다 [x, 높이, z, 밝기]의 점을 잇고, 띠의 절반 폭은 reach이다.
 */
export function createHaze(lines: { points: [number, number, number, number][]; reach: number }[]): Mesh {
  const position: number[] = [];
  const glow: number[] = [];
  const index: number[] = [];
  for (const { points, reach } of lines) {
    points.forEach(([x, y, z, strength], i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const l = Math.hypot(b[1] - a[1], b[2] - a[2]);
      const up = (b[2] - a[2]) / l;
      const back = -(b[1] - a[1]) / l;
      for (const v of [-1, 0, 1]) {
        if (i > 0 && v < 1) {
          const n = position.length / 3;
          index.push(n - 3, n - 2, n, n - 2, n + 1, n);
        }
        position.push(x, y + up * v * reach, z + back * v * reach);
        glow.push(Math.abs(v), strength);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('glow', new BufferAttribute(new Float32Array(glow), 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      name: 'bridge-haze',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: light,
      vertexShader: /* glsl */ `
attribute vec2 glow;
uniform float uTime, uNight, uShow, uGala, uSunAngle;
varying vec3 vColor;
varying float vAcross;
${ledChunk}
void main() {
  vec3 eye = cameraPosition - position;
  float dist = length(eye);
  vAcross = glow.x;
  float seen = smoothstep(90.0, 260.0, dist) * smoothstep(0.1, 0.6, abs(eye.x) / dist);
  // 노을과 여명의 밝은 하늘에서는 빛무리가 보이지 않는다.
  seen *= (1.0 - smoothstep(-0.2, -0.115, uSunAngle));
  vColor = ledColor(position.z, uTime, uShow, uGala) * ledPower(uNight, uShow, uGala) * glow.y * seen;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vColor;
varying float vAcross;
void main() {
  float a = 1.0 - vAcross;
  gl_FragColor = vec4(vColor * a * a * a, 1.0);
  ${outputChunk}
}`,
    }),
  );
  mesh.name = 'bridge-haze';
  mesh.renderOrder = 61;
  return mesh;
}
