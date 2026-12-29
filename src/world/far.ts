import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, Points, ShaderMaterial, Sphere, Vector3 } from 'three';
import type { Land } from './land';
import { currentMap } from './map-choice';
import { airChunk, light, litChunk, outputChunk, panoChunk } from './light';

const hash = (x: number, z: number): number => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (x: number, z: number): number => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const u = (x - ix) ** 2 * (3 - 2 * (x - ix));
  const v = (z - iz) ** 2 * (3 - 2 * (z - iz));
  return (hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u) * (1 - v) + (hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u) * v;
};
const ridge = (x: number, z: number): number => {
  let sum = 0;
  let amount = 0.5;
  for (let i = 0; i < 6; i++) {
    sum += (1 - Math.abs(noise(x, z) * 2 - 1)) ** 2 * amount;
    [x, z] = [(x * 0.8 - z * 0.6) * 2.03 + 11.3, (x * 0.6 + z * 0.8) * 2.03 + 4.7];
    amount *= 0.5;
  }
  return sum;
};
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 지도 바깥의 땅. 각도는 +x에서 +z 쪽으로 돌고, 바다만 있는 방향은 빼고 만든다. */
interface Outland {
  from: number;
  to: number;
  /** 해안선에서 육지 쪽으로 들어온 거리(m). 바다이면 음수이다. */
  inland(x: number, z: number): number;
  height(x: number, z: number, inland: number): number;
  /** 수평선에 떠 있는 배의 불빛. [방위각(도), 거리(m), 밝기, 색조] */
  boats: readonly [number, number, number, number][];
  /** 멀리 지나가는 배. [방위각(도), 거리(m), 길이(m), 뱃머리의 방향(도), 종류(0 컨테이너선, 1 화물선, 2 여객선)] */
  ships: readonly [number, number, number, number, 0 | 1 | 2][];
}

/** 오래 깎인 산이라 능선이 둥글다. */
const rounded = (x: number, z: number): number => noise(x / 760 + 5, z / 760) * 0.55 + noise(x / 330, z / 330 + 9) * 0.28 + noise(x / 140 + 3, z / 140) * 0.12;

/** 동해: 곶이 겹겹이 바다로 뻗고, 뒤에는 백두대간이 있다. */
const eastSea: Outland = {
  from: Math.PI * 0.36,
  to: Math.PI * 1.64,
  inland(x, z) {
    const far = Math.max(0, Math.abs(z) - 512);
    const reach = z < 0 ? 520 * smooth(500, 2600, far) + 420 * smooth(2900, 5200, far) : 260 * smooth(700, 2300, far) + 700 * smooth(2800, 5600, far);
    return 118 + (noise(z / 420, 3.1) - 0.5) * 420 * smooth(0, 500, far) + (noise(z / 1500, 9.7) - 0.45) * 900 * smooth(400, 2500, far) + reach - x;
  },
  height(x, z, inland) {
    const rise = smooth(0, 260, inland) * 46 + smooth(200, 1500, inland) * 150 + smooth(1200, 4200, inland) * 330;
    return rise * (0.12 + 0.85 * rounded(x, z) + 0.55 * ridge(x / 1300 + 5, z / 1300)) + smooth(-30, 60, inland) * 22 * ridge(x / 160, z / 160) - 8;
  },
  boats: [[-34, 3100, 1, 0], [-31.6, 3500, 0.7, 0.2], [-19, 4200, 0.55, 0], [-9, 3700, 0.9, 0.1], [2.5, 4700, 0.5, 0.35], [33, 4300, 0.8, 0], [35.2, 3900, 0.45, 0.4], [47, 3300, 0.95, 0.05], [58, 4600, 0.5, 0.2]],
  ships: [[-23, 3900, 150, 62, 1], [41, 4400, 210, 118, 0]],
};

/** [x, z] 사이를 직선으로 이은 해안선 */
const line = (points: readonly (readonly [number, number])[]) => (x: number): number => {
  let i = 0;
  while (i < points.length - 2 && points[i + 1][0] < x) i++;
  const [ax, az] = points[i];
  const [bx, bz] = points[i + 1];
  return az + ((bz - az) * (x - ax)) / (bx - ax);
};
/** 북쪽 해안: 동백섬을 지나 해운대, 달맞이 언덕까지 */
const northShore = line([[512, -372], [640, -404], [745, -452], [830, -560], [1050, -700], [1500, -860], [1950, -960], [2300, -1130], [2560, -1420], [2900, -2300], [6000, -5600], [9000, -9000]]);
/** 남쪽 해안: 이기대의 절벽에서 신선대까지 */
const southShore = line([[512, 372], [620, 396], [740, 470], [860, 610], [960, 820], [1010, 1150], [1100, 1700], [1700, 2900], [3000, 4600], [9000, 9500]]);

/** 솟은 산 [x, z, 높이, 넓이]: 금련산과 황령산, 배산, 장산, 달맞이 언덕, 이기대의 장자산 */
const peaks: readonly [number, number, number, number][] = [
  [-900, -160, 270, 720], [-1650, 260, 330, 980], [-640, 640, 140, 520], [-1300, -1600, 200, 700], [-2800, -900, 380, 1700],
  [1000, -2700, 470, 1250], [2050, -1560, 150, 520], [735, -520, 34, 120], [620, 660, 130, 400], [820, 1000, 140, 420], [-900, 2100, 220, 1100], [-3000, 2400, 300, 1900],
];

/** 부산: 도시가 앉은 낮은 땅 사이로 산이 솟아 있고, 남북의 곶이 만을 감싼다. */
const busan: Outland = {
  from: Math.PI * 0.14,
  to: Math.PI * 1.88,
  inland(x, z) {
    const wobble = (noise(x / 160, z / 160) - 0.5) * 46;
    return Math.max(northShore(Math.max(512, x)) - z + wobble, z - southShore(Math.max(512, x)) + wobble, -x - 200);
  },
  height(x, z, inland) {
    // 산자락이 둥근 원뿔처럼 보이지 않게 자리를 비틀고 능선을 새긴다.
    const u = x + (noise(x / 420, z / 420 + 4) - 0.5) * 460 + (noise(x / 170 + 8, z / 170) - 0.5) * 170;
    const v = z + (noise(x / 420 + 7, z / 420) - 0.5) * 460 + (noise(x / 170, z / 170 + 3) - 0.5) * 170;
    let hills = 0;
    for (const [px, pz, height, reach] of peaks) hills = Math.max(hills, height * smooth(1.25, 0.05, Math.hypot(u - px, v - pz) / reach));
    const rough = 0.4 + 0.5 * rounded(x, z) + 0.62 * ridge(x / 700 + 5, z / 700);
    const cliff = z > 300 && x > 420 ? smooth(-10, 60, inland) * 30 : 0;
    return Math.max(hills, cliff) * rough * smooth(-30, 130, inland) + smooth(-20, 50, inland) * 9 + smooth(1500, 5600, inland) * 190 * rough - 7;
  },
  boats: [[-21, 3600, 0.8, 0.1], [-16.5, 4300, 0.55, 0.3], [-6, 3900, 0.7, 0], [3, 4600, 0.45, 0.35], [14, 3400, 0.95, 0.05], [17.5, 4100, 0.6, 0.2], [26, 4500, 0.8, 0], [31, 3700, 0.5, 0.4]],
  // 부산항을 드나드는 배들
  ships: [[-12.5, 3300, 230, 74, 0], [8.5, 4700, 180, 101, 1], [21, 2900, 140, 66, 2], [29, 3900, 260, 112, 0]],
};

/** 제주의 오름 [x, z, 높이, 넓이] */
const oreums: readonly [number, number, number, number][] = [
  [-820, -260, 92, 300], [-760, 520, 78, 280], [-1500, 120, 128, 420], [-1380, -900, 104, 380], [-2100, 760, 150, 460], [-1150, 1250, 84, 330], [-2500, -500, 170, 520], [-2900, 1500, 140, 480], [-640, -1050, 62, 260], [-3400, 300, 190, 560],
];
/** 제주 동쪽 들판: 바다로 천천히 낮아지는 순한 땅에 오름이 솟고, 서쪽 멀리 눈 덮인 한라산이 섬 전체를 덮는다. 북동쪽 바다에는 소가 누운 모양의 우도가 있다. */
const jejuEast: Outland = {
  from: Math.PI * 0.4,
  to: Math.PI * 1.9,
  inland(x, z) {
    const wobble = (noise(x / 210, z / 210) - 0.5) * 90;
    const shore = z < 0 ? 50 + Math.min(0, z + 512) * 1.7 : 128 - Math.max(0, z - 512) * 1.15;
    const udo = 520 - Math.hypot((x - 1760) * 0.92, z + 1480) + wobble;
    return Math.max((shore - x) * 0.62 + wobble, udo);
  },
  height(x, z, inland) {
    // 우도: 남쪽 끝의 우도봉만 높고 나머지는 평평하다.
    if (x > 900) return smooth(-30, 40, inland) * (12 + 70 * smooth(420, 60, Math.hypot(x - 1900, z + 1180))) - 6;
    const halla = Math.max(0, 1 - Math.hypot((x + 6300) * 0.82, z - 1300) / 5600);
    let hills = 0;
    for (const [px, pz, height, reach] of oreums) {
      const d = Math.hypot(x - px, z - pz) / reach;
      hills = Math.max(hills, height * smooth(1, 0.12, d) - height * 0.24 * smooth(0.2, 0, d));
    }
    const summit = 60 * smooth(420, 120, Math.hypot(x + 6300, z - 1300));
    return smooth(-20, 60, inland) * 9 + smooth(100, 3600, inland) * 70 + 690 * halla ** 2.5 + summit * ridge(x / 300, z / 300) + hills + 5 * noise(x / 120, z / 120) - 7;
  },
  boats: [[-24, 3300, 0.8, 0.1], [-12, 3900, 0.95, 0], [-4.5, 4500, 0.5, 0.3], [6, 3600, 0.9, 0.05], [13, 4200, 0.7, 0], [24, 4700, 0.5, 0.35], [35, 3500, 0.85, 0.1], [47, 4000, 0.6, 0.2], [58, 3700, 0.8, 0]],
  ships: [[2, 4300, 170, 80, 2], [42, 4600, 210, 112, 1]],
};

const outland = (): Outland => ({ gwangalli: busan, village: eastSea, jeju: jejuEast })[currentMap()];

function heightAt(land: Land, { inland, height }: Outland, x: number, z: number): number {
  const out = Math.max(Math.abs(x) - 508, Math.abs(z) - 508);
  const edge = land.groundAt(x, z);
  if (out < 0) return edge - 14;
  const deep = inland(x, z);
  const wild = deep < -40 ? -30 : height(x, z, deep);
  return edge - 1.2 + (wild - edge) * smooth(0, 420, out);
}

/** 멀리 보이는 산과 바다로 뻗은 곶. 대기에 잠겨 겹겹이 옅어진다. */
function createMountains(land: Land, far: Outland, detail: number): Group {
  const around = Math.round(42 * detail) * 5 + 1;
  const rings = Math.round((far === eastSea ? 34 : 40) * detail);
  const positions = new Float32Array(around * rings * 3);
  const normals = new Float32Array(around * rings * 3);
  const tones = new Float32Array(around * rings * 2);
  // 부산의 산에는 눈이 거의 쌓이지 않고, 제주에서는 한라산 위쪽에만 쌓인다.
  const snowy = far === busan ? 0.25 : 1;
  const { from, to } = far;
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    for (let a = 0; a < around; a++) {
      const angle = from + ((to - from) * a) / (around - 1);
      const square = 505 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
      const radius = square + (t ** 1.9) * 7600;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const e = 6 + radius * 0.012;
      const h = heightAt(land, far, x, z);
      const nx = heightAt(land, far, x - e, z) - heightAt(land, far, x + e, z);
      const nz = heightAt(land, far, x, z - e) - heightAt(land, far, x, z + e);
      const l = Math.hypot(nx, 2 * e, nz);
      const i = r * around + a;
      positions.set([x, h, z], i * 3);
      normals.set([nx / l, (2 * e) / l, nz / l], i * 3);
      const steep = 1 - (2 * e) / l;
      tones.set([snowy * smooth(190, 520, h + 150 * noise(x / 130, z / 130)) * smooth(0.5, 0.2, steep), noise(x / 210, z / 210)], i * 2);
    }
  }
  // 화면 밖의 방향은 그리지 않도록 몇 조각으로 나눈다.
  const sectors = 5;
  const span = (around - 1) / sectors;
  const position = new BufferAttribute(positions, 3);
  const normal = new BufferAttribute(normals, 3);
  const tone = new BufferAttribute(tones, 2);
  const material = new ShaderMaterial({
      uniforms: light,
      vertexShader: /* glsl */ `
attribute vec2 tone;
varying vec3 vAt, vN, vAir;
varying vec2 vTone;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  vAt = position;
  vN = normal;
  vTone = tone;
  vec3 to = position - cameraPosition;
  vFog = airAmount(cameraPosition, cameraPosition + to * 0.75);
  vAir = airColor(to);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999);
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
varying vec3 vAt, vN, vAir;
varying vec2 vTone;
varying float vFog;
${panoChunk}
${litChunk}
void main() {
  vec3 N = normalize(vN);
  vec4 n = texture2D(uNoise, vAt.xz * 0.0031);
  vec4 f = texture2D(uNoise, vAt.xz * 0.013);
  vec3 albedo = mix(vec3(0.075, 0.062, 0.042), vec3(0.028, 0.036, 0.024), smoothstep(0.35, 0.6, n.y * 0.6 + f.x * 0.5));
  albedo = mix(albedo, vec3(0.16, 0.145, 0.13), smoothstep(0.62, 0.8, f.w) * 0.5);
  albedo = mix(albedo, vec3(0.72, 0.76, 0.82), smoothstep(0.35, 0.65, vTone.x + (f.y - 0.5) * 0.7 + (n.x - 0.5) * 0.4));
  N = normalize(N + vec3(f.x - 0.5, 0.0, f.y - 0.5) * 0.5);
  vec3 color = albedo * (ambient(N) + uSun * max(dot(N, uSunDir), 0.0) * smoothstep(-0.02, 0.05, uSunDir.y + 0.02));
  color = mix(color, vAir, min(vFog, 0.93));
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`,
  });
  const group = new Group();
  for (let k = 0; k < sectors; k++) {
    const index: number[] = [];
    for (let r = 0; r < rings - 1; r++) {
      for (let a = Math.round(k * span); a < Math.round((k + 1) * span); a++) {
        const i = r * around + a;
        const drowned = [i, i + 1, i + around, i + around + 1].every((v) => positions[v * 3 + 1] < -6);
        if (!drowned) index.push(i, i + 1, i + around, i + 1, i + around + 1, i + around);
      }
    }
    if (index.length === 0) continue;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('tone', tone);
    geometry.setIndex(index);
    geometry.boundingSphere = sphereOf(positions, index);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'mountains';
    mesh.renderOrder = 45;
    group.add(mesh);
  }
  return group;
}

/** 쓰는 꼭짓점만 감싸는 공 */
function sphereOf(positions: Float32Array, index: readonly number[]): Sphere {
  const box = new Box3();
  const point = new Vector3();
  for (const i of index) box.expandByPoint(point.fromArray(positions, i * 3));
  return box.getBoundingSphere(new Sphere());
}

/** 배 한 척을 상자로 쌓는다. [앞뒤 자리, 앞뒤 길이, 높이의 시작, 높이, 폭, 색] 길이는 배 길이에 대한 비율이다. */
const HULLS: readonly (readonly [number, number, number, number, number, number])[][] = [
  [[0, 0.96, 0, 0.06, 0.14, 0x2a3950], [0, 0.98, -0.02, 0.02, 0.14, 0x6a2a22], [0.12, 0.2, 0.06, 0.055, 0.13, 0x9a4a34], [0.33, 0.17, 0.06, 0.04, 0.13, 0x40607a], [-0.1, 0.2, 0.06, 0.066, 0.13, 0x4a7a6a], [-0.38, 0.08, 0.06, 0.03, 0.13, 0xa08a50], [-0.28, 0.06, 0.06, 0.105, 0.12, 0xd8d8d2], [-0.33, 0.025, 0.09, 0.09, 0.04, 0x8a3028]],
  [[0, 0.96, 0, 0.055, 0.14, 0x5a2c26], [0.05, 0.62, 0.055, 0.014, 0.1, 0x8a8070], [-0.38, 0.09, 0.055, 0.1, 0.12, 0xd6d2c6], [-0.43, 0.03, 0.1, 0.08, 0.04, 0x30506a], [0.05, 0.008, 0.06, 0.1, 0.02, 0xb0a890], [0.3, 0.008, 0.06, 0.1, 0.02, 0xb0a890]],
  [[0, 0.94, 0, 0.07, 0.15, 0xe0e2e2], [0.0, 0.8, 0.07, 0.035, 0.14, 0xf0f0ec], [0.03, 0.62, 0.105, 0.03, 0.13, 0xe8eaea], [0.26, 0.1, 0.135, 0.025, 0.12, 0xf2f2f0], [-0.2, 0.07, 0.135, 0.06, 0.06, 0x2a4a80]],
];

/** 수평선을 지나는 큰 배들의 실루엣 */
function createShips(ships: Outland['ships']): Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  for (const [degrees, distance, length, bow, kind] of ships) {
    const a = (degrees * Math.PI) / 180;
    const turn = (bow * Math.PI) / 180;
    const [fx, fz] = [Math.cos(turn), Math.sin(turn)];
    const [x, z] = [Math.cos(a) * distance, Math.sin(a) * distance];
    HULLS[kind].forEach(([at, long, from, high, wide, color], part) => {
      const tone = [16, 8, 0].map((shift) => (((color >> shift) & 255) / 255) ** 2.2);
      const corner = (u: number, v: number, w: number) => {
        // 뱃머리는 위로 갈수록 앞으로 내밀고 좁아진다.
        const prow = part < 2 && u > 0;
        const along = (at + (u * long) / 2 + (prow ? 0.035 * v : 0)) * length;
        const across = ((w * wide) / 2) * length * (prow ? 0.12 : 1);
        return [x + fx * along - fz * across, (from + high * v) * length, z + fz * along + fx * across];
      };
      const face = (quad: [number, number, number][], n: [number, number, number]) => {
        const base = positions.length / 3;
        for (const q of quad) positions.push(...corner(...q));
        for (let i = 0; i < 4; i++) {
          normals.push(n[0] * fx - n[2] * fz, n[1], n[0] * fz + n[2] * fx);
          colors.push(...tone);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      face([[-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]], [0, 0, 1]);
      face([[1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]], [0, 0, -1]);
      face([[1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]], [1, 0, 0]);
      face([[-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]], [-1, 0, 0]);
      face([[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [0, 1, 0]);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('tone', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: light,
      vertexShader: /* glsl */ `
attribute vec3 tone;
varying vec3 vLit, vAir;
varying float vFog, vHigh;
${panoChunk}
${airChunk}
${litChunk}
void main() {
  vec3 to = position - cameraPosition;
  vLit = tone * (ambient(normal) + uSun * max(dot(normal, uSunDir), 0.0));
  vHigh = position.y;
  // 멀리 있어도 실루엣은 알아볼 수 있게 안개를 덜 먹인다.
  vFog = min(airAmount(cameraPosition, cameraPosition + to * 0.45), 0.66);
  vAir = airColor(to);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99985);
}`,
      fragmentShader: /* glsl */ `
uniform float uNight;
varying vec3 vLit, vAir;
varying float vFog, vHigh;
void main() {
  // 밤에는 선실과 갑판에 불을 켠다.
  vec3 color = vLit + vec3(1.0, 0.78, 0.5) * uNight * 0.22 * smoothstep(8.0, 16.0, vHigh);
  gl_FragColor = vec4(mix(color, vAir, vFog), 1.0);
  ${outputChunk}
}`,
    }),
  );
  mesh.name = 'ships';
  mesh.renderOrder = 46;
  return mesh;
}

/** 수평선에 떠 있는 오징어잡이배의 불빛 */
function createFishingLights(boats: Outland['boats'], pointScale: () => number): Points {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const kind: number[] = [];
  for (const [degrees, distance, power, tint] of boats) {
    const a = (degrees * Math.PI) / 180;
    positions.push(Math.cos(a) * distance, 9, Math.sin(a) * distance);
    kind.push(power, tint);
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('kind', new BufferAttribute(new Float32Array(kind), 2));
  const scale = { value: 1 };
  const points = new Points(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uNight: light.uNight, uTime: light.uTime, uScale: scale },
      vertexShader: /* glsl */ `
attribute vec2 kind;
uniform float uNight, uTime, uScale;
varying vec3 vLight;
void main() {
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9998);
  gl_PointSize = clamp(uScale * 0.0085, 5.0, 16.0);
  float twinkle = 0.86 + 0.14 * sin(uTime * 2.3 + position.x);
  vLight = mix(vec3(0.82, 0.94, 1.0), vec3(1.0, 0.8, 0.5), kind.y) * kind.x * twinkle * smoothstep(0.15, 0.9, uNight);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vLight;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  // 가운데 점과 둘레의 번짐, 물에 길게 비친 빛
  float a = (1.0 - smoothstep(0.08, 0.24, d)) * 1.6 + pow(max(1.0 - d, 0.0), 3.0) * 0.32 + (1.0 - smoothstep(0.0, 0.16, abs(p.x))) * (1.0 - smoothstep(0.0, 1.0, p.y)) * step(0.0, p.y) * 0.28;
  gl_FragColor = vec4(vLight * a, 1.0);
  ${outputChunk}
}`,
    }),
  );
  points.name = 'fishing-lights';
  points.frustumCulled = false;
  points.renderOrder = 62;
  points.onBeforeRender = () => {
    scale.value = pointScale();
  };
  return points;
}

/** detail은 산을 만드는 격자의 촘촘한 정도(0..1) */
export function createFar(land: Land, pointScale: () => number, detail: number): Group {
  const far = outland();
  return new Group().add(createMountains(land, far, detail), createShips(far.ships), createFishingLights(far.boats, pointScale));
}
