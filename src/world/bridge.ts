import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3, type Object3D } from 'three';
import { REFLECT_LAYER } from '../core/engine';
import type { Quality } from '../core/quality';
import { BridgeLights, createHaze, LED, ledChunk, pixelScale } from './bridge-lights';
import { BridgeLines } from './bridge-lines';
import { bridgePath, cableHeight, CABLE_X, MODULE, type BridgePath } from './bridge-path';
import type { LandData } from './land';
import type { Bridge } from './layout';
import { light, outputChunk } from './light';
import { kitMaterial } from './materials';
import { Builder, flatten, type Models } from './models';

/** 가까운 불빛 몇 개를 고를 때 쓰는 가로등. structures.ts의 등과 같은 모양이다. */
export interface BridgeLamp {
  at: Vector3;
  color: [number, number, number];
  power: number;
  radius: number;
}

export interface BridgeView {
  group: Group;
  /** 다리 위 가로등. 가까운 불빛을 고를 때 쓴다. 바닥에 고인 빛은 다리가 직접 그린다. */
  lamps: BridgeLamp[];
  update(eye: Vector3, time: number): void;
}

const UP = new Vector3(0, 1, 0);
/** 케이블의 반지름 */
const CABLE = 0.28;
/** 상판을 자세히 그리는 거리(m)와 주탑을 자세히 그리는 거리. 화질 단계마다 다르다. */
const DECK_REACH = [44, 62, 84];
const TOWER_REACH = [90, 150, 230];
/** 케이블 밴드와 가로등처럼 작은 것을 그리는 거리 */
const SMALL_REACH = [55, 80, 110];

type Wash = 'deck' | 'tower' | 'cable';

/** 밤에 다리의 면을 씻는 빛. at은 월드 좌표, local은 토막 안의 좌표(m)이다. */
const washes: Record<Wash, string> = {
  deck: /* glsl */ `
  float outward = sign(local.x) * localN.x, under = -0.12 - local.y;
  // 옆 보의 코 아래에 숨은 불빛이 트러스의 바깥면을 타고 내려간다.
  float edge = smoothstep(0.0, 0.2, under) * exp(-max(under, 0.0) * 0.42) * (0.12 + 0.88 * max(outward, 0.0)) * (0.66 + 0.34 * cos(local.z * 2.1854));
  sum += led * edge * 3.4;
  // 아래층은 천장의 등이 희고 따뜻하게 비춘다.
  float inside = step(local.y, -0.6) * (1.0 - smoothstep(5.3, 5.72, abs(local.x)));
  sum += vec3(1.0, 0.7, 0.42) * inside * (0.12 + 0.6 * max(localN.y, 0.0) + 0.55 * max(-outward, 0.0) + 0.2 * max(-localN.y, 0.0)) * (0.6 + 0.4 * cos(local.z * 1.0927)) * mix(1.0, 0.6, uShow);
  // 손스침 아래의 띠 조명이 산책길을 비춘다.
  sum += led * smoothstep(3.6, 5.1, abs(local.x)) * smoothstep(-0.1, 0.0, local.y) * (0.025 + 0.09 * max(localN.y, 0.0));`,
  tower: /* glsl */ `
  float tower = (1.0 - smoothstep(6.0, 9.0, abs(abs(at.z) - TOWER))), h = at.y;
  // 바깥면이 가장 밝고 안쪽 면은 어둡다. 그래서 밤에도 기둥의 모서리가 또렷하다.
  float outer = sign(at.x - MIDDLE) * N.x;
  float wall = 0.42 + 0.5 * max(outer, 0.0) + 0.26 * abs(N.z) - 0.22 * max(-outer, 0.0) + 0.3 * max(-N.y, 0.0) - 0.4 * max(N.y, 0.0);
  // 교각에서 위로, 상판에서 위로, 꼭대기의 새들 아래. 세 곳에서 비추고 그 사이는 어둠에 잠긴다.
  float up = 1.0 * exp(-max(h - 3.5, 0.0) * 0.21) * step(h, 24.0) + 1.45 * smoothstep(18.5, 22.0, h) * exp(-max(h - 22.0, 0.0) * 0.118) + 0.9 * exp(-abs(h - 59.0) * 0.16);
  // 가로보는 아래쪽 모서리에 숨은 등이 비춘다.
  up += step(abs(at.x - MIDDLE), 5.4) * (0.8 * exp(-abs(h - 33.2) * 0.62) + 0.8 * exp(-abs(h - 55.0) * 0.62));
  vec3 tint = mix(led, vec3(dot(led, vec3(0.3, 0.4, 0.3)) * 0.6 + 0.35) * vec3(0.92, 0.97, 1.08), 0.42);
  sum += tint * tower * wall * (0.05 + up) * step(3.0, h);
  // 앵커리지와 교각은 물가에서 은은하게
  sum += tint * (1.0 - tower) * wall * exp(-max(h - 2.0, 0.0) * 0.15) * 0.75 * step(0.6, h);`,
  cable: /* glsl */ `
  float dots = 0.5 + 0.5 * cos(at.z * 3.2782);
  sum += led * mix(0.07 + 0.13 * dots * dots, 0.42, smoothstep(20.0, 90.0, distance(at, cameraPosition)));`,
};

/** 가까이에서 보이는 재질의 결. 콘크리트의 얼룩은 큰 면에서 지저분해 보이므로 옅게 한다. */
const details: Record<Wash, string> = {
  deck: /* glsl */ `
  if (id == 10) {
    albedo = mix(vAlbedo.rgb, albedo, 0.5);
    // 산책길의 판석 줄눈
    float cut = min(abs(fract(vObj.z / 1.4375) - 0.5) * 1.4375, abs(abs(vObj.x) - 4.33) + step(vObjN.y, 0.8) * 9.0);
    float paved = step(3.74, abs(vObj.x)) * step(0.8, vObjN.y) * step(-1.0, vObj.y) * (1.0 - smoothstep(12.0, 34.0, dist));
    albedo *= 1.0 - 0.42 * paved * (1.0 - smoothstep(0.006, 0.016, cut));
  }`,
  tower: /* glsl */ `
  if (id == 10) albedo = mix(vAlbedo.rgb, albedo, 0.42);
  // 강판을 이어 붙인 자리와 판마다 조금씩 다른 칠
  if (id == 12 && vAt.y > 4.0) {
    float course = vAt.y / 3.9, seam = abs(fract(course) - 0.5) * 3.9;
    float plate = fract(sin(dot(vec2(floor(course + 0.5), step(0.0, vAt.x - MIDDLE)), vec2(12.99, 78.23))) * 43758.5);
    albedo *= (0.965 + 0.05 * plate) * (1.0 - 0.3 * (1.0 - smoothstep(0.012, 0.035, 1.95 - seam)) * (1.0 - smoothstep(25.0, 75.0, dist)));
  }`,
  cable: '',
};

/** kit 재질에 다리의 밤 조명을 더한다. 스스로 빛나는 면은 금속성이 1이면 무늬를 타는 LED, 아니면 제 색으로 빛난다. */
function bridgeMaterial(wash: Wash, shadows: boolean, plan: Bridge): ShaderMaterial {
  const material = kitMaterial('kit', { shadows });
  material.name = `bridge-${wash}`;
  const anchor = '  color += vAlbedo.rgb * emit * 2.4;\n';
  if (!material.fragmentShader.includes(anchor)) console.warn('kit 셰이더가 바뀌어서 다리에 조명을 더하지 못했습니다');
  const declare = ['float uTime', 'float uShow', 'float uGala'].filter((line) => !new RegExp(`uniform[^;]*\\b${line.split(' ')[1]}\\b`).test(material.fragmentShader));
  material.fragmentShader = `${declare.map((line) => `uniform ${line};`).join('\n')}
${material.fragmentShader
  .replace('void main() {', `${ledChunk}
vec3 bridgeWash(vec3 at, vec3 N, vec3 local, vec3 localN, vec3 led) {
  vec3 sum = vec3(0.0);
  ${washes[wash].replaceAll('TOWER', plan.towers[1].toFixed(1)).replaceAll('MIDDLE', plan.x.toFixed(1))}
  return sum;
}
void main() {`)
  .replace('  if (id == 8) albedo *= 0.07;\n', `${details[wash].replaceAll('MIDDLE', plan.x.toFixed(1))}\n  if (id == 8) albedo *= 0.07;\n`)
  .replace(anchor, `
  vec3 led = ledColor(vAt.z, uTime, uShow, uGala);
  float ledOn = ledPower(uNight, uShow, uGala);
  if (ledOn > 0.0) color += albedo * ao * bridgeWash(vAt.xyz, N, vObj, vObjN, led) * ledOn;
  bool coloured = vSurf.y > 0.9;
  color += coloured ? led * emit * ledOn * (1.5 + 0.7 * sin(vAt.y * 0.22 - uTime * 0.8)) : vAlbedo.rgb * vAlbedo.a * smoothstep(0.2, 0.85, uNight) * 3.4;
`)}`;
  if (wash === 'cable') {
    // 멀리서도 케이블이 끊기지 않게 한 화소보다 조금 굵게 그린다.
    material.uniforms = { ...material.uniforms, uScale: { value: 600 } };
    material.vertexShader = `uniform float uScale;\n${material.vertexShader.replace('  vAt = vec4(world.xyz, 1.0);\n', `  world.xyz += N * max(0.0, distance(cameraPosition, world.xyz) / uScale * 0.72 - ${CABLE});\n  vAt = vec4(world.xyz, 1.0);\n`)}`;
  }
  return material;
}

/** bridge.glb의 부품 하나를 제 원점에 놓인 geometry로 꺼낸다. */
function piece(models: Models, name: string): BufferGeometry | null {
  const holder = models.node('bridge', name);
  if (!holder) return null;
  const node = holder.children[0] as Object3D;
  if (!(node as Mesh).isMesh) node.position.set(0, 0, 0);
  return flatten(holder)[0]?.geometry ?? null;
}

/** 가까운 것은 자세히, 먼 것은 가볍게 그리는 같은 모양의 여러 개. 물에 비친 모습은 언제나 가벼운 쪽을 모두 그린다. */
class Detailed {
  readonly near: InstancedMesh;
  readonly far: InstancedMesh;
  private readonly centers: Vector3[];
  private readonly state: boolean[];
  private distant: number;

  constructor(near: BufferGeometry, far: BufferGeometry, material: ShaderMaterial, private readonly places: readonly Matrix4[], private readonly reach: number, center: Vector3) {
    this.near = new InstancedMesh(near, material, places.length);
    this.far = new InstancedMesh(far, material, places.length);
    this.centers = places.map((place) => center.clone().applyMatrix4(place));
    this.state = places.map(() => false);
    this.distant = places.length;
    for (const mesh of [this.near, this.far]) {
      places.forEach((place, i) => mesh.setMatrixAt(i, place));
      mesh.computeBoundingSphere();
      mesh.renderOrder = 4;
    }
    this.near.count = 0;
    this.near.visible = false;
    this.far.layers.enable(REFLECT_LAYER);
    // 가까이 있는 것은 목록의 뒤쪽에 두고, 화면을 그릴 때만 뺀다.
    this.far.onBeforeRender = (_renderer, _scene, camera) => {
      this.far.count = camera.layers.isEnabled(0) ? this.distant : places.length;
    };
  }

  update(eye: Vector3): void {
    let changed = false;
    for (let i = 0; i < this.centers.length; i++) {
      // 경계에서 깜박이지 않도록 바꾼 뒤에는 조금 더 멀어져야 돌아간다.
      const close = this.centers[i].distanceTo(eye) < this.reach * (this.state[i] ? 1.06 : 1);
      if (close !== this.state[i]) changed = this.state[i] = close, changed = true;
    }
    if (!changed) return;
    let near = 0;
    let far = 0;
    const last = this.places.length;
    this.places.forEach((place, i) => {
      if (this.state[i]) {
        this.near.setMatrixAt(near++, place);
        this.far.setMatrixAt(last - near, place);
      } else this.far.setMatrixAt(far++, place);
    });
    this.distant = far;
    this.near.count = near;
    this.near.visible = near > 0;
    this.near.instanceMatrix.needsUpdate = true;
    this.far.instanceMatrix.needsUpdate = true;
  }
}

/** 북쪽에서 남쪽으로 늘어선 작은 것들을 하나로 합치고, 가까운 구간만 그린다. */
class Strip {
  readonly mesh: Mesh;
  private readonly ends: { z: number; from: number; to: number }[] = [];

  constructor(items: { geometry: BufferGeometry; matrix: Matrix4 }[], material: ShaderMaterial, private readonly reach: number) {
    const z = ({ matrix }: { matrix: Matrix4 }) => matrix.elements[14];
    const sorted = [...items].sort((a, b) => z(a) - z(b));
    const builder = new Builder();
    let at = 0;
    for (const item of sorted) {
      builder.add(item.geometry, item.matrix);
      const count = item.geometry.getIndex()?.count ?? item.geometry.getAttribute('position').count;
      this.ends.push({ z: z(item), from: at, to: at + count });
      at += count;
    }
    this.mesh = new Mesh(builder.build(), material);
    this.mesh.renderOrder = 4;
  }

  update(eye: Vector3, x: number): void {
    const across = Math.abs(eye.x - x);
    const reach = across < this.reach ? Math.sqrt(this.reach ** 2 - across ** 2) : 0;
    let from = Infinity;
    let to = 0;
    if (reach > 0) {
      for (const end of this.ends) {
        if (Math.abs(end.z - eye.z) > reach) continue;
        from = Math.min(from, end.from);
        to = Math.max(to, end.to);
      }
    }
    this.mesh.visible = to > from;
    if (this.mesh.visible) this.mesh.geometry.setDrawRange(from, to - from);
  }
}

/** 앵커리지에서 두 주탑을 넘어 반대쪽 앵커리지까지 가는 주케이블 두 줄 */
function cableGeometry(plan: Bridge, height: (z: number) => number, sides: number): BufferGeometry {
  const stops: number[] = [];
  const end = plan.anchors[1] - 6;
  for (let z = 0; z < end; z += Math.abs(z - plan.towers[1]) < 3.4 ? 0.85 : Math.abs(z - plan.towers[1]) < 8 ? 2 : MODULE / 2) stops.push(z);
  stops.push(end);
  const line = [...stops.slice(1).map((z) => -z).reverse(), ...stops];
  const rings = line.length;
  const count = rings * sides * 2;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const index: number[] = [];
  let v = 0;
  for (const side of [-1, 1]) {
    const x = plan.x + side * CABLE_X;
    line.forEach((z, r) => {
      const y = height(z);
      const slope = (height(z + 0.2) - height(z - 0.2)) / 0.4;
      const l = Math.hypot(1, slope);
      for (let k = 0; k < sides; k++, v++) {
        const a = (k / sides) * Math.PI * 2;
        const n = [Math.cos(a), Math.sin(a) / l, (-Math.sin(a) * slope) / l];
        position.set([x + n[0] * CABLE, y + n[1] * CABLE, z + n[2] * CABLE], v * 3);
        normal.set(n, v * 3);
        if (r === rings - 1) continue;
        const next = k === sides - 1 ? v - k : v + 1;
        index.push(v, next, v + sides, next, next + sides, v + sides);
      }
    });
  }
  const fill = (...values: number[]) => new BufferAttribute(Uint8Array.from({ length: count * 4 }, (_, i) => values[i % 4]), 4, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('color', fill(222, 226, 229, 255));
  geometry.setAttribute('_surf', fill(118, 20, 0, 12));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** 가로등 아래에 고인 빛 */
function createPools(spots: readonly Matrix4[]): InstancedMesh {
  const mesh = new InstancedMesh(
    new CircleGeometry(1, 20).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      name: 'bridge-pools',
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      uniforms: { uNight: light.uNight, uShow: light.uShow },
      vertexShader: /* glsl */ `
varying vec2 vSpot;
varying float vFade;
void main() {
  vSpot = position.xz;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  // 가까이에서는 진짜 불빛이 바닥의 결까지 비춘다.
  vFade = 0.35 + 0.65 * smoothstep(9.0, 30.0, distance(world.xyz, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
uniform float uNight, uShow;
varying vec2 vSpot;
varying float vFade;
void main() {
  float d = length(vSpot), a = max(1.0 - d, 0.0) * max(1.0 - d * d, 0.0);
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.3) * a * 0.15 * smoothstep(0.2, 0.85, uNight) * vFade * mix(1.0, 0.7, uShow), 1.0);
  ${outputChunk}
}`,
    }),
    spots.length,
  );
  spots.forEach((spot, i) => mesh.setMatrixAt(i, spot));
  mesh.computeBoundingSphere();
  mesh.name = 'bridge-pools';
  mesh.renderOrder = 58;
  return mesh;
}

/** 다리 하나를 이루는 자리들 */
interface Places {
  path: BridgePath;
  /** 행어가 걸리는 이음매 */
  hangers: { x: number; deck: Vector3; top: number; s: number }[];
  /** 가로등. side가 1이면 동쪽에 선다. */
  posts: { matrix: Matrix4; side: number; s: number }[];
}

const lampAt = new Vector3(2.45, 7.62, 0);

function layOut(path: BridgePath, plan: Bridge, height: (z: number) => number): Places {
  const hangers: Places['hangers'] = [];
  for (const joint of path.joints) {
    const z = Math.abs(joint.at.z);
    if (!joint.hung || z > plan.anchors[1] - 1 || Math.abs(z - plan.towers[1]) < 1) continue;
    for (const side of [-1, 1]) hangers.push({ x: side * CABLE_X, deck: joint.at, top: height(joint.at.z), s: joint.s });
  }
  const flip = new Matrix4().makeRotationY(Math.PI);
  const posts = path.modules.flatMap((matrix, i) => {
    if (i % 2) return [];
    const side = i % 4 ? -1 : 1;
    return [{ matrix: side > 0 ? matrix.clone() : matrix.clone().multiply(flip), side, s: (path.joints[i].s + path.joints[i + 1].s) / 2 }];
  });
  return { path, hangers, posts };
}

function gatherLines({ path, hangers, posts }: Places, plan: Bridge, height: (z: number) => number, reach: { deck: number; small: number }): BridgeLines {
  const lines = new BridgeLines();
  const a = new Vector3();
  const b = new Vector3();
  for (const { x, deck, top } of hangers) {
    for (const dz of [-0.16, 0.16]) lines.add(a.set(deck.x + x, deck.y + 0.3, deck.z + dz), b.set(deck.x + x, top - 0.1, deck.z + dz), 0.045, 0.09);
  }
  // 점검하는 사람이 붙잡는 줄. 케이블 위를 나란히 따라간다.
  const step = MODULE / 2;
  for (const side of [-1, 1]) {
    for (let z = -plan.anchors[1] + step * 2; z < plan.anchors[1] - step * 2; z += step) {
      if (Math.abs(Math.abs(z + step / 2) - plan.towers[1]) < step * 0.6) continue;
      for (const dx of [-0.34, 0.34]) lines.add(a.set(plan.x + side * CABLE_X + dx, height(z) + 0.95, z), b.set(plan.x + side * CABLE_X + dx, height(z + step) + 0.95, z + step), 0.014, 0.04);
    }
  }
  // 멀리서 보는 난간. 가까이에서는 모델로 바뀐다.
  path.modules.forEach((matrix) => {
    const put = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, radius: number) => lines.add(a.set(x0, y0, z0).applyMatrix4(matrix), b.set(x1, y1, z1).applyMatrix4(matrix), radius, 0.05, reach.deck);
    for (const side of [-1, 1]) {
      put(side * 5.05, 1.16, -MODULE / 2, side * 5.05, 1.16, MODULE / 2, 0.05);
      put(side * 5.1, 0.64, -MODULE / 2, side * 5.1, 0.64, MODULE / 2, 0.06);
      for (let k = 0; k < 6; k++) put(side * 5.14, 0.16, (k - 2.5) * (MODULE / 6), side * 5.05, 1.14, (k - 2.5) * (MODULE / 6), 0.045);
    }
  });
  for (const { matrix } of posts) {
    const put = (x0: number, y0: number, x1: number, y1: number, radius: number) => lines.add(a.set(x0, y0, 0).applyMatrix4(matrix), b.set(x1, y1, 0).applyMatrix4(matrix), radius, 0.02, reach.small);
    put(5.18, 0.2, 5.12, 4.9, 0.062);
    put(5.12, 4.9, 4.5, 6.95, 0.06);
    put(4.5, 6.95, 2.1, 7.72, 0.07);
  }
  return lines;
}

function gatherLights({ path, hangers, posts }: Places, plan: Bridge, height: (z: number) => number): BridgeLights {
  const lights = new BridgeLights();
  const p = new Vector3();
  const gap = MODULE / 6;
  const end = plan.anchors[1] - 9;
  for (const side of [-1, 1]) {
    for (let z = -end + ((end * 2) % gap) / 2; z <= end; z += gap) lights.add(LED.cable, p.set(plan.x + side * (CABLE_X + 0.1), height(z) + (Math.abs(Math.abs(z) - plan.towers[1]) < 1.8 ? 1.5 : 0.3), z), z);
  }
  for (const { x, deck, top, s } of hangers) {
    const length = top - deck.y - 1.6;
    const count = Math.floor(length / 2.3);
    for (let i = 1; i <= count; i++) lights.add(LED.hanger, p.set(deck.x + x, deck.y + 0.6 + (length * i) / (count + 1), deck.z), s, i / (count + 1));
  }
  path.modules.forEach((matrix, i) => {
    const { s } = path.joints[i];
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) lights.add(LED.edge, p.set(side * 5.45, -0.06, (k - 2.5) * gap).applyMatrix4(matrix), s + (k + 0.5) * gap);
  });
  for (const z of plan.towers) {
    for (const side of [-1, 1]) {
      for (const across of [-1, 1]) {
        // 기둥 바깥 모서리를 따라 꼭대기까지
        for (let y = 24; y < 59; y += 1.95) {
          const t = (y - 20) / 39.6;
          const c = 7.74 - 1.44 * t - 0.42 * t * (1 - t);
          const half = 1.36 - 0.3 * t - 0.03 * t * (1 - t);
          const deep = 2.1 - 0.58 * t - 0.3 * t * (1 - t);
          lights.add(LED.tower, p.set(plan.x + side * (c + half), y, z + across * deep), z + across * deep, (y - 20) / 40);
        }
      }
      lights.add(LED.beacon, p.set(plan.x + side * CABLE_X, plan.towerTop + 0.25, z), z * 0.02);
    }
    for (const [y, half, deep] of [[33.35, 3, 1.1], [55.15, 2.2, 0.95]] as const) {
      for (const across of [-1, 1]) for (let x = -half; x <= half + 0.01; x += half / 3) lights.add(LED.tower, p.set(plan.x + x, y, z + across * deep), z, (y - 20) / 40);
    }
  }
  for (const { matrix, s } of posts) lights.add(LED.lamp, p.copy(lampAt).applyMatrix4(matrix), s);
  // 다리 입구의 기둥 위
  for (const i of [0, path.joints.length - 1]) {
    const matrix = path.modules[Math.min(i, path.modules.length - 1)];
    for (const side of [-1, 1]) lights.add(LED.lamp, p.set(side * 5.62, 2.15, (i ? 1 : -1) * (MODULE / 2 + 0.35)).applyMatrix4(matrix), path.joints[i].s);
  }
  // 아래층을 오가는 차의 불빛. 앵커리지의 벽 뒤에서 나타나고 사라진다.
  const middle = height(0) - plan.cableGap;
  for (let i = 0; i < 44; i++) {
    const lane = i % 2;
    const spread = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    lights.add(LED.traffic, p.set(plan.x + (lane ? -1 : 1) * (1.4 + 1.6 * (Math.floor(i / 2) % 2)), middle - 3.5, 0), (i / 44) * 400 + spread * 9, lane + 0.98 * spread);
  }
  return lights;
}

function gatherHaze({ path }: Places, plan: Bridge, height: (z: number) => number): Mesh {
  const cable: [number, number, number, number][] = [];
  const end = plan.anchors[1] - 8;
  const middle = height(0) - plan.cableGap;
  // 케이블이 상판에 가까운 가운데에서는 두 빛무리가 겹치므로 옅게 한다.
  for (let i = 0; i <= 68; i++) {
    const z = -end + (end * 2 * i) / 68;
    cable.push([plan.x, height(z), z, 0.15 * Math.min(1, 0.4 + (height(z) - middle) / 40)]);
  }
  const deck = path.joints.map(({ at }): [number, number, number, number] => [at.x, at.y - 1.6, at.z, 0.12]);
  return createHaze([{ points: cable, reach: 15 }, { points: deck, reach: 13 }]);
}

/** 광안대교를 닮은 현수교. 밤에는 케이블과 주탑의 불빛이 천천히 색을 바꾼다. */
export function createBridge(quality: Quality, road: LandData['road'], models: Models, plan: Bridge): BridgeView {
  const group = new Group();
  group.name = 'bridge';
  const path = bridgePath(road, plan);
  const center = path.joints.reduce((best, joint) => (Math.abs(joint.at.z) < Math.abs(best.at.z) ? joint : best));
  const height = (z: number) => cableHeight(z, plan, center.at.y);
  const places = layOut(path, plan, height);
  const shadows = quality.shadow > 0;
  const steel = bridgeMaterial('tower', shadows, plan);
  const deck = bridgeMaterial('deck', shadows, plan);
  const reach = { deck: DECK_REACH[quality.tier], tower: TOWER_REACH[quality.tier], small: SMALL_REACH[quality.tier] };

  const detailed: Detailed[] = [];
  const addDetailed = (name: string, material: ShaderMaterial, at: readonly Matrix4[], distance: number, middle: Vector3) => {
    const near = piece(models, name);
    const far = piece(models, `${name}-far`);
    if (!near || !far) return;
    const item = new Detailed(near, far, material, at, distance, middle);
    item.near.name = name;
    item.far.name = `${name}-far`;
    detailed.push(item);
    group.add(item.near, item.far);
  };
  addDetailed('deck', deck, path.modules, reach.deck, new Vector3());
  addDetailed('tower', steel, plan.towers.map((z) => new Matrix4().makeTranslation(plan.x, 0, z)), reach.tower, new Vector3(0, 24, 0));

  // 앵커리지와 접속교 교각, 교대는 하나로 합쳐서 그린다.
  const base = new Builder();
  const add = (name: string, matrix: Matrix4) => {
    const geometry = piece(models, name);
    if (geometry) base.add(geometry, matrix);
    return geometry !== null;
  };
  const turned = new Matrix4().makeRotationY(Math.PI);
  let solid = false;
  for (const z of plan.anchors) {
    const place = new Matrix4().makeTranslation(plan.x, 0, z);
    solid = add('anchor', z > 0 ? place.multiply(turned) : place) || solid;
  }
  path.joints.forEach((joint, i) => {
    if (joint.hung) return;
    const last = i === 0 || i === path.joints.length - 1;
    const beside = path.modules[Math.min(i, path.modules.length - 1)];
    const place = new Matrix4().extractRotation(beside);
    if (last) add('abutment', (i === 0 ? place.multiply(turned) : place).setPosition(joint.at));
    else {
      const fromAnchor = i < path.joints.length / 2 ? path.joints.findIndex((other) => other.hung) - i : i - path.joints.map((other) => other.hung).lastIndexOf(true);
      if (fromAnchor % 3 === 0) add('pier', new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(UP, Math.atan2(beside.elements[8], beside.elements[10]))).setPosition(joint.at.x, joint.at.y - 19.8, joint.at.z));
    }
  });
  if (solid) {
    const mesh = new Mesh(base.build(), steel);
    mesh.name = 'bridge-base';
    mesh.renderOrder = 4;
    mesh.layers.enable(REFLECT_LAYER);
    group.add(mesh);
  }

  const cableMaterial = bridgeMaterial('cable', shadows, plan);
  const cables = new Mesh(cableGeometry(plan, height, quality.tier === 0 ? 7 : 10), cableMaterial);
  cables.name = 'bridge-cables';
  cables.renderOrder = 4;
  cables.layers.enable(REFLECT_LAYER);
  cables.onBeforeRender = (renderer, _scene, camera) => {
    cableMaterial.uniforms.uScale.value = pixelScale(renderer, camera);
  };
  group.add(cables);

  const small: { geometry: BufferGeometry; matrix: Matrix4 }[] = [];
  const band = piece(models, 'band');
  const foot = piece(models, 'foot');
  const post = piece(models, 'lamp');
  for (const { x, deck: at, top } of places.hangers) {
    const slope = (height(at.z + 0.3) - height(at.z - 0.3)) / 0.6;
    if (band) small.push({ geometry: band, matrix: new Matrix4().makeRotationX(-Math.atan(slope)).setPosition(at.x + x, top, at.z) });
    if (foot) small.push({ geometry: foot, matrix: (x > 0 ? new Matrix4() : turned.clone()).setPosition(at) });
  }
  if (post) for (const { matrix } of places.posts) small.push({ geometry: post, matrix });
  const strip = small.length ? new Strip(small, steel, reach.small) : null;
  if (strip) {
    strip.mesh.name = 'bridge-small';
    group.add(strip.mesh);
  }

  const lines = gatherLines(places, plan, height, reach).build();
  const lights = gatherLights(places, plan, height).build();
  lights.layers.enable(REFLECT_LAYER);
  const pools = createPools(places.posts.map(({ matrix }) => matrix.clone().multiply(new Matrix4().makeScale(8, 1, 10.5).setPosition(1.2, 0.075, 0))));
  group.add(lines, gatherHaze(places, plan, height), lights, pools);

  const lamps = places.posts.map(({ matrix }): BridgeLamp => ({ at: lampAt.clone().applyMatrix4(matrix), color: [1, 0.66, 0.36], power: 9, radius: 17 }));
  const seen = new Vector3(Infinity, 0, 0);
  return {
    group,
    lamps,
    update(eye) {
      if (seen.distanceToSquared(eye) < 2) return;
      seen.copy(eye);
      for (const item of detailed) item.update(eye);
      strip?.update(eye, plan.x);
    },
  };
}
