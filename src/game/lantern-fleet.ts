import { CanvasTexture, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Object3D, ShaderMaterial, Vector2, Vector3, type BufferGeometry } from 'three';
import { MOVING_LAYER, REFLECT_LAYER } from '../core/engine';
import type { WorldApi } from '../world/api';
import { createProp, mainMesh } from './props';

const HANDWRITING = "'Nanum Pen Script', 'Gowun Dodum', sans-serif";
/** 글씨를 모아 두는 그림. 한 칸에 소원 하나를 쓰고, 가장 오래된 칸부터 다시 쓴다. */
const COLUMNS = 4;
const ROWS = 6;
const CELL = { width: 256, height: 128 };
export const LIMIT = 84;
const LIFE = 150;
const HOLD_SECONDS = 1;

interface Lantern {
  alive: boolean;
  age: number;
  seed: number;
  size: number;
  /** 바람에 실려 가는 빠르기 */
  drift: number;
  rise: number;
  turn: number;
  readonly start: Vector3;
  readonly at: Vector3;
  /** 글씨가 있는 칸. 없으면 -1이다. */
  cell: number;
}

/** 하늘에 뜬 모든 등불을 한 번에 그린다. 소원 글씨는 그림 한 장에 모아서 등불마다 다른 칸을 비춘다. */
export class LanternFleet {
  readonly mesh: InstancedMesh;
  private readonly lanterns: Lantern[];
  private readonly look: InstancedBufferAttribute;
  private readonly canvas = document.createElement('canvas');
  private readonly ink: CanvasTexture;
  private readonly helper = new Object3D();
  private cell = 0;

  constructor(world: WorldApi) {
    const paper = mainMesh(createProp(world, 'sky-lantern'));
    const geometry: BufferGeometry = paper?.geometry ?? new LatheGeometry([new Vector2(0.16, 0), new Vector2(0.22, 0.3), new Vector2(0.1, 0.5)], 16);
    geometry.computeBoundingBox();
    const height = geometry.boundingBox?.max.y ?? 0.5;
    this.canvas.width = COLUMNS * CELL.width;
    this.canvas.height = ROWS * CELL.height;
    this.ink = new CanvasTexture(this.canvas);
    this.ink.anisotropy = 4;
    // [밝기, 글씨 칸, 씨앗]
    this.look = new InstancedBufferAttribute(new Float32Array(LIMIT * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('look', this.look);
    const material = new ShaderMaterial({
      side: DoubleSide,
      uniforms: { uInk: { value: this.ink }, uHeight: { value: height } },
      vertexShader: /* glsl */ `
attribute vec3 look;
varying vec3 vPlace, vLook;
varying float vFacing;
void main() {
  vPlace = position;
  vLook = look;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  vec4 view = modelViewMatrix * world;
  vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vFacing = abs(dot(n, normalize(-view.xyz)));
  gl_Position = projectionMatrix * view;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uInk;
uniform float uHeight;
varying vec3 vPlace, vLook;
varying float vFacing;
void main() {
  float h = clamp(vPlace.y / uHeight, 0.0, 1.0);
  // 불꽃이 있는 아래쪽이 밝고 노랗고, 위로 갈수록 붉고 어둡다.
  vec3 color = mix(vec3(1.0, 0.66, 0.26), vec3(0.86, 0.2, 0.05), smoothstep(0.05, 0.95, h));
  color *= mix(1.5, 0.42, smoothstep(0.0, 0.9, h)) * (0.62 + 0.38 * vFacing);
  // 한지의 결과 살대
  float grain = fract(sin(dot(floor(vPlace.xy * 90.0), vec2(12.9, 78.2))) * 43758.5);
  color *= 0.94 + 0.08 * grain;
  color *= 1.0 - 0.16 * smoothstep(0.93, 1.0, abs(cos(atan(vPlace.x, vPlace.z) * 2.0)));
  if (vLook.y >= 0.0 && gl_FrontFacing) {
    vec2 at = vec2(atan(vPlace.x, vPlace.z) / 2.0 + 0.5, (vPlace.y - uHeight * 0.28) / (uHeight * 0.42));
    float inside = step(abs(at.x - 0.5), 0.49) * step(abs(at.y - 0.5), 0.49);
    vec2 cell = vec2(mod(vLook.y, ${COLUMNS.toFixed(1)}), ${(ROWS - 1).toFixed(1)} - floor(vLook.y / ${COLUMNS.toFixed(1)}));
    float ink = texture2D(uInk, (cell + clamp(at, 0.02, 0.98)) / vec2(${COLUMNS.toFixed(1)}, ${ROWS.toFixed(1)})).a * inside;
    color *= 1.0 - ink * 0.86;
  }
  gl_FragColor = vec4(color * vLook.x, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new InstancedMesh(geometry, material, LIMIT);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.layers.set(MOVING_LAYER);
    // 바다 위로 떠가면 물에 비친다.
    this.mesh.layers.enable(REFLECT_LAYER);
    this.lanterns = Array.from({ length: LIMIT }, () => ({ alive: false, age: 0, seed: 0, size: 1, drift: 1, rise: 1, turn: 0, start: new Vector3(), at: new Vector3(), cell: -1 }));
    world.group.add(this.mesh);
  }

  /** 등불을 띄우고 움직이는 자리를 돌려준다. wish가 있으면 글씨가 viewer를 향한다. */
  launch(at: Vector3, wish = '', viewer: Vector3 | null = null, size = 1): Lantern {
    let lantern = this.lanterns.find(({ alive }) => !alive);
    lantern ??= this.lanterns.reduce((oldest, candidate) => (candidate.age > oldest.age ? candidate : oldest));
    lantern.alive = true;
    lantern.age = 0;
    lantern.seed = Math.random() * 10;
    lantern.size = size;
    lantern.drift = 0.8 + Math.random() * 0.5;
    lantern.rise = 0.85 + Math.random() * 0.3;
    lantern.turn = viewer ? Math.atan2(viewer.x - at.x, viewer.z - at.z) : Math.random() * 6;
    lantern.start.copy(at);
    lantern.at.copy(at);
    lantern.cell = wish ? this.write(wish) : -1;
    return lantern;
  }

  private write(wish: string): number {
    const cell = this.cell++ % (COLUMNS * ROWS);
    const context = this.canvas.getContext('2d');
    if (!context) return -1;
    const x = (cell % COLUMNS) * CELL.width;
    const y = Math.floor(cell / COLUMNS) * CELL.height;
    // 길면 두 줄로 나눈다.
    const middle = wish.length > 9 ? wish.lastIndexOf(' ', Math.ceil(wish.length / 2) + 1) : -1;
    const lines = middle > 0 ? [wish.slice(0, middle), wish.slice(middle + 1)] : [wish];
    const draw = () => {
      context.clearRect(x, y, CELL.width, CELL.height);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = '#000';
      let size = lines.length > 1 ? 58 : 84;
      do {
        context.font = `${size}px ${HANDWRITING}`;
        size -= 4;
      } while (lines.some((line) => context.measureText(line).width > CELL.width - 16) && size > 18);
      lines.forEach((line, i) => context.fillText(line, x + CELL.width / 2, y + CELL.height / 2 + (i - (lines.length - 1) / 2) * size * 1.02));
      this.ink.needsUpdate = true;
    };
    draw();
    // 다른 가족의 휴대폰에서는 손글씨 글꼴이 아직 없을 수 있으므로 받은 뒤에 다시 쓴다.
    void document.fonts.load(`40px ${HANDWRITING}`, wish).then(draw);
    return cell;
  }

  update(dt: number, time: number): void {
    const { helper, look, mesh } = this;
    let count = 0;
    for (const lantern of this.lanterns) {
      if (!lantern.alive) continue;
      lantern.age += dt;
      if (lantern.age > LIFE) {
        lantern.alive = false;
        continue;
      }
      const { at, start, seed, drift } = lantern;
      const air = Math.max(0, lantern.age - HOLD_SECONDS);
      const climb = (air < 4 ? 0.09 * air * air : 1.44 + (air - 4) * 0.72) * lantern.rise;
      const sway = Math.min(1, air * 0.08);
      // 새벽 육풍을 타고 바다 쪽으로 흘러간다.
      at.set(start.x + Math.sin(time * 0.5 + seed) * sway + air * 0.42 * drift * sway, start.y + climb, start.z + Math.cos(time * 0.42 + seed) * sway + air * 0.06 * drift);
      helper.position.copy(at);
      helper.rotation.set(Math.sin(time * 0.7 + seed) * 0.05, lantern.turn, Math.sin(time * 0.8 + seed) * 0.06);
      helper.scale.setScalar(lantern.size);
      helper.updateMatrix();
      mesh.setMatrixAt(count, helper.matrix);
      const flicker = 1 + 0.08 * Math.sin(time * 9 + seed * 7) + 0.05 * Math.sin(time * 17 + seed);
      const fade = Math.min(1, lantern.age * 2.5) * Math.min(1, (LIFE - lantern.age) / 12);
      look.setXYZ(count, 1.9 * flicker * fade, lantern.cell, seed);
      count++;
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    look.needsUpdate = true;
  }
}
