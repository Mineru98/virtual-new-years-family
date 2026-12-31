import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Object3D } from 'three';
import type { WorldApi } from '../world/api';
import { createRing } from './bell';
import { setMoving } from './props';

/** 종의 높이와, 물에서 떠 있는 높이(m) */
const TALL = 19;
const ABOVE = 1.1;
/** 물 위로 퍼지는 고리의 크기. 종각의 종보다 이만큼 멀리 퍼진다. */
const REACH = 5.5;
const RINGS = 3;

/** 바다 위에 드론이 매달고 온 커다란 종. 새해 0시부터 서른세 번 울린다. */
export class GreatBell {
  readonly at = new Vector3();
  private readonly group = new Group();
  private readonly body = new Group();
  /** 달빛 대신 불꽃과 드론의 빛을 받는 청동. 울릴 때마다 금빛으로 달아오른다. */
  private readonly bronze = new ShaderMaterial({
    uniforms: { uHeat: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec3 vNormal_, vView, vAt;
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vNormal_ = normalMatrix * normal;
  vView = -at.xyz;
  vAt = position;
  gl_Position = projectionMatrix * at;
}`,
    fragmentShader: /* glsl */ `
uniform float uHeat;
varying vec3 vNormal_, vView, vAt;
void main() {
  vec3 n = normalize(vNormal_), v = normalize(vView);
  float up = 0.5 + 0.5 * n.y;
  float key = pow(max(0.0, dot(n, normalize(vec3(-0.55, 0.45, 0.7)))), 1.6);
  float shine = pow(max(0.0, dot(reflect(-v, n), normalize(vec3(-0.35, 0.6, 0.72)))), 22.0);
  float rim = pow(1.0 - max(0.0, dot(n, v)), 2.6);
  vec3 dark = vec3(0.03, 0.016, 0.007), gold = vec3(0.4, 0.2, 0.05);
  vec3 color = mix(dark, gold, key * 0.8 + up * 0.08) + vec3(1.0, 0.78, 0.42) * shine * 0.55 + vec3(1.0, 0.55, 0.2) * rim * 0.4;
  color += vec3(1.0, 0.5, 0.14) * uHeat * (0.32 + 0.6 * rim + 0.35 * key);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  private readonly halo: ShaderMaterial;
  private readonly rings = Array.from({ length: RINGS }, createRing);
  private next = 0;
  private angle = 0;
  private spin = 0;
  /** 막 울렸으면 1이고 서서히 0이 된다. */
  private ringing = 0;
  private shown = 0;

  constructor(private readonly world: WorldApi, at: Vector3, facing: number) {
    const { group, body } = this;
    this.at.copy(at).setY(ABOVE + TALL * 0.45);
    group.position.set(at.x, ABOVE + TALL, at.z);
    group.rotation.y = facing;
    const model = this.model();
    if (model) body.add(model);
    group.add(body);

    const { points, colors } = ropes();
    const lines = new BufferGeometry();
    lines.setAttribute('position', new BufferAttribute(points, 3));
    lines.setAttribute('color', new BufferAttribute(colors, 3));
    const rope = new LineSegments(lines, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    rope.frustumCulled = false;
    group.add(rope);

    this.halo = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uPower: { value: 0 } },
      vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform float uPower;
varying vec2 vAt;
void main() {
  float d = length(vAt);
  float light = pow(max(0.0, 1.0 - d), 2.4) * uPower;
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.22) * light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const halo = new Mesh(new PlaneGeometry(TALL * 3.6, TALL * 3), this.halo);
    halo.position.set(0, -TALL * 0.5, -TALL * 0.5);
    halo.renderOrder = 70;
    group.add(halo);
    setMoving(group);
    world.group.add(group);
    for (const { ring } of this.rings) {
      ring.position.set(at.x, 1.4, at.z);
      ring.scale.setScalar(REACH);
      world.group.add(ring);
    }
  }

  /** 종각에 걸린 종을 크게 만들어 쓴다. 어두운 바다에서도 보이도록 스스로 은은하게 빛난다. */
  private model(): Object3D | null {
    const source = this.world.part('bell.bell');
    if (!source) return null;
    source.updateWorldMatrix(true, true);
    const copy = source.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    source.getWorldScale(copy.scale);
    copy.visible = true;
    const holder = new Group();
    holder.add(copy);
    const box = new Box3().setFromObject(holder);
    const size = box.getSize(new Vector3());
    const scale = TALL / Math.max(0.1, size.y);
    copy.position.set(-(box.min.x + box.max.x) / 2, -box.max.y, -(box.min.z + box.max.z) / 2);
    holder.scale.setScalar(scale);
    holder.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.material = this.bronze;
      node.castShadow = false;
      node.frustumCulled = false;
    });
    return holder;
  }

  /** 한 번 크게 울린다. */
  toll(): void {
    this.spin += 0.55;
    this.ringing = 1;
    const { clock, power } = this.rings[this.next];
    clock.value = 0;
    power.value = 1;
    this.next = (this.next + 1) % RINGS;
    this.world.flash('#ffc870', 0.32);
  }

  update(dt: number, visible: boolean): void {
    this.shown = Math.max(0, Math.min(1, this.shown + (visible ? dt : -dt) * 0.5));
    this.group.visible = this.shown > 0;
    this.ringing *= Math.exp(-dt * 1.25);
    this.spin += (-4.2 * this.angle - 0.55 * this.spin) * dt;
    this.angle += this.spin * dt;
    this.body.rotation.z = this.angle * 0.13;
    // 처음 나타날 때는 하늘에서 천천히 내려온다.
    const settled = 1 - (1 - this.shown) ** 3;
    this.group.position.y = ABOVE + TALL + (1 - settled) * 46;
    this.bronze.uniforms.uHeat.value = this.ringing;
    this.halo.uniforms.uPower.value = this.shown * (0.16 + 0.85 * this.ringing);
    for (const { ring, clock } of this.rings) {
      clock.value += dt;
      ring.visible = this.shown > 0 && clock.value < 6;
    }
    this.world.light('great-bell', this.at, '#ffb45a', this.shown * (30 + 260 * this.ringing), 120);
  }

  dispose(): void {
    this.world.light('great-bell', this.at, '#ffb45a', 0, 120);
    this.group.removeFromParent();
    for (const { ring } of this.rings) ring.removeFromParent();
  }
}

/** 종고리에서 드론이 있는 하늘까지 이어지는 빛의 줄 */
function ropes(): { points: Float32Array; colors: Float32Array } {
  const count = 6;
  const points = new Float32Array(count * 6);
  const colors = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const across = (i / (count - 1) - 0.5) * 2;
    points.set([across * 0.7, 0, 0, across * 3.4, 8.5, 0], i * 6);
    colors.set([0.34, 0.22, 0.08, 0, 0, 0], i * 6);
  }
  return { points, colors };
}
