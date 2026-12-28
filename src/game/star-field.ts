import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial, Vector2, type Vector3 } from 'three';
import { MOVING_LAYER } from '../core/engine';

const buffer = new Vector2();

/**
 * 불꽃놀이의 별. 위치는 셰이더가 시간으로 계산하므로 터지는 순간에만 데이터를 보낸다.
 * 별마다 꼬리가 되는 점을 여러 개 두고, 뒤쪽 점은 조금 늦은 시각의 자리를 그린다.
 */
export class StarField {
  readonly points: Points;
  private readonly attributes: Record<'position' | 'velocity' | 'timing' | 'feel' | 'tint', BufferAttribute>;
  private readonly material: ShaderMaterial;
  private readonly color = new Color();
  private cursor = 0;
  private time = 0;
  private until = 0;

  constructor(private readonly capacity: number) {
    const make = (size: number) => new BufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
    this.attributes = { position: make(3), velocity: make(3), timing: make(4), feel: make(3), tint: make(3) };
    for (let i = 0; i < capacity; i++) this.attributes.timing.setXYZW(i, -1000, 1, 0, 0);
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(this.attributes)) geometry.setAttribute(name, attribute);
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
attribute vec3 velocity;
attribute vec4 timing; // 태어난 시각, 수명, 크기, 꼬리의 늦은 정도(초)
attribute vec3 feel;   // 공기 저항, 중력, 반짝임
attribute vec3 tint;
uniform float uTime, uScale;
varying vec3 vColor;
void main() {
  float whole = uTime - timing.x;
  float age = whole - timing.w;
  float life = age / timing.y;
  float k = feel.x;
  float slow = (1.0 - exp(-k * max(age, 0.0))) / k;
  vec3 p = position + velocity * slow;
  p.y -= feel.y / k * (max(age, 0.0) - slow);
  p.x += age * age * 0.12;
  vec4 view = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  float tail = 1.0 - timing.w / 0.62;
  gl_PointSize = max(1.3, timing.z * (0.35 + 0.65 * tail) * uScale / max(-view.z, 0.1));
  float fade = 1.0 - smoothstep(0.45, 1.0, life);
  float flicker = mix(1.0, 0.35 + 0.65 * step(0.45, fract(sin(floor(whole * 22.0) * 12.9 + position.x + velocity.x * 7.0) * 437.5)), feel.z * smoothstep(0.35, 0.7, life));
  // 터진 직후에는 하얗게 빛나다가 제 색이 되고, 꺼질 때는 붉어진다.
  vec3 color = mix(vec3(1.0, 0.96, 0.86) * 1.6, tint, smoothstep(0.0, 0.16, life));
  color = mix(color, tint * vec3(1.0, 0.45, 0.25), smoothstep(0.6, 1.0, life));
  vColor = color * fade * flicker * tail * tail * 2.4;
  if (age < 0.0 || life > 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  float light = smoothstep(0.55, 0.0, d) + 0.35 * pow(max(1.0 - d, 0.0), 2.0);
  gl_FragColor = vec4(vColor * light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.points = new Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 73;
    this.points.visible = false;
    this.points.layers.set(MOVING_LAYER);
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(buffer);
      this.material.uniforms.uScale.value = (buffer.y / 2) * camera.projectionMatrix.elements[5];
    };
  }

  /** 별 하나와 꼬리를 넣는다. tail은 꼬리 점의 수, gap은 꼬리 점 사이의 시간(초), delay는 뒤늦게 태어나는 시간이다. */
  add(at: Vector3, vx: number, vy: number, vz: number, tint: string, { size, life, drag, gravity, twinkle, tail, gap, delay = 0 }: StarStyle): void {
    const { position, velocity, timing, feel, tint: tints } = this.attributes;
    const { r, g, b } = this.color.set(tint);
    for (let i = 0; i < tail; i++) {
      const slot = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      position.setXYZ(slot, at.x, at.y, at.z);
      velocity.setXYZ(slot, vx, vy, vz);
      timing.setXYZW(slot, this.time + delay, life, size, Math.min(0.6, i * gap));
      feel.setXYZ(slot, drag, gravity, twinkle);
      tints.setXYZ(slot, r, g, b);
    }
    this.until = Math.max(this.until, this.time + delay + life + 0.7);
  }

  /** add를 모두 부른 뒤에 한 번만 불러서 바뀐 부분을 화면 장치로 보낸다. */
  commit(from: number): void {
    const { capacity, cursor } = this;
    for (const attribute of Object.values(this.attributes)) {
      const { itemSize } = attribute;
      if (cursor > from) attribute.addUpdateRange(from * itemSize, (cursor - from) * itemSize);
      else {
        attribute.addUpdateRange(from * itemSize, (capacity - from) * itemSize);
        attribute.addUpdateRange(0, cursor * itemSize);
      }
      attribute.needsUpdate = true;
    }
  }

  get at(): number {
    return this.cursor;
  }

  update(dt: number): void {
    this.time += dt;
    this.material.uniforms.uTime.value = this.time;
    this.points.visible = this.time < this.until;
  }
}

export interface StarStyle {
  size: number;
  life: number;
  drag: number;
  gravity: number;
  /** 0이면 고르게, 1이면 꺼질 때 반짝거린다. */
  twinkle: number;
  tail: number;
  gap: number;
  delay?: number;
}
