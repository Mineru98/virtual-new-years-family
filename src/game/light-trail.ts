import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';
import { MOVING_LAYER } from '../core/engine';

const LENGTH = 90;
/** 점이 이만큼 움직여야 새 마디를 만든다(m). */
const STEP = 0.018;

const ahead = new Vector3();
const view = new Vector3();
const side = new Vector3();

/** 불꽃막대가 지나간 자리에 남는 빛의 띠. 버퍼는 처음에 만든 것만 다시 쓴다. */
export class LightTrail {
  readonly mesh: Mesh;
  /** 빛이 사라질 때까지 걸리는 시간(초) */
  life = 0.5;
  private readonly spots = Array.from({ length: LENGTH }, () => ({ at: new Vector3(), age: Infinity }));
  private readonly position: BufferAttribute;
  private readonly fade: BufferAttribute;
  private head = 0;
  private count = 0;

  constructor(color: string) {
    const geometry = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(LENGTH * 2 * 3), 3).setUsage(DynamicDrawUsage);
    // [남은 밝기, 띠의 어느 쪽인지]
    this.fade = new BufferAttribute(new Float32Array(LENGTH * 2 * 2), 2).setUsage(DynamicDrawUsage);
    const index: number[] = [];
    for (let i = 0; i < LENGTH - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('fade', this.fade);
    geometry.setIndex(index);
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uColor: { value: new Color(color) } },
        vertexShader: /* glsl */ `
attribute vec2 fade;
varying vec2 vFade;
void main() {
  vFade = fade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying vec2 vFade;
void main() {
  float across = 1.0 - abs(vFade.y);
  float core = smoothstep(0.55, 1.0, across);
  gl_FragColor = vec4((uColor * across * across + vec3(1.0, 0.9, 0.7) * core) * vFade.x * vFade.x * 1.7, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 75;
    this.mesh.visible = false;
    this.mesh.layers.set(MOVING_LAYER);
  }

  /** 막대 끝의 자리를 넣는다. */
  push(at: Vector3): void {
    const last = this.spots[(this.head + LENGTH - 1) % LENGTH];
    if (this.count > 0 && last.age < 0.12 && last.at.distanceTo(at) < STEP) {
      last.age = 0;
      last.at.copy(at);
      return;
    }
    const spot = this.spots[this.head];
    spot.at.copy(at);
    spot.age = 0;
    this.head = (this.head + 1) % LENGTH;
    this.count = Math.min(LENGTH, this.count + 1);
  }

  update(dt: number, camera: Vector3): void {
    let alive = 0;
    for (let i = 0; i < this.count; i++) {
      const spot = this.spots[(this.head + LENGTH - 1 - i) % LENGTH];
      spot.age += dt;
      if (spot.age < this.life) alive = i + 1;
    }
    this.count = alive;
    this.mesh.visible = alive > 1;
    if (alive < 2) return;
    for (let i = 0; i < alive; i++) {
      const spot = this.spots[(this.head + LENGTH - 1 - i) % LENGTH];
      const before = this.spots[(this.head + LENGTH - 1 - Math.max(0, i - 1)) % LENGTH].at;
      const after = this.spots[(this.head + LENGTH - 1 - Math.min(alive - 1, i + 1)) % LENGTH].at;
      ahead.subVectors(after, before);
      view.subVectors(camera, spot.at);
      side.crossVectors(ahead, view).normalize().multiplyScalar(0.022);
      const { x, y, z } = spot.at;
      this.position.setXYZ(i * 2, x + side.x, y + side.y, z + side.z);
      this.position.setXYZ(i * 2 + 1, x - side.x, y - side.y, z - side.z);
      const light = Math.max(0, 1 - spot.age / this.life);
      this.fade.setXY(i * 2, light, 1);
      this.fade.setXY(i * 2 + 1, light, -1);
    }
    this.position.needsUpdate = true;
    this.fade.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (alive - 1) * 6);
  }
}
