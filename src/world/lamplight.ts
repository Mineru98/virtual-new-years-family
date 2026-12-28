import { AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type BufferGeometry } from 'three';
import { REFLECT_LAYER } from '../core/engine';
import type { Lamp } from './lamps';
import { light, outputChunk } from './light';

const CELL = 16;
/** 구워 넣는 밝기의 가장 큰 값. 제곱근으로 적는다. */
export const BAKED_MAX = 2;

/**
 * 셰이더가 직접 비추는 등불은 가까운 네 개뿐이다. 나머지 등이 물건과 바닥을 비추는 빛은 꼭짓점마다 미리 계산해 둔다.
 * 밝기의 식은 light.ts의 lampLight와 같아서, 다가가면 자연스럽게 진짜 불빛으로 바뀐다.
 */
export class LampField {
  private readonly cells = new Map<string, Lamp[]>();

  constructor(lamps: readonly Lamp[]) {
    for (const lamp of lamps) {
      const { x, z } = lamp.at;
      for (let cx = Math.floor((x - lamp.radius) / CELL); cx <= Math.floor((x + lamp.radius) / CELL); cx++) {
        for (let cz = Math.floor((z - lamp.radius) / CELL); cz <= Math.floor((z + lamp.radius) / CELL); cz++) {
          const key = `${cx},${cz}`;
          const list = this.cells.get(key);
          if (list) list.push(lamp);
          else this.cells.set(key, [lamp]);
        }
      }
    }
  }

  private near(x: number, z: number): readonly Lamp[] | undefined {
    return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  }

  /** 0..1로 적은 밝기 */
  at(x: number, y: number, z: number, nx: number, ny: number, nz: number, lamps = this.near(x, z)): number {
    if (!lamps) return 0;
    let sum = 0;
    for (const { at, power, radius } of lamps) {
      const dx = at.x - x;
      const dy = at.y - y;
      const dz = at.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const fade = 1 - d2 / (radius * radius);
      if (fade <= 0) continue;
      const lambert = ((nx * dx + ny * dy + nz * dz) / Math.sqrt(d2 + 1e-4) + 0.12) / 1.12;
      if (lambert > 0) sum += (power * 1.15 * lambert * fade * fade) / (d2 + 0.6);
    }
    return Math.sqrt(Math.min(1, sum / BAKED_MAX));
  }

  /** 합친 geometry(models.ts의 Builder)의 turn.w에 적는다. */
  bake(geometry: BufferGeometry): void {
    const p = geometry.getAttribute('position').array;
    const n = geometry.getAttribute('normal').array;
    const turn = geometry.getAttribute('turn').array;
    // 꼭짓점은 물건끼리 모여 있으므로 같은 칸이면 다시 찾지 않는다.
    let cx = NaN;
    let cz = NaN;
    let lamps: readonly Lamp[] | undefined;
    for (let i = 0, count = p.length / 3; i < count; i++) {
      const x = p[i * 3];
      const z = p[i * 3 + 2];
      const kx = Math.floor(x / CELL);
      const kz = Math.floor(z / CELL);
      if (kx !== cx || kz !== cz) {
        cx = kx;
        cz = kz;
        lamps = this.near(x, z);
      }
      if (lamps) turn[i * 4 + 3] = Math.round(this.at(x, p[i * 3 + 1], z, n[i * 4] / 127, n[i * 4 + 1] / 127, n[i * 4 + 2] / 127, lamps) * 127);
    }
  }
}

/** 등불 둘레에 번지는 빛 [x, y, z, 크기]. 블룸이 없는 휴대폰에서도 밤의 불빛이 따뜻하게 보이고, 물에도 비친다. */
export function createHalos(list: readonly (readonly [number, number, number, number])[]): Mesh {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('at', new InstancedBufferAttribute(new Float32Array(list.flat()), 4));
  geometry.instanceCount = list.length;
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      name: 'halo',
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uNight: light.uNight },
      vertexShader: /* glsl */ `
attribute vec4 at;
uniform float uNight;
varying vec2 vSpot;
varying float vPower;
void main() {
  vec4 eye = viewMatrix * vec4(at.xyz, 1.0);
  float dist = length(eye.xyz);
  // 아주 멀어져도 점 하나로는 남도록 조금씩 키우고, 그만큼 어둡게 한다.
  float grow = 1.0 + dist * 0.012;
  vSpot = position.xy;
  vPower = uNight * exp(-dist * 0.0022) / sqrt(grow) * smoothstep(0.6, 3.0, dist);
  eye.xyz *= 1.0 - min(0.25, 0.4 / max(dist, 0.5));
  eye.xy += position.xy * at.w * grow;
  gl_Position = uNight < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * eye;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vSpot;
varying float vPower;
void main() {
  float r = length(vSpot);
  float a = pow(max(1.0 - r, 0.0), 3.4) * 0.26 + exp(-r * r * 90.0) * 0.8;
  gl_FragColor = vec4(vec3(1.0, 0.66, 0.34) * a * vPower, 1.0);
  ${outputChunk}
}`,
    }),
  );
  mesh.name = 'halos';
  mesh.frustumCulled = false;
  mesh.renderOrder = 71;
  mesh.layers.enable(REFLECT_LAYER);
  return mesh;
}
