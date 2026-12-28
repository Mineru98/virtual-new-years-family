import { BufferAttribute, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector2, type Vector3 } from 'three';
import { REFLECT_LAYER } from '../core/engine';
import { glowBlending } from '../world/mirror';

/** 꼬리 하나를 나누는 마디의 수 */
const JOINTS = 6;
/** 빛무리까지 담으려고 별의 굵기보다 이만큼 넓게 그린다. */
const HALO = 3.2;

const buffer = new Vector2();

/**
 * 불꽃놀이의 별과 꼬리. 별 하나가 지나온 길을 따라 휘어지는 가느다란 띠이다.
 * 자리는 셰이더가 시간으로 계산하므로 터지는 순간에만 데이터를 보내고, 모두 한 번에 그린다.
 */
export class StarField {
  readonly mesh: Mesh;
  private readonly attributes: Record<'origin' | 'velocity' | 'timing' | 'feel' | 'tint' | 'turn', InstancedBufferAttribute>;
  private readonly material: ShaderMaterial;
  private readonly color = new Color();
  private cursor = 0;
  private time = 0;
  private until = 0;

  constructor(private readonly capacity: number) {
    const make = (size: number) => new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
    this.attributes = { origin: make(3), velocity: make(3), timing: make(4), feel: make(3), tint: make(3), turn: make(3) };
    for (let i = 0; i < capacity; i++) this.attributes.timing.setXYZW(i, -1000, 1, 0, 0);
    const geometry = ribbon();
    geometry.instanceCount = capacity;
    for (const [name, attribute] of Object.entries(this.attributes)) geometry.setAttribute(name, attribute);
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      ...glowBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
attribute vec3 origin, velocity, tint, turn;
attribute vec4 timing; // 태어난 시각, 수명, 굵기(m), 꼬리에 남는 시간(초)
attribute vec3 feel;   // 공기 저항, 중력, 반짝임
uniform float uTime, uScale;
varying vec3 vColor;
varying vec2 vShape;
varying vec3 vEmber;
void main() {
  // position: 옆(-1..1), 꼬리를 따라 내려간 정도(0..1), 둥근 끝(머리 1, 꼬리 -1)
  float whole = uTime - timing.x, k = feel.x, lag = position.y * position.y * timing.w;
  float age = max(whole - lag, 0.0), life = age / timing.y;
  bool flash = dot(velocity, velocity) < 1e-6;
  if (whole < 0.0 || whole > timing.y + timing.w) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float left = exp(-k * age), slow = (1.0 - left) / k;
  vec3 p = origin + velocity * slow;
  p.y -= feel.y / k * (age - slow);
  p.x += age * age * 0.12;
  vec3 heading = velocity * left - vec3(0.0, feel.y * slow, 0.0);
  vec3 view = (viewMatrix * vec4(p, 1.0)).xyz, toward = mat3(viewMatrix) * heading;
  vec2 along = toward.xy - view.xy / min(view.z, -0.1) * toward.z;
  along = length(along) > 1e-4 ? normalize(along) : vec2(0.0, 1.0);

  float width = timing.z * 0.5 * (flash ? 1.0 : mix(1.0, 0.5, position.y));
  float pixels = width * uScale / max(-view.z, 0.1);
  // 한 화소보다 가늘어지면 대신 어둡게 한다.
  float thin = min(1.0, pixels / 0.8);
  width *= ${HALO.toFixed(1)} / thin;
  view.xy += (vec2(along.y, -along.x) * position.x + along * position.z) * width;
  gl_Position = projectionMatrix * vec4(view, 1.0);
  vShape = vec2(position.x, position.z);
  vEmber = vec3((uTime - lag) * 26.0, fract(origin.x + velocity.x * 7.13 + velocity.z * 3.71) * 61.0, feel.z * smoothstep(0.22, 0.6, life + position.y * 0.3));

  if (flash) {
    float gone = whole / timing.y;
    vColor = tint * (1.0 - gone) * (1.0 - gone) * 0.5;
    vEmber.z = -1.0;
    return;
  }
  // 터진 직후에는 하얗게 빛나다가 제 색이 되고, 도중에 다른 색으로 바뀌고, 꺼질 때는 붉어진다.
  vec3 color = mix(tint, turn, smoothstep(0.3, 0.5, life));
  color = mix(vec3(1.0, 0.95, 0.84) * 1.5, color, smoothstep(0.0, 0.1, life));
  color = mix(color, turn * vec3(1.0, 0.45, 0.25), smoothstep(0.68, 1.0, life));
  float tail = 1.0 - position.y;
  vColor = color * (1.0 - smoothstep(0.55, 1.0, life)) * mix(0.75, 1.0, tail * tail * tail * tail) * tail * thin * 3.2;
}`,
      fragmentShader: /* glsl */ `
uniform float uTime;
varying vec3 vColor;
varying vec2 vShape;
varying vec3 vEmber;
void main() {
  float d = length(vShape);
  float halo = max(1.0 - d, 0.0);
  float shine;
  if (vEmber.z < 0.0) shine = halo * halo * halo;
  else {
    shine = (1.0 - smoothstep(0.05, 0.34, d)) + 0.16 * halo * halo;
    // 꼬리에 남은 불씨가 저마다 깜박인다.
    float spark = fract(sin(floor(vEmber.x) * 12.9898 + floor(vEmber.y) * 78.233 + floor(uTime * 15.0) * 3.17) * 43758.5453);
    shine *= mix(1.0, smoothstep(0.5, 0.95, spark) * 2.6, vEmber.z);
  }
  gl_FragColor = vec4(vColor * shine, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = 'fireworks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 73;
    this.mesh.visible = false;
    // 밤바다에도 비친다.
    this.mesh.layers.enable(REFLECT_LAYER);
    this.mesh.onBeforeRender = (renderer, _scene, camera) => {
      // 물에 비친 모습은 작은 그림에 그리므로 화소의 크기도 그 그림에 맞춘다.
      const height = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(buffer).y;
      this.material.uniforms.uScale.value = (height / 2) * camera.projectionMatrix.elements[5];
    };
  }

  /** 별 하나를 넣는다. 속도가 0이면 터지는 순간의 둥근 빛이 된다. */
  add(at: Vector3, vx: number, vy: number, vz: number, tint: string, { size, life, drag = 1, gravity = 0, twinkle = 0, trail = 0, into = tint, delay = 0 }: StarStyle): void {
    const slot = this.cursor;
    this.cursor = (slot + 1) % this.capacity;
    const { attributes, color } = this;
    attributes.origin.setXYZ(slot, at.x, at.y, at.z);
    attributes.velocity.setXYZ(slot, vx, vy, vz);
    attributes.timing.setXYZW(slot, this.time + delay, life, size, trail);
    attributes.feel.setXYZ(slot, drag, gravity, twinkle);
    color.set(tint);
    attributes.tint.setXYZ(slot, color.r, color.g, color.b);
    color.set(into);
    attributes.turn.setXYZ(slot, color.r, color.g, color.b);
    this.until = Math.max(this.until, this.time + delay + life + trail);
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
    this.mesh.visible = this.time < this.until;
  }
}

export interface StarStyle {
  /** 별의 굵기(m) */
  size: number;
  /** 별이 타는 시간(초) */
  life: number;
  drag?: number;
  gravity?: number;
  /** 0이면 고르게, 1이면 꺼질 때 불씨가 반짝거린다. */
  twinkle?: number;
  /** 지나온 자리에 빛이 남는 시간(초) */
  trail?: number;
  /** 도중에 바뀌는 색 */
  into?: string;
  delay?: number;
}

/** 머리와 꼬리에 둥근 끝이 있는 띠 */
function ribbon(): InstancedBufferGeometry {
  const rows: [number, number][] = [[0, 1]];
  for (let i = 0; i <= JOINTS; i++) rows.push([i / JOINTS, 0]);
  rows.push([1, -1]);
  const positions = rows.flatMap(([along, cap]) => [-1, along, cap, 1, along, cap]);
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  return geometry;
}
