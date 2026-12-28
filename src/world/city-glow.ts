import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import type { Glow } from './city-parts';
import { airChunk, light, outputChunk, panoChunk } from './light';

/** 가로등과 간판의 번짐, 나무의 꼬마전구, 옥상의 붉은 경고등을 점 하나하나로 그린다. */
export function createGlows(glows: readonly Glow[], scale: () => number): Points {
  const n = glows.length;
  const position = new Float32Array(n * 3);
  const color = new Uint8Array(n * 4);
  const form = new Float32Array(n * 2);
  glows.forEach((glow, i) => {
    position.set(glow.at, i * 3);
    color.set([...glow.color.map((v) => Math.round(Math.sqrt(Math.min(1, v)) * 255)), (glow.mode ?? 0) * 60], i * 4);
    form.set([glow.size, glow.power], i * 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('tint', new BufferAttribute(color, 4, true));
  geometry.setAttribute('form', new BufferAttribute(form, 2));
  geometry.computeBoundingSphere();
  const size = { value: 1 };
  const points = new Points(
    geometry,
    new ShaderMaterial({
      name: 'city-glow',
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { ...light, uSize: size },
      vertexShader: /* glsl */ `
attribute vec4 tint;
attribute vec2 form;
uniform float uTime, uNight, uShow, uGala, uSize;
varying vec4 vGlow;
${panoChunk}
${airChunk}
void main() {
  vec4 view = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  float dist = length(view.xyz);
  float px = form.x * uSize / max(-view.z, 0.1);
  float mode = floor(tint.a * 4.25 + 0.5);
  float beat = 1.0;
  float phase = fract(position.x * 0.731 + position.z * 1.317 + position.y * 0.43);
  if (mode == 1.0) beat = smoothstep(0.35, 0.8, sin(uTime * 2.1 + phase * 6.28));
  else if (mode == 2.0) beat = 0.62 + 0.38 * sin(uTime * (0.8 + phase) + phase * 40.0);
  else if (mode == 3.0) beat = step(0.0, sin(uTime * 4.2));
  // 너무 작아진 점은 크기를 지키는 대신 옅어진다.
  float least = 1.6;
  float share = min(px / least, 1.0);
  gl_PointSize = clamp(px, least, 190.0);
  vec3 color = tint.rgb * tint.rgb;
  if (mode == 2.0) color = mix(color, vec3(1.0, 0.8, 0.45), uGala);
  float night = mode == 1.0 || mode == 3.0 ? smoothstep(0.05, 0.4, uNight) : uNight;
  float calm = mode == 1.0 ? 1.0 : 1.0 - 0.4 * uShow;
  vGlow = vec4(color * form.y * beat * night * calm * max(share * share, 0.12 * share) * (1.0 - 0.6 * airAmount(cameraPosition, position)) * smoothstep(0.4, 1.0 + form.x * 0.8, dist), mode == 4.0 ? 2.0 : px > 7.0 ? 1.0 : 0.0);
  if (night < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec4 vGlow;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  float soft = max(1.0 - d, 0.0);
  // 작은 점은 꽉 차게, 큰 점은 가운데만 밝고 넓게 번지게 그린다.
  float a = vGlow.a > 1.5 ? soft * soft : vGlow.a > 0.5 ? soft * soft * soft * 0.8 + (1.0 - smoothstep(0.0, 0.22, d)) * 0.6 : (1.0 - smoothstep(0.25, 1.0, d));
  gl_FragColor = vec4(vGlow.rgb * a, 1.0);
  ${outputChunk}
}`,
    }),
  );
  points.name = 'city-glow';
  points.renderOrder = 63;
  points.onBeforeRender = (renderer, _scene, camera) => {
    // 물에 비친 그림은 화면보다 작게 그리므로 점도 그만큼 작아야 한다.
    const target = renderer.getRenderTarget();
    const screen = scale();
    size.value = target ? Math.min(screen, (target.height * camera.projectionMatrix.elements[5]) / 2) : screen;
  };
  return points;
}
