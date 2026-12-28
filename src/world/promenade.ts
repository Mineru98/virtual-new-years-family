import { BufferAttribute, BufferGeometry, Group, Mesh, ShaderMaterial, Vector4 } from 'three';
import { BAKED_MAX, type LampField } from './lamplight';
import type { Land } from './land';
import { airChunk, light, litChunk, outputChunk, panoChunk, shadowChunk } from './light';

/** scripts/assets/shore가 만드는 산책로 바닥의 자료 */
export interface PromenadeData {
  /** 도로 중심선 [x, z, 바다 방향 x, 바다 방향 z, 길이 s] */
  line: [number, number, number, number, number][];
  /** 도로 중심에서 바닥이 시작하고 끝나는 거리(m) */
  from: number;
  to: number;
  /** 주차 자리 [s 시작, s 끝, d 끝]과 자리를 나누는 선 */
  bay: [number, number, number];
  marks: number[];
  /** 해 모양 무늬의 [s, d, 반지름] */
  sun: [number, number, number];
}

/** 물건이 바닥에 닿는 곳의 그늘 [x, z, 반 너비, 반 깊이, 방향, 진하기] */
export type Contact = [number, number, number, number, number, number];

/** 단면에서 꼭짓점을 두는 자리 */
const ACROSS = [0, 0.15, 0.3, 0.45, 0.6, 0.72, 0.83, 0.92, 1];

/** 산책로의 돌바닥. 밝은 화강석 판 사이로 검은 돌의 물결이 지나간다. 이음매와 물결은 셰이더가 산책로 좌표(d, s)에서 그린다. */
export function createPromenade(land: Land, { line, from, to, bay, marks, sun }: PromenadeData, lamps: LampField, shadows: boolean): Mesh {
  const width = ACROSS.length;
  const positions = new Float32Array(line.length * width * 3);
  const track = new Float32Array(line.length * width * 3);
  const index: number[] = [];
  line.forEach(([x, z, nx, nz, s], i) => {
    ACROSS.forEach((share, k) => {
      const d = from + (to - from) * share;
      const v = i * width + k;
      const px = x + nx * d;
      const pz = z + nz * d;
      positions.set([px, land.groundAt(px, pz) + 0.02, pz], v * 3);
      track.set([d, s, lamps.at(px, positions[v * 3 + 1], pz, 0, 1, 0)], v * 3);
      if (i === line.length - 1 || k === width - 1) return;
      index.push(v, v + width, v + 1, v + 1, v + width, v + width + 1);
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('track', new BufferAttribute(track, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const material = new ShaderMaterial({
    name: 'promenade',
    defines: { ...(shadows ? { USE_DYNAMIC_SHADOW: '' } : {}), MARKS: marks.length },
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -6,
    uniforms: { ...light, uBay: { value: new Vector4(bay[0], bay[1], bay[2], from) }, uMarks: { value: marks }, uEmblem: { value: new Vector4(sun[0], sun[1], sun[2], to) } },
    vertexShader: /* glsl */ `
attribute vec3 track;
varying vec3 vAt, vAir, vTrack;
varying float vFog;
${panoChunk}
${airChunk}
void main() {
  vAt = position;
  vTrack = track;
  vFog = airAmount(cameraPosition, vAt);
  vAir = airColor(vAt - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uLand, uNoise;
uniform float uSunAngle, uFrost, uNight, uMarks[MARKS];
uniform vec4 uBay, uEmblem;
varying vec3 vAt, vAir, vTrack;
varying float vFog;
${panoChunk}
${litChunk}
${shadowChunk}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }
/** 멀리서도 떨리지 않게 화소의 폭만큼 부드럽게 자른다. */
float inside(float distance_, float soft) { return clamp(0.5 - distance_ / max(soft, 1e-4), 0.0, 1.0); }
/** 돌판의 이음매. 가까이에서는 가는 홈이고, 멀어지면 고르게 옅은 색이 된다. */
float joints(vec2 cell, vec2 size, vec2 px, float half_) {
  vec2 e = (0.5 - abs(fract(cell) - 0.5)) * size;
  vec2 w = max(px, vec2(half_));
  vec2 line = clamp((half_ + w * 0.5 - e) / w, 0.0, 1.0) * min(vec2(1.0), half_ * 2.0 / w);
  return max(line.x, line.y);
}
void main() {
  vec3 toEye = cameraPosition - vAt;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  float d = vTrack.x, s = vTrack.y;
  vec2 px = max(fwidth(vTrack.xy), vec2(1e-4));
  float soft = max(px.x, px.y);
  vec4 broad = texture2D(uNoise, vAt.xz * 0.027);
  vec4 patchy = texture2D(uNoise, vAt.xz * 0.13 + 0.37);
  vec4 grain = texture2D(uNoise, vAt.xz * 1.9);
  vec4 speck = texture2D(uNoise, vAt.xz * 7.3 + 0.13);

  // 주차 자리와 산책로를 나눈다.
  float inBay = min(min(s - uBay.x, uBay.y - s), uBay.z - d);
  float bay = inside(-inBay, soft);
  float nearBay = smoothstep(-5.0, 1.5, min(s - uBay.x, uBay.y - s));

  // 밝은 화강석 판: 0.6 x 0.9 m, 한 줄씩 어긋난다.
  vec2 size = vec2(0.6, 0.9);
  float row = floor(d / size.x);
  vec2 cell = vec2(d / size.x, s / size.y + mod(row, 2.0) * 0.5);
  float tone = hash(floor(cell)), hue = hash(floor(cell) + 7.7);
  vec3 stone = mix(vec3(0.36, 0.34, 0.315), vec3(0.465, 0.445, 0.41), tone) * mix(vec3(1.03, 1.0, 0.95), vec3(0.96, 1.0, 1.05), hue);
  float seam = joints(cell, size, px, 0.004);
  float gloss = 0.32 + 0.16 * tone;

  // 물결: 굵기가 숨 쉬듯 변하는 검은 띠와 그 양옆의 가는 띠
  float phase = s * 0.4027;
  float middle = mix(12.5, 14.1, nearBay) + mix(1.25, 0.55, nearBay) * sin(phase);
  float slope = inversesqrt(1.0 + pow(mix(1.25, 0.55, nearBay) * 0.4027 * cos(phase), 2.0));
  float away = (d - middle) * slope;
  float dark = inside(abs(away) - (0.44 + 0.2 * sin(phase + 1.3)), soft);
  float ash = inside(abs(away - 1.05 - 0.12 * sin(phase + 0.5)) - (0.17 + 0.07 * sin(phase + 2.4)), soft);
  ash = max(ash, inside(abs(away + 1.0) - 0.1, soft));
  ash = max(ash, inside(abs(away - 1.62) - 0.055, soft));

  // 해 무늬: 가운데의 금빛 돌과 퍼져 나가는 햇살
  vec2 q = vec2(s - uEmblem.x, d - uEmblem.y);
  float r = length(q), around = atan(q.y, q.x);
  float disc = inside(r - uEmblem.z, soft);
  float ray = abs(fract(around * 16.0 / 6.2831853) - 0.5) * 6.2831853 / 16.0 * r;
  float rays = inside(ray - 0.028 - 0.2 * smoothstep(uEmblem.z * 0.95, uEmblem.z * 0.36, r), soft) * inside(uEmblem.z * 0.36 - r, soft) * inside(r - uEmblem.z * 0.86, soft);
  float core = inside(r - uEmblem.z * 0.3, soft);
  float rim = inside(abs(r - uEmblem.z * 0.95) - 0.07, soft);
  dark *= 1.0 - disc;
  ash *= 1.0 - disc;

  // 띠는 손바닥만 한 돌조각으로 깔았다.
  vec2 setts = vec2(d, s) / 0.15;
  setts.y += mod(floor(setts.x), 2.0) * 0.5;
  float chip = hash(floor(setts) + 3.1), small = joints(setts, vec2(0.15), px, 0.004);
  float fineOn = 1.0 - smoothstep(0.03, 0.12, soft);
  chip = mix(0.5, chip, fineOn);
  float inlay = max(max(dark, ash), disc);
  seam = mix(seam, small, inlay);
  stone = mix(stone, vec3(0.2, 0.2, 0.205) * (0.8 + 0.4 * chip), ash);
  stone = mix(stone, vec3(0.052, 0.055, 0.064) * (0.72 + 0.56 * chip), dark);
  vec3 emblem = vec3(0.43, 0.41, 0.375) * (0.9 + 0.2 * chip);
  emblem = mix(emblem, vec3(0.31, 0.155, 0.075) * (0.8 + 0.4 * chip), rays);
  emblem = mix(emblem, vec3(0.42, 0.255, 0.1) * (0.8 + 0.4 * chip), core);
  emblem = mix(emblem, vec3(0.06, 0.062, 0.07) * (0.75 + 0.5 * chip), rim);
  stone = mix(stone, emblem, disc);
  gloss = mix(gloss, 0.24 + 0.2 * chip, inlay);

  // 화단이 놓인 안쪽 띠: 작은 사괴석
  float inner = inside(d - 9.0, soft) * (1.0 - bay);
  vec2 cubes = vec2(d / 0.2, s / 0.3);
  cubes.y += mod(floor(cubes.x), 2.0) * 0.5;
  float cube = mix(0.5, hash(floor(cubes) + 1.7), fineOn);
  stone = mix(stone, mix(vec3(0.19, 0.185, 0.18), vec3(0.285, 0.275, 0.26), cube), inner);
  seam = mix(seam, joints(cubes, vec2(0.2, 0.3), px, 0.005), inner);
  // 점자 유도선
  float guide = inside(abs(d - 9.18) - 0.15, soft) * (1.0 - bay);
  float ribs = mix(0.5, (1.0 - smoothstep(0.004, 0.012, abs(fract((d - 9.03) / 0.075) - 0.5) * 0.075 - 0.016)), 1.0 - smoothstep(0.01, 0.03, soft));
  stone = mix(stone, vec3(0.36, 0.25, 0.095) * (0.75 + 0.35 * ribs), guide);
  seam = mix(seam, joints(vec2((d - 9.03) / 0.3, s / 0.3), vec2(0.3), px, 0.003), guide);
  // 양 끝의 검은 경계석
  float kerb = max(inside(abs(d - uBay.w - 0.16) - 0.16, soft) * (1.0 - bay), inside(abs(d - uEmblem.w + 0.2) - 0.2, soft));
  stone = mix(stone, vec3(0.12, 0.12, 0.125) * (0.85 + 0.3 * hash(vec2(floor(s), 2.0))), kerb);
  seam = mix(seam, joints(vec2(0.5, s), vec2(9.0, 1.0), px, 0.004), kerb);

  // 주차 자리: 짙은 돌과 흰 선
  float edge = inside(abs(inBay) - 0.12, soft);
  vec2 block = vec2(d, s) / 0.24;
  block.x += mod(floor(block.y), 2.0) * 0.5;
  stone = mix(stone, vec3(0.105, 0.105, 0.112) * (0.8 + 0.4 * mix(0.5, hash(floor(block)), fineOn)), bay);
  seam = mix(seam, joints(block, vec2(0.24), px, 0.005), bay);
  float paint = 0.0;
  for (int i = 0; i < MARKS; i++) paint = max(paint, inside(abs(s - uMarks[i]) - 0.05, soft));
  paint = max(paint, inside(abs(d - uBay.z + 0.45) - 0.05, soft)) * bay * inside(abs(inBay - 50.0) - 49.6, soft);
  float wear = smoothstep(0.16, 0.42, patchy.x * 0.55 + grain.y * 0.45);
  stone = mix(stone, vec3(0.6, 0.6, 0.58), paint * wear * 0.9);
  stone = mix(stone, vec3(0.32, 0.31, 0.29), edge * step(uBay.w + 0.3, d));

  // 돌의 알갱이와 오래된 얼룩, 이음매에 낀 모래
  float near = 1.0 - smoothstep(5.0, 22.0, dist);
  stone *= 1.0 + near * ((speck.z - 0.5) * 0.42 + (speck.x - 0.5) * 0.16) + (grain.y - 0.5) * 0.12;
  stone *= 0.88 + 0.24 * broad.y;
  float grime = smoothstep(0.5, 0.85, patchy.y * 0.65 + broad.x * 0.45);
  stone *= 1.0 - 0.16 * grime;
  // 바다 쪽에는 바람에 날려 온 모래가 얇게 깔려 있다.
  float blown = smoothstep(0.0, 1.0, (d - uEmblem.w + 4.5) / 4.5) * smoothstep(0.46, 0.74, patchy.x * 0.5 + grain.x * 0.28 + broad.z * 0.3);
  stone = mix(stone, vec3(0.36, 0.27, 0.175), blown * 0.6);
  stone = mix(stone, vec3(0.105, 0.098, 0.088), seam * 0.72 * (1.0 - blown * 0.8));

  // 젖은 자리에는 하늘과 등불이 비친다.
  float damp = smoothstep(0.56, 0.74, broad.x + (patchy.z - 0.5) * 0.18 + seam * 0.05) * (1.0 - blown);
  stone *= 1.0 - 0.38 * damp;
  float frost = uFrost * smoothstep(0.52, 0.8, patchy.w * 0.55 + grain.y * 0.5) * (1.0 - damp) * 0.12;
  stone = mix(stone, vec3(0.5, 0.56, 0.66), frost);

  // 판마다 조금씩 기울어서 비치는 빛이 다르다.
  vec2 tilt = (vec2(hash(floor(cell) + 11.0), hash(floor(cell) + 23.0)) - 0.5) * 0.022 * (1.0 - smoothstep(0.1, 0.5, soft));
  vec2 bump = near * (vec2(speck.x - speck.w, speck.y - speck.z) * 0.05 + vec2(grain.x - grain.z, grain.y - grain.w) * 0.03) * (1.0 - damp * 0.75);
  vec3 N = normalize(vec3(tilt.x + bump.x, 1.0, tilt.y + bump.y));
  float ao = texture2D(uLand, worldUv(vAt.xz)).w * (1.0 - 0.35 * seam * near);
  float seen = sunVisible(vAt.xz, 0.0, uSunAngle) * dynamicShadow(vAt, vec3(0.0, 1.0, 0.0));
  float rough = mix(mix(0.62, 0.4, gloss), 0.16, damp);
  vec3 lit = ambient(N) * ao + uSun * max(dot(N, uSunDir) + 0.01, 0.0) * seen + lampLight(vAt, N, 0.1);
  // 먼 등불이 바닥에 고인 빛
  lit += vec3(1.0, 0.6, 0.27) * (vTrack.z * vTrack.z * ${BAKED_MAX.toFixed(1)} * uNight * smoothstep(12.0, 26.0, dist));
  vec3 color = stone * lit;
  float f = 0.035 + 0.965 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  float shine = f * mix(0.16 + 0.3 * gloss, 0.82, damp) * (1.0 - blown * 0.7) * (1.0 - 0.7 * seam);
  color = mix(color, skyAt(R, mix(5.2, 2.2, damp)) * ao, shine);
  vec3 sparkle = uSun * seen * specular(N, V, uSunDir, max(rough, 0.24)) * 1.6;
  for (int i = 0; i < ${2}; i++) {
    vec3 to = uLampAt[i].xyz - vAt;
    float d2 = dot(to, to), reach = uLampAt[i].w;
    sparkle += uLampColor[i] * specular(N, V, to * inversesqrt(d2), max(rough, 0.2)) * max(1.0 - d2 / (reach * reach), 0.0) / (d2 + 0.6);
  }
  color += sparkle * (f + 0.03) * (1.0 - blown * 0.6);
  color = mix(color, vAir, vFog);
  gl_FragColor = vec4(color, 1.0);
  ${outputChunk}
}`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'promenade';
  mesh.renderOrder = 54;
  return mesh;
}

/** 물건 아래의 부드러운 그늘을 한 번에 그린다. 그림자 지도가 없는 휴대폰에서도 물건이 떠 보이지 않는다. */
export function createContacts(land: Land, list: readonly Contact[]): Group {
  const group = new Group();
  // 모두 합쳐도 삼각형이 몇백 개뿐이라 큰 구역으로만 나눈다.
  const CELL = 512;
  const cells = new Map<string, Contact[]>();
  for (const contact of list) {
    const key = `${Math.floor(contact[0] / CELL)},${Math.floor(contact[1] / CELL)}`;
    const cell = cells.get(key);
    if (cell) cell.push(contact);
    else cells.set(key, [contact]);
  }
  const material = new ShaderMaterial({
    name: 'contact',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -9,
    vertexShader: /* glsl */ `
attribute vec4 box;
attribute float power;
varying vec4 vBox;
varying float vPower;
void main() {
  vBox = box;
  vPower = power * (1.0 - smoothstep(45.0, 70.0, distance(position, cameraPosition)));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec4 vBox;
varying float vPower;
void main() {
  vec2 q = abs(vBox.xy) - vBox.zw + 0.1;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.1;
  float a = 1.0 - smoothstep(-0.18, 0.42, d);
  gl_FragColor = vec4(0.03, 0.022, 0.035, a * a * vPower);
}`,
  });
  for (const cell of cells.values()) {
    const count = cell.length * 4;
    const position = new Float32Array(count * 3);
    const box = new Float32Array(count * 4);
    const power = new Float32Array(count);
    const index = new Uint16Array(cell.length * 6);
    cell.forEach(([x, z, hx, hz, angle, strength], i) => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const reach = 0.45;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, w], k) => {
        const lx = u * (hx + reach);
        const lz = w * (hz + reach);
        const px = x + lx * cos + lz * sin;
        const pz = z - lx * sin + lz * cos;
        position.set([px, land.heightAt(px, pz) + 0.03, pz], (i * 4 + k) * 3);
        box.set([lx, lz, hx, hz], (i * 4 + k) * 4);
        power[i * 4 + k] = strength;
      });
      index.set([0, 2, 1, 0, 3, 2].map((k) => i * 4 + k), i * 6);
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('box', new BufferAttribute(box, 4));
    geometry.setAttribute('power', new BufferAttribute(power, 1));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.name = 'contacts';
    mesh.renderOrder = 57;
    group.add(mesh);
  }
  return group;
}
