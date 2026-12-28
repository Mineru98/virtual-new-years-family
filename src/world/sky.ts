import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, Points, ShaderMaterial, Vector3 } from 'three';
import type { Atmosphere } from './atmosphere';
import { light, outputChunk, panoChunk } from './light';

const STARS = 1500;
/** 해의 각반지름(라디안). 화면에서 또렷하게 보이도록 실제보다 크게 그린다. */
export const SUN_RADIUS = 0.0162;

/** 파노라마 위에 해의 원반과 별, 샛별, 그믐달을 또렷하게 그린다. */
export function createSky(atmosphere: Atmosphere, pointScale: () => number, glow: number): Group {
  const group = new Group();
  const uniforms = {
    ...light,
    uDiscLow: { value: new Color() },
    uDiscHigh: { value: new Color() },
    uFlat: { value: 0.86 },
    uDark: { value: 1 },
    /** 블룸이 없는 단계에서는 해 둘레의 번짐을 직접 그린다. */
    uGlow: { value: glow },
    uMoonDir: { value: new Vector3(0.42, 0.42, 0.8).normalize() },
    uVenusDir: { value: new Vector3(0.86, 0.33, 0.52).normalize() },
  };
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const dome = new Mesh(
    triangle,
    new ShaderMaterial({
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vDir = transpose(mat3(viewMatrix)) * (far.xyz / far.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vDir;
uniform vec3 uSunDir, uDiscLow, uDiscHigh, uMoonDir, uVenusDir, uFlash;
uniform float uSunAngle, uFlat, uDark, uGlow;
${panoChunk}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 d = normalize(vDir);
  vec4 pano = panoAt(panoUv(d), 0.0);
  vec3 color = pano.rgb + uFlash * (0.25 + 0.5 * smoothstep(0.6, 0.0, d.y));
  float el = asin(clamp(d.y, -1.0, 1.0));

  vec2 side = vec2(uSunAz.x * d.z - uSunAz.y * d.x, dot(d.xz, uSunAz));
  vec2 q = vec2(side.y > 0.0 ? side.x : 9.0, (el - uSunAngle) / uFlat) / ${SUN_RADIUS};
  float r = length(q), w = max(fwidth(r), 1e-4);
  if (r < 1.6) {
    float disc = smoothstep(1.0 + w, 1.0 - w, r) * smoothstep(-0.0004, 0.0008, d.y);
    vec3 sun = mix(uDiscLow, uDiscHigh, clamp(q.y * 0.5 + 0.5, 0.0, 1.0)) * (0.62 + 0.38 * sqrt(max(1.0 - r * r, 0.0)));
    color = mix(color, color + sun, disc * smoothstep(0.02, 0.7, pano.a));
  }
  float away = length(vec2(side.y > 0.0 ? side.x : 9.0, el - max(uSunAngle, 0.0)));
  color += uDiscHigh * uGlow * smoothstep(-0.03, 0.012, uSunAngle) * (exp(-away * 34.0) * 0.05 + exp(-away * 9.0) * 0.014) * (0.4 + 0.6 * pano.a);
  // 샛별과 그믐달
  if (uDark > 0.0) {
    float v = acos(clamp(dot(d, uVenusDir), -1.0, 1.0));
    color += vec3(0.85, 0.92, 1.0) * (smoothstep(0.0024, 0.0006, v) * 1.6 + exp(-v * 420.0) * 0.12) * uDark * pano.a;
    float m = acos(clamp(dot(d, uMoonDir), -1.0, 1.0)) / 0.0105;
    if (m < 1.1) {
      vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
      vec2 p = vec2(dot(d, east), dot(d, cross(uMoonDir, east))) / 0.0105;
      float limb = smoothstep(1.0, 0.94, m);
      float lit = smoothstep(-0.06, 0.1, length(p - vec2(-0.42, 0.24)) - 0.98);
      color += (vec3(1.0, 0.94, 0.82) * lit * 0.85 + vec3(0.05, 0.06, 0.08) * 0.4) * limb * (0.35 + 0.65 * uDark) * pano.a;
    }
  }
  color += (grain(gl_FragCoord.xy) - 0.5) / 300.0 * (color + 0.05);
  gl_FragColor = vec4(max(color, 0.0), 1.0);
  ${outputChunk}
}`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 50;
  dome.onBeforeRender = () => {
    const degrees = (atmosphere.elevation * 180) / Math.PI;
    uniforms.uDark.value = Math.max(0, Math.min(1, (-3 - degrees) / 5));
    uniforms.uFlat.value = 0.84 + 0.16 * Math.max(0, Math.min(1, degrees / 7));
    atmosphere.disc(uniforms.uDiscLow.value, uniforms.uDiscHigh.value, SUN_RADIUS);
  };
  group.add(dome, createStars(uniforms.uDark, pointScale));
  return group;
}

function createStars(dark: { value: number }, pointScale: () => number): Points {
  const positions = new Float32Array(STARS * 3);
  const seeds = new Float32Array(STARS * 3);
  let s = 7;
  const random = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < STARS; i++) {
    const y = 0.03 + 0.97 * random();
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    positions.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
    seeds.set([random(), 0.35 + random() ** 7 * 2.6, random()], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 3));
  const uniforms = { ...light, uDark: dark, uScale: { value: 1 } };
  const stars = new Points(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms,
      vertexShader: /* glsl */ `
attribute vec3 seed;
uniform float uTime, uScale, uDark;
varying vec3 vLight;
${panoChunk}
void main() {
  vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = clip.xyww;
  gl_PointSize = clamp(seed.y * uScale * 0.0028, 1.6, 5.5);
  float twinkle = 0.72 + 0.28 * sin(uTime * (1.2 + seed.x * 2.6) + seed.x * 60.0);
  float clear = panoAt(panoUv(position), 0.0).a;
  vLight = mix(vec3(1.0, 0.86, 0.72), vec3(0.74, 0.86, 1.0), seed.z) * twinkle * min(seed.y, 1.6) * smoothstep(0.02, 0.3, position.y) * uDark * uDark * clear * clear;
}`,
      fragmentShader: /* glsl */ `
varying vec3 vLight;
void main() {
  float a = smoothstep(1.0, 0.1, length(gl_PointCoord * 2.0 - 1.0));
  gl_FragColor = vec4(vLight * a * 1.3, 1.0);
  ${outputChunk}
}`,
    }),
  );
  stars.frustumCulled = false;
  stars.renderOrder = 51;
  stars.onBeforeRender = () => {
    uniforms.uScale.value = pointScale();
    stars.visible = true;
  };
  return stars;
}
