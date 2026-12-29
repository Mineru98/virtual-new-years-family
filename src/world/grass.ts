import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector3 } from 'three';
import { groundUniforms } from './ground';
import type { Land } from './land';
import { airChunk, leafChunk, light, litChunk, outputChunk, panoChunk, shadowChunk } from './light';
import { currentMap, type MapId } from './map-choice';
import { flatten, type Dresser, type Models } from './models';
import type { LazyView } from './scatter';

/** 풀의 종류. [모델 이름, 차지하는 비율, 반경(m), 자라는 곳의 번호] */
const GRASSES: readonly [string, number, number, number][] = [
  ['grass-dry', 0.62, 14, 0],
  ['silvergrass', 0.11, 46, 1],
  ['reed', 0.15, 46, 2],
  ['beachgrass', 0.12, 30, 3],
];
/** 광안리에는 갈대밭과 모래언덕이 없고, 제주의 밭에는 유채꽃이 핀다. */
const LOCAL_GRASSES: Record<MapId, typeof GRASSES> = {
  gwangalli: [['grass-dry', 0.7, 15, 0], ['silvergrass', 0.12, 46, 1]],
  village: GRASSES,
  jeju: [['grass-dry', 0.6, 14, 0], ['silvergrass', 0.12, 46, 1], ['canola', 1, 15, 2], ['beachgrass', 0.08, 30, 3]],
};

/** 유채 한 포기: 가는 줄기와 넓은 잎 위에 노란 꽃 뭉치가 달린다. 꽃의 모양이 작아서 그림 없이 만든다. */
function canolaTuft(): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const add = (points: number[][], tones: number[][]) => {
    for (const k of points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      const [x, y, z] = points[k];
      const l = Math.hypot(x, 0.6, z);
      position.push(x, y, z);
      normal.push(x / l, 0.6 / l, z / l);
      color.push(...tones[k], 1);
    }
  };
  // 색은 제곱근으로 적는다. 셰이더가 다시 제곱한다.
  const stem = [0.36, 0.5, 0.2];
  const dark = [0.2, 0.33, 0.14];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const [x, z] = [Math.sin(a) * 0.24, Math.cos(a) * 0.24];
    const top = 0.54 + 0.16 * fract(i * 0.618);
    add([[x * 0.3 - 0.012, 0, z * 0.3], [x * 0.3 + 0.012, 0, z * 0.3], [x, top, z]], [dark, dark, stem]);
    if (i < 4) add([[x * 0.3, 0.08, z * 0.3], [x * 1.1 - z * 0.45, 0.3, z * 1.1 + x * 0.45], [x * 1.5, 0.42, z * 1.5], [x * 1.1 + z * 0.45, 0.26, z * 1.1 - x * 0.45]], [dark, stem, stem, stem]);
    // 줄기 끝에 둥글게 모여 핀 작은 꽃들
    for (let k = 0; k < 4; k++) {
      const b = a + k * 1.9;
      const [cx, cy, cz] = [x + Math.sin(b) * 0.05, top - 0.055 * k + 0.03, z + Math.cos(b) * 0.05];
      const [s, tilt] = [0.04 + 0.01 * fract(k * 0.7 + i * 0.31), 0.028 * Math.sin(b * 3)];
      const yellow = [0.98, 0.84 - 0.03 * k, 0.1];
      add([[cx - s, cy + tilt, cz - s * 0.4], [cx - s * 0.3, cy - tilt, cz + s], [cx + s, cy - tilt, cz + s * 0.4], [cx + s * 0.3, cy + tilt + 0.02, cz - s]], [yellow, yellow, yellow, yellow]);
    }
  }
  const geometry = new BufferGeometry();
  const attribute = (list: number[], size: number) => new BufferAttribute(new Float32Array(list), size);
  geometry.setAttribute('position', attribute(position, 3));
  geometry.setAttribute('normal', attribute(normal, 3));
  geometry.setAttribute('color', attribute(color, 4));
  geometry.setAttribute('uv', attribute(new Array((position.length / 3) * 2).fill(0), 2));
  return geometry;
}

const fract = (v: number): number => v - Math.floor(v);
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 이 자리에서 자라는 풀의 크기. 0이면 자라지 않는다. */
function growth(land: Land, zone: number, x: number, z: number, luck: number, vigor: number): number {
  if (Math.max(Math.abs(x), Math.abs(z)) > 505) return 0;
  const meadow = land.meadowAt(x, z);
  if (zone === 2) return luck <= smooth(0.52, 0.8, meadow) ? 0.8 + 0.45 * vigor : 0;
  if (zone === 3) {
    const [sand] = land.masksAt(x, z);
    const dune = smooth(0.12, 0.4, sand) * (1 - smooth(0.7, 0.95, sand)) * smooth(1.8, 2.6, land.groundAt(x, z));
    return luck <= dune * 0.9 ? 0.7 + 0.6 * vigor : 0;
  }
  const grow = meadow < 0.52 ? meadow * 2 : 0;
  if (grow < 0.05) return 0;
  if (zone === 1) {
    // 억새는 무리 지어 자란다.
    const clump = Math.sin(x * 0.083 + Math.sin(z * 0.057) * 2) * Math.sin(z * 0.071 + 1.7);
    return luck <= smooth(0.35, 0.8, clump) * grow * 1.3 ? 0.75 + 0.5 * vigor : 0;
  }
  const tuft = 0.55 + 0.45 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2) * Math.sin(z * 0.37 + 0.6);
  return luck <= grow * 1.5 * tuft ? (0.38 + 0.62 * vigor * vigor) * smooth(0.05, 0.4, grow) : 0;
}

interface Field {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** 바둑판처럼 되풀이되는 한 칸 안의 자리 [x, z]와 씨앗 두 개. 모두 0..1 */
  seeds: Float32Array;
  /** 화면에 보이는 풀의 [x, z, 크기, 운] */
  placed: InstancedBufferAttribute;
  reach: number;
  zone: number;
}

/** 카메라를 따라다니며 땅에 맞는 풀을 심는다. 자리는 세계 좌표에 고정되어 있어서 걸어도 미끄러지지 않는다. */
export class Grass {
  readonly group = new Group();
  private readonly fields: Field[] = [];
  private readonly ahead = new Vector3();
  private readonly sphere = new Sphere();

  constructor(models: Models, private readonly land: Land, count: number) {
    for (const [name, share, reach, zone] of LOCAL_GRASSES[currentMap()]) {
      const flower = name === 'canola';
      const object = flower ? null : models.node('nature', name);
      const source = flower ? canolaTuft() : object && flatten(object).find(({ kind }) => kind === 'leaf')?.geometry;
      if (!source) continue;
      const number = Math.round(count * share);
      const geometry = new InstancedBufferGeometry();
      for (const key of ['position', 'normal', 'color', 'uv'] as const) geometry.setAttribute(key, source.getAttribute(key));
      geometry.setIndex(source.getIndex());
      const seeds = new Float32Array(number * 4);
      // 고르게 퍼지도록 R2 수열로 자리를 정한다.
      for (let i = 0; i < number; i++) seeds.set([fract(0.5 + i * 0.7548776662), fract(0.5 + i * 0.569840291), fract(i * 0.61803398), fract(i * 0.41421356)], i * 4);
      const placed = new InstancedBufferAttribute(new Float32Array(number * 4), 4);
      placed.setUsage(DynamicDrawUsage);
      geometry.setAttribute('tuft', placed);
      geometry.instanceCount = 0;
      const mesh = new Mesh<InstancedBufferGeometry, ShaderMaterial>(geometry, createGrassMaterial(reach, zone, models.dresser, flower));
      mesh.frustumCulled = false;
      mesh.name = name;
      mesh.renderOrder = 14;
      mesh.visible = false;
      this.fields.push({ mesh, seeds, placed, reach, zone });
      this.group.add(mesh);
    }
  }

  /** 자라는 자리이면서 화면에 걸리는 풀만 골라 그린다. */
  update(view: LazyView, eye: Vector3, heading: Vector3): void {
    this.ahead.set(heading.x, 0, heading.z);
    if (this.ahead.lengthSq() > 1e-4) this.ahead.normalize();
    for (const { mesh, seeds, placed, reach, zone } of this.fields) {
      const tile = reach * 2;
      const cx = eye.x + this.ahead.x * reach * 0.72;
      const cz = eye.z + this.ahead.z * reach * 0.72;
      const farthest = (reach * 1.6) ** 2;
      const out = placed.array as Float32Array;
      let count = 0;
      for (let i = 0; i < seeds.length; i += 4) {
        const u = seeds[i] * tile;
        const v = seeds[i + 1] * tile;
        const x = Math.floor((cx - u) / tile + 0.5) * tile + u;
        const z = Math.floor((cz - v) / tile + 0.5) * tile + v;
        if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > farthest) continue;
        const luck = fract(seeds[i + 2] + Math.sin(Math.floor(x * 0.5) * 12.99 + Math.floor(z * 0.5) * 78.23) * 43.7);
        const size = growth(this.land, zone, x, z, luck, seeds[i + 3]);
        if (size < 0.02) continue;
        this.sphere.center.set(x, this.land.groundAt(x, z) + size * 0.5, z);
        this.sphere.radius = size;
        if (!view.frustum.intersectsSphere(this.sphere)) continue;
        out[count * 4] = x;
        out[count * 4 + 1] = z;
        out[count * 4 + 2] = size;
        out[count * 4 + 3] = luck;
        count++;
      }
      mesh.visible = count > 0;
      mesh.geometry.instanceCount = count;
      if (!count) continue;
      placed.clearUpdateRanges();
      placed.addUpdateRange(0, count * 4);
      placed.needsUpdate = true;
    }
  }
}

function createGrassMaterial(reach: number, zone: number, dresser: Dresser, flower: boolean): ShaderMaterial {
  const source = dresser.material('leaf', { soft: true }) as ShaderMaterial;
  return new ShaderMaterial({
    side: 2,
    alphaToCoverage: source.alphaToCoverage,
    defines: { ...source.defines, ZONE: zone, ...(flower ? { FLOWER: '' } : {}) },
    uniforms: { ...light, uGroundColor: groundUniforms.uGroundColor, uLeaf: source.uniforms.uLeaf, uReach: { value: reach } },
    vertexShader: /* glsl */ `
attribute vec4 color, tuft;
uniform sampler2D uLand, uExtra;
uniform highp sampler2DArray uGroundColor;
uniform vec4 uWind;
uniform float uTime, uReach;
varying vec2 vUv;
varying vec4 vAt, vTint;
varying vec3 vN, vAir;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  vec2 xz = tuft.xy, uvw = (xz + 512.5) / 1024.0;
  float size = tuft.z, luck = tuft.w;
  vec4 land = textureLod(uLand, uvw, 0.0);
  float h = textureLod(uExtra, uvw, 0.0).r;
  float dist = distance(xz, cameraPosition.xz);
  size *= 1.0 - smoothstep(uReach * 1.15, uReach * 1.6, dist);
  if (size < 0.02) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float turn = luck * 40.0;
  mat3 spin = mat3(cos(turn), 0.0, -sin(turn), 0.0, 1.0, 0.0, sin(turn), 0.0, cos(turn));
  vec3 p = spin * position * size;
  #if ZONE == 1
  // 이삭이 뭉게구름처럼 퍼지지 않게 위로 갈수록 가늘게 모은다.
  p.xz *= 1.0 - 0.34 * smoothstep(0.5, 1.2, position.y);
  #endif
  float tall = max(p.y, 0.0);
  float gust = 0.5 + 0.5 * sin(uTime * 0.9 - dot(xz, uWind.xy) * 0.16) + 0.3 * sin(uTime * 2.7 + luck * 30.0);
  p.xz += uWind.xy * tall * tall * (0.05 + 0.1 * gust) * uWind.z;
  p.xz += normalize(xz - cameraPosition.xz + 0.001) * tall * (1.0 - smoothstep(0.3, 1.3, dist)) * 0.5;
  vec3 world = vec3(xz.x, land.z - 0.03, xz.y) + p;
  vec3 ground = normalize(vec3(land.x, 1.0, land.y));
  vN = normalize(mix(spin * normal, ground, 0.65));
  vUv = uv;
  float horizon = h * h * 0.42 - tall * 0.03;
  vAt = vec4(world, smoothstep(horizon - 0.012, horizon + 0.022, uSunAngle));
  #if ZONE == 0
  // 자란 자리의 땅과 비슷한 색을 띠어야 잔디밭에서 튀지 않는다.
  vec3 soil = textureLod(uGroundColor, vec3(mat2(0.8, 0.6, -0.6, 0.8) * xz * 0.071, 1.0), 4.0).rgb;
  vec3 hue = mix(vec3(1.5, 1.42, 1.2), soil * 9.0, 0.6);
  #elif defined(FLOWER)
  vec3 hue = vec3(1.0);
  #else
  vec3 hue = mix(vec3(1.25), vec3(0.98, 0.86, 0.68), smoothstep(0.5, 1.1, position.y));
  #endif
  vTint = vec4(color.rgb * color.rgb * hue * (0.8 + 0.4 * luck), color.a * mix(0.6, 1.0, smoothstep(0.0, 0.35, tall)) * land.w);
  vFog = airAmount(cameraPosition, world);
  vAir = airColor(world - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`,
    fragmentShader: /* glsl */ `
${leafChunk}
uniform float uFrost;
varying vec2 vUv;
varying vec4 vAt, vTint;
varying vec3 vN, vAir;
varying float vFog;
${panoChunk}
${litChunk}
${shadowChunk}
void main() {
  #ifdef FLOWER
  vec4 leaf = vec4(1.0);
  float a = 1.0;
  #else
  vec4 leaf = texture2D(uLeaf, vUv, -0.7);
  float a = leafEdge(leaf.a, vUv);
  #endif
  #ifdef COVERAGE
  if (a < 0.05) discard;
  #else
  if (a < 0.5) discard;
  #endif
  vec3 V = normalize(cameraPosition - vAt.xyz), N = normalize(vN);
  float seen = vAt.w * dynamicShadow(vAt.xyz, N);
  float through = pow(max(dot(-V, uSunDir), 0.0), 4.0);
  vec3 albedo = mix(leaf.rgb * vTint.rgb, vec3(0.55, 0.6, 0.68), uFrost * 0.16);
  #if ZONE == 0 || ZONE == 3
  vec2 glow = vec2(0.09, 0.32);
  #else
  vec2 glow = vec2(0.18, 1.0);
  #endif
  vec3 color = albedo * (ambient(N) * vTint.a + uSun * seen * (max(dot(N, uSunDir), 0.0) * 0.4 + glow.x + through * glow.y) * vTint.a + lampLight(vAt.xyz, N, 0.6));
  color = mix(color, vAir, vFog);
  gl_FragColor = vec4(color, clamp(a, 0.0, 1.0));
  ${outputChunk}
}`,
  });
}
