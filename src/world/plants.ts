import { BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3, type Object3D, type Texture } from 'three';
import type { Quality } from '../core/quality';
import type { Land, Placement } from './land';
import { airChunk, light, litChunk, outputChunk, panoChunk } from './light';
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
      const far = pieces(models.node('far', name), dresser, { offset: name === 'boulder' ? 2.4 : 0.9 });
      const reach = name === 'boulder' ? 420 : 170 * quality.terrain;
      if (near.length) this.add(name, ofType(land.data.rocks, type), far.length ? [{ pieces: near, reach: 40 * quality.terrain, limit: 40 }, { pieces: far, reach, limit: 80 }] : [{ pieces: near, reach, limit: 80 }], groundAt, { height: 2, radius: 2, sink: name === 'boulder' ? 0.6 : 0.2 });
    });
    const shrub = pieces(models.node('nature', 'shrub'), dresser, { offset: 0.8, sway: 0.03 });
    if (shrub.length) this.add('shrub', land.data.shrubs, [{ pieces: shrub, reach: 90 * quality.terrain, limit: 130 }], groundAt, { height: 1, radius: 1, sink: 0.04 });
    const { walls, plants } = land.data;
    const planted = (name: string, list: Placement[], reach: [number, number], limit: [number, number], size: { height: number; radius: number; sink: number }, options: Parameters<Dresser['material']>[1]) => {
      const [near, wide] = [name, `${name}-far`].map((node) => pieces(models.node('jeju', node), dresser, options));
      if (near.length) this.add(name, list, [{ pieces: near, reach: reach[0] * quality.terrain, limit: limit[0] }, { pieces: wide, reach: reach[1] * quality.terrain, limit: limit[1] }], groundAt, size);
    };
    ['batdam-a', 'batdam-b'].forEach((name, type) => planted(name, ofType(walls ?? [], type), [34, 230], [32, 460], { height: 1, radius: 1.1, sink: 0.12 }, { offset: 1.2 }));
    if (plants) {
      planted('tangerine', plants.tangerine, [28, 160], [20, 170], { height: 2.2, radius: 1.2, sink: 0.06 }, { offset: 1.6, sway: 0.02 });
      planted('camellia', plants.camellia, [26, 160], [7, 40], { height: 3, radius: 1.4, sink: 0.06 }, { offset: 1.8, sway: 0.03 });
      planted('palm', plants.palm, [46, 420], [8, 40], { height: 9, radius: 2.4, sink: 0.12 }, { offset: 3, sway: 0.1 });
    }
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
