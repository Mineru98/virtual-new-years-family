import { AdditiveBlending, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { MOVING_LAYER } from '../core/engine';
import { HOUR } from '../world/timeline';
import type { Activity, Stage } from './activity';
import type { Bikes } from './bikes';
import type { Rides } from './rides';

/** 바람 선이 보이기 시작하는 빠르기와, 가장 또렷해지는 빠르기(m/s) */
const FROM = 7;
const FULL = 26;

/**
 * 빨리 달릴 때 곁을 스쳐 가는 바람 선. 선은 월드에 가만히 있고 내가 지나가므로, 빠르기가 그대로 느껴진다.
 * 카메라 둘레의 상자 안에서 자리를 되돌려 쓰고, 그리기는 한 번이다.
 */
export class Wind implements Activity {
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private strength = 0;

  constructor(
    private readonly stage: Stage,
    private readonly rides: Rides,
    private readonly bikes: Bikes,
  ) {
    const count = 60 + stage.engine.quality.tier * 20;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    // 황금비로 고르게 흩어 놓는다.
    geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => ((Math.floor(i / 3) + 1) * [0.8191725, 0.6710436, 0.5497004][i % 3]) % 1), 3));
    geometry.instanceCount = count;
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uEye: { value: new Vector3() }, uCar: { value: new Vector3() }, uAhead: { value: new Vector3() }, uLength: { value: 1 }, uWide: { value: 1 }, uLight: { value: 0 } },
        vertexShader: /* glsl */ `
attribute vec3 seed;
uniform vec3 uEye;
uniform vec3 uCar;
uniform vec3 uAhead;
uniform float uLength;
uniform float uWide;
varying vec2 vAt;
varying float vFade;
const vec2 BOX = vec2(26.0, 26.0);
void main() {
  vec2 flat2 = mod(seed.xz * BOX - uEye.xz, BOX) - BOX * 0.5;
  // 하늘에 뜨면 별똥별처럼 보이므로 눈높이보다 낮게 흐르게 한다.
  vec3 at = vec3(uEye.x + flat2.x, uCar.y + 0.12 + pow(seed.y, 1.5) * max(0.6, uEye.y - uCar.y - 0.5), uEye.z + flat2.y);
  vec3 away = at - uCar;
  float beside = length(away - uAhead * dot(away, uAhead));
  float range = length(at - uEye);
  // 타고 있는 것을 가리지 않고, 멀거나 눈앞인 것은 서서히 사라진다.
  vFade = smoothstep(uWide + 0.25, uWide + 1.3, beside) * smoothstep(1.5, 4.0, range) * (1.0 - smoothstep(8.5, 13.0, length(flat2)));
  vAt = vec2(position.x, position.y);
  vec3 across = normalize(cross(uAhead, uEye - at));
  at += uAhead * (position.x - 0.5) * uLength * (0.6 + seed.z) + across * position.y * (0.004 + range * 0.0011);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform float uLight;
varying vec2 vAt;
varying float vFade;
void main() {
  float along = smoothstep(0.0, 0.7, vAt.x) * smoothstep(1.0, 0.85, vAt.x);
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.88) * along * (1.0 - vAt.y * vAt.y) * vFade * uLight, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 74;
    this.mesh.visible = false;
    this.mesh.layers.set(MOVING_LAYER);
    stage.world.group.add(this.mesh);
  }

  update(dt: number): void {
    const { stage, mesh } = this;
    const body = (this.rides.current ?? this.bikes.current)?.body;
    const speed = body ? Math.abs(body.speed) : 0;
    const goal = stage.rig.calm || stage.rig.shot ? 0 : Math.max(0, Math.min(1, (speed - FROM) / (FULL - FROM)));
    this.strength += (Math.sqrt(goal) - this.strength) * (1 - Math.exp(-4 * dt));
    mesh.visible = body !== undefined && this.strength > 0.02;
    if (!body || !mesh.visible) return;
    const { uEye, uCar, uAhead, uLength, uWide, uLight } = mesh.material.uniforms;
    uEye.value.copy(stage.engine.camera.position);
    uCar.value.copy(body.position);
    uWide.value = body.spec.halfWidth;
    uAhead.value.set(Math.sin(body.heading), -Math.sin(body.pitch), Math.cos(body.heading)).normalize();
    uLength.value = 0.4 + speed * 0.075 + body.surge * 0.8;
    // 어두운 밤에는 옅게, 밝은 낮에는 또렷하게
    const { value } = stage.world.clock;
    uLight.value = this.strength * (value > HOUR.sunrise ? 0.5 : 0.2) * (1 + body.surge * 0.5);
  }
}
