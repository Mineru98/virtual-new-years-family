import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector2, type Vector3 } from 'three';
import { MOVING_LAYER } from '../core/engine';

const buffer = new Vector2();

const noiseChunk = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

/** 모닥불의 불꽃과 불티. time의 값을 매 프레임 바꿔 주면 움직인다. */
export function createFlame(at: Vector3, time: { value: number }): Group {
  const group = new Group();
  group.position.copy(at);
  const flame = new Mesh(
    new PlaneGeometry(1.5, 1.6).translate(0, 0.66, 0),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: time },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 center = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - center));
  vec3 world = center + side * position.x + vec3(0.0, position.y, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
${noiseChunk}
// 불꽃 한 갈래. at은 밑동의 위치, size는 너비와 높이이다.
float tongue(vec2 p, vec2 at, vec2 size, float seed) {
  p = (p - at) / size;
  if (p.y < 0.0 || p.y > 1.25) return 0.0;
  float rise = uTime * (1.5 + seed * 0.25);
  float n = noise(vec2(p.x * 1.6 + seed * 7.0, p.y * 2.1 - rise)) * 0.62 + noise(vec2(p.x * 4.2 + seed * 3.0, p.y * 4.6 - rise * 1.9)) * 0.38;
  p.x += (n - 0.5) * 1.15 * p.y + sin(uTime * 2.3 + seed * 5.0) * 0.12 * p.y;
  float height = p.y + (n - 0.5) * 0.55;
  float width = (0.42 + 0.95 * height) * pow(max(1.0 - height, 0.0), 0.95);
  return smoothstep(width, width * 0.15, abs(p.x)) * smoothstep(0.0, 0.1, p.y);
}

void main() {
  vec2 p = vec2((vUv.x - 0.5) * 1.5, vUv.y * 1.6);
  float cool = 1.0;
  cool *= 1.0 - tongue(p, vec2(0.0, 0.04), vec2(0.36, 1.12), 0.3) * 0.86;
  cool *= 1.0 - tongue(p, vec2(-0.2, 0.06), vec2(0.25, 0.74), 1.4) * 0.74;
  cool *= 1.0 - tongue(p, vec2(0.21, 0.05), vec2(0.24, 0.82), 2.6) * 0.74;
  cool *= 1.0 - tongue(p, vec2(-0.36, 0.08), vec2(0.16, 0.42), 3.7) * 0.6;
  cool *= 1.0 - tongue(p, vec2(0.37, 0.08), vec2(0.16, 0.46), 4.9) * 0.6;
  float heat = (1.0 - cool) * (1.08 - 0.5 * p.y);
  // 바깥쪽은 붉고 안쪽으로 갈수록 노랗게 밝아진다.
  vec3 color = vec3(1.0, 0.13, 0.015) * smoothstep(0.02, 0.45, heat) * 0.85;
  color += vec3(1.0, 0.42, 0.07) * smoothstep(0.35, 0.85, heat) * 1.1;
  color += vec3(1.0, 0.72, 0.3) * smoothstep(0.74, 1.05, heat) * 1.3;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }),
  );
  flame.frustumCulled = false;
  flame.renderOrder = 71;
  group.add(flame);

  const count = 26;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(seeds, 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: time, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
uniform float uTime, uScale;
varying float vLight;
void main() {
  float life = fract(position.x * 7.0 + uTime * (0.24 + position.y * 0.3));
  float angle = position.z * 40.0 + uTime * 0.8;
  vec3 p = vec3(cos(angle), 0.0, sin(angle)) * (0.12 + life * 0.5) + vec3(0.0, 0.3 + life * 2.7, 0.0);
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = max(1.5, 0.035 * uScale / max(-view.z, 0.1));
  vLight = (1.0 - life) * (0.6 + 0.4 * sin(uTime * 20.0 + position.y * 50.0));
}`,
    fragmentShader: /* glsl */ `
varying float vLight;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  gl_FragColor = vec4(vec3(1.0, 0.5, 0.14) * (1.0 - smoothstep(0.0, 1.0, d)) * vLight * 3.0, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const sparks = new Points(geometry, material);
  sparks.frustumCulled = false;
  sparks.renderOrder = 72;
  sparks.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(buffer);
    material.uniforms.uScale.value = (buffer.y / 2) * camera.projectionMatrix.elements[5];
  };
  group.add(sparks);
  group.traverse((node) => node.layers.set(MOVING_LAYER));
  return group;
}
