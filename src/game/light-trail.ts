import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';
import { MOVING_LAYER } from '../core/engine';

/** 점이 이만큼 움직여야 새 마디를 만든다(m). */
const STEP = 0.018;
/** 띠의 폭의 절반(m) */
const HALF = 0.022;

const ahead = new Vector3();
const view = new Vector3();
const side = new Vector3();

/** 한 사람이 그린 빛의 띠 */
export class Strand {
  /** 빛이 사라질 때까지 걸리는 시간(초) */
  life = 0.5;
  readonly color = new Color();
  readonly spots: { at: Vector3; age: number }[];
  head = 0;
  count = 0;

  constructor(readonly length: number) {
    this.spots = Array.from({ length }, () => ({ at: new Vector3(), age: Infinity }));
  }

  /** i번째로 새로운 마디. 0이 막대 끝에 가장 가깝다. */
  spot(i: number): { at: Vector3; age: number } {
    return this.spots[(this.head + this.length * 2 - 1 - i) % this.length];
  }

  clear(): void {
    this.count = 0;
  }

  /** 막대 끝의 자리를 넣는다. */
  push(at: Vector3): void {
    const last = this.spot(0);
    if (this.count > 0 && last.age < 0.12 && last.at.distanceTo(at) < STEP) {
      last.age = 0;
      last.at.copy(at);
      return;
    }
    const spot = this.spots[this.head];
    spot.at.copy(at);
    spot.age = 0;
    this.head = (this.head + 1) % this.length;
    this.count = Math.min(this.length, this.count + 1);
  }

  /** 오래된 마디를 버린다. most를 넘는 마디도 그리지 않는다. */
  fade(dt: number, most: number): void {
    let alive = 0;
    for (let i = 0; i < this.count; i++) {
      const spot = this.spot(i);
      spot.age += dt;
      if (spot.age < this.life && i < most) alive = i + 1;
    }
    this.count = alive;
  }
}

/**
 * 불꽃막대들이 지나간 자리에 남는 빛의 띠. 여럿이 함께 그려도 그리기는 한 번이고, 마디의 수(budget)를 나누어 쓴다.
 */
export class LightTrails {
  readonly mesh: Mesh;
  readonly strands: readonly Strand[];
  private readonly position: BufferAttribute;
  private readonly glow: BufferAttribute;
  private readonly tint: BufferAttribute;

  constructor(
    count: number,
    private readonly budget: number,
  ) {
    this.strands = Array.from({ length: count }, () => new Strand(100));
    const geometry = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(budget * 2 * 3), 3).setUsage(DynamicDrawUsage);
    // [남은 밝기, 띠의 어느 쪽인지]
    this.glow = new BufferAttribute(new Float32Array(budget * 2 * 2), 2).setUsage(DynamicDrawUsage);
    this.tint = new BufferAttribute(new Float32Array(budget * 2 * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('glow', this.glow);
    geometry.setAttribute('tint', this.tint);
    const index = new Uint16Array((budget - 1) * 6);
    for (let i = 0; i < budget - 1; i++) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
    geometry.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
attribute vec2 glow;
attribute vec3 tint;
varying vec2 vGlow;
varying vec3 vTint;
void main() {
  vGlow = glow;
  vTint = tint;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
        fragmentShader: /* glsl */ `
varying vec2 vGlow;
varying vec3 vTint;
void main() {
  float across = 1.0 - abs(vGlow.y);
  float core = smoothstep(0.55, 1.0, across);
  gl_FragColor = vec4((vTint * across * across + vec3(1.0, 0.9, 0.7) * core) * vGlow.x * vGlow.x * 1.7, 1.0);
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

  update(dt: number, camera: Vector3): void {
    let active = 0;
    for (const { count } of this.strands) if (count > 1) active++;
    const share = Math.floor(this.budget / Math.max(1, active));
    let at = 0;
    for (const strand of this.strands) {
      strand.fade(dt, share);
      const { count, life, color } = strand;
      if (count < 2 || at + count > this.budget) continue;
      for (let i = 0; i < count; i++) {
        const spot = strand.spot(i);
        ahead.subVectors(strand.spot(Math.min(count - 1, i + 1)).at, strand.spot(Math.max(0, i - 1)).at);
        view.subVectors(camera, spot.at);
        side.crossVectors(ahead, view).normalize().multiplyScalar(HALF);
        const { x, y, z } = spot.at;
        const left = (at + i) * 2;
        this.position.setXYZ(left, x + side.x, y + side.y, z + side.z);
        this.position.setXYZ(left + 1, x - side.x, y - side.y, z - side.z);
        // 띠와 띠 사이를 잇는 면은 양끝의 밝기가 0이라서 보이지 않는다.
        const light = i === 0 || i === count - 1 ? 0 : Math.max(0, 1 - spot.age / life);
        this.glow.setXY(left, light, 1);
        this.glow.setXY(left + 1, light, -1);
        this.tint.setXYZ(left, color.r, color.g, color.b);
        this.tint.setXYZ(left + 1, color.r, color.g, color.b);
      }
      at += count;
    }
    this.mesh.visible = at > 1;
    if (at < 2) return;
    for (const attribute of [this.position, this.glow, this.tint]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, at * 2 * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    this.mesh.geometry.setDrawRange(0, (at - 1) * 6);
  }
}
