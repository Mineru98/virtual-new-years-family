import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3, type Object3D, type Texture } from 'three';
import type { Quality } from '../core/quality';
import { groundUniforms } from './ground';
import type { Land, Placement } from './land';
import { airChunk, leafChunk, light, litChunk, outputChunk, panoChunk, shadowChunk } from './light';
import { flatten, type Dresser, type Models } from './models';
import { Scatter, type LazyView, type Piece } from './scatter';

const PINES = ['pine-a', 'pine-b', 'pine-c', 'pine-young'];
const ROCKS = ['rock-a', 'rock-b', 'rock-c', 'rock-d', 'boulder'];

const pieces = (object: Object3D | null, dresser: Dresser, options: Parameters<Dresser['material']>[1]): Piece[] =>
  object ? flatten(object).map(({ kind, geometry }) => ({ geometry, material: dresser.material(kind, options) })) : [];

/** 소나무와 바위, 덤불. 가까운 것만 자세한 모델로 그린다. */
export class Woods {
  readonly group = new Group();
  private readonly scatters: Scatter[] = [];

  constructor(land: Land, models: Models, quality: Quality, far: { color: Texture; normal: Texture } | null) {
    const { dresser } = models;
    const groundAt = (x: number, z: number) => land.groundAt(x, z);
    const ofType = (list: Placement[], type: number) => list.filter((p) => p[2] === type);
    PINES.forEach((name, type) => {
      const near = pieces(models.node('nature', name), dresser, { offset: 3.4, sway: 0.16, bark: true });
      const mid = pieces(models.node('nature', `${name}-mid`), dresser, { offset: 3.4, sway: 0.16, bark: true });
      if (near.length === 0) return;
      const limit = Math.max(2, Math.round(quality.pines.near / 3));
      this.add(name, ofType(land.data.pines, type), [
        { pieces: near, reach: quality.pines.mid * 0.42, limit },
        { pieces: mid.length ? mid : near, reach: quality.pines.mid, limit: quality.tier === 2 ? 90 : 56 },
      ], groundAt, type === 3 ? { height: 3.5, radius: 1.4, sink: 0.08 } : { height: 10, radius: 3.5, sink: 0.15 });
    });
    ROCKS.forEach((name, type) => {
      const near = pieces(models.node('nature', name), dresser, { offset: name === 'boulder' ? 2.4 : 0.9 });
      if (near.length) this.add(name, ofType(land.data.rocks, type), [{ pieces: near, reach: name === 'boulder' ? 420 : 170 * quality.terrain, limit: 80 }], groundAt, { height: 2, radius: 2, sink: name === 'boulder' ? 0.6 : 0.2 });
    });
    const shrub = pieces(models.node('nature', 'shrub'), dresser, { offset: 0.8, sway: 0.03 });
    if (shrub.length) this.add('shrub', land.data.shrubs, [{ pieces: shrub, reach: 90 * quality.terrain, limit: 130 }], groundAt, { height: 1, radius: 1, sink: 0.04 });
    if (far) this.group.add(createImpostors(land, far, quality.pines.mid, (models.data('nature').impostor as ImpostorLayout | undefined) ?? standardLayout));
  }

  private add(name: string, places: Placement[], levels: ConstructorParameters<typeof Scatter>[1], heightAt: (x: number, z: number) => number, size: { height: number; radius: number; sink: number }): void {
    if (places.length === 0) return;
    const scatter = new Scatter(places, levels, heightAt, size);
    scatter.group.name = name;
    for (const child of scatter.group.children) child.renderOrder = 10;
    this.scatters.push(scatter);
    this.group.add(scatter.group);
  }

  update(view: LazyView, eye: Vector3): void {
    for (const scatter of this.scatters) scatter.update(view.frustum, eye);
  }
}

/** 아틀라스의 배치. nature.glb의 userData에 들어 있다. 세로로 나무 네 가지, 가로로 여덟 방향이고 size는 정사각형 칸의 한 변(m)이다. */
export interface ImpostorLayout {
  columns: number;
  sink: number;
  rows: { name: string; size: number }[];
}
const standardLayout: ImpostorLayout = { columns: 8, sink: 0.02, rows: PINES.map((name, i) => ({ name, size: i === 3 ? 4 : 11 })) };

/** 멀리 있는 소나무는 여덟 방향에서 미리 그린 그림으로 세운다. 모두 한 번에 그린다. */
function createImpostors(land: Land, { color, normal }: { color: Texture; normal: Texture }, from: number, { columns, sink, rows }: ImpostorLayout): Mesh {
  const { pines } = land.data;
  const at = new Float32Array(pines.length * 4);
  const kind = new Float32Array(pines.length * 2);
  pines.forEach(([x, z, type, turn, scale], i) => {
    at.set([x, land.groundAt(x, z) - 0.15 * scale, z, scale], i * 4);
    kind.set([type, turn], i * 2);
  });
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('at', new InstancedBufferAttribute(at, 4));
  geometry.setAttribute('kind', new InstancedBufferAttribute(kind, 2));
  geometry.instanceCount = pines.length;
  const sizes = PINES.map((name) => (rows.find((row) => row.name === name)?.size ?? 11).toFixed(3)).join(', ');
  const across = columns.toFixed(1);
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: { ...light, uTree: { value: color }, uTreeNormal: { value: normal }, uFrom: { value: from } },
      vertexShader: /* glsl */ `
attribute vec4 at;
attribute vec2 kind;
uniform float uFrom;
varying vec2 vUv;
varying vec3 vAir, vAxisX, vAxisZ, vAt;
varying float vFog, vSeen;
${panoChunk}
${airChunk}
uniform sampler2D uExtra;
const float SIZES[4] = float[4](${sizes});
void main() {
  vec3 toEye = cameraPosition - at.xyz;
  float dist = length(toEye.xz);
  float size = SIZES[int(kind.x + 0.5)] * at.w;
  float angle = atan(toEye.x, toEye.z);
  vec3 right = vec3(cos(angle), 0.0, -sin(angle));
  vec3 p = at.xyz + right * position.x * size + vec3(0.0, (position.y - ${sink.toFixed(3)}) * size, 0.0);
  // 가까운 나무는 자세한 모델이 대신한다.
  if (length(toEye) < uFrom - 1.5) p = vec3(0.0, -900.0, 0.0);
  float view = fract((angle - kind.y) / 6.2831853) * ${across};
  float column = mod(floor(view + 0.5), ${across});
  vUv = vec2((column + position.x + 0.5) / ${across}, (floor(kind.x + 0.5) + 1.0 - position.y) / ${rows.length.toFixed(1)});
  // 그림을 그린 방향의 좌표축을 나무의 방향으로 돌린다.
  float turned = kind.y;
  vAxisX = vec3(cos(turned), 0.0, -sin(turned));
  vAxisZ = vec3(sin(turned), 0.0, cos(turned));
  vec2 sunAt = at.xz + uSunAz * 3.4;
  float h = textureLod(uExtra, (sunAt + 512.5) / 1024.0, 0.0).r;
  float horizon = h * h * 0.42 - position.y * size * 0.022;
  vSeen = smoothstep(horizon - 0.012, horizon + 0.022, uSunAngle);
  vAt = p;
  vFog = airAmount(cameraPosition, p);
  vAir = airColor(p - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uTree, uTreeNormal;
varying vec2 vUv;
varying vec3 vAir, vAxisX, vAxisZ, vAt;
varying float vFog, vSeen;
${panoChunk}
${litChunk}
void main() {
  vec4 tree = texture2D(uTree, vUv, -0.8);
  if (tree.a < 0.45) discard;
  vec3 n = texture2D(uTreeNormal, vUv).rgb * 2.0 - 1.0;
  vec3 N = normalize(vAxisX * n.x + vec3(0.0, n.y, 0.0) + vAxisZ * n.z);
  vec3 V = normalize(cameraPosition - vAt);
  float through = pow(max(dot(-V, uSunDir), 0.0), 5.0);
  vec3 color = tree.rgb * (ambient(N) + uSun * vSeen * (max(dot(N, uSunDir) * 0.75 + 0.25, 0.0) + through * 0.8));
  gl_FragColor = vec4(mix(color, vAir, vFog), 1.0);
  ${outputChunk}
}`.trim(),
    }),
  );
  mesh.frustumCulled = false;
  mesh.name = 'pine-far';
  mesh.renderOrder = 12;
  return mesh;
}

/** 풀의 종류. [모델 이름, 차지하는 비율, 반경(m), 자라는 곳의 번호] */
const GRASSES: [string, number, number, number][] = [
  ['grass-dry', 0.62, 14, 0],
  ['silvergrass', 0.11, 46, 1],
  ['reed', 0.15, 46, 2],
  ['beachgrass', 0.12, 30, 3],
];

/** 카메라를 따라다니며 땅에 맞는 풀을 심는다. 자리는 세계 좌표에 고정되어 있어서 걸어도 미끄러지지 않는다. */
export class Grass {
  readonly group = new Group();
  private readonly materials: ShaderMaterial[] = [];

  constructor(models: Models, land: Land, count: number) {
    for (const [name, share, reach, zone] of GRASSES) {
      const object = models.node('nature', name);
      if (!object) continue;
      const [flat] = flatten(object).filter(({ kind }) => kind === 'leaf');
      if (!flat) continue;
      const number = Math.round(count * share);
      const geometry = new InstancedBufferGeometry();
      for (const key of ['position', 'normal', 'color', 'uv'] as const) geometry.setAttribute(key, flat.geometry.getAttribute(key));
      geometry.setIndex(flat.geometry.getIndex());
      const seeds = new Float32Array(number * 4);
      // 고르게 퍼지도록 R2 수열로 자리를 정한다.
      for (let i = 0; i < number; i++) seeds.set([(0.5 + i * 0.7548776662) % 1, (0.5 + i * 0.569840291) % 1, ((i * 0.61803398) % 1), ((i * 0.41421356) % 1)], i * 4);
      geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4));
      geometry.instanceCount = number;
      const material = createGrassMaterial(land, reach, zone, models.dresser);
      const mesh = new Mesh(geometry as BufferGeometry, material);
      mesh.frustumCulled = false;
      mesh.name = name;
      mesh.renderOrder = 14;
      this.materials.push(material);
      this.group.add(mesh);
    }
  }

  update(eye: Vector3, ahead: Vector3): void {
    for (const material of this.materials) {
      const reach = material.uniforms.uReach.value as number;
      material.uniforms.uCenter.value.set(eye.x + ahead.x * reach * 0.72, 0, eye.z + ahead.z * reach * 0.72);
      material.uniforms.uEye.value.copy(eye);
    }
  }
}

function createGrassMaterial(land: Land, reach: number, zone: number, dresser: Dresser): ShaderMaterial {
  const source = dresser.material('leaf', { soft: true }) as ShaderMaterial;
  return new ShaderMaterial({
    side: 2,
    alphaToCoverage: source.alphaToCoverage,
    defines: { ...source.defines, ZONE: zone },
    uniforms: { ...light, uGroundColor: groundUniforms.uGroundColor, uLeaf: source.uniforms.uLeaf, uMasks: { value: land.maskTexture }, uReach: { value: reach }, uCenter: { value: new Vector3() }, uEye: { value: new Vector3() } },
    vertexShader: /* glsl */ `
attribute vec4 color, seed;
uniform sampler2D uLand, uMasks, uExtra;
uniform highp sampler2DArray uGroundColor;
uniform vec3 uCenter, uEye;
uniform vec4 uWind;
uniform float uTime, uReach;
varying vec2 vUv;
varying vec4 vAt, vTint;
varying vec3 vN, vAir;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  float tile = uReach * 2.0;
  vec2 base = seed.xy * tile;
  vec2 xz = floor((uCenter.xz - base) / tile + 0.5) * tile + base;
  vec2 cell = floor(xz * 0.5);
  float luck = fract(seed.z + sin(dot(cell, vec2(12.99, 78.23))) * 43.7);
  vec2 uvw = (xz + 512.5) / 1024.0;
  vec4 land = textureLod(uLand, uvw, 0.0);
  vec4 extra = textureLod(uExtra, uvw, 0.0);
  vec3 masks = textureLod(uMasks, uvw, 0.0).rgb;
  float grow = extra.b < 0.52 ? extra.b * 2.0 : 0.0, marsh = smoothstep(0.52, 0.8, extra.b);
  float size = 0.0;
  #if ZONE == 0
  float tuft = 0.55 + 0.45 * sin(xz.x * 0.31 + sin(xz.y * 0.23) * 2.0) * sin(xz.y * 0.37 + 0.6);
  size = step(luck, grow * 1.5 * tuft) * (0.38 + 0.62 * seed.w * seed.w) * smoothstep(0.05, 0.4, grow);
  #elif ZONE == 1
  // 억새는 무리 지어 자란다.
  float clump = sin(xz.x * 0.083 + sin(xz.y * 0.057) * 2.0) * sin(xz.y * 0.071 + 1.7);
  size = step(luck, smoothstep(0.35, 0.8, clump) * grow * 1.3) * (0.75 + 0.5 * seed.w);
  #elif ZONE == 2
  size = step(luck, marsh) * (0.8 + 0.45 * seed.w);
  #else
  float dune = smoothstep(0.12, 0.4, masks.r) * smoothstep(0.95, 0.7, masks.r) * smoothstep(1.8, 2.6, land.z);
  size = step(luck, dune * 0.9) * (0.7 + 0.6 * seed.w);
  #endif
  if (max(abs(xz.x), abs(xz.y)) > 505.0) size = 0.0;
  float dist = distance(xz, uEye.xz);
  size *= 1.0 - smoothstep(uReach * 1.15, uReach * 1.6, dist);
  if (size < 0.02) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float turn = seed.z * 40.0;
  mat3 spin = mat3(cos(turn), 0.0, -sin(turn), 0.0, 1.0, 0.0, sin(turn), 0.0, cos(turn));
  vec3 p = spin * position * size;
  float tall = max(p.y, 0.0);
  float gust = 0.5 + 0.5 * sin(uTime * 0.9 - dot(xz, uWind.xy) * 0.16) + 0.3 * sin(uTime * 2.7 + luck * 30.0);
  p.xz += uWind.xy * tall * tall * (0.05 + 0.1 * gust) * uWind.z;
  p.xz += normalize(xz - uEye.xz + 0.001) * tall * smoothstep(1.3, 0.3, dist) * 0.5;
  vec3 world = vec3(xz.x, land.z - 0.03, xz.y) + p;
  vec3 ground = normalize(vec3(land.x, 1.0, land.y));
  vN = normalize(mix(spin * normal, ground, 0.65));
  vUv = uv;
  float h = extra.r;
  float horizon = h * h * 0.42 - tall * 0.03;
  vAt = vec4(world, smoothstep(horizon - 0.012, horizon + 0.022, uSunAngle));
  #if ZONE == 0
  // 자란 자리의 땅과 비슷한 색을 띠어야 잔디밭에서 튀지 않는다.
  vec3 soil = textureLod(uGroundColor, vec3(mat2(0.8, 0.6, -0.6, 0.8) * xz * 0.071, 1.0), 4.0).rgb;
  vec3 hue = mix(vec3(1.5, 1.42, 1.2), soil * 9.0, 0.6);
  #else
  vec3 hue = vec3(1.25);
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
  vec4 leaf = texture2D(uLeaf, vUv, -0.7);
  float a = leafEdge(leaf.a, vUv);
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
