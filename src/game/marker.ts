import { AdditiveBlending, CylinderGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import { MOVING_LAYER } from '../core/engine';
import type { WorldApi } from '../world/api';

const ARRIVED = 7;

/** 지도에서 고른 곳에 세우는 은은한 빛기둥. 가까이 가면 사라진다. */
export class Marker {
  readonly at = new Vector3();
  name = '';
  active = false;
  private readonly mesh: Mesh;
  private readonly light = { value: 0 };
  private readonly clock = { value: 0 };

  constructor(private readonly world: WorldApi) {
    this.mesh = new Mesh(
      new CylinderGeometry(1, 1.15, 60, 28, 1, true).translate(0, 30, 0),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uLight: this.light, uTime: this.clock },
        vertexShader: /* glsl */ `
varying float vHeight, vFacing;
void main() {
  vHeight = position.y / 60.0;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
  gl_Position = projectionMatrix * view;
}`,
        fragmentShader: /* glsl */ `
uniform float uLight, uTime;
varying float vHeight, vFacing;
void main() {
  float body = pow(vFacing, 1.6) * pow(1.0 - vHeight, 1.7);
  float pulse = 0.85 + 0.15 * sin(uTime * 1.8 - vHeight * 14.0);
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.34) * body * pulse * uLight * 0.42, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    this.mesh.renderOrder = 71;
    this.mesh.visible = false;
    this.mesh.layers.set(MOVING_LAYER);
    world.group.add(this.mesh);
  }

  set(name: string, x: number, z: number): void {
    this.name = name;
    this.active = true;
    this.at.set(x, Math.max(0, this.world.terrain.heightAt(x, z)), z);
    this.mesh.position.copy(this.at);
  }

  clear(): void {
    this.active = false;
  }

  /** 도착했으면 true를 돌려준다. */
  update(dt: number, time: number, me: Vector3): boolean {
    this.clock.value = time;
    this.light.value += ((this.active ? 1 : 0) - this.light.value) * (1 - Math.exp(-2.5 * dt));
    this.mesh.visible = this.light.value > 0.01;
    if (!this.active || Math.hypot(me.x - this.at.x, me.z - this.at.z) > ARRIVED) return false;
    this.active = false;
    return true;
  }
}
