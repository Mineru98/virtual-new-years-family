import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MultiplyBlending,
  NormalBlending,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { REFLECT_LAYER } from '../core/engine';
import type { ParticleOptions } from './api';
import { light, outputChunk } from './light';
import { glowBlending } from './mirror';

/** 빛나는 점이나 연기. 위치는 셰이더가 시간으로 계산하므로 한 번 쏘아 올리면 할 일이 없다. */
class ParticlePool {
  readonly points: Points;
  private readonly at: BufferAttribute;
  private readonly velocity: BufferAttribute;
  private readonly life: BufferAttribute;
  private readonly tint: BufferAttribute;
  private readonly color = new Color();
  private cursor = 0;
  private first = Infinity;
  private last = -1;

  constructor(private readonly capacity: number, glow: boolean, pointScale: () => number) {
    const make = (size: number) => new BufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
    this.at = make(3);
    /** 속도와 중력 */
    this.velocity = make(4);
    /** 태어난 시각, 수명, 크기 */
    this.life = make(3);
    this.tint = make(3);
    (this.life.array as Float32Array).fill(-1000);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.at);
    geometry.setAttribute('velocity', this.velocity);
    geometry.setAttribute('life', this.life);
    geometry.setAttribute('tint', this.tint);
    const scale = { value: 1 };
    this.points = new Points(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        ...(glow ? glowBlending : { blending: NormalBlending }),
        defines: glow ? { GLOW: '' } : {},
        uniforms: { ...light, uScale: scale },
        vertexShader: /* glsl */ `
attribute vec4 velocity;
attribute vec3 life, tint;
uniform float uTime, uScale;
uniform vec4 uWind;
varying vec4 vColor;
varying float vSeed;
void main() {
  float age = uTime - life.x, t = age / max(life.y, 0.01);
  if (t < 0.0 || t >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  #ifdef GLOW
  float drag = 1.1;
  #else
  float drag = 1.6;
  #endif
  // 공기 저항이 있는 움직임
  float slow = (1.0 - exp(-drag * age)) / drag;
  vec3 p = position + velocity.xyz * slow + vec3(0.0, -velocity.w * (age - slow) / drag, 0.0);
  #ifndef GLOW
  p.xz += uWind.xy * uWind.z * age * age * 0.12;
  #endif
  vec4 view = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  #ifdef GLOW
  float size = life.z * (1.0 - 0.6 * t);
  float fade = smoothstep(0.0, 0.04, t) * (1.0 - t * t);
  fade *= 0.8 + 0.2 * sin(age * 34.0 + position.x * 91.0);
  #else
  float size = life.z * (1.0 + 2.2 * t);
  float fade = smoothstep(0.0, 0.12, t) * (1.0 - t) * 0.55;
  #endif
  float pixels = size * uScale / max(-view.z, 0.1);
  // 점이 한 화소보다 작아지면 대신 어둡게 한다.
  gl_PointSize = clamp(pixels, 1.5, 220.0);
  vColor = vec4(tint, fade * min(1.0, pixels / 1.5));
  vSeed = fract(position.x * 7.31 + position.z * 3.17 + life.x);
}`,
        fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uAmbUp, uAmbSun, uSun, uFlash;
varying vec4 vColor;
varying float vSeed;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;
  #ifdef GLOW
  float a = pow(1.0 - d, 2.0) * 0.8 + (1.0 - smoothstep(0.0, 0.42, d));
  gl_FragColor = vec4(vColor.rgb * a * vColor.a * 1.8, 1.0);
  #else
  float puff = texture2D(uNoise, gl_PointCoord * 0.35 + vSeed).y;
  float a = (1.0 - smoothstep(0.2, 1.0, d + (puff - 0.5) * 0.7)) * vColor.a;
  // 불꽃이 터질 때마다 연기가 안쪽부터 환해진다.
  gl_FragColor = vec4(vColor.rgb * (uAmbUp * 1.2 + uAmbSun + uSun * 0.5 + uFlash * (2.2 + 3.0 * puff) * (1.0 - 0.5 * d)), a);
  #endif
  ${outputChunk}
}`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = glow ? 74 : 72;
    if (glow) this.points.layers.enable(REFLECT_LAYER);
    this.points.onBeforeRender = () => {
      scale.value = pointScale();
    };
  }

  emit({ at, velocity, spread = 0.5, color, size = 0.06, life = 1, gravity = 0, count = 1 }: ParticleOptions): void {
    this.color.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const y = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y) * spread * Math.cbrt(Math.random());
      this.at.setXYZ(i, at.x, at.y, at.z);
      this.velocity.setXYZW(i, (velocity?.x ?? 0) + Math.cos(a) * r, (velocity?.y ?? 0) + y * spread * Math.cbrt(Math.random()), (velocity?.z ?? 0) + Math.sin(a) * r, gravity);
      this.life.setXYZ(i, light.uTime.value, life * (0.7 + 0.6 * Math.random()), size * (0.7 + 0.6 * Math.random()));
      this.tint.setXYZ(i, this.color.r, this.color.g, this.color.b);
      this.first = Math.min(this.first, i);
      this.last = Math.max(this.last, i);
    }
  }

  /** 이번 프레임에 바뀐 부분만 GPU로 보낸다. */
  flush(): void {
    if (this.last < 0) return;
    for (const attribute of [this.at, this.velocity, this.life, this.tint]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(this.first * attribute.itemSize, (this.last - this.first + 1) * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    this.first = Infinity;
    this.last = -1;
  }
}

export class Particles {
  readonly objects: Points[];
  private readonly glow: ParticlePool;
  private readonly smoke: ParticlePool;

  constructor(pointScale: () => number, tier: number) {
    this.glow = new ParticlePool([1500, 3000, 5200][tier], true, pointScale);
    this.smoke = new ParticlePool([200, 360, 560][tier], false, pointScale);
    this.objects = [this.smoke.points, this.glow.points];
  }

  emit(options: ParticleOptions): void {
    (options.glow === false ? this.smoke : this.glow).emit(options);
  }

  flush(): void {
    this.glow.flush();
    this.smoke.flush();
  }
}

/** 함께 노는 순간에 떠오르는 작은 하트 */
export class Hearts {
  readonly points: Points;
  private readonly origin: BufferAttribute;
  private readonly birth: BufferAttribute;
  private cursor = 0;

  constructor(pointScale: () => number, private readonly capacity = 40) {
    const geometry = new BufferGeometry();
    this.origin = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.birth = new BufferAttribute(new Float32Array(capacity).fill(-100), 1).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', this.origin);
    geometry.setAttribute('seed', new BufferAttribute(new Float32Array(capacity).map(() => Math.random()), 1));
    geometry.setAttribute('birth', this.birth);
    const scale = { value: 1 };
    this.points = new Points(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: light.uTime, uScale: scale },
        vertexShader: /* glsl */ `
attribute float seed, birth;
uniform float uTime, uScale;
varying float vAlpha, vTilt;
void main() {
  float age = uTime - birth;
  float life = age / (1.9 + seed * 0.9);
  vec4 view = viewMatrix * vec4(position + vec3(0.0, age * (0.3 + seed * 0.18), 0.0), 1.0);
  view.x += sin(age * 2.4 + seed * 40.0) * 0.06;
  gl_Position = projectionMatrix * view;
  gl_PointSize = (0.13 + seed * 0.09) * smoothstep(0.0, 0.16, life) * uScale / max(-view.z, 0.1);
  vAlpha = age < 0.0 ? 0.0 : smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.55, 1.0, life));
  vTilt = sin(age * 1.7 + seed * 20.0) * 0.28;
  if (vAlpha <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
        fragmentShader: /* glsl */ `
varying float vAlpha, vTilt;
void main() {
  vec2 p = (gl_PointCoord * 2.0 - 1.0) * vec2(1.25, -1.25);
  p = mat2(cos(vTilt), sin(vTilt), -sin(vTilt), cos(vTilt)) * p;
  p.y += 0.08;
  float k = dot(p, p) - 1.0;
  float shape = k * k * k - p.x * p.x * p.y * p.y * p.y;
  float a = (1.0 - smoothstep(-0.03, 0.03, shape)) * vAlpha;
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(vec3(0.5, 0.012, 0.03), vec3(0.95, 0.11, 0.1), smoothstep(-0.7, 0.7, p.y)), a);
  ${outputChunk}
}`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 76;
    this.points.onBeforeRender = () => {
      scale.value = pointScale();
    };
  }

  /** at의 height 위에서 차례로 떠오른다. */
  emit(at: Vector3, height: number, count = 7): void {
    for (let i = 0; i < count; i++) {
      const slot = this.cursor++ % this.capacity;
      this.origin.setXYZ(slot, at.x + (Math.random() - 0.5) * 0.7, at.y + height + Math.random() * 0.25, at.z + (Math.random() - 0.5) * 0.7);
      this.birth.setX(slot, light.uTime.value + i * 0.13);
    }
    this.origin.needsUpdate = true;
    this.birth.needsUpdate = true;
  }
}

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** 앞코와 뒤꿈치가 이어진 신발 자국. 빨강은 눌린 정도, 초록은 가장자리에 밀려 올라온 모래이다. */
function printTexture(): DataTexture {
  const width = 32;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const x = Math.abs((column + 0.5) / width - 0.5) * 64;
      const y = (1 - (row + 0.5) / height) * 128;
      const oval = (center: number, rx: number, ry: number) => (Math.hypot(x / rx, (y - center) / ry) - 1) * rx;
      const distance = Math.min(oval(44, 15, 27), oval(97, 12, 16), Math.max(x - 10, Math.abs(y - 73) - 20));
      const dent = smooth(2.5, -3, distance);
      data.set([dent * 255, smooth(10, 3, distance) * (1 - dent) * 255, 0, 255], (row * width + column) * 4);
    }
  }
  const texture = new DataTexture(data, width, height);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** 모래와 눈 위에 남는 발자국. 오래된 것부터 옅어진다. */
export class Prints {
  readonly mesh: InstancedMesh;
  private readonly birth: InstancedBufferAttribute;
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly at = new Vector3();
  private readonly size = new Vector3(0.15, 1, 0.3);
  private readonly up = new Vector3(0, 1, 0);
  private cursor = 0;

  constructor(private readonly capacity = 150) {
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.birth = new InstancedBufferAttribute(new Float32Array(capacity).fill(-1000), 1).setUsage(DynamicDrawUsage);
    geometry.setAttribute('birth', this.birth);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: MultiplyBlending,
      premultipliedAlpha: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      uniforms: { uPrint: { value: printTexture() }, uTime: light.uTime },
      vertexShader: /* glsl */ `
attribute float birth;
uniform float uTime;
varying vec2 vUv;
varying float vFade;
void main() {
  vUv = uv;
  vFade = 1.0 - smoothstep(30.0, 70.0, uTime - birth);
  gl_Position = vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uPrint;
varying vec2 vUv;
varying float vFade;
void main() {
  vec2 print = texture2D(uPrint, vUv).rg;
  // 곱하는 색이므로 1이면 그대로이다. 눌린 자리는 어둡고 테두리는 조금 밝다.
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.62, 0.6, 0.64), print.r * vFade), 1.0);
}`,
    });
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 56;
  }

  stamp(x: number, y: number, z: number, heading: number): void {
    const i = this.cursor++ % this.capacity;
    this.matrix.compose(this.at.set(x, y + 0.012, z), this.turn.setFromAxisAngle(this.up, heading), this.size);
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.birth.setX(i, light.uTime.value);
    this.birth.needsUpdate = true;
  }
}
